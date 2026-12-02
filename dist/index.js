const manifest = {"name":"AreUOK"};
const API_VERSION = 2;
const internalAPIConnection = window.__DECKY_SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED_deckyLoaderAPIInit;
if (!internalAPIConnection) {
    throw new Error('[@decky/api]: Failed to connect to the loader as as the loader API was not initialized. This is likely a bug in Decky Loader.');
}
let api;
try {
    api = internalAPIConnection.connect(API_VERSION, manifest.name);
}
catch {
    api = internalAPIConnection.connect(1, manifest.name);
    console.warn(`[@decky/api] Requested API version ${API_VERSION} but the running loader only supports version 1. Some features may not work.`);
}
if (api._version != API_VERSION) {
    console.warn(`[@decky/api] Requested API version ${API_VERSION} but the running loader only supports version ${api._version}. Some features may not work.`);
}
const callable = api.callable;
const addEventListener = api.addEventListener;
const removeEventListener = api.removeEventListener;
const toaster = api.toaster;

var DefaultContext = {
  color: undefined,
  size: undefined,
  className: undefined,
  style: undefined,
  attr: undefined
};
var IconContext = SP_REACT.createContext && /*#__PURE__*/SP_REACT.createContext(DefaultContext);

var _excluded = ["attr", "size", "title"];
function _objectWithoutProperties(source, excluded) { if (source == null) return {}; var target = _objectWithoutPropertiesLoose(source, excluded); var key, i; if (Object.getOwnPropertySymbols) { var sourceSymbolKeys = Object.getOwnPropertySymbols(source); for (i = 0; i < sourceSymbolKeys.length; i++) { key = sourceSymbolKeys[i]; if (excluded.indexOf(key) >= 0) continue; if (!Object.prototype.propertyIsEnumerable.call(source, key)) continue; target[key] = source[key]; } } return target; }
function _objectWithoutPropertiesLoose(source, excluded) { if (source == null) return {}; var target = {}; for (var key in source) { if (Object.prototype.hasOwnProperty.call(source, key)) { if (excluded.indexOf(key) >= 0) continue; target[key] = source[key]; } } return target; }
function _extends() { _extends = Object.assign ? Object.assign.bind() : function (target) { for (var i = 1; i < arguments.length; i++) { var source = arguments[i]; for (var key in source) { if (Object.prototype.hasOwnProperty.call(source, key)) { target[key] = source[key]; } } } return target; }; return _extends.apply(this, arguments); }
function ownKeys(e, r) { var t = Object.keys(e); if (Object.getOwnPropertySymbols) { var o = Object.getOwnPropertySymbols(e); r && (o = o.filter(function (r) { return Object.getOwnPropertyDescriptor(e, r).enumerable; })), t.push.apply(t, o); } return t; }
function _objectSpread(e) { for (var r = 1; r < arguments.length; r++) { var t = null != arguments[r] ? arguments[r] : {}; r % 2 ? ownKeys(Object(t), true).forEach(function (r) { _defineProperty(e, r, t[r]); }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : ownKeys(Object(t)).forEach(function (r) { Object.defineProperty(e, r, Object.getOwnPropertyDescriptor(t, r)); }); } return e; }
function _defineProperty(obj, key, value) { key = _toPropertyKey(key); if (key in obj) { Object.defineProperty(obj, key, { value: value, enumerable: true, configurable: true, writable: true }); } else { obj[key] = value; } return obj; }
function _toPropertyKey(t) { var i = _toPrimitive(t, "string"); return "symbol" == typeof i ? i : i + ""; }
function _toPrimitive(t, r) { if ("object" != typeof t || !t) return t; var e = t[Symbol.toPrimitive]; if (void 0 !== e) { var i = e.call(t, r); if ("object" != typeof i) return i; throw new TypeError("@@toPrimitive must return a primitive value."); } return ("string" === r ? String : Number)(t); }
function Tree2Element(tree) {
  return tree && tree.map((node, i) => /*#__PURE__*/SP_REACT.createElement(node.tag, _objectSpread({
    key: i
  }, node.attr), Tree2Element(node.child)));
}
function GenIcon(data) {
  return props => /*#__PURE__*/SP_REACT.createElement(IconBase, _extends({
    attr: _objectSpread({}, data.attr)
  }, props), Tree2Element(data.child));
}
function IconBase(props) {
  var elem = conf => {
    var {
        attr,
        size,
        title
      } = props,
      svgProps = _objectWithoutProperties(props, _excluded);
    var computedSize = size || conf.size || "1em";
    var className;
    if (conf.className) className = conf.className;
    if (props.className) className = (className ? className + " " : "") + props.className;
    return /*#__PURE__*/SP_REACT.createElement("svg", _extends({
      stroke: "currentColor",
      fill: "currentColor",
      strokeWidth: "0"
    }, conf.attr, attr, svgProps, {
      className: className,
      style: _objectSpread(_objectSpread({
        color: props.color || conf.color
      }, conf.style), props.style),
      height: computedSize,
      width: computedSize,
      xmlns: "http://www.w3.org/2000/svg"
    }), title && /*#__PURE__*/SP_REACT.createElement("title", null, title), props.children);
  };
  return IconContext !== undefined ? /*#__PURE__*/SP_REACT.createElement(IconContext.Consumer, null, conf => elem(conf)) : elem(DefaultContext);
}

// THIS FILE IS AUTO GENERATED
function FaBolt (props) {
  return GenIcon({"attr":{"viewBox":"0 0 320 512"},"child":[{"tag":"path","attr":{"d":"M296 160H180.6l42.6-129.8C227.2 15 215.7 0 200 0H56C44 0 33.8 8.9 32.2 20.8l-32 240C-1.7 275.2 9.5 288 24 288h118.7L96.6 482.5c-3.6 15.2 8 29.5 23.3 29.5 8.4 0 16.4-4.4 20.8-12l176-304c9.3-15.9-2.2-36-20.7-36z"},"child":[]}]})(props);
}

// @ts-nocheck


const lineOf = (c) => [c.zone_name, c.server_name].filter(Boolean).join(" · ");
// 通知节流：同一条消息在窗口期内只弹一次，互不相同的消息各自计时。
// 断网时狂按开关会一路走到失败分支，没有节流就会把屏幕刷满。
const TOAST_INTERVAL = 3000;
const lastToastAt = {};
const toastOnce = (body, icon) => {
    const key = body || "";
    const now = Date.now();
    if (lastToastAt[key] && now - lastToastAt[key] < TOAST_INTERVAL) {
        return false;
    }
    lastToastAt[key] = now;
    toaster.toast({ title: "Are U OK", body, ...({}) });
    return true;
};
// 搜索：游戏名、别名串（含拼音 anhei / 缩写 dbl4）、game_id 前缀
const matchGames = (games, q, limit = 20) => {
    const kw = q.trim().toLowerCase();
    if (!kw)
        return [];
    const exact = [];
    const loose = [];
    for (const g of games) {
        const name = (g.game_name || "").toLowerCase();
        if (name === kw) {
            exact.push(g);
            continue;
        }
        if (name.startsWith(kw)) {
            exact.push(g);
            continue;
        }
        if (name.includes(kw) || (g.aliases || "").toLowerCase().includes(kw)) {
            loose.push(g);
            continue;
        }
        if ((g.game_id || "").startsWith(kw))
            loose.push(g);
    }
    return exact.concat(loose).slice(0, limit);
};
// ---------------- 线路配置弹窗 ----------------
const RouteModal = ({ closeModal }) => {
    const [games, setGames] = SP_REACT.useState([]);
    const [loading, setLoading] = SP_REACT.useState(true);
    const [err, setErr] = SP_REACT.useState("");
    const [q, setQ] = SP_REACT.useState("");
    const [game, setGame] = SP_REACT.useState(null);
    const [zones, setZones] = SP_REACT.useState([]);
    const [servers, setServers] = SP_REACT.useState({});
    const [zoneId, setZoneId] = SP_REACT.useState("");
    const [serverId, setServerId] = SP_REACT.useState("");
    const [saving, setSaving] = SP_REACT.useState(false);
    const [sess, setSess] = SP_REACT.useState("");
    const [sessEditing, setSessEditing] = SP_REACT.useState(false);
    // 草稿态：编辑时不碰 sess 本体，只有保存成功才写回。
    const [sessDraft, setSessDraft] = SP_REACT.useState("");
    // 行内提示：ok=已保存，err=保存失败，空=不显示。不弹 toast。
    const [sessMsg, setSessMsg] = SP_REACT.useState("");
    const [busyZone, setBusyZone] = SP_REACT.useState(false);
    // 打开弹窗时必须先知道"当前在用哪个线路"，否则会把空 state 当默认值渲染。
    // routeLoading 期间不显示"没有匹配的游戏"这类结论性文案，routeErr 表示没读到。
    const [routeLoading, setRouteLoading] = SP_REACT.useState(true);
    const [routeErr, setRouteErr] = SP_REACT.useState(false);
    // 后端发现"上次线路在新列表里不存在"时会改选/断开，这里把原因摆出来，
    // 否则用户只会看到线路莫名其妙变了。
    const [routeNote, setRouteNote] = SP_REACT.useState("");
    SP_REACT.useEffect(() => {
        const getCfg = callable("get_uu_config");
        getCfg()
            .then((c) => setSess(c.sess || ""))
            .catch(() => { });
        const getGames = callable("get_games");
        getGames()
            .then((r) => {
            if (r && r.ok)
                setGames(r.games || []);
            else
                setErr((r && r.message) || "游戏库拉取失败");
        })
            .catch((e) => setErr(String(e)))
            .finally(() => setLoading(false));
    }, []);
    // 当前线路（打开弹窗时定位选中项）。
    // 后端 get_current_route 现在只读本地（config.json 的 last_game +
    // gamelist 缓存），返回是同步级的，所以弹窗一打开就有真实的
    // zone_id / server_id，保存按钮直接可点，断网时也一样。
    SP_REACT.useEffect(() => {
        let alive = true;
        const getCur = callable("get_current_route");
        getCur()
            .then((r) => {
            if (!alive)
                return;
            const c = (r && r.current) || {};
            if (c.game_id) {
                setGame({ game_id: c.game_id, game_name: c.game_name || "" });
                setZoneId(c.zone_id || "");
                setServerId(c.server_id || "");
                setQ(c.game_name || "");
                if (c.reason)
                    setRouteNote(c.reason);
            }
            else if (!(r && r.ok)) {
                setRouteErr(true);
            }
        })
            .catch(() => alive && setRouteErr(true))
            .finally(() => alive && setRouteLoading(false));
        return () => {
            alive = false;
        };
    }, []);
    // 选了游戏就拉它的分区表
    SP_REACT.useEffect(() => {
        if (!game)
            return;
        let alive = true;
        setBusyZone(true);
        // 换游戏/换线路时先清掉上一次的列表，避免慢网下旧分区和"加载中"同时出现
        setZones([]);
        setServers({});
        const getRoutes = callable("get_routes");
        getRoutes(game.game_id)
            .then((r) => {
            if (!alive)
                return;
            if (r && r.ok) {
                const zs = r.zones || [];
                const sv = r.servers || {};
                setZones(zs);
                setServers(sv);
                // 选中项以后端为准：后端已经校验过"这条线路真的可选"，
                // 记录失效时会回退到该游戏的第一条可用线路。前端不再自己推断，
                // 避免两边判断不一致导致选中一个不存在的 id。
                const c = r.current || {};
                const backendZone = c.zone_id && zs.some((z) => z.zone_id === c.zone_id) ? c.zone_id : "";
                const backendServer = backendZone && (sv[backendZone] || []).some((s) => s.server_id === c.server_id)
                    ? c.server_id
                    : "";
                // 用户在本局面板里改过选择时，尊重用户的选择，不被覆盖
                const keepZone = !!zoneId && zs.some((z) => z.zone_id === zoneId);
                const nextZone = keepZone ? zoneId : backendZone || zs[0]?.zone_id || "";
                setZoneId(nextZone);
                const pool = sv[nextZone] || [];
                const keepServer = nextZone === zoneId && !!serverId &&
                    pool.some((s) => s.server_id === serverId);
                const nextServer = keepServer
                    ? serverId
                    : nextZone === backendZone && backendServer
                        ? backendServer
                        : pool[0]?.server_id || "";
                setServerId(nextServer);
            }
            else {
                setZones([]);
                setServers({});
                setErr((r && r.message) || "分区拉取失败");
            }
        })
            .catch((e) => alive && setErr(String(e)))
            .finally(() => alive && setBusyZone(false));
        return () => {
            alive = false;
        };
    }, [game]);
    const results = SP_REACT.useMemo(() => matchGames(games, q), [games, q]);
    const curServers = SP_REACT.useMemo(() => servers[zoneId] || [], [servers, zoneId]);
    // 空态推荐：没选游戏、也没输入时，用已经加载在内存里的游戏库凑一份
    // 常用游戏，绝不为了这个再发请求。官方 is_hot 只有个位数，优先用它，
    // 不够就从库里补足。
    const suggestions = SP_REACT.useMemo(() => {
        const hot = games.filter((g) => g.is_hot).slice(0, 12);
        if (hot.length >= 12)
            return hot;
        const seen = new Set(hot.map((g) => g.game_id));
        const fill = games.filter((g) => !seen.has(g.game_id)).slice(0, 12 - hot.length);
        return hot.concat(fill);
    }, [games]);
    // 与手机 App 一致：必须选到具体服务器才能保存，不接受空 server_id
    const canSave = !!(game && zoneId && serverId);
    // 保存 sess：成功才写回本体并显示"已保存"，失败保持编辑态并报红。
    // 这里不发通知——通知开关只管加速启停，sess 保存不占用它（问题 2）。
    const saveSess = async (value) => {
        try {
            const saveCfg = callable("save_uu_config");
            const r = await saveCfg(value.trim());
            if (r && r.ok) {
                setSess(value.trim());
                setSessMsg("ok");
                return true;
            }
            setSessMsg("err");
            return false;
        }
        catch (e) {
            setSessMsg("err");
            return false;
        }
    };
    // 行内提示 1.5 秒后自动消失，不需要用户手动清。
    SP_REACT.useEffect(() => {
        if (!sessMsg)
            return;
        const t = setTimeout(() => setSessMsg(""), 1500);
        return () => clearTimeout(t);
    }, [sessMsg]);
    const doSave = async () => {
        if (!canSave || saving)
            return;
        setSaving(true);
        try {
            const setRoute = callable("set_route");
            const r = await setRoute(game.game_id, zoneId, serverId, true);
            if (r && r.ok) {
                // 成功不弹：改线路会引发隧道重建，启停由后台 uu_status_change 通知，
                // 这里再弹一条就重叠了。只有"重新开启失败"这种异常才需要说。
                if (r.stopped && !r.restarted) {
                    toastOnce("线路已保存，但重新开启加速失败");
                }
                // 把后端带回的最终记录交给面板，省掉"关窗后再等 800ms 刷新"那一步
                closeModal(r.current);
            }
            else {
                toastOnce((r && r.message) || "保存失败");
            }
        }
        catch (e) {
            toastOnce("保存失败: " + String(e));
        }
        setSaving(false);
    };
    // 选中态用蓝色实心。焦点环是 Decky 用 box-shadow 画的，和内联 background
    // 不冲突，所以不设 noFocusRing，保留系统焦点提示。
    const renderGameRow = (g) => (window.SP_REACT.createElement(DFL.Focusable, { key: g.game_id, onActivate: () => selectGame(g), onClick: () => selectGame(g), style: { padding: "8px 10px", borderRadius: "6px", background: "rgba(255,255,255,0.08)", fontSize: "13px" } }, g.game_name));
    const selectGame = (g) => {
        setGame(g);
        setQ(g.game_name);
        setZoneId("");
        setServerId("");
    };
    const chipStyle = (on) => ({
        padding: "6px 12px",
        borderRadius: "20px",
        fontSize: "13px",
        background: on ? "rgba(59,130,246,0.85)" : "rgba(255,255,255,0.12)",
        color: "#fff",
        cursor: "pointer",
    });
    return (window.SP_REACT.createElement(DFL.ModalRoot, { closeModal: closeModal },
        window.SP_REACT.createElement("div", { style: {
                padding: "0 16px 16px 16px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
                // 内容超高时允许滚动，否则手柄焦点移到下方按钮时看不到它
                maxHeight: "72vh",
                overflowY: "auto",
            } },
            window.SP_REACT.createElement("div", { style: { fontSize: "16px", fontWeight: 600 } }, "\u7EBF\u8DEF\u914D\u7F6E"),
            window.SP_REACT.createElement(DFL.Focusable, { style: { display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", opacity: 0.8 } },
                window.SP_REACT.createElement("span", null, "\u624B\u673A\u7AEFsess"),
                sessEditing ? (window.SP_REACT.createElement(DFL.Focusable, { style: { flex: 1 } },
                    window.SP_REACT.createElement(DFL.TextField, { value: sessDraft, onChange: (e) => setSessDraft(e?.target?.value ?? e ?? "") }))) : (window.SP_REACT.createElement("span", { style: { flex: 1, fontFamily: "monospace" } }, sess ? sess.slice(0, 8) + "……" + sess.slice(-4) : "未设置")),
                sessMsg === "ok" ? (window.SP_REACT.createElement("span", { style: { fontSize: 11, color: "#7ee787" } }, "\u5DF2\u4FDD\u5B58")) : sessMsg === "err" ? (window.SP_REACT.createElement("span", { style: { fontSize: 11, color: "#ffb4b4" } }, "\u4FDD\u5B58\u5931\u8D25")) : null,
                sessEditing ? (window.SP_REACT.createElement(DFL.DialogButton, { style: { width: "auto", minWidth: "auto", padding: "4px 12px", fontSize: "12px" }, focusable: true, onClick: async () => {
                        // 成功才回到打码显示；失败留在编辑态，直接改了重试
                        if (await saveSess(sessDraft))
                            setSessEditing(false);
                    } }, "\u4FDD\u5B58")) : (window.SP_REACT.createElement(DFL.DialogButton, { style: { width: "auto", minWidth: "auto", padding: "4px 12px", fontSize: "12px" }, focusable: true, onClick: () => {
                        setSessDraft(sess);
                        setSessMsg("");
                        setSessEditing(true);
                    } }, "\u7F16\u8F91"))),
            window.SP_REACT.createElement(DFL.Focusable, null,
                window.SP_REACT.createElement(DFL.TextField, { label: "\u641C\u7D22\u6E38\u620F", value: q, onChange: (e) => {
                        const v = e?.target?.value ?? e ?? "";
                        setQ(v);
                        if (game && v !== game.game_name)
                            setGame(null);
                    } })),
            routeNote ? (window.SP_REACT.createElement("div", { style: { fontSize: "12px", color: "#ffd27d" } }, routeNote)) : null,
            loading ? (window.SP_REACT.createElement("div", { style: { fontSize: "12px", opacity: 0.7 } }, "\u6B63\u5728\u52A0\u8F7D\u6E38\u620F\u5E93\u2026")) : err ? (window.SP_REACT.createElement("div", { style: { fontSize: "12px", color: "#ffb4b4" } }, err)) : null,
            !game && !loading ? (window.SP_REACT.createElement(DFL.Focusable, { style: { maxHeight: "220px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "2px" } }, q.trim() ? (results.length === 0 ? (window.SP_REACT.createElement("div", { style: { fontSize: "12px", opacity: 0.7 } }, "\u6CA1\u6709\u5339\u914D\u7684\u6E38\u620F")) : (results.map(renderGameRow))) : routeLoading ? (window.SP_REACT.createElement("div", { style: { fontSize: "12px", opacity: 0.7 } }, "\u6B63\u5728\u8BFB\u53D6\u5F53\u524D\u7EBF\u8DEF\u2026")) : (window.SP_REACT.createElement(window.SP_REACT.Fragment, null,
                window.SP_REACT.createElement("div", { style: { fontSize: "12px", opacity: 0.7, marginBottom: "4px" } }, routeErr
                    ? "没读到当前线路（网络或 sess 可能有问题），先选一个游戏试试"
                    : `常用游戏（共 ${games.length} 款，上面的搜索框可查全部）`),
                suggestions.length === 0 ? (window.SP_REACT.createElement("div", { style: { fontSize: "12px", opacity: 0.7 } }, "\u6E38\u620F\u5E93\u4E3A\u7A7A\uFF0C\u70B9\u4E0B\u65B9\u4FDD\u5B58\u524D\u5148\u5728\u4E0A\u9762\u641C\u7D22\u6E38\u620F")) : (suggestions.map(renderGameRow)))))) : null,
            game ? (window.SP_REACT.createElement(window.SP_REACT.Fragment, null,
                window.SP_REACT.createElement("div", { style: { fontSize: "12px", opacity: 0.7 } },
                    "\u6E38\u620F\uFF1A",
                    window.SP_REACT.createElement("b", { style: { opacity: 1 } }, game.game_name),
                    busyZone ? " （加载分区…）" : ""),
                busyZone && zones.length === 0 ? (window.SP_REACT.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "6px", opacity: 0.6 } },
                    window.SP_REACT.createElement("div", { style: { fontSize: "12px" } }, "\u7EBF\u8DEF\u8BFB\u53D6\u4E2D\uFF0C\u8BF7\u7A0D\u5019\u2026"),
                    [0, 1, 2].map((i) => (window.SP_REACT.createElement("div", { key: i, style: { height: "18px", borderRadius: "6px", background: "rgba(255,255,255,0.12)", width: `${78 - i * 12}%` } }))))) : null,
                zones.length > 0 ? (window.SP_REACT.createElement("div", null,
                    window.SP_REACT.createElement("div", { style: { fontSize: "12px", opacity: 0.7, marginBottom: "6px" } }, "\u5206\u533A"),
                    window.SP_REACT.createElement(DFL.Focusable, { style: { display: "flex", flexWrap: "wrap", gap: "8px" } }, zones.map((z) => (window.SP_REACT.createElement(DFL.Focusable, { key: z.zone_id, onActivate: () => {
                            setZoneId(z.zone_id);
                            // 选完分区立即选中该分区第一个服务器，避免出现"分区已选
                            // 但服务器为空"的中间态（后端也不接受空服务器）
                            setServerId((servers[z.zone_id] || [])[0]?.server_id || "");
                        }, onClick: () => {
                            setZoneId(z.zone_id);
                            setServerId((servers[z.zone_id] || [])[0]?.server_id || "");
                        }, style: chipStyle(zoneId === z.zone_id) }, z.zone_name)))))) : null,
                zoneId && curServers.length > 0 ? (window.SP_REACT.createElement("div", null,
                    window.SP_REACT.createElement("div", { style: { fontSize: "12px", opacity: 0.7, marginBottom: "6px" } }, "\u670D\u52A1\u5668"),
                    window.SP_REACT.createElement(DFL.Focusable, { style: { display: "flex", flexWrap: "wrap", gap: "8px" } }, curServers.map((s) => (window.SP_REACT.createElement(DFL.Focusable, { key: s.server_id, onActivate: () => setServerId(s.server_id), onClick: () => setServerId(s.server_id), style: chipStyle(serverId === s.server_id) }, s.server_name)))))) : null,
                zoneId && curServers.length === 0 && !busyZone ? (window.SP_REACT.createElement("div", { style: { fontSize: "12px", opacity: 0.7 } }, "\u8BE5\u5206\u533A\u6CA1\u6709\u53EF\u9009\u670D\u52A1\u5668\uFF0C\u6362\u4E2A\u5206\u533A\u6216\u6E38\u620F")) : null)) : null,
            window.SP_REACT.createElement(DFL.Focusable, { style: { display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "4px" } },
                window.SP_REACT.createElement(DFL.DialogButton, { style: { width: "100px" }, focusable: true, onClick: () => closeModal() }, "\u53D6\u6D88"),
                busyZone && zones.length === 0 ? (window.SP_REACT.createElement("div", { style: { alignSelf: "center", fontSize: "11px", opacity: 0.6 } }, "\u5206\u533A\u52A0\u8F7D\u4E2D")) : null,
                window.SP_REACT.createElement(DFL.DialogButton, { style: { width: "100px" }, focusable: true, disabled: !canSave || saving, onClick: doSave }, saving ? "保存中…" : "保存")))));
};
// ---------------- 主面板 ----------------
const UUContent = () => {
    const [busy, setBusy] = SP_REACT.useState(false);
    // 供事件监听器读取"当前是否正在操作"。事件回调闭包捕获不到最新 busy，
    // 用 ref 保证判断实时。
    const busyRef = SP_REACT.useRef(false);
    const [uiToggleState, setUiToggleState] = SP_REACT.useState(false);
    const [realTextState, setRealTextState] = SP_REACT.useState(false);
    const [current, setCurrent] = SP_REACT.useState({});
    // 初值给 true（新装用户应该收到通知），挂载后立刻用后端值覆盖一次。
    // 绝不用 localStorage：那是上一版"每次加载压过配置文件"的元凶。
    const [monitorEnabled, setMonitorEnabled] = SP_REACT.useState(true);
    const fetchRealStatus = async () => {
        try {
            const checkTunFunc = callable("check_tun");
            const status = await checkTunFunc();
            setUiToggleState(status);
            setRealTextState(status);
        }
        catch (e) {
            console.error(e);
        }
    };
    // 操作后回读真实状态（沿用 1.1 版思路）：云端下发到隧道建立有 3~5 秒延迟，
    // 所以在窗口期内反复查本地 tun，直到和期望一致；超时不一致就把开关弹回去。
    // 这里写的开关是"你这次操作的结果"，后台事件不参与，避免两边互拨。
    const verifyTun = async (expected, timeoutMs = 12000) => {
        const checkTunFunc = callable("check_tun");
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            try {
                const actual = await checkTunFunc();
                if (actual === expected) {
                    setUiToggleState(actual);
                    setRealTextState(actual);
                    return actual;
                }
            }
            catch (e) {
                console.error(e);
            }
            await new Promise((r) => setTimeout(r, 1000));
        }
        // 超时仍未达到期望：以真实 tun 状态为准，开关自动回弹
        let actual = !expected;
        try {
            actual = await checkTunFunc();
        }
        catch (e) {
            console.error(e);
        }
        setUiToggleState(actual);
        setRealTextState(actual);
        return actual;
    };
    const fetchCurrent = async () => {
        try {
            const getCur = callable("get_current_route");
            const r = await getCur();
            const c = (r && r.current) || {};
            if (c.game_id) {
                // 带 stale 标记：数据是旧快照时，面板文案要说明，而不是装作最新
                setCurrent({ ...c, stale: !!(r && r.stale) });
            }
            else {
                // 一条来源都没有才清空；读失败但本地有记录时后端会带回来，不会走到这里
                setCurrent({});
            }
        }
        catch (e) {
            console.error(e);
        }
    };
    SP_REACT.useEffect(() => {
        // 与 1.1 版一致：面板打开即自查一次，开关从默认 OFF 跳到真实状态，
        // 这个"动一下"就是"确实查过了"的反馈，是有意保留的。
        fetchRealStatus();
        fetchCurrent();
        // 通知开关：用后端持久化的值覆盖前端的默认 true，只读一次，不回写。
        const getNotify = callable("get_monitor_enabled");
        getNotify()
            .then((v) => typeof v === "boolean" && setMonitorEnabled(v))
            .catch(console.error);
        const localListener = (isConnected) => {
            setRealTextState(isConnected);
            // 事件也同步开关（1.1 版行为），但正在操作时让 verifyTun 独占，
            // 避免它刚验证完又被一条迟到的事件拨回去。
            if (!busyRef.current) {
                setUiToggleState(isConnected);
            }
            // 顺带刷新线路那一行：后端在隧道出现时会先查云端再发这个事件，
            // 此时本地 last_game 已经是真实线路，这里重读就能显示正确游戏。
            // get_current_route 是纯本地读取，不会产生额外网络请求。
            fetchCurrent();
        };
        addEventListener("uu_status_change", localListener);
        return () => {
            removeEventListener("uu_status_change", localListener);
        };
    }, []);
    const toggleAcc = async (turnOn) => {
        if (busy)
            return;
        busyRef.current = true;
        setBusy(true);
        setUiToggleState(turnOn);
        setRealTextState(turnOn);
        try {
            const fn = callable(turnOn ? "uu_start" : "uu_stop");
            const r = await fn();
            const errKind = r && r.err;
            const failed = r && r.ok === false;
            const text = (r && r.message) || `状态: ${(r && r.status) || "unknown"}`;
            if (failed) {
                // 只有断网和账号/凭证问题才由前端自己说，因为这两类不会产生隧道事件
                const net = errKind === "net";
                toastOnce(net ? "网络不可用" : text);
                setUiToggleState(!turnOn);
                setRealTextState(!turnOn);
                if (net) {
                    // 没网就别再空转验证 tun 了，直接结束
                    busyRef.current = false;
                    setBusy(false);
                    return;
                }
                if (errKind === "sess") {
                    // sess 过期直接送进配置页
                    const sm = DFL.showModal(window.SP_REACT.createElement(RouteModal, { closeModal: () => sm.Close() }));
                }
            }
            else {
                // 云端收下了：回读真实 tun，隧道没起来就把开关弹回。
                // 启停成功由后台 uu_status_change 通知；但"云端说成功、隧道却没建立"
                // 这种失败不会有启停事件，必须自己弹，否则你看不到原因。
                const actual = await verifyTun(turnOn);
                if (actual !== turnOn) {
                    toastOnce(turnOn ? "开启失败，隧道未建立" : "停止未生效，隧道仍在");
                }
                // 启停已经把线路快照写进本地，直接重读即可，不用再等云端。
                fetchCurrent();
            }
        }
        catch (e) {
            const text = "调用失败: " + String(e);
            toastOnce(text);
            setUiToggleState(!turnOn);
            setRealTextState(!turnOn);
        }
        busyRef.current = false;
        setBusy(false);
    };
    const handleMonitorToggle = async (enabled) => {
        setMonitorEnabled(enabled);
        try {
            const setBackendStatus = callable("set_monitor_enabled");
            await setBackendStatus(enabled);
        }
        catch (e) {
            // 后端没写成功就回弹，避免界面显示"已关"但实际还在弹通知
            setMonitorEnabled(!enabled);
            console.error(e);
        }
    };
    const openRoute = () => {
        const modal = DFL.showModal(window.SP_REACT.createElement(RouteModal, { closeModal: (saved) => {
                modal.Close();
                if (saved && saved.game_id) {
                    // 保存成功时后端把最终记录随返回值带回来了，直接用，不再等 800ms
                    // 去二次请求。云端记录落库有延迟，那 800ms 原本就是在赌这个。
                    setCurrent(saved);
                }
                else {
                    // 未保存就关：立刻刷新一次，看看这段期间线路有没有被别人改过
                    fetchCurrent();
                }
            } }));
    };
    const line = lineOf(current);
    // 面板第二行三态：本地记录的线路 > 已选游戏未选线路 > 占位。
    // 线路完全来自本地快照，不再显示"云端实况节点"——那需要额外联网，
    // 而这里的原则是界面不主动查云端。
    const routeSub = line || (current.game_id ? "自动匹配" : "点击选择游戏与线路");
    return (window.SP_REACT.createElement(window.SP_REACT.Fragment, null,
        window.SP_REACT.createElement(DFL.PanelSection, { title: "UU \u4E91\u7AEF\u52A0\u901F" },
            window.SP_REACT.createElement(DFL.PanelSectionRow, null,
                window.SP_REACT.createElement(DFL.Focusable, { onClick: openRoute, onActivate: openRoute, style: {
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "10px 12px",
                        borderRadius: "8px",
                        background: "rgba(255,255,255,0.1)",
                        cursor: "pointer",
                    } },
                    window.SP_REACT.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 } },
                        window.SP_REACT.createElement("div", { style: { fontSize: "14px", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } }, current.game_name || "未选择游戏"),
                        window.SP_REACT.createElement("div", { style: { fontSize: "12px", opacity: 0.7, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } }, routeSub)),
                    window.SP_REACT.createElement("div", { style: { fontSize: "18px", opacity: 0.5, marginLeft: "8px" } }, "\u203A"))),
            window.SP_REACT.createElement(DFL.PanelSectionRow, null,
                window.SP_REACT.createElement(DFL.ToggleField, { label: busy ? "处理中..." : "加速开关", description: realTextState ? "已连接 (TUN 虚拟网卡活跃)" : "未连接", checked: uiToggleState, onChange: (v) => toggleAcc(!!v) })),
            window.SP_REACT.createElement(DFL.PanelSectionRow, null,
                window.SP_REACT.createElement(DFL.ToggleField, { label: "\u72B6\u6001\u901A\u77E5", description: monitorEnabled
                        ? "已开启 (加速启停时弹通知)"
                        : "已关闭 (仍会跟踪状态，只是不弹通知)", checked: monitorEnabled, onChange: handleMonitorToggle })))));
};
var index = DFL.definePlugin((serverApi) => {
    console.log("🔥 AreUOK: 插件环境初始化");
    // 后台启停通知：唯一的状态来源，不节流。真实的隧道建立/断开本来就不会连发，
    // 需要节流的是"操作失败"那类，那部分走 toastOnce。
    // notify 由后端按"通知开关"给出：关着时只更新状态、不弹 toast。
    const globalListener = (isConnected, route, notify) => {
        if (notify === false)
            return;
        const state = isConnected ? "加速器已连接" : "加速器已断开";
        const body = isConnected && route ? `${state}  ${route}` : state;
        toaster.toast({
            title: "Are U OK",
            body,
            icon: window.SP_REACT.createElement(FaBolt),
        });
    };
    addEventListener("uu_status_change", globalListener);
    // 这里以前有一句"读不到 localStorage 就写 true 并推给后端"，
    // 它会让配置文件里的 notify_enabled=false 在每次加载时被强制改回 true。
    // 现在由 UUContent 挂载后用 get_monitor_enabled 读回真实值，不再覆盖。
    return {
        title: window.SP_REACT.createElement("div", { className: DFL.staticClasses.Title }, "ARE U OK"),
        content: (window.SP_REACT.createElement(window.SP_REACT.Fragment, null,
            window.SP_REACT.createElement(UUContent, null))),
        icon: window.SP_REACT.createElement(FaBolt, null),
        onDismount() {
            removeEventListener("uu_status_change", globalListener);
        },
    };
});

export { index as default };
//# sourceMappingURL=index.js.map
