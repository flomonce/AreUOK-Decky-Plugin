# 变更记录（v2.0.0 → v2.2.3）

> 基线：`ff3f725`（v2.0.0）→ 当前 `v2.2.3`
> 用途：后续升级时对照，避免重复踩坑、避免误删关键逻辑。

---

## 一、总览

| 版本 | 主要内容 |
|---|---|
| 2.0.1 | 第 1–5 步修复：空态兜底、三源合并、三态文案、实况预选、加载态去 800ms |
| 2.1.0 | 界面改为**纯本地读取**，只有启动/唤醒时后台校正云端 |
| 2.2.0 | 线路失配时**重拉列表再匹配**，仍失配且加速中则**断开并改选新线路** |
| 2.2.2 | 界面标签 `sess` → `手机端sess`；打包脱敏；版本号 |
| 2.2.3 | 修 sess 保存/通知开关（问题 1–3）；手机端加速时自动校正线路 |

---

## 二、文件清单

| 文件 | 状态 | 说明 |
|---|---|---|
| `main.py` | 大改 | 后端主体 |
| `gamelist.py` | **新增** | 从 `main.py` 拆出：游戏库读写/解析/内存缓存 |
| `src/index.tsx` | 大改 | 前端 |
| `dist/index.js(.map)` | 重新构建 | **必须与 src 同步** |
| `plugin.json` | 版本 | 2.0.0 → 2.2.2 |
| `package.json` | 版本 | 2.0.0 → 2.2.2（无依赖变更） |
| `.gitignore` | 追加 | 忽略运行时数据 |

---

## 三、`main.py` 改动明细

### 3.1 新增函数

| 函数 | 作用 |
|---|---|
| `_last_game_from(rec)` | 把云端记录压成 `last_game`，**含 zone_id / server_id** |
| `_save_last_game(rec)` | 写线路快照（三处写入点统一走它） |
| `_set_acc_status(status)` | 缓存加速状态并落盘 |
| `_sync_from_cloud()` | 后台校正：拉一次云端，同步线路与加速状态 |
| `_pick_selectable(last, zones, servers)` | **核心**：挑出一条一定可保存的线路 |
| `_lookup_server_by_name(name, game_id)` | 老配置兼容：按名字反查 id（**限定同一游戏**） |
| `_needs_fresh_gamelist(target, zones)` | 判断是否需要重拉游戏库 |
| `_lookup_server(server_id)` | server_id → (zone_id, zone_name, server_name) |

### 3.2 `_pick_selectable` 优先级（**升级时务必保持**）

```
1. last_game 的 zone + server 都还在            → "saved"        （原样沿用）
2. zone 在、server 没了                        → "zone_fallback"（同分区第一条）
3. 其余（没记录 / 分区被删）                   → "first"        （第一分区第一条）
4. zones 为空                                  → ("","","")     （该游戏无线路）
```

**关键约束：返回的 zone/server 必须真实存在于 `zones`/`servers` 中。**
否则弹窗会选中一个不存在的 id，点保存才报错。

### 3.3 线路失配处理流程（`get_routes` / `get_current_route` 共用）

```
读本地 last_game
  ├─ 记录完好 → 直接用，不联网
  └─ 对不上
       ├─ 分区被删 / 该游戏本地无数据 → 强制重拉一次游戏库（只一次）
       │     ├─ 新库里对上 → 用回原线路
       │     └─ 仍对不上 ─┬─ 正在加速 → uu_stop() 断开 + 选新线路，返回 disconnected
       │                  └─ 未加速   → 直接选新线路
       └─ 仅 server 没了（zone 还在） → 不重拉，同分区内退一条
```

**重要边界**：**没有旧记录**（首次使用、换到没选过的游戏）**不算对不上**，
绝不能因此断开正在进行的加速。

### 3.4 改为纯本地读取的接口

| 接口 | 改动 |
|---|---|
| `get_routes` | 去掉 `_get_device_setting` ×1、重复的 `_device_payload` ×1、`/api/acc` ×1 |
| `get_current_route` | 去掉 `_get_device_setting` + `/api/acc-detail` |
| `set_route` | 「是否在加速」改用 `self._acc_status`，不再请求 `/api/acc` |
| `_emit_status` | 不再触发 `_refresh_last_game`，只更新本地 `acc_status` |
| `_refresh_last_game` | **已废弃**，保留空实现防漏改 |

### 3.5 仍然会联网的地方（**符合预期，勿删**）

- `uu_start` / `uu_stop` / `set_route`：写操作，必须联网
- `_sync_from_cloud`：插件启动、系统唤醒各一次
- `_refresh_gamelist`：本地无缓存、或线路失配时触发
- `get_games`：缓存过期时**后台**刷新，不阻塞

### 3.6 其它修复

| 问题 | 修复 |
|---|---|
| `_ensure_gamelist_memory` 把「无缓存」固化 | 不再缓存 None 结果 |
| `_lookup_server` 只认 zone_id 作 key | 兼容「按 game_id 分组」的真实结构 |
| `_parse_gamelist` 丢掉 `is_hot` | 补字段，支持「常用游戏」 |
| 同目录 `import gamelist` 失败 | 顶部显式把插件目录加入 `sys.path` |

---

## 四、`gamelist.py`（新增）

职责：**只管缓存文件，不管业务**。

```python
gl = Gamelist(settings_dir, logger)
gl.memory()        # 内存表，无缓存返回 None
gl.refresh(raw)    # 用新字节覆盖并重建，坏数据不覆盖旧缓存
gl.is_stale()      # 超 24h
gl.invalidate()    # 丢内存表
Gamelist.parse(obj)  # 原始响应 → games/zones/servers
```

**关键点**

- `memory()` 读不到时**不缓存 None**（否则首次调用后永久读不到）
- `refresh()` 解析失败返回 None，**不破坏已有缓存**
- 磁盘写入用临时文件 + `os.replace`，原子替换

---

## 五、`src/index.tsx` 改动明细

| 位置 | 改动 |
|---|---|
| 线路入口文字 | `sess` → **`手机端sess`** |
| 游戏选择区 | 三段式：搜索词 → 结果/无匹配；无词 → **常用游戏**；加载中 → 骨架 |
| 分区加载 | `busyZone && zones.length===0` 时显示骨架 + 「线路读取中」，保存按钮旁标「分区加载中」 |
| 面板第二行 | 已保存线路 → `自动匹配` → `点击选择游戏与线路` |
| 弹窗预选 | 采用后端返回的 `current`（含回退结果），不再前端自推 |
| 失配提示 | 后端返回 `reason` 时在弹窗顶部黄字提示 |
| 保存关窗 | 用 `set_route` 返回的 `current` 直接 `setCurrent`，**去掉 800ms** |
| 启停后 | **去掉 1500ms**，立即 `fetchCurrent()` |

### 5.1 禁止改动（问题清单要求）

- `uiToggleState` / `realTextState` 初值、挂载自查「动一下」
- `busyRef` 互斥、`verifyTun` 12 秒窗口
- `uu_status_change` 两处监听职责划分

---

## 六、数据结构

### `config.json`（设置目录，**不提交**）

```json
{
  "notify_enabled": true,
  "sess": "<手机端 sess>",
  "acc_status": "acced | noacc",
  "last_game": {
    "game_id": "...",
    "game_name": "暗黑破坏神 IV",
    "zone_id": "...",        // v2.1.0 起必存
    "zone_name": "亚洲",
    "server_id": "...",      // v2.1.0 起必存
    "server_name": "韩国"
  }
}
```

升级提示：老配置若缺 `zone_id`/`server_id`，启动校正或首次读取时会自动补齐。

### `get_routes` 返回

```json
{
  "ok": true,
  "zones": [{ "zone_id": "...", "zone_name": "..." }],
  "servers": { "<zone_id>": [{ "server_id": "...", "server_name": "..." }] },
  "current": {
    "game_id": "...", "zone_id": "...", "zone_name": "...",
    "server_id": "...", "server_name": "...",
    "acc_status": "acced",
    "picked": "saved | zone_fallback | first",
    "disconnected": true,     // 仅失配断开时
    "reason": "..."           // 面向用户的说明
  }
}
```

---

## 七、`.gitignore` 追加内容

```gitignore
# 运行时数据：首次装机由插件自动下载/生成，不进版本库
gamelist.json.gz
gamelist.json.gz.tmp
config.json
settings/

# 本机个人说明（含 sess / 本机 IP），只存在于掌机
INSTALL-个人.md
```

**游戏库缓存由插件首次运行时自动下载，无需预置。**

---

## 八、构建与发布

```bash
pnpm install          # 若 node_modules 不存在
pnpm build            # 产出 dist/index.js（必须与 src 同步后提交）
```

发布包**只含运行所需文件**：

```
main.py
gamelist.py
dist/index.js
dist/index.js.map
src/index.tsx
plugin.json
package.json
README.md
LICENSE
```

**排除**：`INSTALL-个人.md`、`node_modules/`、`rollup.config.js`、`tsconfig.json`、`__pycache__/`

### 产物校验清单

```bash
grep -c 'require(' dist/index.js          # 必须为 0
grep -c '^import' dist/index.js           # 必须为 0
grep -rl 'sess值\|真实MAC\|本机IP' dist    # 必须为空
grep -o '"version": "[^"]*"' plugin.json
```

---

## 九、已知遗留

| 项 | 说明 |
|---|---|
| `_unload` 未等待子进程 | `ip monitor` / `dbus-monitor` 取消后没等退出，重启时会触发 systemd 超时（功能不受影响） |
| 面板不显示云端实时节点 | 属于「界面主动查云端」，按设计已移除 |
| 手机端改线路不会实时同步 | 要等下次插件启动或系统唤醒的 `_sync_from_cloud` |

---

## 十、测试覆盖（本地脚本，未入库）

| 套件 | 项数 | 内容 |
|---|---|---|
| 前端 | 23 | 面板/弹窗渲染、三态、空态、慢网占位、保存回填、失配高亮 |
| 后端·本地读取 | 21 | 把 `_uu_request` 替换为「一调用就抛错」，断言零网络 |
| 后端·失配重拉 | 20 | 完好/分区删/服务器删/重拉成功/重拉失败/无记录/面板一致性 |

**回归重点**：任何改动都要保证
「`get_routes` 与 `get_current_route` 对同一配置返回完全相同的 zone/server」。

---

# 十一、v2.2.3 改动（在 v2.2.2 基础上）

## 1. 修复「sess 保存按钮异常」（问题清单问题 1）

- 引入独立的 `sessDraft` 草稿态：编辑只改草稿，**提交才落库**
- 删除输入框的 `onBlur` 自动保存（它会抢在保存按钮 click 之前关掉编辑态，
  导致粘贴后按钮看起来"消失"、并重复提交两次）
- `saveSess` 改为先调接口、成功后才更新 `sess`；失败时保持旧值并显示红字
- 保存结果用**行内提示**（`sessMsg`: ok/err，1.5 秒后消失），不弹 toast

## 2. 修复「通知开关关闭仍弹 sess 已保存」（问题 2）

- 删除 `toastOnce("sess 已保存")`
- 语义明确：用户手动点保存属于直接反馈，不受「状态通知」开关管辖

## 3. 修复「通知开关被 localStorage 覆盖」（问题 3）

- 前端**移除**所有 `areuok_monitor_enabled` 的读写（`grep` 应为 0 条）
- 后端新增 `get_monitor_enabled()`，以 `config.json` 的 `notify_enabled` 为唯一真相
- 删除 `definePlugin` 里强制 `set_monitor_enabled(localStorage值)` 的代码
  （这是整条覆盖链的源头）
- 全新安装仍默认开启通知（缺省 `True`）

## 4. 手机端加速时自动校正线路

**现象**：在手机 App 上选魔兽加速，插件面板仍显示暗黑；连接通知也报暗黑。

**根因**：`ip monitor link` 检测到 tun163 出现时，`_emit_status` 只更新了本地
`acc_status` 并未查询云端，而通知里的线路文本读的是本地 `last_game`（仍是旧游戏）。
更早的版本用 `create_task` 异步查询，**通知在查询完成前就已发出**，所以永远是旧值。

**修复**：

```python
async def _emit_status(self, connected: bool):
    self._set_acc_status("acced" if connected else "noacc")
    if connected:
        try:
            await asyncio.wait_for(self._sync_from_cloud(), 5)   # 先查，最多 5 秒
        except asyncio.TimeoutError:
            decky.logger.warning("连接通知前查询线路超时，使用现有记录")
    await decky.emit("uu_status_change", connected, self._route_text(), ...)
```

- **先查后发**：查到真实线路并写入 `config.json` 后才发通知
- **最多等 5 秒**，超时用现有记录发，不无限期挂着
- 隧道**消失**时不联网（停止时的记录早已写好）

前端配套：`localListener` 收到事件后增加 `fetchCurrent()`，让面板的
「选择游戏线路」入口立刻刷新成新游戏。`get_current_route` 是纯本地读取，不产生网络请求。

## 5. 联网策略（最终形态）

| 场景 | 是否联网 |
|---|---|
| 隧道出现（含手机 App 启动加速） | ✓ 先查一次，最多 5 秒 |
| 插件启动 / 系统唤醒 | ✓ 校正一次 |
| 隧道消失 / 停止加速 | ✗ |
| 面板打开 / 弹窗打开 | ✗ 纯本地 |

## 6. 版本与构建

- 版本号保持 `2.2.3`（未递增）
- 构建：`pnpm build`，产物必须满足 `grep -c 'require(' dist/index.js` = 0
- 仓库构建与掌机产物 md5 一致，确认二者为同一份代码
