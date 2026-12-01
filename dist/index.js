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

const UUContent = () => {
    const [sess, setSess] = SP_REACT.useState("");
    const [busy, setBusy] = SP_REACT.useState(false);
    const [msg, setMsg] = SP_REACT.useState("");
    const [uiToggleState, setUiToggleState] = SP_REACT.useState(false);
    const [realTextState, setRealTextState] = SP_REACT.useState(false);
    const saveTimer = SP_REACT.useRef(null);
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
            const checkTunFunc = callable('check_tun');
            const status = await checkTunFunc();
            setUiToggleState(status);
            setRealTextState(status);
        }
        catch (e) {
            console.error(e);
        }
    };
    SP_REACT.useEffect(() => {
        const getCfg = callable('get_uu_config');
        getCfg()
            .then((c) => {
            setSess(c.sess || "");
            if (c.mac)
                setMsg(`本机设备 mac: ${c.mac}`);
        })
            .catch((e) => console.error(e));
        fetchRealStatus();
        const localListener = (isConnected) => {
            setUiToggleState(isConnected);
            setRealTextState(isConnected);
        };
        addEventListener("uu_status_change", localListener);
        return () => {
            removeEventListener("uu_status_change", localListener);
            if (saveTimer.current)
                clearTimeout(saveTimer.current);
        };
    }, []);
    // 输入即存：停顿 600ms 后自动写入后端，开关随时可用最新 sess
    const onSessChange = (value) => {
        setSess(value);
        if (saveTimer.current)
            clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(async () => {
            try {
                const saveCfg = callable('save_uu_config');
                await saveCfg(value.trim());
                setMsg("sess 已保存");
            }
            catch (e) {
                console.error(e);
            }
        }, 600);
    };
    // 一个开关控制启停：开＝uu_start，关＝uu_stop
    const toggleAcc = async (turnOn) => {
        if (busy)
            return;
        if (!sess.trim() && turnOn) {
            toaster.toast({ title: "Are U OK", body: "请先填入 sess" });
            return;
        }
        setBusy(true);
        setUiToggleState(turnOn);
        setRealTextState(turnOn);
        setMsg(turnOn ? "正在开启加速..." : "正在停止加速...");
        try {
            const fn = callable(turnOn ? 'uu_start' : 'uu_stop');
            const r = await fn();
            const text = r.message || `状态: ${r.status || 'unknown'}`;
            setMsg(text);
            toaster.toast({ title: "Are U OK", body: text });
            if (r && r.ok === false) {
                setUiToggleState(!turnOn);
                setRealTextState(!turnOn);
            }
            else {
                // 云端下发到网卡有 3~5 秒延迟，稍后回读一次真实状态
                setTimeout(fetchRealStatus, 4500);
            }
        }
        catch (e) {
            const text = "调用失败: " + String(e);
            setMsg(text);
            toaster.toast({ title: "Are U OK", body: text });
            setUiToggleState(!turnOn);
            setRealTextState(!turnOn);
        }
        setBusy(false);
    };
    const handleMonitorToggle = async (enabled) => {
        setMonitorEnabled(enabled);
        localStorage.setItem("areuok_monitor_enabled", enabled.toString());
        try {
            const setBackendStatus = callable('set_monitor_enabled');
            await setBackendStatus(enabled);
        }
        catch (e) {
            console.error(e);
        }
    };
    return (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsxs(DFL.PanelSection, { title: "UU \u4E91\u7AEF\u52A0\u901F", children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.TextField, { label: "\u624B\u673A\u7AEF sess\uFF08\u7EA6 15 \u5929\u6709\u6548\uFF09", value: sess, onChange: (e) => onSessChange(e?.target?.value ?? e ?? "") }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: busy ? "处理中..." : "加速开关", description: realTextState ? "已连接 (TUN 虚拟网卡活跃)" : "未连接", checked: uiToggleState, onChange: (v) => toggleAcc(!!v) }) }), msg ? (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: { fontSize: "11px", opacity: 0.7, wordBreak: "break-all" }, children: msg }) })) : null] }), SP_JSX.jsx(DFL.PanelSection, { title: "ARE U OK \u72B6\u6001\u76D1\u63A7", children: SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "\u540E\u53F0\u72B6\u6001\u76D1\u542C", description: monitorEnabled ? "已开启 (状态变化时自动通知)" : "已关闭 (不再后台耗电)", checked: monitorEnabled, onChange: handleMonitorToggle }) }) })] }));
};
var index = DFL.definePlugin((serverApi) => {
    console.log("🔥 AreUOK: 插件环境初始化");
    const globalListener = (isConnected) => {
        toaster.toast({
            title: "Are U OK",
            body: isConnected ? "加速器已连接" : "加速器已断开",
            icon: window.SP_REACT.createElement(FaBolt),
        });
    };
    addEventListener("uu_status_change", globalListener);
    // 前端加载完毕，直接读取本地存储并告知后端
    let initialEnabled = localStorage.getItem("areuok_monitor_enabled");
    if (initialEnabled === null) {
        initialEnabled = "true";
        localStorage.setItem("areuok_monitor_enabled", "true");
    }
    const setBackendStatus = callable('set_monitor_enabled');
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
