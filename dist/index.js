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
    const [busyZone, setBusyZone] = SP_REACT.useState(false);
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
    // 当前线路（打开弹窗时定位选中项）
    SP_REACT.useEffect(() => {
        const getCur = callable("get_current_route");
        getCur()
            .then((r) => {
            const c = (r && r.current) || {};
            if (c.game_id) {
                setGame({ game_id: c.game_id, game_name: c.game_name || "" });
                setZoneId(c.zone_id || "");
                setServerId(c.server_id || "");
                setQ(c.game_name || "");
            }
        })
            .catch(() => { });
    }, []);
    // 选了游戏就拉它的分区表
    SP_REACT.useEffect(() => {
        if (!game)
            return;
        let alive = true;
        setBusyZone(true);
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
                // 分区一出现就选中第一组，保证"选了游戏就一定有一整套线路"，
                // 不留分区/服务器为空的中间态。已选过的（打开弹窗定位当前线路）不覆盖。
                const firstZone = zs[0];
                const keepZone = zoneId && zs.some((z) => z.zone_id === zoneId);
                const nextZone = keepZone ? zoneId : firstZone?.zone_id || "";
                setZoneId(nextZone);
                const pool = sv[nextZone] || [];
                const keepServer = serverId && pool.some((s) => s.server_id === serverId);
                setServerId(keepServer ? serverId : pool[0]?.server_id || "");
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
    // 与手机 App 一致：必须选到具体服务器才能保存，不接受空 server_id
    const canSave = !!(game && zoneId && serverId);
    const saveSess = async (value) => {
        setSess(value);
        const saveCfg = callable("save_uu_config");
        await saveCfg(value.trim()).catch(() => { });
        toastOnce("sess 已保存");
    };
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
                closeModal();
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
    const chipStyle = (on) => ({
        padding: "6px 12px",
        borderRadius: "20px",
        fontSize: "13px",
        background: on ? "rgba(59,130,246,0.85)" : "rgba(255,255,255,0.12)",
        color: "#fff",
        cursor: "pointer",
    });
    return (SP_JSX.jsx(DFL.ModalRoot, { closeModal: closeModal, children: SP_JSX.jsxs("div", { style: {
                padding: "0 16px 16px 16px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
                // 内容超高时允许滚动，否则手柄焦点移到下方按钮时看不到它
                maxHeight: "72vh",
                overflowY: "auto",
            }, children: [SP_JSX.jsx("div", { style: { fontSize: "16px", fontWeight: 600 }, children: "\u7EBF\u8DEF\u914D\u7F6E" }), SP_JSX.jsxs(DFL.Focusable, { style: { display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", opacity: 0.8 }, children: [SP_JSX.jsx("span", { children: "sess" }), sessEditing ? (SP_JSX.jsx(DFL.Focusable, { style: { flex: 1 }, children: SP_JSX.jsx(DFL.TextField, { value: sess, onChange: (e) => setSess(e?.target?.value ?? e ?? ""), onBlur: () => {
                                    setSessEditing(false);
                                    saveSess(sess);
                                } }) })) : (SP_JSX.jsx("span", { style: { flex: 1, fontFamily: "monospace" }, children: sess ? sess.slice(0, 8) + "……" + sess.slice(-4) : "未设置" })), SP_JSX.jsx(DFL.DialogButton, { style: { width: "auto", minWidth: "auto", padding: "4px 12px", fontSize: "12px" }, focusable: true, onClick: () => {
                                if (sessEditing) {
                                    setSessEditing(false);
                                    saveSess(sess);
                                }
                                else {
                                    setSessEditing(true);
                                }
                            }, children: sessEditing ? "保存" : "编辑" })] }), SP_JSX.jsx(DFL.Focusable, { children: SP_JSX.jsx(DFL.TextField, { label: "\u641C\u7D22\u6E38\u620F", value: q, onChange: (e) => {
                            const v = e?.target?.value ?? e ?? "";
                            setQ(v);
                            if (game && v !== game.game_name)
                                setGame(null);
                        } }) }), loading ? (SP_JSX.jsx("div", { style: { fontSize: "12px", opacity: 0.7 }, children: "\u6B63\u5728\u52A0\u8F7D\u6E38\u620F\u5E93\u2026" })) : err ? (SP_JSX.jsx("div", { style: { fontSize: "12px", color: "#ffb4b4" }, children: err })) : null, !game && q.trim() && !loading ? (SP_JSX.jsx(DFL.Focusable, { style: { maxHeight: "220px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "2px" }, children: results.length === 0 ? (SP_JSX.jsx("div", { style: { fontSize: "12px", opacity: 0.7 }, children: "\u6CA1\u6709\u5339\u914D\u7684\u6E38\u620F" })) : (results.map((g) => (SP_JSX.jsx(DFL.Focusable, { onActivate: () => {
                            setGame(g);
                            setQ(g.game_name);
                            setZoneId("");
                            setServerId("");
                        }, onClick: () => {
                            setGame(g);
                            setQ(g.game_name);
                            setZoneId("");
                            setServerId("");
                        }, style: { padding: "8px 10px", borderRadius: "6px", background: "rgba(255,255,255,0.08)", fontSize: "13px" }, children: g.game_name }, g.game_id)))) })) : null, game ? (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsxs("div", { style: { fontSize: "12px", opacity: 0.7 }, children: ["\u6E38\u620F\uFF1A", SP_JSX.jsx("b", { style: { opacity: 1 }, children: game.game_name }), busyZone ? " （加载分区…）" : ""] }), zones.length > 0 ? (SP_JSX.jsxs("div", { children: [SP_JSX.jsx("div", { style: { fontSize: "12px", opacity: 0.7, marginBottom: "6px" }, children: "\u5206\u533A" }), SP_JSX.jsx(DFL.Focusable, { style: { display: "flex", flexWrap: "wrap", gap: "8px" }, children: zones.map((z) => (SP_JSX.jsx(DFL.Focusable, { onActivate: () => {
                                            setZoneId(z.zone_id);
                                            // 选完分区立即选中该分区第一个服务器，避免出现"分区已选
                                            // 但服务器为空"的中间态（后端也不接受空服务器）
                                            setServerId((servers[z.zone_id] || [])[0]?.server_id || "");
                                        }, onClick: () => {
                                            setZoneId(z.zone_id);
                                            setServerId((servers[z.zone_id] || [])[0]?.server_id || "");
                                        }, style: chipStyle(zoneId === z.zone_id), children: z.zone_name }, z.zone_id))) })] })) : null, zoneId && curServers.length > 0 ? (SP_JSX.jsxs("div", { children: [SP_JSX.jsx("div", { style: { fontSize: "12px", opacity: 0.7, marginBottom: "6px" }, children: "\u670D\u52A1\u5668" }), SP_JSX.jsx(DFL.Focusable, { style: { display: "flex", flexWrap: "wrap", gap: "8px" }, children: curServers.map((s) => (SP_JSX.jsx(DFL.Focusable, { onActivate: () => setServerId(s.server_id), onClick: () => setServerId(s.server_id), style: chipStyle(serverId === s.server_id), children: s.server_name }, s.server_id))) })] })) : null, zoneId && curServers.length === 0 && !busyZone ? (SP_JSX.jsx("div", { style: { fontSize: "12px", opacity: 0.7 }, children: "\u8BE5\u5206\u533A\u6CA1\u6709\u53EF\u9009\u670D\u52A1\u5668\uFF0C\u6362\u4E2A\u5206\u533A\u6216\u6E38\u620F" })) : null] })) : null, SP_JSX.jsxs(DFL.Focusable, { style: { display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "4px" }, children: [SP_JSX.jsx(DFL.DialogButton, { style: { width: "100px" }, focusable: true, onClick: closeModal, children: "\u53D6\u6D88" }), SP_JSX.jsx(DFL.DialogButton, { style: { width: "100px" }, focusable: true, disabled: !canSave || saving, onClick: doSave, children: saving ? "保存中…" : "保存" })] })] }) }));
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
    const [monitorEnabled, setMonitorEnabled] = SP_REACT.useState(() => {
        const saved = localStorage.getItem("areuok_monitor_enabled");
        if (saved === null) {
            localStorage.setItem("areuok_monitor_enabled", "true");
            return true;
        }
        return saved === "true";
    });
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
            setCurrent((r && r.current) || {});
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
        const localListener = (isConnected) => {
            setRealTextState(isConnected);
            // 事件也同步开关（1.1 版行为），但正在操作时让 verifyTun 独占，
            // 避免它刚验证完又被一条迟到的事件拨回去。
            if (!busyRef.current) {
                setUiToggleState(isConnected);
            }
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
                    const sm = DFL.showModal(SP_JSX.jsx(RouteModal, { closeModal: () => sm.Close() }));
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
                setTimeout(fetchCurrent, 1500);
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
        localStorage.setItem("areuok_monitor_enabled", enabled.toString());
        try {
            const setBackendStatus = callable("set_monitor_enabled");
            await setBackendStatus(enabled);
        }
        catch (e) {
            console.error(e);
        }
    };
    const openRoute = () => {
        const modal = DFL.showModal(SP_JSX.jsx(RouteModal, { closeModal: () => {
                modal.Close();
                setTimeout(fetchCurrent, 800);
            } }));
    };
    const line = lineOf(current);
    return (SP_JSX.jsx(SP_JSX.Fragment, { children: SP_JSX.jsxs(DFL.PanelSection, { title: "UU \u4E91\u7AEF\u52A0\u901F", children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsxs(DFL.Focusable, { onClick: openRoute, onActivate: openRoute, style: {
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "10px 12px",
                            borderRadius: "8px",
                            background: "rgba(255,255,255,0.1)",
                            cursor: "pointer",
                        }, children: [SP_JSX.jsxs("div", { style: { display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 }, children: [SP_JSX.jsx("div", { style: { fontSize: "14px", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, children: current.game_name || "未选择游戏" }), SP_JSX.jsx("div", { style: { fontSize: "12px", opacity: 0.7, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, children: line || (current.game_id ? "自动匹配" : "点击选择游戏与线路") })] }), SP_JSX.jsx("div", { style: { fontSize: "18px", opacity: 0.5, marginLeft: "8px" }, children: "\u203A" })] }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: busy ? "处理中..." : "加速开关", description: realTextState ? "已连接 (TUN 虚拟网卡活跃)" : "未连接", checked: uiToggleState, onChange: (v) => toggleAcc(!!v) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "\u72B6\u6001\u901A\u77E5", description: monitorEnabled
                            ? "已开启 (加速启停时弹通知)"
                            : "已关闭 (仍会跟踪状态，只是不弹通知)", checked: monitorEnabled, onChange: handleMonitorToggle }) })] }) }));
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
    let initialEnabled = localStorage.getItem("areuok_monitor_enabled");
    if (initialEnabled === null) {
        initialEnabled = "true";
        localStorage.setItem("areuok_monitor_enabled", "true");
    }
    const setBackendStatus = callable("set_monitor_enabled");
    setBackendStatus(initialEnabled === "true").catch(console.error);
    return {
        title: SP_JSX.jsx("div", { className: DFL.staticClasses.Title, children: "ARE U OK" }),
        content: (SP_JSX.jsx(SP_JSX.Fragment, { children: SP_JSX.jsx(UUContent, {}) })),
        icon: SP_JSX.jsx(FaBolt, {}),
        onDismount() {
            removeEventListener("uu_status_change", globalListener);
        },
    };
});

export { index as default };
//# sourceMappingURL=index.js.map
