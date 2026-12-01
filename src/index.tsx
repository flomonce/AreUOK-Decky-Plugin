// @ts-nocheck
import {
  definePlugin,
  staticClasses,
  PanelSection,
  PanelSectionRow,
  ToggleField,
  DialogButton,
  Focusable,
  ModalRoot,
  TextField,
  showModal,
} from "@decky/ui";
import { callable, addEventListener, removeEventListener, toaster } from "@decky/api";
import { FaBolt } from "react-icons/fa";
import { useState, useEffect, useRef, useMemo } from "react";

type Game = { game_id: string; game_name: string; aliases?: string; icon?: string };
type Zone = { zone_id: string; zone_name: string };
type Server = { server_id: string; server_name: string };
type Current = {
  game_id?: string;
  game_name?: string;
  zone_id?: string;
  zone_name?: string;
  server_id?: string;
  server_name?: string;
  acc_status?: string;
  offline?: boolean;
};

const lineOf = (c: Current) =>
  [c.zone_name, c.server_name].filter(Boolean).join(" · ");

// 通知节流：同一条消息在窗口期内只弹一次，互不相同的消息各自计时。
// 断网时狂按开关会一路走到失败分支，没有节流就会把屏幕刷满。
const TOAST_INTERVAL = 3000;
const lastToastAt: Record<string, number> = {};

const toastOnce = (body: string, icon?: any) => {
  const key = body || "";
  const now = Date.now();
  if (lastToastAt[key] && now - lastToastAt[key] < TOAST_INTERVAL) {
    return false;
  }
  lastToastAt[key] = now;
  toaster.toast({ title: "Are U OK", body, ...(icon ? { icon } : {}) });
  return true;
};

// 搜索：游戏名、别名串（含拼音 anhei / 缩写 dbl4）、game_id 前缀
const matchGames = (games: Game[], q: string, limit = 20): Game[] => {
  const kw = q.trim().toLowerCase();
  if (!kw) return [];
  const exact: Game[] = [];
  const loose: Game[] = [];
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
    if ((g.game_id || "").startsWith(kw)) loose.push(g);
  }
  return exact.concat(loose).slice(0, limit);
};

// ---------------- 线路配置弹窗 ----------------

const RouteModal = ({ closeModal }) => {
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [game, setGame] = useState<Game | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [servers, setServers] = useState<Record<string, Server[]>>({});
  const [zoneId, setZoneId] = useState("");
  const [serverId, setServerId] = useState("");
  const [saving, setSaving] = useState(false);
  const [sess, setSess] = useState("");
  const [sessEditing, setSessEditing] = useState(false);
  const [busyZone, setBusyZone] = useState(false);

  useEffect(() => {
    const getCfg = callable<[], { sess: string }>("get_uu_config");
    getCfg()
      .then((c) => setSess(c.sess || ""))
      .catch(() => {});
    const getGames = callable<[], { ok: boolean; games: Game[]; message?: string }>("get_games");
    getGames()
      .then((r) => {
        if (r && r.ok) setGames(r.games || []);
        else setErr((r && r.message) || "游戏库拉取失败");
      })
      .catch((e) => setErr(String(e)))
      .finally(() => setLoading(false));
  }, []);

  // 当前线路（打开弹窗时定位选中项）
  useEffect(() => {
    const getCur = callable<[], { ok: boolean; current: Current }>("get_current_route");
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
      .catch(() => {});
  }, []);

  // 选了游戏就拉它的分区表
  useEffect(() => {
    if (!game) return;
    let alive = true;
    setBusyZone(true);
    const getRoutes = callable<[string], { ok: boolean; zones: Zone[]; servers: Record<string, Server[]>; message?: string }>("get_routes");
    getRoutes(game.game_id)
      .then((r) => {
        if (!alive) return;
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
        } else {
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

  const results = useMemo(() => matchGames(games, q), [games, q]);
  const curServers = useMemo(() => servers[zoneId] || [], [servers, zoneId]);
  // 与手机 App 一致：必须选到具体服务器才能保存，不接受空 server_id
  const canSave = !!(game && zoneId && serverId);

  const saveSess = async (value: string) => {
    setSess(value);
    const saveCfg = callable<[string], { ok: boolean }>("save_uu_config");
    await saveCfg(value.trim()).catch(() => {});
    toastOnce("sess 已保存");
  };

  const doSave = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const setRoute = callable<any, any>("set_route");
      const r = await setRoute(game.game_id, zoneId, serverId, true);
      if (r && r.ok) {
        // 成功不弹：改线路会引发隧道重建，启停由后台 uu_status_change 通知，
        // 这里再弹一条就重叠了。只有"重新开启失败"这种异常才需要说。
        if (r.stopped && !r.restarted) {
          toastOnce("线路已保存，但重新开启加速失败");
        }
        closeModal();
      } else {
        toastOnce((r && r.message) || "保存失败");
      }
    } catch (e) {
      toastOnce("保存失败: " + String(e));
    }
    setSaving(false);
  };

  // 选中态用蓝色实心。焦点环是 Decky 用 box-shadow 画的，和内联 background
  // 不冲突，所以不设 noFocusRing，保留系统焦点提示。
  const chipStyle = (on: boolean) => ({
    padding: "6px 12px",
    borderRadius: "20px",
    fontSize: "13px",
    background: on ? "rgba(59,130,246,0.85)" : "rgba(255,255,255,0.12)",
    color: "#fff",
    cursor: "pointer",
  });

  return (
    <ModalRoot closeModal={closeModal}>
      <div
        style={{
          padding: "0 16px 16px 16px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          // 内容超高时允许滚动，否则手柄焦点移到下方按钮时看不到它
          maxHeight: "72vh",
          overflowY: "auto",
        }}
      >
        <div style={{ fontSize: "16px", fontWeight: 600 }}>线路配置</div>

        {/* sess：有值只显示一部分，点编辑才展开。整行做成焦点组，
            编辑按钮才能被手柄选中。 */}
        <Focusable style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", opacity: 0.8 }}>
          <span>sess</span>
          {sessEditing ? (
            <Focusable style={{ flex: 1 }}>
              <TextField
                value={sess}
                onChange={(e: any) => setSess(e?.target?.value ?? e ?? "")}
                onBlur={() => {
                  setSessEditing(false);
                  saveSess(sess);
                }}
              />
            </Focusable>
          ) : (
            <span style={{ flex: 1, fontFamily: "monospace" }}>
              {sess ? sess.slice(0, 8) + "……" + sess.slice(-4) : "未设置"}
            </span>
          )}
          <DialogButton
            style={{ width: "auto", minWidth: "auto", padding: "4px 12px", fontSize: "12px" }}
            focusable
            onClick={() => {
              if (sessEditing) {
                setSessEditing(false);
                saveSess(sess);
              } else {
                setSessEditing(true);
              }
            }}
          >
            {sessEditing ? "保存" : "编辑"}
          </DialogButton>
        </Focusable>

        {/* 搜索框：入口 */}
        <Focusable>
          <TextField
            label="搜索游戏"
            value={q}
            onChange={(e: any) => {
              const v = e?.target?.value ?? e ?? "";
              setQ(v);
              if (game && v !== game.game_name) setGame(null);
            }}
          />
        </Focusable>

        {loading ? (
          <div style={{ fontSize: "12px", opacity: 0.7 }}>正在加载游戏库…</div>
        ) : err ? (
          <div style={{ fontSize: "12px", color: "#ffb4b4" }}>{err}</div>
        ) : null}

        {/* 搜索结果 */}
        {!game && q.trim() && !loading ? (
          <Focusable style={{ maxHeight: "220px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "2px" }}>
            {results.length === 0 ? (
              <div style={{ fontSize: "12px", opacity: 0.7 }}>没有匹配的游戏</div>
            ) : (
              results.map((g) => (
                <Focusable
                  key={g.game_id}
                  onActivate={() => {
                    setGame(g);
                    setQ(g.game_name);
                    setZoneId("");
                    setServerId("");
                  }}
                  onClick={() => {
                    setGame(g);
                    setQ(g.game_name);
                    setZoneId("");
                    setServerId("");
                  }}
                  style={{ padding: "8px 10px", borderRadius: "6px", background: "rgba(255,255,255,0.08)", fontSize: "13px" }}
                >
                  {g.game_name}
                </Focusable>
              ))
            )}
          </Focusable>
        ) : null}

        {/* 已选游戏 → 分区 → 服务器 */}
        {game ? (
          <>
            <div style={{ fontSize: "12px", opacity: 0.7 }}>
              游戏：<b style={{ opacity: 1 }}>{game.game_name}</b>
              {busyZone ? " （加载分区…）" : ""}
            </div>

            {zones.length > 0 ? (
              <div>
                <div style={{ fontSize: "12px", opacity: 0.7, marginBottom: "6px" }}>分区</div>
                <Focusable style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {zones.map((z) => (
                    <Focusable
                      key={z.zone_id}
                      onActivate={() => {
                        setZoneId(z.zone_id);
                        // 选完分区立即选中该分区第一个服务器，避免出现"分区已选
                        // 但服务器为空"的中间态（后端也不接受空服务器）
                        setServerId((servers[z.zone_id] || [])[0]?.server_id || "");
                      }}
                      onClick={() => {
                        setZoneId(z.zone_id);
                        setServerId((servers[z.zone_id] || [])[0]?.server_id || "");
                      }}
                      style={chipStyle(zoneId === z.zone_id)}
                    >
                      {z.zone_name}
                    </Focusable>
                  ))}
                </Focusable>
              </div>
            ) : null}

            {zoneId && curServers.length > 0 ? (
              <div>
                <div style={{ fontSize: "12px", opacity: 0.7, marginBottom: "6px" }}>服务器</div>
                <Focusable style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {curServers.map((s) => (
                    <Focusable
                      key={s.server_id}
                      onActivate={() => setServerId(s.server_id)}
                      onClick={() => setServerId(s.server_id)}
                      style={chipStyle(serverId === s.server_id)}
                    >
                      {s.server_name}
                    </Focusable>
                  ))}
                </Focusable>
              </div>
            ) : null}

            {zoneId && curServers.length === 0 && !busyZone ? (
              <div style={{ fontSize: "12px", opacity: 0.7 }}>该分区没有可选服务器，换个分区或游戏</div>
            ) : null}
          </>
        ) : null}

        {/* 底部按钮必须包在 Focusable 里建立焦点组，否则手柄焦点流到不了这里。
            DialogButton 自带 focusable，外面不要再套一层 Focusable，否则会出现
            两个重复的焦点停靠点。内容超出可视区时可以滚动，保证能移到这里。 */}
        <Focusable style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "4px" }}>
          <DialogButton style={{ width: "100px" }} focusable onClick={closeModal}>
            取消
          </DialogButton>
          <DialogButton
            style={{ width: "100px" }}
            focusable
            disabled={!canSave || saving}
            onClick={doSave}
          >
            {saving ? "保存中…" : "保存"}
          </DialogButton>
        </Focusable>
      </div>
    </ModalRoot>
  );
};

// ---------------- 主面板 ----------------

const UUContent = () => {
  const [busy, setBusy] = useState(false);
  // 供事件监听器读取"当前是否正在操作"。事件回调闭包捕获不到最新 busy，
  // 用 ref 保证判断实时。
  const busyRef = useRef(false);
  const [uiToggleState, setUiToggleState] = useState(false);
  const [realTextState, setRealTextState] = useState(false);
  const [current, setCurrent] = useState<Current>({});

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
      const checkTunFunc = callable<[], boolean>("check_tun");
      const status = await checkTunFunc();
      setUiToggleState(status);
      setRealTextState(status);
    } catch (e) {
      console.error(e);
    }
  };

  // 操作后回读真实状态（沿用 1.1 版思路）：云端下发到隧道建立有 3~5 秒延迟，
  // 所以在窗口期内反复查本地 tun，直到和期望一致；超时不一致就把开关弹回去。
  // 这里写的开关是"你这次操作的结果"，后台事件不参与，避免两边互拨。
  const verifyTun = async (expected: boolean, timeoutMs = 12000) => {
    const checkTunFunc = callable<[], boolean>("check_tun");
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        const actual = await checkTunFunc();
        if (actual === expected) {
          setUiToggleState(actual);
          setRealTextState(actual);
          return actual;
        }
      } catch (e) {
        console.error(e);
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    // 超时仍未达到期望：以真实 tun 状态为准，开关自动回弹
    let actual = !expected;
    try {
      actual = await checkTunFunc();
    } catch (e) {
      console.error(e);
    }
    setUiToggleState(actual);
    setRealTextState(actual);
    return actual;
  };

  const fetchCurrent = async () => {
    try {
      const getCur = callable<[], { ok: boolean; current: Current }>("get_current_route");
      const r = await getCur();
      setCurrent((r && r.current) || {});
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    // 与 1.1 版一致：面板打开即自查一次，开关从默认 OFF 跳到真实状态，
    // 这个"动一下"就是"确实查过了"的反馈，是有意保留的。
    fetchRealStatus();
    fetchCurrent();
    const localListener = (isConnected: boolean) => {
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

  const toggleAcc = async (turnOn: boolean) => {
    if (busy) return;
    busyRef.current = true;
    setBusy(true);
    setUiToggleState(turnOn);
    setRealTextState(turnOn);
    try {
      const fn = callable<[], { ok?: boolean; message?: string; status?: string }>(
        turnOn ? "uu_start" : "uu_stop"
      );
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
          const sm = showModal(<RouteModal closeModal={() => sm.Close()} />);
        }
      } else {
        // 云端收下了：回读真实 tun，隧道没起来就把开关弹回。
        // 启停成功由后台 uu_status_change 通知；但"云端说成功、隧道却没建立"
        // 这种失败不会有启停事件，必须自己弹，否则你看不到原因。
        const actual = await verifyTun(turnOn);
        if (actual !== turnOn) {
          toastOnce(turnOn ? "开启失败，隧道未建立" : "停止未生效，隧道仍在");
        }
        setTimeout(fetchCurrent, 1500);
      }
    } catch (e) {
      const text = "调用失败: " + String(e);
      toastOnce(text);
      setUiToggleState(!turnOn);
      setRealTextState(!turnOn);
    }
    busyRef.current = false;
    setBusy(false);
  };

  const handleMonitorToggle = async (enabled: boolean) => {
    setMonitorEnabled(enabled);
    localStorage.setItem("areuok_monitor_enabled", enabled.toString());
    try {
      const setBackendStatus = callable<[boolean], void>("set_monitor_enabled");
      await setBackendStatus(enabled);
    } catch (e) {
      console.error(e);
    }
  };

  const openRoute = () => {
    const modal = showModal(
      <RouteModal
        closeModal={() => {
          modal.Close();
          setTimeout(fetchCurrent, 800);
        }}
      />
    );
  };

  const line = lineOf(current);

  return (
    <>
      <PanelSection title="UU 云端加速">
        <PanelSectionRow>
          <Focusable
            onClick={openRoute}
            onActivate={openRoute}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "10px 12px",
              borderRadius: "8px",
              background: "rgba(255,255,255,0.1)",
              cursor: "pointer",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 }}>
              <div style={{ fontSize: "14px", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {current.game_name || "未选择游戏"}
              </div>
              <div style={{ fontSize: "12px", opacity: 0.7, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {line || (current.game_id ? "自动匹配" : "点击选择游戏与线路")}
              </div>
            </div>
            <div style={{ fontSize: "18px", opacity: 0.5, marginLeft: "8px" }}>›</div>
          </Focusable>
        </PanelSectionRow>

        <PanelSectionRow>
          <ToggleField
            label={busy ? "处理中..." : "加速开关"}
            description={realTextState ? "已连接 (TUN 虚拟网卡活跃)" : "未连接"}
            checked={uiToggleState}
            onChange={(v: boolean) => toggleAcc(!!v)}
          />
        </PanelSectionRow>

        <PanelSectionRow>
          <ToggleField
            label="状态通知"
            description={
              monitorEnabled
                ? "已开启 (加速启停时弹通知)"
                : "已关闭 (仍会跟踪状态，只是不弹通知)"
            }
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

  // 后台启停通知：唯一的状态来源，不节流。真实的隧道建立/断开本来就不会连发，
  // 需要节流的是"操作失败"那类，那部分走 toastOnce。
  // notify 由后端按"通知开关"给出：关着时只更新状态、不弹 toast。
  const globalListener = (isConnected: boolean, route?: string, notify?: boolean) => {
    if (notify === false) return;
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
  const setBackendStatus = callable<[boolean], void>("set_monitor_enabled");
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
