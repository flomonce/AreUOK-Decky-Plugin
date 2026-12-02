"""游戏库本地缓存（gamelist.json.gz）的读写。

从 main.py 里拆出来，单独成块：
  - 缓存文件的读写与原子替换
  - 把云端原始响应压成 games / zones / servers 三张扁平表
  - 内存缓存与过期判断

main.py 只保留业务逻辑，不直接碰文件格式。
"""
import gzip
import json
import os
import time

GAMELIST_NAME = "gamelist.json.gz"
# 游戏不常换，1 天过期；过期后台刷新，绝不阻塞界面。
GAMELIST_TTL = 24 * 3600


class Gamelist:
    """一份落了盘的游戏库缓存。

    用法：
        gl = Gamelist(settings_dir, logger)
        data = gl.memory()           # 内存表，没有就返回 None
        gl.refresh(raw_bytes)        # 用新拉到的原始字节覆盖缓存
        gl.is_stale()
    """

    def __init__(self, settings_dir, logger):
        self._dir = settings_dir
        self._logger = logger
        # {"games": [...], "zones": {...}, "servers": {...}}
        self._mem = None

    # ---------- 路径与文件 ----------

    @property
    def path(self):
        return os.path.join(self._dir, GAMELIST_NAME)

    def load_raw(self):
        """返回 (原始 gzip 字节, mtime)，没有缓存返回 (None, 0)。"""
        try:
            mtime = os.path.getmtime(self.path)
            with open(self.path, "rb") as f:
                return f.read(), mtime
        except Exception:
            return None, 0

    def save_raw(self, raw: bytes):
        """原子写盘，避免写一半断电留下坏文件。"""
        os.makedirs(self._dir, exist_ok=True)
        tmp = self.path + ".tmp"
        with open(tmp, "wb") as f:
            f.write(raw)
        os.replace(tmp, self.path)

    def is_stale(self):
        _, mtime = self.load_raw()
        return (time.time() - mtime) >= GAMELIST_TTL

    # ---------- 内存表 ----------

    def invalidate(self):
        """丢掉内存表，下次 memory() 会重新读盘。"""
        self._mem = None

    def memory(self):
        """返回内存里的三张表，没有缓存返回 None。

        注意：读不到时**不缓存**"没有"这个结果。首次调用常发生在缓存还没
        下载完的时候，若在这里把 None 固化下来，之后写盘成功也读不到。
        """
        if self._mem is not None:
            return self._mem
        raw, _ = self.load_raw()
        if not raw:
            return None
        try:
            self._mem = self.parse(json.loads(self.decompress(raw)))
            self._logger.info(f"游戏库缓存命中: {len(self._mem['games'])} 条")
        except Exception as e:
            self._logger.error(f"游戏库缓存损坏: {e}")
            return None
        return self._mem

    def refresh(self, raw: bytes):
        """用新拉到的原始字节覆盖缓存并重建内存表，返回新表（失败返回 None）。"""
        try:
            data = self.parse(json.loads(self.decompress(raw)))
        except Exception as e:
            self._logger.error(f"游戏库解析失败: {e}")
            return None
        if not data["games"]:
            return None
        self.save_raw(raw)
        self._mem = data
        return data

    # ---------- 解析 ----------

    @staticmethod
    def decompress(raw: bytes) -> bytes:
        """服务器可能无视 Accept-Encoding 直接回明文，两种都要认。"""
        if raw[:2] == b"\x1f\x8b":
            return gzip.decompress(raw)
        return raw

    @staticmethod
    def parse(obj: dict):
        """把原始响应压成三张扁平表，顺手按 game_id 去重。

        原始 2376 条里有 3 条在两个分组重复出现（HOT_GAME 和字母组），
        去重后正好 2373 条，与 zonelist 的 key 数一致。

        is_hot 取"任一分组里为真"：官方 steam_deck 分组里只有 3 条 HOT_GAME
        带这个标记，其余散落在字母组里，漏读就凑不出弹窗空态要用的列表。
        """
        games = {}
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
                if not gid:
                    continue
                hot = bool(it.get("is_hot"))
                if gid in games:
                    if hot:
                        games[gid]["is_hot"] = True
                    continue
                games[gid] = {
                    "game_id": gid,
                    "game_name": it.get("game_name") or "",
                    "aliases": it.get("search_string") or "",
                    "icon": it.get("icon_url") or "",
                    "is_hot": hot,
                }
        return {
            "games": sorted(games.values(), key=lambda g: (g["game_name"], g["game_id"])),
            "zones": obj.get("zonelist") or {},
            "servers": obj.get("serverlist") or {},
        }
