# AreUOK — UU 远程控制插件

> Steam Deck / Bazzite 上的 Decky 插件，在游戏模式侧边栏里直接管理 UU。

## 它能做什么

- **启停开关**：在掌机上直接开启或停止 UU
- **线路选择**：搜索游戏 → 选分区 → 选服务器，一屏完成，手柄全程可操作
- **状态通知**：连接状态变化时弹系统通知，并附带当前游戏与线路；通知可单独关闭
- **游戏库本地缓存**：2370+ 款游戏的分区与服务器数据一次拉取后缓存在本地，一天内不重复下载

不用再为了换个区服，切出去掏手机。

## ⚠️ 请先装好 UU 本体

AreUOK 只负责操控，**不含** UU 本身。使用前请先在掌机上装好 UU。

### 安装 UU

```bash
curl -L "https://router.uu.163.com/api/script/install?type=steam-deck-plugin" -o /tmp/uu.sh && bash /tmp/uu.sh
```

### 卸载 UU

```bash
curl -L "https://router.uu.163.com/api/script/uninstall?type=steam-deck-plugin" -o /tmp/uu-uninstall.sh && bash /tmp/uu-uninstall.sh
```

> 接口会随版本更新返回最新脚本，用这个地址即可，不用手动追版本号。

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

### 选择线路

1. 点面板最上面的线路卡片（显示当前游戏和分区）
2. 在搜索框输入游戏名、拼音（如 `anhei`）或缩写（如 `dbl4`）
3. 点搜索结果里的游戏
4. 分区和服务器会**自动选中第一项**，想换就点别的
5. 点 **保存**

> 连接中改线路会先断开、写入配置、再重新连上，**中间断几秒**属于正常现象。

### 两个开关

| 开关 | 作用 |
|---|---|
| **启停开关** | 开启 / 停止。开启后会回读本机真实状态，没连上会自动弹回关闭 |
| **状态通知** | 关掉后不再弹通知，但后台仍会跟踪状态，面板上的状态文字照样会变 |

## 🛠 从源码构建

依赖：Node.js >= 18、pnpm

```bash
pnpm install
pnpm run build
```

产物在 `dist/index.js`。

## 已知限制

- 需要先装好 UU 本体，本仓库不包含
- 改线路必然断开数秒，无法避免
- 游戏库一天更新一次，在后台静默刷新，不影响当前使用
- 游戏搜索是本地过滤（游戏库没有搜索接口）

## 📄 License

见 [LICENSE](LICENSE)
