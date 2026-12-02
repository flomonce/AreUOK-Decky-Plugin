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

type Game = { game_id: string; game_name: string; aliases?: string; icon?: string; is_hot?: boolean };
type Zone = { zone_id: string; zone_name: string };
type Server = { server_id: string; server_name: string };
// acc_node 只来自后端合并的加速实况（/api/acc-detail），用户没手动选线路时才有
type AccNode = { name?: string; line_name?: string; latency?: number; score?: string };
type Current = {
  game_id?: string;
  game_name?: string;
  zone_id?: string;
  zone_name?: string;
  server_id?: string;
  server_name?: string;
  acc_status?: string;
  offline?: boolean;
  source?: "saved" | "acc_detail" | "local";
  acc_node?: AccNode;
  stale?: boolean;
  // 后端对"上次线路已不可用"的处理结果，见 main.py get_routes
  picked?: "saved" | "zone_fallback" | "first" | "";
  disconnected?: boolean;
  reason?: string;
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
  // 草稿态：编辑时不碰 sess 本体，只有保存成功才写回。
  const [sessDraft, setSessDraft] = useState("");
  // 行内提示：ok=已保存，err=保存失败，空=不显示。不弹 toast。
  const [sessMsg, setSessMsg] = useState<"" | "ok" | "err">("");
  const [busyZone, setBusyZone] = useState(false);
  // 打开弹窗时必须先知道"当前在用哪个线路"，否则会把空 state 当默认值渲染。
  // routeLoading 期间不显示"没有匹配的游戏"这类结论性文案，routeErr 表示没读到。
  const [routeLoading, setRouteLoading] = useState(true);
  const [routeErr, setRouteErr] = useState(false);
  // 后端发现"上次线路在新列表里不存在"时会改选/断开，这里把原因摆出来，
  // 否则用户只会看到线路莫名其妙变了。
  const [routeNote, setRouteNote] = useState("");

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

  // 当前线路（打开弹窗时定位选中项）。
  // 后端 get_current_route 现在只读本地（config.json 的 last_game +
  // gamelist 缓存），返回是同步级的，所以弹窗一打开就有真实的
  // zone_id / server_id，保存按钮直接可点，断网时也一样。
  useEffect(() => {
    let alive = true;
    const getCur = callable<[], { ok: boolean; current: Current }>("get_current_route");
    getCur()
      .then((r) => {
        if (!alive) return;
        const c = (r && r.current) || {};
        if (c.game_id) {
          setGame({ game_id: c.game_id, game_name: c.game_name || "" });
          setZoneId(c.zone_id || "");
          setServerId(c.server_id || "");
          setQ(c.game_name || "");
          if (c.reason) setRouteNote(c.reason);
        } else if (!(r && r.ok)) {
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
  useEffect(() => {
    if (!game) return;
    let alive = true;
    setBusyZone(true);
    // 换游戏/换线路时先清掉上一次的列表，避免慢网下旧分区和"加载中"同时出现
    setZones([]);
    setServers({});
    const getRoutes = callable<[string], { ok: boolean; zones: Zone[]; servers: Record<string, Server[]>; current?: Current; message?: string }>("get_routes");
    getRoutes(game.game_id)
      .then((r) => {
        if (!alive) return;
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
          const backendServer =
            backendZone && (sv[backendZone] || []).some((s) => s.server_id === c.server_id)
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
  // 空态推荐：没选游戏、也没输入时，用已经加载在内存里的游戏库凑一份
  // 常用游戏，绝不为了这个再发请求。官方 is_hot 只有个位数，优先用它，
  // 不够就从库里补足。
  const suggestions = useMemo(() => {
    const hot = games.filter((g) => g.is_hot).slice(0, 12);
    if (hot.length >= 12) return hot;
    const seen = new Set(hot.map((g) => g.game_id));
    const fill = games.filter((g) => !seen.has(g.game_id)).slice(0, 12 - hot.length);
    return hot.concat(fill);
  }, [games]);
  // 与手机 App 一致：必须选到具体服务器才能保存，不接受空 server_id
  const canSave = !!(game && zoneId && serverId);

  // 保存 sess：成功才写回本体并显示"已保存"，失败保持编辑态并报红。
  // 这里不发通知——通知开关只管加速启停，sess 保存不占用它（问题 2）。
  const saveSess = async (value: string): Promise<boolean> => {
    try {
      const saveCfg = callable<[string], { ok: boolean }>("save_uu_config");
      const r = await saveCfg(value.trim());
      if (r && r.ok) {
        setSess(value.trim());
        setSessMsg("ok");
        return true;
      }
      setSessMsg("err");
      return false;
    } catch (e) {
      setSessMsg("err");
      return false;
    }
  };

  // 行内提示 1.5 秒后自动消失，不需要用户手动清。
  useEffect(() => {
    if (!sessMsg) return;
    const t = setTimeout(() => setSessMsg(""), 1500);
    return () => clearTimeout(t);
  }, [sessMsg]);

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
        // 把后端带回的最终记录交给面板，省掉"关窗后再等 800ms 刷新"那一步
        closeModal(r.current);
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
  const renderGameRow = (g: Game) => (
    <Focusable
      key={g.game_id}
      onActivate={() => selectGame(g)}
      onClick={() => selectGame(g)}
      style={{ padding: "8px 10px", borderRadius: "6px", background: "rgba(255,255,255,0.08)", fontSize: "13px" }}
    >
      {g.game_name}
    </Focusable>
  );

  const selectGame = (g: Game) => {
    setGame(g);
    setQ(g.game_name);
    setZoneId("");
    setServerId("");
  };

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

        {/* sess：默认只显示打码值，点「编辑」才出现文本框；编辑中只有「保存」。
            不保存想放弃，直接关掉这个弹窗（草稿只在保存成功时才写回本体）。
            严禁加 onBlur：它会抢在保存按钮的 click 之前关掉编辑态，
            导致"按了保存却弹回编辑态"，而且点任意别处都会被动保存。 */}
        <Focusable style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", opacity: 0.8 }}>
          <span>手机端sess</span>
          {sessEditing ? (
            <Focusable style={{ flex: 1 }}>
              <TextField
                value={sessDraft}
                onChange={(e: any) => setSessDraft(e?.target?.value ?? e ?? "")}
              />
            </Focusable>
          ) : (
            <span style={{ flex: 1, fontFamily: "monospace" }}>
              {sess ? sess.slice(0, 8) + "……" + sess.slice(-4) : "未设置"}
            </span>
          )}
          {sessMsg === "ok" ? (
            <span style={{ fontSize: 11, color: "#7ee787" }}>已保存</span>
          ) : sessMsg === "err" ? (
            <span style={{ fontSize: 11, color: "#ffb4b4" }}>保存失败</span>
          ) : null}
          {sessEditing ? (
            <DialogButton
              style={{ width: "auto", minWidth: "auto", padding: "4px 12px", fontSize: "12px" }}
              focusable
              onClick={async () => {
                // 成功才回到打码显示；失败留在编辑态，直接改了重试
                if (await saveSess(sessDraft)) setSessEditing(false);
              }}
            >
              保存
            </DialogButton>
          ) : (
            <DialogButton
              style={{ width: "auto", minWidth: "auto", padding: "4px 12px", fontSize: "12px" }}
              focusable
              onClick={() => {
                setSessDraft(sess);
                setSessMsg("");
                setSessEditing(true);
              }}
            >
              编辑
            </DialogButton>
          )}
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

        {routeNote ? (
          <div style={{ fontSize: "12px", color: "#ffd27d" }}>{routeNote}</div>
        ) : null}

        {loading ? (
          <div style={{ fontSize: "12px", opacity: 0.7 }}>正在加载游戏库…</div>
        ) : err ? (
          <div style={{ fontSize: "12px", color: "#ffb4b4" }}>{err}</div>
        ) : null}

        {/* 游戏选择区：三段式，任何时候都必须有一块可见内容。
            旧版只在 q 非空时渲染，空态（game=null、q=""）整块消失，
            用户看到的就是"游戏选择区没了"。 */}
        {!game && !loading ? (
          <Focusable style={{ maxHeight: "220px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "2px" }}>
            {q.trim() ? (
              results.length === 0 ? (
                <div style={{ fontSize: "12px", opacity: 0.7 }}>没有匹配的游戏</div>
              ) : (
                results.map(renderGameRow)
              )
            ) : routeLoading ? (
              <div style={{ fontSize: "12px", opacity: 0.7 }}>正在读取当前线路…</div>
            ) : (
              <>
                <div style={{ fontSize: "12px", opacity: 0.7, marginBottom: "4px" }}>
                  {routeErr
                    ? "没读到当前线路（网络或 sess 可能有问题），先选一个游戏试试"
                    : `常用游戏（共 ${games.length} 款，上面的搜索框可查全部）`}
                </div>
                {suggestions.length === 0 ? (
                  <div style={{ fontSize: "12px", opacity: 0.7 }}>游戏库为空，点下方保存前先在上面搜索游戏</div>
                ) : (
                  suggestions.map(renderGameRow)
                )}
              </>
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

            {/* 慢网时分区没回来，不能留白：给明确占位，让用户知道是在等而不是"没得选" */}
            {busyZone && zones.length === 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px", opacity: 0.6 }}>
                <div style={{ fontSize: "12px" }}>线路读取中，请稍候…</div>
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    style={{ height: "18px", borderRadius: "6px", background: "rgba(255,255,255,0.12)", width: `${78 - i * 12}%` }}
                  />
                ))}
              </div>
            ) : null}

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
          <DialogButton style={{ width: "100px" }} focusable onClick={() => closeModal()}>
            取消
          </DialogButton>
          {busyZone && zones.length === 0 ? (
            <div style={{ alignSelf: "center", fontSize: "11px", opacity: 0.6 }}>分区加载中</div>
          ) : null}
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

  // 初值给 true（新装用户应该收到通知），挂载后立刻用后端值覆盖一次。
  // 绝不用 localStorage：那是上一版"每次加载压过配置文件"的元凶。
  const [monitorEnabled, setMonitorEnabled] = useState(true);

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
      const getCur = callable<[], { ok: boolean; current: Current; stale?: boolean }>("get_current_route");
      const r = await getCur();
      const c = (r && r.current) || {};
      if (c.game_id) {
        // 带 stale 标记：数据是旧快照时，面板文案要说明，而不是装作最新
        setCurrent({ ...c, stale: !!(r && r.stale) });
      } else {
        // 一条来源都没有才清空；读失败但本地有记录时后端会带回来，不会走到这里
        setCurrent({});
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    // 与 1.1 版一致：面板打开即自查一次，开关从默认 OFF 跳到真实状态，
    // 这个"动一下"就是"确实查过了"的反馈，是有意保留的。
    fetchRealStatus();
    fetchCurrent();
    // 通知开关：用后端持久化的值覆盖前端的默认 true，只读一次，不回写。
    const getNotify = callable<[], boolean>("get_monitor_enabled");
    getNotify()
      .then((v) => typeof v === "boolean" && setMonitorEnabled(v))
      .catch(console.error);
    const localListener = (isConnected: boolean) => {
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
        // 启停已经把线路快照写进本地，直接重读即可，不用再等云端。
        fetchCurrent();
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
    try {
      const setBackendStatus = callable<[boolean], void>("set_monitor_enabled");
      await setBackendStatus(enabled);
    } catch (e) {
      // 后端没写成功就回弹，避免界面显示"已关"但实际还在弹通知
      setMonitorEnabled(!enabled);
      console.error(e);
    }
  };

  const openRoute = () => {
    const modal = showModal(
      <RouteModal
        closeModal={(saved?: Current) => {
          modal.Close();
          if (saved && saved.game_id) {
            // 保存成功时后端把最终记录随返回值带回来了，直接用，不再等 800ms
            // 去二次请求。云端记录落库有延迟，那 800ms 原本就是在赌这个。
            setCurrent(saved);
          } else {
            // 未保存就关：立刻刷新一次，看看这段期间线路有没有被别人改过
            fetchCurrent();
          }
        }}
      />
    );
  };

  const line = lineOf(current);
  // 面板第二行三态：本地记录的线路 > 已选游戏未选线路 > 占位。
  // 线路完全来自本地快照，不再显示"云端实况节点"——那需要额外联网，
  // 而这里的原则是界面不主动查云端。
  const routeSub =
    line || (current.game_id ? "自动匹配" : "点击选择游戏与线路");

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
                {routeSub}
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

  // 这里以前有一句"读不到 localStorage 就写 true 并推给后端"，
  // 它会让配置文件里的 notify_enabled=false 在每次加载时被强制改回 true。
  // 现在由 UUContent 挂载后用 get_monitor_enabled 读回真实值，不再覆盖。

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
