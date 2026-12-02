import decky
import asyncio
import gzip
import json
import os
import socket
import ssl
import subprocess
import sys
import time
import urllib.request

# Decky 按文件路径加载 main.py，不会把插件目录放进 sys.path，所以同目录下的
# gamelist.py 直接 import 会 ModuleNotFoundError。这里显式补上自己的目录。
_PLUGIN_DIR = os.path.dirname(os.path.abspath(__file__))
if _PLUGIN_DIR not in sys.path:
    sys.path.insert(0, _PLUGIN_DIR)

from gamelist import Gamelist  # noqa: E402

UU_API = "https://mptcp-router.uu.163.com"
CONFIG_NAME = "config.json"

# 游戏库缓存：落盘存 gzip 原始字节（约 531KB），解压后约 3.69MB。
# 游戏不常换，1 天过期；过期后台刷新，绝不阻塞界面。
GAMELIST_NAME = "gamelist.json.gz"
GAMELIST_TTL = 24 * 3600
GAMELIST_URL = "/api/gamelist?platform=steam_deck"
# 网易 UU 的客户端标识头。实测 gamelist 不带也能拿到数据，统一带上更稳。
NTES_UU = "oqOM8D4QRlN9Sgoz"


class Plugin:
    async def _main(self):
        decky.logger.info("====== Are U OK 后端已启动 (V17) ======")
        self.current_tun_status = False
        self.monitor_process = None
        self.monitor_task = None
        self.sleep_watch_task = None

        # monitor_enabled 现在只表示"要不要弹通知"，不代表"要不要监听"。
        # 监听无条件常驻，启动即拉起，不等前端。
        self.monitor_enabled = bool(self._read_config().get("notify_enabled", True))
        self.is_booted = False  # 标记是否已经经历过首次开机启动

        # 游戏库缓存（磁盘 + 内存）与刷新锁
        self._gl = Gamelist(decky.DECKY_PLUGIN_SETTINGS_DIR, decky.logger)
        self._gamelist_lock = asyncio.Lock()
        self._gamelist_refreshing = False

        # 上一次拿到的本机 deviceinfo，供云端读设备表超时时兜底复用。
        self._last_device = None

        # 云端状态快照：last_game（线路）与 acc_status（是否在加速）都落在
        # config.json 里。界面一律读本地，只有后台启动（_main / 唤醒）才联网
        # 校正一次，见 _sync_from_cloud。
        self._acc_status = self._read_config().get("acc_status", "")

        # 休眠唤醒监听常驻
        self.sleep_watch_task = asyncio.create_task(self._watch_sleep_events())

        # 后台启动校正：开机/重启插件时拉一次云端，把可能被手机 App 改过的
        # 线路与加速状态落回本地。失败静默，绝不阻塞界面。
        asyncio.create_task(self._sync_from_cloud())

        # 隧道状态监听常驻：它是"断线自动把开关打回关"的唯一来源。
        # 后端自己拉起，不依赖前端先跑一轮。
        self.monitor_task = asyncio.create_task(
            self._monitor_tun_events(is_wakeup=False, apply_delay=True)
        )

    # ---------------- UU 云端加速控制 ----------------

    def _config_path(self):
        return os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, CONFIG_NAME)

    # ---------------- 游戏库（gamelist）----------------
    # 磁盘读写与解析都在 gamelist.py；这里只保留"下载"和"什么时候刷新"。

    def _download_gamelist(self):
        """同步下载 gzip 原始字节。失败返回 None，绝不覆盖旧缓存。"""
        def run():
            req = urllib.request.Request(
                UU_API + GAMELIST_URL,
                headers={
                    "Cookie": "sess=" + self._clean_sess(self._read_config().get("sess", "")),
                    "User-Agent": "UURouter/6.5.7 (iPhone; iOS 18.5)",
                    "ntes-uu": NTES_UU,
                    "Accept": "*/*",
                    "Accept-Encoding": "gzip",
                },
                method="GET",
            )
            ctx = ssl.create_default_context()
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
            with urllib.request.urlopen(req, timeout=90, context=ctx) as resp:
                return resp.read()

        try:
            raw = run()
            # 请求的是 gzip；万一服务器回明文，这里补一层压缩再落盘
            if not raw.startswith(b"\x1f\x8b"):
                raw = gzip.compress(raw, 6)
            return raw
        except Exception as e:
            decky.logger.error(f"拉取游戏库失败: {e}")
            return None

    async def _refresh_gamelist(self, force=False):
        """拉取并落盘。已有缓存且未过期时什么都不做。"""
        async with self._gamelist_lock:
            if self._gamelist_refreshing:
                return False
            if not force and not self._gl.is_stale():
                return True
            self._gamelist_refreshing = True
            try:
                fresh = await asyncio.to_thread(self._download_gamelist)
                if not fresh:
                    return False
                data = self._gl.refresh(fresh)
                if not data:
                    return False
                decky.logger.info(f"游戏库已刷新: {len(data['games'])} 条")
                return True
            except Exception as e:
                decky.logger.error(f"游戏库刷新异常: {e}")
                return False
            finally:
                self._gamelist_refreshing = False

    # --- 以下三个保留旧名字，内部转发到 gamelist.Gamelist ---

    def _ensure_gamelist_memory(self):
        return self._gl.memory()

    def _gamelist_is_stale(self):
        return self._gl.is_stale()

    def _parse_gamelist(self, obj):
        return Gamelist.parse(obj)

    def _read_config(self):
        try:
            with open(self._config_path(), "r", encoding="utf-8") as f:
                data = json.load(f)
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    def _write_config(self, data):
        os.makedirs(decky.DECKY_PLUGIN_SETTINGS_DIR, exist_ok=True)
        tmp = self._config_path() + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        os.replace(tmp, self._config_path())

    @staticmethod
    def _clean_sess(raw: str) -> str:
        """只保留 s 会话 uuid，容忍整段 Cookie 或 sess= 前缀。"""
        text = (raw or "").strip()
        if text.lower().startswith("cookie:"):
            text = text.split(":", 1)[1].strip()
        for part in text.split(";"):
            part = part.strip()
            if part.lower().startswith("sess="):
                return part[5:].strip()
        if text.lower().startswith("sess="):
            return text[5:].strip()
        return text

    @staticmethod
    def _local_device():
        """取默认路由网卡的 MAC 与局域网 IP。"""
        def run():
            dev = None
            ip = "127.0.0.1"
            try:
                out = subprocess.run(
                    ["ip", "route", "show", "default"],
                    capture_output=True, text=True, timeout=5,
                ).stdout.split()
                if "dev" in out:
                    dev = out[out.index("dev") + 1]
            except Exception:
                pass
            if not dev:
                for name in sorted(os.listdir("/sys/class/net")):
                    if name != "lo":
                        dev = name
                        break
            mac = "00:00:00:00:00:00"
            if dev:
                try:
                    with open(f"/sys/class/net/{dev}/address") as f:
                        mac = f.read().strip().lower()
                except Exception:
                    pass
            try:
                s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                s.settimeout(3)
                s.connect(("223.5.5.5", 80))
                ip = s.getsockname()[0]
                s.close()
            except Exception:
                pass
            return mac, ip
        return asyncio.to_thread(run)

    async def _uu_request(self, path: str, payload: dict = None, method: str = "POST",
                          timeout: int = 15):
        """timeout 可调：面板首屏拼数据时用的 acc-detail 必须比常规接口更短，
        否则慢网下整块面板都要陪它等满 15 秒。
        """
        sess = self._clean_sess(self._read_config().get("sess", ""))
        if not sess:
            return {"ok": False, "message": "请先填入 sess"}

        def run():
            body = json.dumps(payload).encode("utf-8") if payload is not None else None
            ctx = ssl.create_default_context()
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
            req = urllib.request.Request(
                UU_API + path, data=body,
                headers={
                    "Content-Type": "application/json",
                    "Cookie": "sess=" + sess,
                    "User-Agent": "UURouter/6.5.7 (iPhone; iOS 18.5)",
                    "Accept": "*/*",
                },
                method=method,
            )
            try:
                with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
                    return json.loads(resp.read().decode("utf-8"))
            except Exception as e:
                return {"status": "error", "message": str(e)}

        return await asyncio.to_thread(run)

    @staticmethod
    def _pick_device(listing):
        """从 /api/devices/ 的响应里挑出本机那条 deviceinfo。"""
        devices = listing.get("devices") if isinstance(listing, dict) else None
        if not isinstance(devices, list) or not devices:
            return None
        for d in devices:
            info = d.get("deviceinfo") or {}
            if info.get("type") == "steam_deck" and d.get("acc_status") == "acced":
                return info
        for d in devices:
            info = d.get("deviceinfo") or {}
            if info.get("type") == "steam_deck":
                return info
        return devices[0].get("deviceinfo") or {}

    async def _device_payload(self, force_acced=None):
        """用云端已绑定设备的身份，而不是物理网卡 MAC。

        官方核心上报的 mac（如 ef:xx）与掌机 wlan0 的 MAC 不同，直接报物理
        MAC 会被云端判定 not_exists_device。所以先拉设备列表，取账号下那台
        steam_deck 的 deviceinfo，原样回传。

        返回 (payload | None, err)。
        """
        pick, err = await self._fetch_device_info()
        if err is not None:
            return None, err
        payload = dict(pick)
        # 开始加速要报 acced=False（表示"请求从非加速态转入"）；
        # 停止加速必须保留云端那条设备原本的 acced=True，否则云端认为
        # 这台设备没在加速，回 ok 但不下发停机指令（点停止没反应就是这个原因）。
        if force_acced is not None:
            payload["acced"] = force_acced
        self.last_device = payload
        self._last_device = dict(pick)
        return payload, None

    @classmethod
    def _err_msg(cls, err):
        if err == "net":
            return cls.NET_MSG
        if err == "sess":
            return "sess 已过期，请从手机 App 重新获取"
        return cls.NO_DEVICE_MSG

    NO_DEVICE_MSG = "账号下没有已绑定设备，请先在手机 UU App 里绑定这台掌机"
    NET_MSG = "网络不可用，加速器操作已取消"

    async def _fetch_device_info(self):
        """取设备身份。返回 (deviceinfo | None, err)，err 为 None / "net" / "nodev"。

        必须区分这两件事：断网时请求直接失败，绝不能提示用户"去手机 App 绑定"，
        那会把单纯的没网误导成账号问题。
        """
        listing = await self._uu_request("/api/devices/", None, "GET")
        if not isinstance(listing, dict):
            return None, "net"
        status = listing.get("status", "")
        if status in ("error", "invalid_sess"):
            # _uu_request 把网络/HTTP 异常包成 status=error
            if status == "invalid_sess":
                return None, "sess"
            return None, "net"
        pick = self._pick_device(listing)
        if pick is None:
            return None, "nodev"
        return pick, None

    async def get_uu_config(self):
        cfg = self._read_config()
        mac, ip = await self._local_device()
        return {
            "sess": cfg.get("sess", ""),
            "mac": mac,
            "ip": ip,
        }

    async def save_uu_config(self, sess: str):
        cfg = self._read_config()
        cfg["sess"] = self._clean_sess(sess)
        self._write_config(cfg)
        return {"ok": True}

    # ---------------- 本地状态快照（界面唯一数据源）----------------

    @staticmethod
    def _last_game_from(rec: dict) -> dict:
        """把云端记录压成 last_game。必须带 zone_id / server_id：
        弹窗要靠它们做"打开即预选"，只存名字的话断网就选不中任何一项。
        """
        return {
            "game_id": rec.get("game_id", ""),
            "game_name": rec.get("game_name", ""),
            "zone_id": rec.get("zone_id", ""),
            "zone_name": rec.get("zone_name", ""),
            "server_id": rec.get("server_id", ""),
            "server_name": rec.get("server_name", ""),
        }

    def _save_last_game(self, rec: dict):
        """写线路快照。rec 里没有 game_id 时什么都不做。"""
        if not rec or not rec.get("game_id"):
            return
        cfg = self._read_config()
        cfg["last_game"] = self._last_game_from(rec)
        self._write_config(cfg)

    def _set_acc_status(self, status: str):
        """缓存"是否在加速"。界面读它，避免每次都去问云端。"""
        self._acc_status = status or ""
        cfg = self._read_config()
        cfg["acc_status"] = self._acc_status
        self._write_config(cfg)

    async def _sync_from_cloud(self) -> bool:
        """后台校正：拉一次云端，把线路与加速状态写回本地。

        从三处调用，都是"后台检测到变化"，界面本身永远不触发：
          1. 插件启动（_main）
          2. 系统唤醒
          3. 隧道出现（_emit_status(True)，含手机 App 启动加速）
        读接口一律读本地，写有自己的路径。失败静默返回 False。
        """
        try:
            _, rec, _, device = await asyncio.wait_for(self._get_device_setting(), 8)
        except Exception as e:
            decky.logger.error(f"启动校正失败（读设备表）: {e}")
            return False
        if device is not None:
            self._last_device = dict(device)
        if rec and rec.get("game_id"):
            self._save_last_game(rec)
        if device is not None:
            try:
                st = await asyncio.wait_for(
                    self._uu_request("/api/acc", {"deviceinfo": device, "readonly": True},
                                     timeout=5),
                    8,
                )
            except Exception as e:
                decky.logger.error(f"启动校正失败（读加速状态）: {e}")
                st = None
            if isinstance(st, dict) and st.get("status"):
                self._set_acc_status(st.get("status"))
        decky.logger.info(
            f"后台校正完成: 加速状态={self._acc_status} "
            f"线路={(self._read_config().get('last_game') or {}).get('server_name', '')}"
        )
        return True

    async def uu_start(self, remember: bool = True):
        device, err = await self._device_payload(force_acced=False)
        if err is not None:
            return {"ok": False, "message": self._err_msg(err), "err": err}
        result = await self._uu_request("/api/acc", {"deviceinfo": device})
        decky.logger.info(f"uu_start 云端返回: {result}")
        status = result.get("status", "")
        if status in ("acced", "ok"):
            self._set_acc_status("acced")
            # 记下这次实际加速的游戏，供面板与离线显示。
            # 写线路失败后的回滚调用传 remember=False，避免把没写成功的线路记成"上次加速"。
            if remember:
                try:
                    _, rec, _, _ = await self._get_device_setting()
                    if rec and rec.get("game_id"):
                        self._save_last_game(rec)
                except Exception as e:
                    decky.logger.error(f"记录上次游戏失败: {e}")
            return {"ok": True, "message": "加速已开启（" + status + "）"}
        if status == "invalid_sess":
            return {"ok": False, "message": "sess 已过期，请从手机 App 重新获取"}
        return {"ok": False, "message": result.get("message") or str(result)}

    async def uu_stop(self):
        device, err = await self._device_payload(force_acced=True)
        if err is not None:
            return {"ok": False, "message": self._err_msg(err), "err": err}
        result = await self._uu_request("/api/stop-acc", {"deviceinfo": device, "stop_rtmp": True})
        decky.logger.info(f"uu_stop 云端返回: {result}")
        status = result.get("status", "")
        if status in ("ok", "stopped", "acced", "not_acced"):
            self._set_acc_status("noacc")
            return {"ok": True, "message": "已停止（" + str(status) + "）"}
        if status == "invalid_sess":
            return {"ok": False, "message": "sess 已过期，请从手机 App 重新获取"}
        return {"ok": False, "message": result.get("message") or str(result)}

    async def uu_status(self):
        device, err = await self._device_payload()
        if err is not None:
            return {"ok": False, "message": self._err_msg(err), "err": err}
        result = await self._uu_request("/api/acc", {"deviceinfo": device, "readonly": True})
        return {"ok": True, "status": result.get("status", "unknown"), "raw": result}

    # ---------------- 线路配置（游戏 / 分区 / 服务器）----------------

    async def _get_device_setting(self):
        """取本机那一条 game_mode_setting 的 key 与记录。

        返回 (key, record, whole, device)。whole 是整张表，写回时必须原样带上，
        因为 POST /api/acc-mode-setting 是全量覆盖。device 复用本次的设备信息，
        避免再发一次 /api/devices/。
        """
        listing = await self._uu_request("/api/devices/", None, "GET")
        if not isinstance(listing, dict) or listing.get("status") in ("error", "invalid_sess"):
            return None, None, None, None
        whole = ((listing.get("game_mode_setting") or {}).get("device_setting") or {})
        device = self._pick_device(listing)
        if device is not None:
            self._last_device = dict(device)
        mac = ((device or {}).get("mac") or "").lower()
        key = None
        if mac:
            key = "steam_deck-" + mac
            if key not in whole:
                key = None
        if key is None:
            # 兜底：账号里只有一个 steam_deck- 开头的 key 时直接用它
            cands = [k for k in whole if k.startswith("steam_deck-")]
            if len(cands) == 1:
                key = cands[0]
        if key is None:
            return None, None, whole, device
        return key, dict(whole[key]), whole, device

    async def get_games(self):
        """游戏列表。首次拉取后落盘缓存，之后不再重复拉。

        返回 {"ok", "games":[{game_id, game_name, aliases, icon}], "stale", "message"}
        1 天没更新过的缓存会在后台刷新，本次先用旧数据返回，不阻塞界面。
        """
        data = self._ensure_gamelist_memory()
        if data is None:
            # 没有缓存才同步拉一次（首次启动或缓存损坏）
            await self._refresh_gamelist(force=True)
            data = self._ensure_gamelist_memory()
            if data is None:
                return {"ok": False, "games": [], "message": "游戏库拉取失败，检查网络或 sess"}
        else:
            if self._gamelist_is_stale() and not self._gamelist_refreshing:
                asyncio.create_task(self._refresh_gamelist())
        return {"ok": True, "games": data["games"]}

    async def get_routes(self, game_id: str = ""):
        """某个游戏下的分区与服务器，以及本机当前选中的线路。

        纯本地：分区表来自 gamelist 缓存，当前线路来自 config.json 的
        last_game，加速状态来自 _acc_status。整个过程不发网络请求。
        云端只在后台启动（_sync_from_cloud）时校正一次。

        返回 {"ok", "zones":[{zone_id, zone_name}],
               "servers":{zone_id:[{server_id, server_name}]},
               "current":{game_id, game_name, zone_id, zone_name,
                          server_id, server_name, acc_mode, acc_status}}
        """
        data = self._ensure_gamelist_memory()
        if data is None:
            # 只有本地确实没有缓存时才联网拉一次，这是唯一允许的例外
            await self._refresh_gamelist(force=True)
            data = self._ensure_gamelist_memory()
        if data is None:
            return {"ok": False, "zones": [], "servers": {}, "current": {},
                    "message": "游戏库不可用"}
        if self._gamelist_is_stale() and not self._gamelist_refreshing:
            # 过期不阻塞：先用旧表返回，后台刷新
            asyncio.create_task(self._refresh_gamelist())

        last = self._read_config().get("last_game") or {}
        gid = game_id or last.get("game_id", "")

        def tables(data):
            zones = list(data["zones"].get(gid) or [])
            servers = {
                z["zone_id"]: list(data["servers"].get(z["zone_id"]) or [])
                for z in zones
            }
            return zones, servers

        zones, servers = tables(data)
        target = last if last.get("game_id") == gid else {}
        zone_id, server_id, picked = self._pick_selectable(target, zones, servers)

        # 记录里的线路在本地列表里对不上（或这个游戏本地压根没数据）→ 拉一次
        # 新列表再匹配，因为大概率是游戏库过期、上游删了节点或新增了线路。
        # 整个过程只做一次，避免失败时反复打网络。
        if picked != "saved" and self._needs_fresh_gamelist(target, zones):
            decky.logger.info("本地线路对不上，拉取新游戏库后重试匹配")
            if await self._refresh_gamelist(force=True):
                fresh = self._ensure_gamelist_memory()
                if fresh:
                    data = fresh
                    zones, servers = tables(data)
                    zone_id, server_id, picked = self._pick_selectable(target, zones, servers)

        # 重试后依然对不上：断开当前连接，并落到新列表里的一条合法线路。
        # 前提是"确实有一条旧记录、且它匹配不上"——没有记录（首次使用、
        # 换到没选过的游戏）不算对不上，绝不能因此把正在进行的加速断掉。
        had_record = bool(target.get("zone_id") or target.get("server_id"))
        disconnected = False
        if (had_record and picked == "first"
                and self._acc_status in ("acced", "starting")):
            decky.logger.info("新游戏库仍匹配不上原线路，断开加速并改用新线路")
            try:
                await self.uu_stop()
                disconnected = True
            except Exception as e:
                decky.logger.error(f"断开加速失败: {e}")
                disconnected = False

        names = {g["game_id"]: g["game_name"] for g in data["games"]}
        zone_name = next((z["zone_name"] for z in zones if z["zone_id"] == zone_id), "")
        server_name = next(
            (s["server_name"] for s in servers.get(zone_id, []) if s["server_id"] == server_id),
            "",
        )
        current = {
            "game_id": gid,
            "game_name": (last.get("game_name") if last.get("game_id") == gid else "") or names.get(gid, ""),
            "zone_id": zone_id,
            "zone_name": zone_name,
            "server_id": server_id,
            "server_name": server_name,
            "acc_mode": "game",
            "acc_status": self._acc_status,
            "picked": picked,
        }
        if disconnected:
            current["disconnected"] = True
            current["reason"] = "原线路已不可用，已断开连接，已选中新线路（保存即可切换）"
        elif picked == "zone_fallback":
            current["reason"] = "原服务器已不可用，已改选同分区下的第一个服务器"
        return {"ok": True, "game_id": gid, "zones": zones,
                "servers": servers, "current": current}

    @staticmethod
    def _needs_fresh_gamelist(target: dict, zones: list) -> bool:
        """判断"本地列表和上次记录的线路对不上"是否需要重拉游戏库。

        只有"确实有一条记录、但它在本地列表里找不到"才值得联网：
          - 记录里的分区不在本地分区表里（上游可能改了分区）
          - 记录里没有分区但只有服务器名，且本地查不到这个游戏
        没有记录（全新用户、换到没选过的游戏）不算对不上：直接选第一组即可，
        此时重拉纯属浪费。
        服务器一级对不上（zone 在、server 没了）也不重拉：服务器条目在各分区
        之间大量重复，重拉大概率也找不到，直接在该分区里退一条更快。
        """
        t = target or {}
        if not (t.get("zone_id") or t.get("server_id") or t.get("game_id")):
            return False
        if not zones:
            return True
        last_zone = t.get("zone_id", "")
        return bool(last_zone) and last_zone not in {z["zone_id"] for z in zones}

    def _pick_selectable(self, last: dict, zones: list, servers: dict):
        """在"上次记录"和"该游戏可用线路"之间挑一条真正可保存的线路。

        优先级：
          1. last_game 的 zone_id/server_id 都还在 → 原样沿用（saved）
          2. zone 还在、但 server 没了 → 该分区的第一条服务器（zone_fallback）
          3. 其余情况（没记录 / 分区被上游删了）→ 第一个分区的第一条服务器
             （first）

        返回 (zone_id, server_id, 来源)。zones/servers 为空时返回 ("", "", "")，
        调用方据此知道这个游戏确实没有可选线路。
        """
        have_zone = {z["zone_id"] for z in zones}

        last_zone = (last or {}).get("zone_id", "")
        last_server = (last or {}).get("server_id", "")
        if last_zone in have_zone:
            pool = servers.get(last_zone) or []
            if any(s["server_id"] == last_server for s in pool):
                return last_zone, last_server, "saved"
            if pool:
                return last_zone, pool[0]["server_id"], "zone_fallback"

        for z in zones:
            zid = z["zone_id"]
            pool = servers.get(zid) or []
            if pool:
                return zid, pool[0]["server_id"], "first"
        return "", "", ""

    def _lookup_server(self, server_id: str):
        """server_id → (zone_id, zone_name, server_name)，查不到给空串。

        纯本地查已缓存的内存结构，不发请求：/api/acc-detail 只给 server_id，
        分区名和服务器名得自己补。游戏库还没缓存时返回全空，不影响主流程。
        """
        server_id = (server_id or "").strip()
        if not server_id:
            return "", "", ""
        data = self._ensure_gamelist_memory()
        if not data:
            return "", "", ""
        servers = data.get("servers") or {}
        zones_by_game = data.get("zones") or {}

        # 第一遍：直接命中"服务器表自身的 key 就是 zone_id"那种（zone 用 zone_id 查）。
        for key, arr in servers.items():
            if any(s.get("server_id") == server_id for s in arr or []):
                zone_name = self._zone_name(zones_by_game, key)
                return key, zone_name, self._server_name(arr, server_id)

        # 第二遍：服务器表按 game_id 分组（真实 gamelist 就是这种，如
        # "5eba058c04c2157469d79907"），key 不是 zone_id，得去该游戏的
        # zonelist 里逐个 zone 查。两条路径都留着，兼容两种表结构。
        norm = server_id.lower()
        for game_id, arr in servers.items():
            hit = None
            for s in arr or []:
                sid = str(s.get("server_id") or "").strip().lower()
                if sid and sid == norm:
                    hit = s
                    break
            if hit is None:
                continue
            for z in zones_by_game.get(game_id, []) or []:
                zone_id = z.get("zone_id", "")
                if not zone_id:
                    continue
                pool = servers.get(zone_id) or []
                if any(str(s.get("server_id") or "").strip().lower() == norm
                       for s in pool):
                    return zone_id, z.get("zone_name", ""), (hit.get("server_name") or "")
            return "", "", (hit.get("server_name") or "")
        return "", "", ""

    @staticmethod
    def _zone_name(zones_by_game, zone_id):
        for zs in zones_by_game.values():
            for z in zs or []:
                if z.get("zone_id") == zone_id:
                    return z.get("zone_name", "")
        return ""

    @staticmethod
    def _server_name(arr, server_id):
        for s in arr or []:
            if s.get("server_id") == server_id:
                return s.get("server_name", "")
        return ""

    def _lookup_server_by_name(self, server_name: str, game_id: str = ""):
        """服务器名 → (zone_id, server_id)。只用于兼容没存 id 的老 last_game。

        必须在指定游戏的分区范围内找：服务器名在全局大量重名（"韩国"就有
        27 个不同游戏下的同一条），全局搜索会随机命中别的游戏的服务器，
        把线路指错。查不到就返回 None，宁可不预选也不预选错。
        """
        name = (server_name or "").strip()
        if not name:
            return None
        data = self._ensure_gamelist_memory()
        if not data:
            return None
        servers = data.get("servers") or {}
        zones_by_game = data.get("zones") or {}

        if game_id and game_id in zones_by_game:
            for z in zones_by_game.get(game_id, []) or []:
                zone_id = z.get("zone_id", "")
                for s in servers.get(zone_id) or []:
                    if (s.get("server_name") or "").strip() == name:
                        return zone_id, s.get("server_id", "")
            return None
        return None

    async def get_current_route(self):
        """面板顶部与线路弹窗共用的数据源：当前游戏、分区、服务器。

        纯本地：读 config.json 的 last_game + gamelist 缓存 + _acc_status，
        不发任何网络请求。云端只会在后台启动时把数据校正进本地。

        线路的选取与 get_routes 共用 _pick_selectable，保证返回的
        zone/server 一定在当前游戏的可选范围内：记录失效就退回第一条可用
        线路，而不是返回一条点保存才报错、或者干脆留空的线路。

        返回 {"ok", "current":{..., "acc_status", "picked", "reason"?}}
        """
        last = self._read_config().get("last_game") or {}
        if not last.get("game_id"):
            return {"ok": False, "current": {}, "stale": False}

        gid = last["game_id"]
        data = self._ensure_gamelist_memory()
        current = dict(last)
        current["game_id"] = gid
        current["acc_mode"] = "game"
        current["acc_status"] = self._acc_status

        def tables(data):
            zs = list((data.get("zones") or {}).get(gid) or [])
            return zs, {
                z["zone_id"]: list((data.get("servers") or {}).get(z["zone_id"]) or [])
                for z in zs
            }

        zones, servers = tables(data) if data else ([], {})
        target = last if last.get("game_id") == gid else {}
        picked = ""
        if data:
            zone_id, server_id, picked = self._pick_selectable(target, zones, servers)

            # 和 get_routes 一致：本地对不上就重拉一次新列表再匹配
            if picked != "saved" and self._needs_fresh_gamelist(target, zones):
                if await self._refresh_gamelist(force=True):
                    data = self._ensure_gamelist_memory() or data
                    zones, servers = tables(data)
                    zone_id, server_id, picked = self._pick_selectable(target, zones, servers)

            if zone_id:
                current["zone_id"] = zone_id
                current["zone_name"] = next(
                    (z["zone_name"] for z in zones if z["zone_id"] == zone_id), "")
                current["server_id"] = server_id
                current["server_name"] = next(
                    (s["server_name"] for s in servers.get(zone_id, [])
                     if s["server_id"] == server_id), "")
                current["picked"] = picked
                if picked == "zone_fallback":
                    current["reason"] = "原服务器已不可用，已改选同分区下的第一个服务器"
        elif not current.get("server_id") and current.get("server_name"):
            # 游戏库还没缓存时退而求其次：按名字在本地反查（限定同一游戏）
            found = self._lookup_server_by_name(current["server_name"], gid)
            if found:
                current["zone_id"] = current.get("zone_id") or found[0]
                current["server_id"] = found[1]

        current.setdefault("source", "local")
        return {"ok": True, "current": current, "stale": False}

    async def set_route(self, game_id: str, zone_id: str, server_id: str,
                        restart: bool = False):
        """写线路。读-改-写整表，只动本机那一条。

        返回 {"ok", "message", "stopped", "restarted"}
        restart=True 且当前在加速中时：先停 → 改 → 再开（会断流几秒）。
        """
        data = self._ensure_gamelist_memory()
        game_name = ""
        if data:
            for g in data["games"]:
                if g["game_id"] == game_id:
                    game_name = g["game_name"]
                    break

        if not game_id:
            return {"ok": False, "message": "请先选择游戏"}
        if not zone_id:
            return {"ok": False, "message": "请先选择分区"}
        # 与手机 App 一致：必须选到具体服务器。空 server_id 会把 server_auto
        # 关成 false 却又不给服务器，等于锁了个空值，行为不可预测。
        if not server_id:
            return {"ok": False, "message": "请选择一个服务器"}

        key, rec, whole, device = await self._get_device_setting()
        if not key or rec is None:
            if device is None:
                return {"ok": False, "message": self.NET_MSG, "err": "net"}
            return {"ok": False, "message": self.NO_DEVICE_MSG, "err": "nodev"}

        if not game_name:
            game_name = rec.get("game_name") or ""
        zone_name, server_name = "", ""
        if data:
            for z in (data["zones"].get(game_id) or []):
                if z["zone_id"] == zone_id:
                    zone_name = z["zone_name"]
                    break
            for s in (data["servers"].get(zone_id) or []):
                if s["server_id"] == server_id:
                    server_name = s["server_name"]
                    break
        if not zone_name:
            return {"ok": False, "message": "分区不在该游戏的可选范围内"}
        if not server_name:
            return {"ok": False, "message": "服务器不在该分区的可选范围内"}

        # 先看现在是不是在加速，改路线会重连断流。
        # 用本地缓存的加速状态，不再为此多发一次 /api/acc：
        # 状态由 uu_start / uu_stop / 后台校正维护，口径就是本机真实情况。
        was_acced = self._acc_status in ("acced", "starting")

        stopped = False
        if was_acced and restart:
            sr = await self.uu_stop()
            if not sr.get("ok"):
                return {"ok": False, "message": "先停加速失败，未改线路：" + str(sr.get("message"))}
            stopped = True
            await asyncio.sleep(1)

        # 只改这几个字段，其余字段（server_auto/zone_auto/is_fence_mode 等）原样保留
        new_rec = dict(rec)
        new_rec["game_id"] = game_id
        new_rec["game_name"] = game_name
        new_rec["zone_id"] = zone_id
        new_rec["zone_name"] = zone_name
        new_rec["server_id"] = server_id
        new_rec["server_name"] = server_name
        new_rec["server_auto"] = False
        new_rec["zone_auto"] = False
        new_rec.setdefault("acc_mode", "game")
        new_rec.setdefault("is_fence_mode", False)

        table = dict(whole)
        table[key] = new_rec
        payload = {
            "game_mode_setting": [
                dict(v, key_type="device", key=k) for k, v in table.items()
            ],
            "acc_mode": new_rec.get("acc_mode", "game"),
        }
        result = await self._uu_request("/api/acc-mode-setting", payload)
        status = (result or {}).get("status", "")
        if status != "ok":
            if stopped:
                # 回滚：把加速恢复回去，但不要把没写成功的线路记成"上次加速"
                await self.uu_start(remember=False)
            msg = (result or {}).get("message") or str(result)
            if status == "invalid_sess":
                msg = "sess 已过期，请从手机 App 重新获取"
            return {"ok": False, "message": msg, "stopped": stopped}

        # 记住这次选的线路（含 id），下次打开弹窗直接本地预选
        self._save_last_game(new_rec)

        restarted = False
        if stopped:
            rs = await self.uu_start()
            restarted = bool(rs.get("ok"))

        line = " · ".join([x for x in (zone_name, server_name) if x])
        # 把最终记录直接带回，前端 setCurrent 即可，不必再为了"等云端落库"
        # 去二次请求 get_current_route。
        current = {
            "game_id": game_id,
            "game_name": game_name,
            "zone_id": zone_id,
            "zone_name": zone_name,
            "server_id": server_id,
            "server_name": server_name,
            "acc_mode": new_rec.get("acc_mode", "game"),
            "source": "saved",
        }
        return {"ok": True, "message": f"已切换线路：{line}", "stopped": stopped,
                "restarted": restarted, "current": current}

    async def refresh_games(self):
        """强制重拉游戏库（下拉里的“刷新”用）。"""
        ok = await self._refresh_gamelist(force=True)
        data = self._ensure_gamelist_memory()
        return {"ok": bool(ok and data), "count": len(data["games"]) if data else 0}

    async def get_monitor_enabled(self):
        """通知开关的真实值（以 config.json 的 notify_enabled 为准）。

        前端只读不改：新装默认 True，用户关过一次就是 False，重启插件后
        这个值不会因为 localStorage 缺失被覆盖回 True。
        """
        return bool(self.monitor_enabled)

    async def set_monitor_enabled(self, enabled: bool):
        """只管"要不要弹通知"，不管"要不要监听"。

        监听必须常驻：它就是"断线自动把开关打回关"的唯一来源，关掉它面板
        就再也感知不到外部变化（手机端停加速、隧道自己断了）。省电不值得
        用状态失准来换。
        """
        self.monitor_enabled = enabled
        decky.logger.info(f"状态通知开关变更为: {enabled}")
        # 落盘，重启插件后沿用；前端的 localStorage 只是同步显示
        try:
            cfg = self._read_config()
            cfg["notify_enabled"] = bool(enabled)
            self._write_config(cfg)
        except Exception as e:
            decky.logger.error(f"保存通知开关失败: {e}")

        # 监听任务永远只该有一个；没起来就拉起来（含首次加载与异常退出后的恢复）
        if self.monitor_task is None or self.monitor_task.done():
            apply_delay = not self.is_booted
            self.is_booted = True
            self.monitor_task = asyncio.create_task(
                self._monitor_tun_events(is_wakeup=False, apply_delay=apply_delay)
            )

    async def check_tun(self) -> bool:
        try:
            res = await asyncio.to_thread(
                subprocess.run,
                ["ip", "link", "show"],
                capture_output=True,
                text=True
            )
            return "tun" in res.stdout and "tunl0" not in res.stdout
        except Exception as e:
            decky.logger.error(f"查网卡报错: {e}")
            return False

    def _route_text(self):
        """监听线程里用的线路文本。读本地 last_game，绝不在事件循环里发网络请求。

        ip monitor 每行都要弹通知，如果这里去查云端会卡住隧道状态判断。
        """
        cfg = self._read_config().get("last_game") or {}
        parts = [cfg.get("game_name") or ""]
        route = " · ".join([x for x in (cfg.get("zone_name"), cfg.get("server_name")) if x])
        if route:
            parts.append(route)
        return "  ".join([p for p in parts if p])

    async def _refresh_last_game(self):
        """已废弃：线路一律读本地 last_game，不再为了通知文案去联网。

        tun 事件只代表"本机隧道变了"，线路记录在 uu_start / set_route 时
        已经写进 config.json，这里没有新东西要查。保留空实现防止漏改。
        """
        return

    async def _emit_status(self, connected: bool):
        """把状态变化推给前端。

        状态事件永远发（前端要靠它把开关打回真实状态），第二个参数 notify
        只决定"要不要弹 toast"。这样通知开关纯粹就是通知，不承担状态同步。

        联网规则：
          - 隧道出现（connected=True）→ 先查一次云端并落盘，再发通知。
            必须"先查后发"：通知里的线路文本读的是本地 last_game，若先发通知
            再异步查询，通知里永远是上一次的游戏（手机端开加速时尤其明显）。
            查询最多等 5 秒，超时就按现有记录发，不能让通知无限期挂着。
          - 隧道消失 → 不联网，只更新本地状态（停止时的记录早已写好）。
        """
        self._set_acc_status("acced" if connected else "noacc")
        if connected:
            try:
                await asyncio.wait_for(self._sync_from_cloud(), 5)
            except asyncio.TimeoutError:
                decky.logger.warning("连接通知前查询线路超时，使用现有记录")
            except Exception as e:
                decky.logger.error(f"连接通知前查询线路失败: {e}")
        await decky.emit(
            "uu_status_change", connected, self._route_text(), bool(self.monitor_enabled)
        )

    async def _monitor_tun_events(self, is_wakeup=False, apply_delay=False):
        """核心逻辑：查状态 -> (可选延迟) -> 发通知 -> 持续零延迟监听"""

        # 1. 查初始状态
        is_connected = False
        for i in range(5):
            is_connected = await self.check_tun()
            if is_connected:
                break
            await asyncio.sleep(1)

        self.current_tun_status = is_connected

        # 2. 处理开机/唤醒的延迟通知
        if is_connected:
            if apply_delay:
                decky.logger.info(f"开机/唤醒首次检测已连接，延迟 5 秒等待 UI 渲染...")
                await asyncio.sleep(5)
            else:
                decky.logger.info(f"手动开启/重载，立即发送连接通知...")

            # 状态事件无条件发：前端靠它把开关刷成真实状态。
            # 要不要弹 toast 由 _emit_status 里的 notify 标记决定。
            await self._emit_status(True)

        # 3. 进入持续监听循环（此循环内产生的所有状态变化，全部零延迟秒发）
        while True:
            try:
                decky.logger.info("启动 ip monitor link 监听进程...")
                self.monitor_process = await asyncio.create_subprocess_exec(
                    "ip", "monitor", "link",
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE
                )

                while True:
                    line = await self.monitor_process.stdout.readline()
                    if not line:
                        break

                    text = line.decode('utf-8').strip()
                    if "tun" in text and "tunl0" not in text:
                        if ("state UNKNOWN" in text or "state UP" in text) and "Deleted" not in text:
                            if not self.current_tun_status:
                                self.current_tun_status = True
                                # 零延迟立即弹窗
                                await self._emit_status(True)
                        elif "Deleted" in text or "state DOWN" in text:
                            if self.current_tun_status:
                                self.current_tun_status = False
                                # 零延迟立即弹窗
                                await self._emit_status(False)

            except asyncio.CancelledError:
                if self.monitor_process and self.monitor_process.returncode is None:
                    try:
                        self.monitor_process.terminate()
                    except:
                        pass
                break
            except Exception as e:
                decky.logger.error(f"监听崩溃: {e}")
                await asyncio.sleep(5)

    async def _watch_sleep_events(self):
        """纯粹的唤醒监听"""
        while True:
            try:
                process = await asyncio.create_subprocess_exec(
                    "dbus-monitor", "--system", "type='signal',interface='org.freedesktop.login1.Manager',member='PrepareForSleep'",
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE
                )
                while True:
                    line = await process.stdout.readline()
                    if not line:
                        break
                    text = line.decode('utf-8').strip()
                    if "boolean false" in text:
                        decky.logger.info("系统唤醒...")
                        # 监听无条件常驻：唤醒后必须重建，与通知开关无关
                        if self.monitor_task and not self.monitor_task.done():
                            self.monitor_task.cancel()
                            await asyncio.sleep(0.5)
                        # 唤醒必定触发延迟
                        self.monitor_task = asyncio.create_task(
                            self._monitor_tun_events(is_wakeup=True, apply_delay=True)
                        )
                        # 唤醒属于"后台启动"：后台校正一次线路与加速状态。
                        # 界面自己永远不查，所以这是它拿到最新数据的时机之一。
                        asyncio.create_task(self._sync_from_cloud())
            except asyncio.CancelledError:
                break
            except Exception as e:
                await asyncio.sleep(5)

    async def _unload(self):
        if self.monitor_task:
            self.monitor_task.cancel()
        if self.sleep_watch_task:
            self.sleep_watch_task.cancel()
