import decky
import subprocess
import asyncio
import gzip
import json
import os
import socket
import ssl
import time
import urllib.request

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

        # 游戏库内存缓存：{"games": [...], "zones": {...}, "servers": {...}}
        self._gamelist = None
        self._gamelist_lock = asyncio.Lock()
        self._gamelist_refreshing = False

        # 休眠唤醒监听常驻
        self.sleep_watch_task = asyncio.create_task(self._watch_sleep_events())

        # 隧道状态监听常驻：它是"断线自动把开关打回关"的唯一来源。
        # 后端自己拉起，不依赖前端先跑一轮。
        self.monitor_task = asyncio.create_task(
            self._monitor_tun_events(is_wakeup=False, apply_delay=True)
        )

    # ---------------- UU 云端加速控制 ----------------

    def _config_path(self):
        return os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, CONFIG_NAME)

    # ---------------- 游戏库（gamelist）----------------

    def _gamelist_path(self):
        return os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, GAMELIST_NAME)

    def _write_gamelist_file(self, raw: bytes):
        os.makedirs(decky.DECKY_PLUGIN_SETTINGS_DIR, exist_ok=True)
        tmp = self._gamelist_path() + ".tmp"
        with open(tmp, "wb") as f:
            f.write(raw)
        os.replace(tmp, self._gamelist_path())

    def _load_gamelist_file(self):
        """返回 (原始 gzip 字节, mtime)，没有缓存返回 (None, 0)。"""
        path = self._gamelist_path()
        try:
            mtime = os.path.getmtime(path)
            with open(path, "rb") as f:
                return f.read(), mtime
        except Exception:
            return None, 0

    @staticmethod
    def _parse_gamelist(obj: dict):
        """把原始响应压成三张扁平表，顺手按 game_id 去重。

        原始 2376 条里有 3 条在两个分组重复出现（HOT_GAME 和字母组），
        去重后正好 2373 条，与 zonelist 的 key 数一致。
        """
        games = {}
        # 结构是 gamelist.steam_deck.{'#','A'...,'HOT_GAME'} -> [游戏对象]
        gl = obj.get("gamelist") or {}
        groups = gl.get("steam_deck")
        if not isinstance(groups, dict):
            # 兼容其它平台名：取第一个看起来是"分组字典"的值
            groups = {}
            for v in gl.values():
                if isinstance(v, dict):
                    groups = v
                    break
        for arr in groups.values():
            if not isinstance(arr, list):
                continue
            for it in arr:
                if not isinstance(it, dict):
                    continue
                gid = it.get("game_id")
                if not gid or gid in games:
                    continue
                games[gid] = {
                    "game_id": gid,
                    "game_name": it.get("game_name") or "",
                    "aliases": it.get("search_string") or "",
                    "icon": it.get("icon_url") or "",
                }
        return {
            "games": sorted(games.values(), key=lambda g: (g["game_name"], g["game_id"])),
            "zones": obj.get("zonelist") or {},
            "servers": obj.get("serverlist") or {},
        }

    def _ensure_gamelist_memory(self):
        if self._gamelist is not None:
            return self._gamelist
        raw, _ = self._load_gamelist_file()
        if not raw:
            return None
        try:
            self._gamelist = self._parse_gamelist(
                json.loads(self._decompress(raw))
            )
            decky.logger.info(f"游戏库缓存命中: {len(self._gamelist['games'])} 条")
        except Exception as e:
            decky.logger.error(f"游戏库缓存损坏: {e}")
            return None
        return self._gamelist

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
            # 上面请求的是 gzip 编码；万一服务器回明文，这里补一层压缩
            if not raw.startswith(b"\x1f\x8b"):
                raw = gzip.compress(raw, 6)
            return raw
        except Exception as e:
            decky.logger.error(f"拉取游戏库失败: {e}")
            return None

    @staticmethod
    def _decompress(raw: bytes) -> bytes:
        """服务器可能无视 Accept-Encoding 直接回明文，两种都要认。"""
        if raw[:2] == b"\x1f\x8b":
            return gzip.decompress(raw)
        return raw

    async def _refresh_gamelist(self, force=False):
        """拉取并落盘。已有缓存且未过期时不做任何事。"""
        async with self._gamelist_lock:
            if self._gamelist_refreshing:
                return False
            raw, mtime = self._load_gamelist_file()
            if not force and raw and (time.time() - mtime) < GAMELIST_TTL:
                return True
            self._gamelist_refreshing = True
            try:
                fresh = await asyncio.to_thread(self._download_gamelist)
                if not fresh:
                    return False
                data = self._parse_gamelist(json.loads(self._decompress(fresh)))
                if not data["games"]:
                    return False
                await asyncio.to_thread(self._write_gamelist_file, fresh)
                self._gamelist = data
                decky.logger.info(f"游戏库已刷新: {len(data['games'])} 条")
                return True
            except Exception as e:
                decky.logger.error(f"游戏库刷新异常: {e}")
                return False
            finally:
                self._gamelist_refreshing = False

    def _gamelist_is_stale(self):
        _, mtime = self._load_gamelist_file()
        return (time.time() - mtime) >= GAMELIST_TTL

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

    async def _uu_request(self, path: str, payload: dict = None, method: str = "POST"):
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
                with urllib.request.urlopen(req, timeout=15, context=ctx) as resp:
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

    async def uu_start(self, remember: bool = True):
        device, err = await self._device_payload(force_acced=False)
        if err is not None:
            return {"ok": False, "message": self._err_msg(err), "err": err}
        result = await self._uu_request("/api/acc", {"deviceinfo": device})
        decky.logger.info(f"uu_start 云端返回: {result}")
        status = result.get("status", "")
        if status in ("acced", "ok"):
            # 记下这次实际加速的游戏，供面板与离线显示。
            # 写线路失败后的回滚调用传 remember=False，避免把没写成功的线路记成"上次加速"。
            if remember:
                try:
                    _, rec, _, _ = await self._get_device_setting()
                    if rec and rec.get("game_id"):
                        cfg = self._read_config()
                        cfg["last_game"] = {
                            "game_id": rec.get("game_id", ""),
                            "game_name": rec.get("game_name", ""),
                            "zone_name": rec.get("zone_name", ""),
                            "server_name": rec.get("server_name", ""),
                        }
                        self._write_config(cfg)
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

        返回 {"ok", "zones":[{zone_id, zone_name}],
               "servers":{zone_id:[{server_id, server_name}]},
               "current":{game_id, game_name, zone_id, zone_name,
                          server_id, server_name, acc_mode, acc_status}}
        """
        data = self._ensure_gamelist_memory()
        if data is None:
            await self._refresh_gamelist(force=True)
            data = self._ensure_gamelist_memory()
        if data is None:
            return {"ok": False, "zones": [], "servers": {}, "current": {},
                    "message": "游戏库不可用"}

        key, rec, _, _ = await self._get_device_setting()
        if game_id:
            gid = game_id
        else:
            gid = (rec or {}).get("game_id", "")

        zones = list(data["zones"].get(gid) or [])
        servers = {}
        for z in zones:
            servers[z["zone_id"]] = list(data["servers"].get(z["zone_id"]) or [])

        names = {g["game_id"]: g["game_name"] for g in data["games"]}
        current = {
            "game_id": gid,
            "game_name": (rec or {}).get("game_name") or names.get(gid, ""),
            "zone_id": (rec or {}).get("zone_id", ""),
            "zone_name": (rec or {}).get("zone_name", ""),
            "server_id": (rec or {}).get("server_id", ""),
            "server_name": (rec or {}).get("server_name", ""),
            "acc_mode": (rec or {}).get("acc_mode", "game"),
            "acc_status": "",
        }
        device, _err = await self._device_payload()
        if device is not None:
            st = await self._uu_request("/api/acc", {"deviceinfo": device, "readonly": True})
            current["acc_status"] = (st or {}).get("status", "")
        return {"ok": True, "game_id": gid, "zones": zones,
                "servers": servers, "current": current}

    async def get_current_route(self):
        """面板顶部用：当前游戏名、分区、服务器，不拉游戏库。

        云端拿不到时退回本地 last_game，保证离线/sess 过期时也有东西显示。
        """
        key, rec, _, _ = await self._get_device_setting()
        last = self._read_config().get("last_game") or {}
        if not key or rec is None:
            if last.get("game_id"):
                return {"ok": True, "current": dict(last, offline=True)}
            return {"ok": False, "current": {}}
        current = {
            "game_id": rec.get("game_id", ""),
            "game_name": rec.get("game_name", ""),
            "zone_id": rec.get("zone_id", ""),
            "zone_name": rec.get("zone_name", ""),
            "server_id": rec.get("server_id", ""),
            "server_name": rec.get("server_name", ""),
            "acc_mode": rec.get("acc_mode", "game"),
        }
        if not current["game_name"] and last.get("game_id") == current["game_id"]:
            current["game_name"] = last.get("game_name", "")
        return {"ok": True, "current": current}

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

        # 先看现在是不是在加速，改路线会重连断流
        was_acced = False
        if device is not None:
            st = await self._uu_request("/api/acc", {"deviceinfo": device, "readonly": True})
            was_acced = (st or {}).get("status") in ("acced", "starting")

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

        # 记住上次加速过的游戏，面板在云端回包前也能先显示名字
        cfg = self._read_config()
        cfg["last_game"] = {"game_id": game_id, "game_name": game_name,
                            "zone_name": zone_name, "server_name": server_name}
        self._write_config(cfg)

        restarted = False
        if stopped:
            rs = await self.uu_start()
            restarted = bool(rs.get("ok"))

        line = " · ".join([x for x in (zone_name, server_name) if x])
        return {"ok": True, "message": f"已切换线路：{line}", "stopped": stopped,
                "restarted": restarted}

    async def refresh_games(self):
        """强制重拉游戏库（下拉里的“刷新”用）。"""
        ok = await self._refresh_gamelist(force=True)
        data = self._ensure_gamelist_memory()
        return {"ok": bool(ok and data), "count": len(data["games"]) if data else 0}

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
        """从云端把当前线路同步进 last_game。失败静默，绝不影响主流程。"""
        try:
            _, rec, _, _ = await self._get_device_setting()
            if not rec or not rec.get("game_id"):
                return
            cfg = self._read_config()
            cfg["last_game"] = {
                "game_id": rec.get("game_id", ""),
                "game_name": rec.get("game_name", ""),
                "zone_name": rec.get("zone_name", ""),
                "server_name": rec.get("server_name", ""),
            }
            self._write_config(cfg)
        except Exception as e:
            decky.logger.error(f"同步当前线路失败: {e}")

    async def _emit_status(self, connected: bool):
        """把状态变化推给前端。

        状态事件永远发（前端要靠它把开关打回真实状态），第二个参数 notify
        只决定"要不要弹 toast"。这样通知开关纯粹就是通知，不承担状态同步。
        """
        # 连上的瞬间顺手矫正一次本地线路快照（比如刚在手机 App 上换过线路），
        # 让这条通知显示的是真实线路。只在没有缓存时才等它，避免拖慢通知。
        if connected and not (self._read_config().get("last_game") or {}).get("game_id"):
            await self._refresh_last_game()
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
            except asyncio.CancelledError:
                break
            except Exception as e:
                await asyncio.sleep(5)

    async def _unload(self):
        if self.monitor_task:
            self.monitor_task.cancel()
        if self.sleep_watch_task:
            self.sleep_watch_task.cancel()
