import decky
import subprocess
import asyncio
import json
import os
import socket
import ssl
import urllib.request

UU_API = "https://mptcp-router.uu.163.com"
CONFIG_NAME = "config.json"


class Plugin:
    async def _main(self):
        decky.logger.info("====== Are U OK 后端已启动 (V16) ======")
        self.current_tun_status = False
        self.monitor_process = None
        self.monitor_task = None
        self.sleep_watch_task = None

        self.monitor_enabled = False
        self.is_booted = False  # 标记是否已经经历过首次开机启动

        # 休眠唤醒监听常驻
        self.sleep_watch_task = asyncio.create_task(self._watch_sleep_events())

    # ---------------- UU 云端加速控制 ----------------

    def _config_path(self):
        return os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, CONFIG_NAME)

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

    async def _device_payload(self, force_acced=None):
        """用云端已绑定设备的身份，而不是物理网卡 MAC。

        官方核心上报的 mac（如 ef:xx）与掌机 wlan0 的 MAC 不同，直接报物理
        MAC 会被云端判定 not_exists_device。所以先拉设备列表，取账号下那台
        steam_deck 的 deviceinfo，原样回传。
        """
        listing = await self._uu_request("/api/devices/", None, "GET")
        devices = listing.get("devices") if isinstance(listing, dict) else None
        if not isinstance(devices, list) or not devices:
            return None
        pick = None
        for d in devices:
            info = d.get("deviceinfo") or {}
            if info.get("type") == "steam_deck" and d.get("acc_status") == "acced":
                pick = info
                break
        if pick is None:
            for d in devices:
                info = d.get("deviceinfo") or {}
                if info.get("type") == "steam_deck":
                    pick = info
                    break
        if pick is None:
            pick = devices[0].get("deviceinfo") or {}
        payload = dict(pick)
        # 开始加速要报 acced=False（表示"请求从非加速态转入"）；
        # 停止加速必须保留云端那条设备原本的 acced=True，否则云端认为
        # 这台设备没在加速，回 ok 但不下发停机指令（点停止没反应就是这个原因）。
        if force_acced is not None:
            payload["acced"] = force_acced
        self.last_device = payload
        return payload

    NO_DEVICE_MSG = "账号下没有已绑定设备，请先在手机 UU App 里绑定这台掌机"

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

    async def uu_start(self):
        device = await self._device_payload(force_acced=False)
        if not device:
            return {"ok": False, "message": self.NO_DEVICE_MSG}
        result = await self._uu_request("/api/acc", {"deviceinfo": device})
        decky.logger.info(f"uu_start 云端返回: {result}")
        status = result.get("status", "")
        if status in ("acced", "ok"):
            return {"ok": True, "message": "加速已开启（" + status + "）"}
        if status == "invalid_sess":
            return {"ok": False, "message": "sess 已过期，请从手机 App 重新获取"}
        return {"ok": False, "message": result.get("message") or str(result)}

    async def uu_stop(self):
        device = await self._device_payload(force_acced=True)
        if not device:
            return {"ok": False, "message": self.NO_DEVICE_MSG}
        result = await self._uu_request("/api/stop-acc", {"deviceinfo": device, "stop_rtmp": True})
        decky.logger.info(f"uu_stop 云端返回: {result}")
        status = result.get("status", "")
        if status in ("ok", "stopped", "acced", "not_acced"):
            return {"ok": True, "message": "已停止（" + str(status) + "）"}
        if status == "invalid_sess":
            return {"ok": False, "message": "sess 已过期，请从手机 App 重新获取"}
        return {"ok": False, "message": result.get("message") or str(result)}

    async def uu_status(self):
        device = await self._device_payload()
        if not device:
            return {"ok": False, "message": self.NO_DEVICE_MSG}
        result = await self._uu_request("/api/acc", {"deviceinfo": device, "readonly": True})
        return {"ok": True, "status": result.get("status", "unknown"), "raw": result}

    async def set_monitor_enabled(self, enabled: bool):
        """受前端开关绝对控制"""
        self.monitor_enabled = enabled
        decky.logger.info(f"监控开关状态变更为: {enabled}")

        if enabled:
            if self.monitor_task is None or self.monitor_task.done():
                # 【核心判断】如果不是首次启动（即用户在面板里手动关了又开），就不需要延迟
                apply_delay = not self.is_booted
                self.is_booted = True
                self.monitor_task = asyncio.create_task(
                    self._monitor_tun_events(is_wakeup=False, apply_delay=apply_delay)
                )
        else:
            if self.monitor_task and not self.monitor_task.done():
                self.monitor_task.cancel()
                self.monitor_task = None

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

            # 延迟期间用户可能关掉了开关，再次确认
            if self.monitor_enabled:
                await decky.emit("uu_status_change", True)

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
                                await decky.emit("uu_status_change", True)
                        elif "Deleted" in text or "state DOWN" in text:
                            if self.current_tun_status:
                                self.current_tun_status = False
                                # 零延迟立即弹窗
                                await decky.emit("uu_status_change", False)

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
                        if self.monitor_enabled:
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
