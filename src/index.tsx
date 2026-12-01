// @ts-nocheck
import { definePlugin, staticClasses, PanelSection, PanelSectionRow, ToggleField, TextField } from "@decky/ui";
import { callable, addEventListener, removeEventListener, toaster } from "@decky/api";
import { FaBolt } from "react-icons/fa";
import { useState, useEffect, useRef } from "react";

const UUContent = () => {
  const [sess, setSess] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [uiToggleState, setUiToggleState] = useState(false);
  const [realTextState, setRealTextState] = useState(false);
  const saveTimer = useRef<any>(null);

  const [monitorEnabled, setMonitorEnabled] = useState(() => {
    const saved = localStorage.getItem("areuok_monitor_enabled");
    if (saved === null) {
      localStorage.setItem("areuok_monitor_enabled", "true");
      return true;
    }
    return saved === "true";
  });

  const fetchRealStatus = async () => {
    try {
      const checkTunFunc = callable<[], boolean>('check_tun');
      const status = await checkTunFunc();
      setUiToggleState(status);
      setRealTextState(status);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    const getCfg = callable<[], { sess: string; mac: string; ip: string }>('get_uu_config');
    getCfg()
      .then((c) => {
        setSess(c.sess || "");
        if (c.mac) setMsg(`本机设备 mac: ${c.mac}`);
      })
      .catch((e) => console.error(e));

    fetchRealStatus();
    const localListener = (isConnected: boolean) => {
      setUiToggleState(isConnected);
      setRealTextState(isConnected);
    };
    addEventListener("uu_status_change", localListener);
    return () => {
      removeEventListener("uu_status_change", localListener);
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, []);

  // 输入即存：停顿 600ms 后自动写入后端，开关随时可用最新 sess
  const onSessChange = (value: string) => {
    setSess(value);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        const saveCfg = callable<[string], { ok: boolean }>('save_uu_config');
        await saveCfg(value.trim());
        setMsg("sess 已保存");
      } catch (e) {
        console.error(e);
      }
    }, 600);
  };

  // 一个开关控制启停：开＝uu_start，关＝uu_stop
  const toggleAcc = async (turnOn: boolean) => {
    if (busy) return;
    if (!sess.trim() && turnOn) {
      toaster.toast({ title: "Are U OK", body: "请先填入 sess" });
      return;
    }
    setBusy(true);
    setUiToggleState(turnOn);
    setRealTextState(turnOn);
    setMsg(turnOn ? "正在开启加速..." : "正在停止加速...");
    try {
      const fn = callable<[], { ok?: boolean; message?: string; status?: string }>(
        turnOn ? 'uu_start' : 'uu_stop'
      );
      const r = await fn();
      const text = r.message || `状态: ${r.status || 'unknown'}`;
      setMsg(text);
      toaster.toast({ title: "Are U OK", body: text });
      if (r && r.ok === false) {
        setUiToggleState(!turnOn);
        setRealTextState(!turnOn);
      } else {
        // 云端下发到网卡有 3~5 秒延迟，稍后回读一次真实状态
        setTimeout(fetchRealStatus, 4500);
      }
    } catch (e) {
      const text = "调用失败: " + String(e);
      setMsg(text);
      toaster.toast({ title: "Are U OK", body: text });
      setUiToggleState(!turnOn);
      setRealTextState(!turnOn);
    }
    setBusy(false);
  };

  const handleMonitorToggle = async (enabled: boolean) => {
    setMonitorEnabled(enabled);
    localStorage.setItem("areuok_monitor_enabled", enabled.toString());
    try {
      const setBackendStatus = callable<[boolean], void>('set_monitor_enabled');
      await setBackendStatus(enabled);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <>
      <PanelSection title="UU 云端加速">
        <PanelSectionRow>
          <TextField
            label="手机端 sess（约 15 天有效）"
            value={sess}
            onChange={(e: any) => onSessChange(e?.target?.value ?? e ?? "")}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label={busy ? "处理中..." : "加速开关"}
            description={realTextState ? "已连接 (TUN 虚拟网卡活跃)" : "未连接"}
            checked={uiToggleState}
            onChange={(v: boolean) => toggleAcc(!!v)}
          />
        </PanelSectionRow>
        {msg ? (
          <PanelSectionRow>
            <div style={{ fontSize: "11px", opacity: 0.7, wordBreak: "break-all" }}>{msg}</div>
          </PanelSectionRow>
        ) : null}
      </PanelSection>

      <PanelSection title="ARE U OK 状态监控">
        <PanelSectionRow>
          <ToggleField
            label="后台状态监听"
            description={monitorEnabled ? "已开启 (状态变化时自动通知)" : "已关闭 (不再后台耗电)"}
            checked={monitorEnabled}
            onChange={handleMonitorToggle}
          />
        </PanelSectionRow>
      </PanelSection>
    </>
  );
};

export default definePlugin((serverApi) => {
  console.log("🔥 AreUOK: 插件环境初始化");

  const globalListener = (isConnected: boolean) => {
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
  const setBackendStatus = callable<[boolean], void>('set_monitor_enabled');
  setBackendStatus(initialEnabled === "true").catch(console.error);

  return {
    title: <div className={staticClasses.Title}>ARE U OK</div>,
    content: (
      <>
        <UUContent />
      </>
    ),
    icon: <FaBolt />,
    onDismount() {
      removeEventListener("uu_status_change", globalListener);
    },
  };
});
