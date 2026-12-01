# AreUOK — UU 加速器远程控制插件

> Steam Deck / Bazzite 上的 Decky 插件。除登录外的全部操作都可以在游戏模式侧边栏里完成，不用掏手机。

## 它能做什么

- **加速开关**：直接在掌机上开启 / 停止 UU 加速
- **线路选择**：搜索游戏 → 选分区 → 选服务器，一屏搞定，手柄可操作
- **后台状态通知**：加速意外断开时弹系统通知，带当前线路；通知可单独关闭
- **游戏库缓存**：2373 款游戏的分区与服务器数据一次拉取后本地缓存，1 天内不再重复下载

登录（获取 sess）仍然需要手机 App，这是唯一的手机环节。

## ⚠️ 必读：本插件不含加速器核心

AreUOK 只是一个**控制面板**，负责和 UU 云端通信、配置线路、显示状态。
它**不包含** UU 加速器本体（`uuplugin` 引擎、`uuplugin_monitor.sh` 守护脚本、TUN 隧道逻辑）。

**你必须先自行安装官方 UU 加速器核心**，否则插件只能完成"配置线路"，无法真正建立加速隧道。

### 安装核心

官方安装脚本（在你 Steam Deck 的 Konsole 里执行）：

```bash
curl -L "https://router.uu.163.com/api/script/install?type=steam-deck-plugin" -o /tmp/uu.sh && bash /tmp/uu.sh
```

或者直接用解析后的直链：

```bash
curl -L "https://uurouter.gdl.netease.com/uuplugin-script/steam-deck/v6/20260703/sd.sh" -o /tmp/uu.sh && bash /tmp/uu.sh
```

### 卸载核心

```bash
curl -L "https://router.uu.163.com/api/script/uninstall?type=steam-deck-plugin" -o /tmp/uu-uninstall.sh && bash /tmp/uu-uninstall.sh
```

> 这两个接口会随版本更新返回不同的脚本地址，用 `api/script/...` 这个接口最省心，不用手动追版本号。

### 核心装完去哪了

| 东西 | 位置 |
|---|---|
| 插件目录 | `~/homebrew/plugins/uuplugin`（官方 Decky 插件） |
| 引擎 | `/tmp/uu/uuplugin` |
| 守护脚本 | `~/uu/uuplugin_monitor.sh` |
| 设备身份 | `~/uu/.uuplugin_uuid` |

AreUOK 不依赖官方 Decky 插件界面，但**依赖它安装到磁盘上的引擎和守护脚本**。

## 📦 安装 AreUOK

### 方法一：Decky 开发者模式（推荐）

1. 到 [Releases](https://github.com/flomonce/AreUOK-Decky-Plugin/releases) 下载最新的 `AreUOK.zip`
2. 传到 Steam Deck
3. 侧边栏 → 设置 → 开发者 → **从 ZIP 文件安装插件**
4. 选择 ZIP，重启 Decky

### 方法二：手动

```bash
unzip AreUOK.zip -d ~/homebrew/plugins/
sudo systemctl restart plugin_loader
```

## 💡 使用

### 首次设置：填 sess

1. 手机上打开 UU 加速器 App 并登录
2. 用抓包工具（或浏览器 DevTools）拿到 `sess` Cookie 的值，形如 `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`
3. 掌机侧边栏打开 **ARE U OK** → 点最上面的线路卡片 → 在配置页找到 `sess` 行 → 点 **编辑** → 粘贴

sess 是账号级会话，**约 15 天有效期**，每次请求都会自动续期。过期后插件会提示，重新填一次即可。

### 选择线路

1. 点面板最上面的线路卡片（显示当前游戏和分区）
2. 在搜索框输入游戏名、拼音（如 `anhei`）或缩写（如 `dbl4`）
3. 点搜索结果里的游戏
4. 分区和服务器会**自动选中第一项**，想换就点别的
5. 点 **保存**

> 加速开启时改线路会先把加速停掉、写入配置、再重新开启，**中间会断流几秒**，这是云端重连的必然结果。

### 两个开关

| 开关 | 作用 |
|---|---|
| **加速开关** | 开启 / 停止加速。开启后会回读真实网卡状态，隧道没建起来会自动弹回关闭 |
| **状态通知** | 关掉后不再弹启停通知，但**后台仍会跟踪状态**，断线时面板上的状态文字照样会变 |

## 🛠 从源码构建

依赖：Node.js >= 18、pnpm

```bash
pnpm install
pnpm run build
```

产物在 `dist/index.js`。

## 已知限制

- **必须先装官方 UU 加速器核心**，本仓库不包含
- 改线路必然断流数秒，无法避免
- 游戏库 1 天过期，过期后在后台静默刷新，不影响当前使用
- 线路配置页的游戏搜索是本地过滤（游戏库无搜索接口）

## 技术说明

- 游戏列表、分区、服务器数据全部来自 `GET /api/gamelist?platform=steam_deck` 这一个接口，响应同时包含 `gamelist` / `zonelist` / `serverlist`
- 游戏库以 gzip 原始字节落盘（约 531KB），解压后 3.69MB，进程内缓存解析结果
- 线路写入是**全表覆盖**，因此采用"读-改-写"，只修改本机那一条，不动账号下其它设备
- 隧道状态用 `ip monitor link` 监听内核事件触发通知；开关本身的状态由本地 `ip link show` 回读，只在操作后和打开面板时查，不做常驻轮询

## License

见 [LICENSE](LICENSE)
