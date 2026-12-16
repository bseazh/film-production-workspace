function isActionRow(r) {
  const v = r?.fields?.special_dept;
  return typeof v === "string" && v.includes("动作");
}
// 是否为"密度戏" (晨/昏)
function isDensityRow(r) {
  const v = r?.fields?.tod;
  return v === "晨" || v === "昏";
}

function computeOverviewStats(rows) {
  const live = rows.filter((r) => !r.discarded);
  const tally = (filter) => {
    const arr = live.filter(filter);
    return { count: arr.length, pages: sumPages(arr) };
  };
  return {
    total:    tally(() => true),
    day:      tally((r) => r.fields.tod === "日"),
    night:    tally((r) => r.fields.tod === "夜"),
    density:  tally(isDensityRow),
    interior: tally((r) => (r.fields.io || "").startsWith("内")),
    exterior: tally((r) => (r.fields.io || "").startsWith("外")),
    action:   tally(isActionRow),
  };
}

// 按 tag 维度统计 schedule 内每组的场数/页数/天数 + 均量
// 返回数组,每项: { groupLabel, count, pages, days, avgScenes, avgPages }
function computeScheduleStats(schedule, master) {
  const groups = schedule?.groups || [];
  const tags = schedule?.tags || [];
  const tagsById = new Map(tags.map((t) => [t.id, t]));
  const rowsById = new Map(
    (master?.rows || [])
      .filter((r) => !r.discarded)
      .map((r) => [r.id, r])
  );

  const buckets = new Map();
  for (const g of groups) {
    const k = g.tagId || "";
    if (!buckets.has(k)) buckets.set(k, { days: 0, sceneIds: new Set() });
    const b = buckets.get(k);
    b.days += 1;
    for (const sid of g.sceneIds || []) b.sceneIds.add(sid);
  }
  const order = [];
  const seen = new Set();
  for (const g of groups) {
    const k = g.tagId || "";
    if (!seen.has(k)) { seen.add(k); order.push(k); }
  }
  const sortedKeys = order.filter((k) => k !== "").concat(order.includes("") ? [""] : []);

  return sortedKeys.map((k) => {
    const b = buckets.get(k);
    const sceneRows = [...b.sceneIds].map((sid) => rowsById.get(sid)).filter(Boolean);
    const count = sceneRows.length;
    const pages = sumPages(sceneRows);
    const days = b.days;
    return {
      tagKey: k,
      groupLabel: k ? (tagsById.get(k)?.name || "(未知组别)") : "未分组",
      count,
      pages,
      days,
      avgScenes: days > 0 ? count / days : 0,
      avgPages: days > 0 ? pages / days : 0,
    };
  });
}

function SynopsisView({ master, profile, roleSchedule, projectName, schedule }) {
  const overview = useMemo(() => computeOverviewStats(master.rows || []), [master.rows]);
  const sceneGroups = useMemo(() => groupByScene(master.rows || []), [master.rows]);
  const roleStats = useRoleStats({ master, schedule: { groups: [], sceneState: {} }, roleSchedule, profile });

  const scheduleStats = useMemo(
    () => computeScheduleStats(schedule || { groups: [], tags: [] }, master),
    [schedule, master]
  );

  const fmtPg = (p) => p === 0 ? "0" : pageDisp(p);
  const overviewRows = [
    { idx: 1, name: "总场数/总页数", count: overview.total.count, pages: overview.total.pages },
    { idx: 2, name: "日戏",   count: overview.day.count,       pages: overview.day.pages },
    { idx: 3, name: "夜戏",   count: overview.night.count,     pages: overview.night.pages },
    { idx: 4, name: "密度戏", count: overview.density.count,   pages: overview.density.pages, hint: "光景为「晨」「昏」" },
    { idx: 5, name: "内景",   count: overview.interior.count,  pages: overview.interior.pages },
    { idx: 6, name: "外景",   count: overview.exterior.count,  pages: overview.exterior.pages },
    { idx: 7, name: "动作戏", count: overview.action.count,    pages: overview.action.pages, hint: "特拍提示含「动作」" },
  ];

  const sceneRows = useMemo(() => {
    return sceneGroups
      .filter((g) => !g.isOS && !g.isDiscarded)
      .map((g, i) => ({
        idx: i + 1,
        name: g.key,
        count: g.rows.length,
        pages: g.pagesInt,
      }));
  }, [sceneGroups]);

  const onExport = async () => {
    try {
      const resp = await apiPost("/api/export_synopsis", {});
      if (resp.error) throw new Error(resp.error);
      if (resp.filename) await triggerDownload(resp.filename);
      alert(`已导出: ${resp.relativePath || resp.filename}`);
    } catch (err) {
      alert("导出失败: " + (err.message || err));
    }
  };

  return (
    <div className="view-root sy-view">
      <div className="sy-top-bar">
        <span className="sy-top-title">《{projectName}》剧本概述</span>
        <button className="icon-btn primary" onClick={onExport}>导出剧本概述 Excel</button>
      </div>

      <div className="sy-section">
        <div className="sy-section-head sy-head-blue">剧本总数据</div>
        <table className="table sy-table">
          <thead>
            <tr><th style={{width:50}}>序号</th><th>类目</th><th style={{width:140}}>场数</th><th style={{width:140}}>页数</th><th>备注</th></tr>
          </thead>
          <tbody>
            {overviewRows.map((r) => (
              <tr key={r.name}>
                <td className="sy-num">{r.idx}</td>
                <td className="sy-name">{r.name}</td>
                <td className="sy-mono">{r.count != null ? `${r.count}#` : ""}</td>
                <td className="sy-mono">{r.pages != null ? `${fmtPg(r.pages)}页` : ""}</td>
                <td className="sy-dim">{r.hint || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 生产进度均量分析 — 当前大计划按组别(A组/B组/小分队)统计 */}
      <div className="sy-section">
        <div className="sy-section-head sy-head-blue">生产进度均量分析</div>
        {scheduleStats.length === 0 ? (
          <div className="sy-empty-tip">
            当前大计划没有任何天 — 请到「大计划」tab 排几天再回来。
          </div>
        ) : (
          <table className="table sy-table">
            <thead>
              <tr>
                <th>组别</th>
                <th style={{width:130}}>每天场数</th>
                <th style={{width:130}}>每天页数</th>
                <th style={{width:90}}>天数</th>
                <th style={{width:160}}>合计场×页</th>
              </tr>
            </thead>
            <tbody>
              {scheduleStats.map((s) => (
                <tr key={s.tagKey || "_none"}>
                  <td className="sy-name">{s.groupLabel}</td>
                  <td className="sy-mono">{s.avgScenes.toFixed(2)}#/天</td>
                  <td className="sy-mono">{s.avgPages.toFixed(2)}页/天</td>
                  <td className="sy-mono">{s.days}天</td>
                  <td className="sy-mono sy-dim">{s.count}场 / {fmtPg(s.pages)}页</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="sy-section">
        <div className="sy-section-head sy-head-green">主场景戏份分析</div>
        <table className="table sy-table">
          <thead>
            <tr><th style={{width:50}}>序号</th><th>主场景名称</th><th style={{width:140}}>场数</th><th style={{width:140}}>页数</th><th>备注</th></tr>
          </thead>
          <tbody>
            {sceneRows.map((r) => (
              <tr key={r.name}>
                <td className="sy-num">{r.idx}</td>
                <td className="sy-name">{r.name}</td>
                <td className="sy-mono">{r.count}#</td>
                <td className="sy-mono">{fmtPg(r.pages)}页</td>
                <td></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="sy-section">
        <div className="sy-section-head sy-head-pink">演员戏份分析</div>
        <table className="table sy-table">
          <thead>
            <tr><th style={{width:50}}>序号</th><th>角色名称</th><th style={{width:140}}>场数</th><th style={{width:140}}>页数</th><th style={{width:80}}>性别</th></tr>
          </thead>
          <tbody>
            {roleStats
              .slice()
              .sort((a, b) => b.totalScenes - a.totalScenes)
              .map((s, i) => (
                <tr key={s.label}>
                  <td className="sy-num">{i + 1}</td>
                  <td className="sy-name">{s.label}</td>
                  <td className="sy-mono">{s.totalScenes}#</td>
                  <td className="sy-mono">{fmtPg(s.totalPages)}页</td>
                  <td className={`sy-gender ${s.gender === "男" ? "male" : s.gender === "女" ? "female" : "unknown"}`}>
                    {s.gender || <span className="sy-dim">—</span>}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 销场 (Screenplay Burn-down) — scene-by-scene status table
// ---------------------------------------------------------------------------

function ScreenplayView({ master, schedule, profile, dispatch, onShowConfirm, selection }) {
  // 销场 本质是顺场表 + 状态/计划日/实拍日 3 列。状态和日期可直接写回大计划。
  const summary = useMemo(() => {
    const rows = master.rows || [];
    const by = { "未拍": 0, "已拍": 0, "增拍": 0, "补拍": 0, "重拍": 0, "甩戏": 0, "删场": 0 };
    for (const r of rows) {
      const status = r.discarded
        ? "删场"
        : ((schedule.sceneState || {})[r.id] || {}).status || "未拍";
      by[status] = (by[status] || 0) + 1;
    }
    return { total: rows.length, by };
  }, [master, schedule]);

  const rowsById = useMemo(() => {
    const m = new Map();
    for (const r of master.rows) m.set(r.id, r);
    return m;
  }, [master.rows]);

  return (
    <div className="view-root">
      <div className="sp-summary">
        <span>共 <b>{summary.total}</b> 场</span>
        <span className="sp-pill sp-shot">已拍 {summary.by["已拍"]}</span>
        <span className="sp-pill sp-added">增拍 {summary.by["增拍"]}</span>
        <span className="sp-pill sp-retake">补拍 {summary.by["补拍"]}</span>
        <span className="sp-pill sp-redo">重拍 {summary.by["重拍"]}</span>
        <span className="sp-pill sp-shuai">甩戏 {summary.by["甩戏"]}</span>
        <span className="sp-pill sp-untaken">未拍 {summary.by["未拍"]}</span>
        <span className="sp-pill sp-discard">删场 {summary.by["删场"]}</span>
      </div>

      <MasterTable
        master={master}
        profile={profile}
        dispatch={dispatch}
        onShowConfirm={onShowConfirm}
        selection={selection}
        schedule={schedule}
        showStatusColumns={true}
        hideStatuses={["未拍", "甩戏", "补拍", "重拍"]}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 生产进度 (Production Progress) — day-by-day report table with PDF upload
// ---------------------------------------------------------------------------

// Per-day cell that displays current forecast/historical weather and a 🔄
// button that fetches it from /api/weather. Errors are surfaced via the
// shared onError callback (parent shows a modal).
function WeatherCell({ value, mode, venue, date, onCommit, onError, disabled, tdClassName, tdStyle, tdOnMouseDown, tdOnMouseEnter, tdOnContextMenu }) {
  const [busy, setBusy] = useState(false);
  const venueEmpty = !venue || !venue.trim();
  const dateEmpty  = !date;
  const kindLabel = mode === "historical" ? "真实天气" : "预报天气";
  const refresh = async () => {
    // eslint-disable-next-line no-console
    console.log(`[weather] refresh mode=${mode} venue="${venue}" date="${date}"`);
    if (venueEmpty) {
      onError(kindLabel, "拍摄地为空 — 请先在大计划里给这一天的场次填上「实景地」后再刷新。\n提示：生产进度表的「拍摄地」列是自动汇总,只读;要改要去大计划改。");
      return;
    }
    if (dateEmpty) {
      onError(kindLabel, "日期为空 — 请先在大计划 banner 上选好这一天的拍摄日期。");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/weather", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ venue, date, mode }),
      });
      const ct = r.headers.get("content-type") || "";
      if (!ct.includes("application/json")) {
        const txt = await r.text();
        // eslint-disable-next-line no-console
        console.warn(`[weather] non-json response (HTTP ${r.status})`, txt.slice(0, 400));
        if (r.status === 404) {
          onError(kindLabel, "接口不存在 — 你运行的 viewer 还是旧版。请关闭当前终端窗口，重新双击「启动」载入新版代码。");
        } else {
          onError(kindLabel, `服务端返回非 JSON (HTTP ${r.status})\n${txt.slice(0, 200)}`);
        }
        return;
      }
      const data = await r.json();
      // eslint-disable-next-line no-console
      console.log(`[weather] ← ok=${data.ok} summary="${data.summary || ""}" reason="${data.reason || ""}"`);
      if (!r.ok || !data.ok) {
        onError(kindLabel, data.reason || `HTTP ${r.status}`);
        return;
      }
      onCommit(data.summary, data);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("[weather] fetch error", err);
      onError(kindLabel, String(err));
    } finally {
      setBusy(false);
    }
  };
  const btnTitle = venueEmpty
    ? "此行拍摄地为空 — 去大计划给这一天的场填实景地"
    : dateEmpty
    ? "此行日期为空 — 去大计划 banner 选日期"
    : (mode === "historical"
        ? "拉取和风历史天气（仅最近 10 天）"
        : "拉取高德预报天气（今天起 4 天内）");
  return (
    <td
      className={`pp-weather-cell ${tdClassName || ""} ${venueEmpty ? "pp-weather-noloc" : ""}`.trim()}
      style={tdStyle}
      onMouseDown={tdOnMouseDown}
      onMouseEnter={tdOnMouseEnter}
      onContextMenu={tdOnContextMenu}
      title={value || (venueEmpty ? "此行无拍摄地,无法获取天气" : "尚未获取,点击 🔄 刷新")}
    >
      <span className="pp-weather-text">{value || <span className="pp-weather-empty">{venueEmpty ? "无拍摄地" : "—"}</span>}</span>
      <button
        className="pp-weather-refresh"
        onClick={refresh}
        disabled={busy || disabled}
        title={btnTitle}
      >{busy ? "⟳" : "🔄"}</button>
    </td>
  );
}

// 生产进度表的列结构 — 用作选区/上色的列 id。每个 id 对应表里渲染的一格。
const PP_COLUMNS = [
  { id: "date",        label: "📅 拍摄日期", width: 130 },
  { id: "dayNum",      label: "D#",          width: 46  },
  { id: "tagGroup",    label: "🏷 组别",     width: 64  },
  { id: "location",    label: "📍 拍摄地",   width: 160 },
  { id: "forecast",    label: "🌤 预报天气", width: 130 },
  { id: "actual",      label: "🌡 真实天气", width: 130 },
  { id: "callTime",    label: "🚐 出工",     width: 82 },
  { id: "firstShot",   label: "🎬 第一镜",   width: 88 },
  { id: "wrapTime",    label: "🏁 收工",     width: 82 },
  { id: "workHours",   label: "⏱ 工时",     width: 74 },
  { id: "shootHours",  label: "🎥 拍摄h",    width: 78 },
  { id: "xsChangHao",     label: "✅ 销场场号" },
  { id: "shuaiLabels",    label: "↺ 甩/补/重 场号" },
  { id: "addDel",      label: "±  增删场号" },
  { id: "planScenes",  label: "计划场" },
  { id: "planPages",   label: "计划页" },
  { id: "doneScenes",  label: "完成场" },
  { id: "donePages",   label: "完成页" },
  { id: "planCumScenes", label: "累计计划场" },
  { id: "planCumPages",  label: "累计计划页" },
  { id: "doneCumScenes", label: "累计完成场" },
  { id: "doneCumPages",  label: "累计完成页" },
  { id: "editingMinutes", label: "✂ 剪辑时长(分)", width: 100 },
  { id: "siteNote",    label: "📝 场记备注" },
  { id: "personalNote",label: "✎ 个人备注" },
  { id: "upload",      label: "📎 日报" },
];

function ProductionProgressView({ master, schedule, profile, productionReports, viewStyles, ppSelection, dispatch, onShowConfirm }) {
  const [uploadingId, setUploadingId] = useState(null);
  const [uploadError, setUploadError] = useState(null);
  const [weatherError, setWeatherError] = useState(null);  // {kind, msg}
  const [noteModal, setNoteModal] = useState(null); // { groupId }

  const rows = useMemo(() => master.rows || [], [master]);
  const rowsById = useMemo(() => {
    const m = new Map();
    for (const r of rows) m.set(r.id, r);
    return m;
  }, [rows]);
  const groups = schedule.groups || [];
  const sceneState = schedule.sceneState || {};

  // Lookup 场号 → row (to reverse-resolve 甩戏 by shuaiFromDate)
  const sceneLabelOf = (r) =>
    r.fields.ji ? `${r.fields.ji}-${r.fields.chang}` : String(r.fields.chang || "");

  // Totals: active/discarded/added (增拍 counts separately in "增")
  const totals = useMemo(() => {
    const active = rows.filter((r) => !r.discarded);
    const discarded = rows.filter((r) => r.discarded);
    return {
      scenes: active.length,
      pages: sumPages(active),
      discardedScenes: discarded.length,
      discardedPages: sumPages(discarded),
    };
  }, [rows]);

  // Per-day stats
  const perDay = useMemo(() => {
    // 按日期计算天数 — 同日期共享天号
    const dateDayMap = {};
    const sortedDates = [...new Set(groups.map((g) => g.date).filter(Boolean))].sort();
    sortedDates.forEach((d, i) => { dateDayMap[d] = i + 1; });

    let planCum = 0, planPagesCum = 0, doneCum = 0, donePagesCum = 0;
    return groups.map((g) => {
      const sceneRows = (g.sceneIds || []).map((sid) => rowsById.get(sid)).filter(Boolean);
      const active = sceneRows.filter((r) => !r.discarded);
      const discardedInGroup = sceneRows.filter((r) => r.discarded);

      const planScenes = active.length;
      const planPages = sumPages(active);

      // 销场 = 状态 ∈ {已拍, 增拍}（已补拍/已重拍 已迁移为 已拍+reshootKind）
      const shotInGroup = active.filter((r) => {
        const s = (sceneState[r.id] || {}).status;
        return s === "已拍" || s === "增拍" || s === "已补拍" || s === "已重拍";
      });
      const doneScenes = shotInGroup.length;
      const donePages = sumPages(shotInGroup);

      planCum += planScenes; planPagesCum += planPages;
      doneCum += doneScenes; donePagesCum += donePages;

      // 销场场号 (带后缀标注)，增拍场次不计入销场
      const xsChangHao = shotInGroup
        .filter((r) => (sceneState[r.id] || {}).status !== "增拍")
        .map((r) => {
        const st = sceneState[r.id] || {};
        const lbl = sceneLabelOf(r);
        // reshootKind: "reshoot"→(补), "retake"→(重); also handle legacy 已补拍/已重拍
        const rk = st.reshootKind || (st.status === "已补拍" ? "reshoot" : st.status === "已重拍" ? "retake" : null);
        if (rk === "reshoot") return { label: lbl, type: "reshoot", reshootKind: "reshoot", sceneId: r.id };
        if (rk === "retake")  return { label: lbl, type: "retake",  reshootKind: "retake",  sceneId: r.id };
        return { label: lbl, type: "done", sceneId: r.id };
      });
      // 增删场号 列 = 增拍 + 删场
      const addDel = [
        ...shotInGroup
          .filter((r) => (sceneState[r.id] || {}).status === "增拍")
          .map((r) => `(加)${sceneLabelOf(r)}`),
        ...discardedInGroup.map((r) => `(删)${sceneLabelOf(r)}`),
      ];
      // 甩戏场号 = sceneState 里标记为从本组甩出的场
      // 优先用 shuaiFromGroupId（精确），兼容旧数据用 shuaiFromDate+sceneIds
      // 甩/补/重 场号 — 合并三种状态，带 type 区分颜色
      const shuaiLabels = rows
        .filter((r) => {
          const st = sceneState[r.id] || {};
          const isShuai   = st.status === "甩戏"  && (st.shuaiFromGroupId === g.id || (!st.shuaiFromGroupId && st.shuaiFromDate === g.date && g.sceneIds.includes(r.id)));
          const isReshoot = st.status === "补拍"  && (st.shuaiFromGroupId === g.id || (!st.shuaiFromGroupId && st.shuaiFromDate === g.date && g.sceneIds.includes(r.id)));
          const isRetake  = st.status === "重拍"  && (st.shuaiFromGroupId === g.id || (!st.shuaiFromGroupId && st.shuaiFromDate === g.date && g.sceneIds.includes(r.id)));
          return isShuai || isReshoot || isRetake;
        })
        .map((r) => {
          const st = sceneState[r.id] || {};
          const lbl = sceneLabelOf(r);
          if (st.status === "补拍") return { label: `(补)${lbl}`, type: "reshoot" };
          if (st.status === "重拍") return { label: `(重)${lbl}`, type: "retake" };
          return { label: `(甩)${lbl}`, type: "shuai" };
        });

      // 拍摄地 = active + discarded 的 location 合集
      const locations = [...new Set(
        [...active, ...discardedInGroup]
          .map((r) => r.fields.location)
          .filter(Boolean)
      )];

      return {
        group: g,
        dayNum: g.date ? dateDayMap[g.date] : null,
        tagGroup: g.subGroup || "",
        planScenes, planPages, doneScenes, donePages,
        planCumScenes: planCum, planCumPages: planPagesCum,
        doneCumScenes: doneCum, doneCumPages: donePagesCum,
        xsChangHao, addDel, shuaiLabels, locations,
      };
    });
  }, [groups, rows, rowsById, sceneState]);

  // Project-level avg
  const planDays = groups.length;
  const planAvgScenes = planDays > 0 ? totals.scenes / planDays : 0;
  const planAvgPages  = planDays > 0 ? totals.pages  / planDays : 0;
  const completedDays = perDay.filter((d) => d.doneScenes > 0).length;
  const totalDoneScenes = perDay.reduce((a, d) => a + d.doneScenes, 0);
  const totalDonePages  = perDay.reduce((a, d) => a + d.donePages, 0);
  const actualAvgScenes = completedDays > 0 ? totalDoneScenes / completedDays : 0;
  const actualAvgPages  = completedDays > 0 ? totalDonePages  / completedDays : 0;

  const [parseDiff, setParseDiff] = useState(null);  // { groupId, parsed, decisions, unmatched, moves, shuaiFromDate }
  const [manualDiff, setManualDiff] = useState(null); // { groupId, items: [{sceneId, label, scene, status}] }
  const [reshootMenu, setReshootMenu] = useState(null); // { x, y, sceneId, current: "reshoot"|"retake"|null }

  const openManualDiff = (groupId) => {
    const grp = groups.find((g) => g.id === groupId);
    if (!grp) return;
    const items = (grp.sceneIds || []).map((sid) => {
      const row = rowsById.get(sid);
      if (!row) return null;
      const f = row.fields || {};
      const label = f.ji ? `${f.ji}-${f.chang}` : String(f.chang || "");
      const st = sceneState[sid];
      const curStatus = st?.status || "未拍";
      return { sceneId: sid, label, scene: f.scene || "", curStatus, newStatus: "keep" };
    }).filter(Boolean);
    setManualDiff({ groupId, items, date: grp.date || "" });
  };

  const commitManualDiff = (groupId, items, dateStr) => {
    const actualDate = dateStr || null;
    const decisions = [];
    const moves = [];
    for (const item of items) {
      if (item.newStatus === "keep") continue;
      if (item.newStatus === "已拍" || item.newStatus === "销场") {
        decisions.push({ sceneId: item.sceneId, to: "已拍", actualDate });
      } else if (item.newStatus === "甩戏") {
        decisions.push({ sceneId: item.sceneId, to: "甩戏", actualDate: null, unschedule: true });
      } else if (item.newStatus === "增拍") {
        decisions.push({ sceneId: item.sceneId, to: "增拍", actualDate });
      } else if (item.newStatus === "删场") {
        decisions.push({ sceneId: item.sceneId, to: "删场", actualDate: null });
      } else if (item.newStatus === "补拍") {
        decisions.push({ sceneId: item.sceneId, to: "补拍", actualDate: null, unschedule: true });
      } else if (item.newStatus === "重拍") {
        decisions.push({ sceneId: item.sceneId, to: "重拍", actualDate: null, unschedule: true });
      }
      // Extra scenes (not originally in this day's plan) need to be moved into this group
      if (item.isExtra) {
        const ownerGroup = groups.find((g) => g.sceneIds.includes(item.sceneId));
        moves.push({ sceneId: item.sceneId, fromGroupId: ownerGroup?.id || null, toGroupId: groupId });
      }
    }
    if (decisions.length === 0) { setManualDiff(null); return; }
    dispatch({
      type: "PR_APPLY_STATE_DIFF",
      groupId,
      decisions,
      moves,
      shuaiFromDate: actualDate,
      shuaiFromGroupId: groupId,
      replaceDayState: false,
    });
    setManualDiff(null);
  };

  // 把解析结果映射到当前的 master + schedule, 计算 diff 预览
  const computeDiff = (groupId, parsed) => {
    const grp = groups.find((g) => g.id === groupId);
    const actualDate = parsed.shootDate || (grp ? grp.date : null);

    // ----- 场号归一化 -----------------------------------------------------
    // 剧组日报里的场号千变万化:
    //   "6-62" / "6-62A" / "6-62a" / "(加)6-62" / "加6-62" / "补6-62B"
    //   "62" (只写场号, 隐含集号) / "6-13/14" (合并拍, 对应两条 row)
    // 目标: 一律正则化成大写、去前缀; 合并场拆成多个; 无集号则用 group 默认集号补全。
    const STRIP_PREFIX = /^[（(]?(加拍|增拍|加|补拍|补|改|删|NG)[）)]?[\s·\-]*/;
    const normalizeChang = (c) => String(c == null ? "" : c).trim().toUpperCase().replace(/\s+/g, "");

    // 当天 group 里出现频率最高的集号, 作为"只写场号"时的 fallback
    const dayJi = (() => {
      if (!grp) return null;
      const freq = new Map();
      for (const sid of grp.sceneIds) {
        const row = rowsById.get(sid);
        const ji = row?.fields?.ji;
        if (ji != null && ji !== "") {
          const k = String(ji).trim();
          freq.set(k, (freq.get(k) || 0) + 1);
        }
      }
      let best = null, bestN = 0;
      for (const [k, n] of freq) { if (n > bestN) { best = k; bestN = n; } }
      return best;
    })();

    // 把"14-13/14" / "14-13,14" / "14-13+14" 拆成 ["14-13","14-14"]
    // 只在场号段里拆; 集号-场号 之间的 "-" 不会误伤。
    const expandMergedLabel = (raw) => {
      const s = String(raw || "").trim();
      if (!s) return [];
      const stripped = s.replace(STRIP_PREFIX, "");
      // 切分集号和场号段
      let ji = null, changPart = stripped;
      const m = stripped.match(/^(\d+)\s*[-—–]\s*(.+)$/);
      if (m) { ji = m[1]; changPart = m[2]; }
      // 场号段里如果有 / , + 分隔, 拆多条
      const parts = changPart.split(/[\/,，、+＋]/).map((p) => p.trim()).filter(Boolean);
      if (parts.length === 0) return [];
      return parts.map((p) => (ji ? `${ji}-${p}` : p));
    };

    // 场号 → row 查表。核心原则: 先匹配"当前这一天的大计划",
    // 再兜底到全顺场。这样 PDF 只负责识别场号,真正状态写入只落到
    // 当前大计划里的 sceneId,避免同场号跨集/跨天误伤。
    const targetSceneIds = new Set(grp?.sceneIds || []);
    const addMap = (map, key, id) => {
      if (!key) return;
      const arr = map.get(key) || [];
      if (!arr.includes(id)) arr.push(id);
      map.set(key, arr);
    };
    const fullMap = new Map();          // 全局 "6-62A" → [rowId,...]
    const changToIds = new Map();       // 全局 "62A" → [rowId,...]
    const targetFullMap = new Map();    // 当天 "6-62A" → [rowId,...]
    const targetChangMap = new Map();   // 当天 "62A" → [rowId,...]
    for (const r of rows) {
      const ji = r.fields?.ji;
      const chang = r.fields?.chang;
      if (chang == null || chang === "") continue;
      const nc = normalizeChang(chang);
      addMap(changToIds, nc, r.id);
      if (ji != null && ji !== "") {
        addMap(fullMap, `${String(ji).trim()}-${nc}`, r.id);
      }
      if (targetSceneIds.has(r.id)) {
        addMap(targetChangMap, nc, r.id);
        if (ji != null && ji !== "") {
          addMap(targetFullMap, `${String(ji).trim()}-${nc}`, r.id);
        }
      }
    }

    const idsForFull = (map, ji, changNorm) => {
      if (ji == null || !changNorm) return [];
      return map.get(`${String(ji).trim()}-${changNorm}`) || [];
    };

    // resolve 返回 { ids: [rowId, ...] }。preferTarget=true 时优先当天大计划;
    // allowOutside=true 才允许兜底到非当天场次,这通常只给"加拍/增拍"使用。
    const resolveOne = (raw, { allowOutside = true } = {}) => {
      const s = String(raw || "").trim();
      if (!s) return { ids: [] };
      const stripped = s.replace(STRIP_PREFIX, "");
      const m = stripped.match(/^(\d+)\s*[-—–]\s*(.+)$/);
      let ji = m ? m[1] : dayJi;  // 没写集号就用当天 group 首选集号
      let changStr = m ? m[2] : stripped;
      const hasExplicitJi = !!m;
      const nc = normalizeChang(changStr);

      // 1. 当前大计划优先: 先 ji-chang,再只按 chang。
      const targetFull = idsForFull(targetFullMap, ji, nc);
      if (targetFull.length) return { ids: targetFull };
      if (!hasExplicitJi) {
        const targetChang = targetChangMap.get(nc) || [];
        if (targetChang.length) return { ids: targetChang };
      }

      if (!allowOutside) return { ids: [] };

      // 2. 全局兜底: 有集号则精确匹配;无集号则尽量用当天集号压窄。
      const fullHits = idsForFull(fullMap, ji, nc);
      if (fullHits.length) return { ids: fullHits };
      if (hasExplicitJi) return { ids: [] };
      const cands = changToIds.get(nc) || [];
      if (ji != null) {
        const same = cands.filter((rid) => {
          const row = rowsById.get(rid);
          return row && String(row.fields?.ji || "").trim() === String(ji).trim();
        });
        if (same.length) return { ids: same };
      }
      // 3. 只场号且全局唯一时才自动匹配;多候选交给用户手动绑定。
      if (cands.length === 1) return { ids: cands };
      return { ids: [] };
    };

    // 输入 label 可能是合并场 "14-13/14", 展开后逐个 resolve
    // 策略: 先试原始(完整)串 — 覆盖数据里 chang 本身就写 "3+1"、"13/14" 的情况
    // 没命中再按分隔符拆分逐个 resolve
    const resolve = (rawLabel, opts = {}) => {
      const first = resolveOne(rawLabel, opts);
      if (first.ids.length > 0) return { ids: first.ids };
      const expanded = expandMergedLabel(rawLabel);
      if (expanded.length <= 1) return { ids: [] };
      const allIds = [];
      for (const sub of expanded) {
        const r = resolveOne(sub, opts);
        for (const id of r.ids) {
          if (!allIds.includes(id)) allIds.push(id);
        }
      }
      return { ids: allIds };
    };

    const completed = (parsed.completedScenes || []);
    const uncompleted = (parsed.uncompletedScenes || []);
    const uncompletedReasons = (parsed.uncompletedReasons || []);
    const added = (parsed.addedScenes || []);
    const removed = (parsed.removedScenes || []);

    // Doubao 偶尔会把同一场号输出两次(PDF 跨行 / 重复单元格识别),
    // 这里在 pushDecision 里按 sceneId 去重, 保证弹窗每场只出现一条决策。
    const seenDecisionSceneIds = new Set();

    const addedIds = new Set();
    for (const lbl of added) {
      const { ids } = resolve(lbl, { allowOutside: true });
      for (const id of ids) addedIds.add(id);
    }

    const sceneToGroup = new Map();
    for (const g of groups) for (const sid of g.sceneIds) sceneToGroup.set(sid, g.id);

    // 决策表: 默认全勾选, 用户可以取消
    const decisions = [];
    const unmatched = [];
    // unmatched 也按 "label+kind" 去重 — 同一个场号在 completed/added 里都出现时
    // 可能各自都匹配失败, 没必要让用户绑两次。
    const seenUnmatched = new Set();
    const pushUnmatched = (label, kind) => {
      const key = `${kind}::${String(label || "").trim().toUpperCase()}`;
      if (seenUnmatched.has(key)) return;
      seenUnmatched.add(key);
      unmatched.push({ label, kind });
    };
    const pushDecision = (sceneId, origLabel, kind, extra = {}) => {
      if (seenDecisionSceneIds.has(sceneId)) return;  // 去重: 同一场号只进一次
      seenDecisionSceneIds.add(sceneId);
      const row = rowsById.get(sceneId);
      const prev = sceneState[sceneId] || {};
      decisions.push({
        sceneId, label: origLabel, sceneLabel: sceneLabelOf(row),
        kind,
        fromStatus: prev.status || "未拍",
        actualDate, checked: true,
        ...extra,
      });
    };
    for (const lbl of completed) {
      const { ids } = resolve(lbl, { allowOutside: false });
      if (ids.length === 0) { pushUnmatched(lbl, "completed"); continue; }
      for (const id of ids) {
        pushDecision(id, lbl, addedIds.has(id) ? "added" : "completed", {
          to: addedIds.has(id) ? "增拍" : "已拍",
        });
      }
    }
    for (let i = 0; i < uncompleted.length; i++) {
      const lbl = uncompleted[i];
      const { ids } = resolve(lbl, { allowOutside: false });
      if (ids.length === 0) { pushUnmatched(lbl, "uncompleted"); continue; }
      for (const id of ids) {
        pushDecision(id, lbl, "shuai", {
          to: "甩戏",
          reason: uncompletedReasons[i] || "",
          actualDate: null,
        });
      }
    }
    // 增拍场里还没在 completed 的 (不常见, 但补齐); pushDecision 会按 sceneId 去重
    for (const lbl of added) {
      const { ids } = resolve(lbl, { allowOutside: true });
      if (ids.length === 0) { pushUnmatched(lbl, "added"); continue; }
      for (const id of ids) {
        pushDecision(id, lbl, "added", { to: "增拍" });
      }
    }
    for (const lbl of removed) {
      const { ids } = resolve(lbl, { allowOutside: false });
      if (ids.length === 0) { pushUnmatched(lbl, "removed"); continue; }
      for (const id of ids) {
        pushDecision(id, lbl, "deleted", {
          to: "删场",
          actualDate: null,
        });
      }
    }

    // moves: 增拍场不在当天, 要从原组挪到当天
    const moves = [];
    for (const id of addedIds) {
      const from = sceneToGroup.get(id);
      if (from && from !== groupId) {
        moves.push({ sceneId: id, fromGroupId: from, toGroupId: groupId });
      } else if (!from) {
        moves.push({ sceneId: id, fromGroupId: null, toGroupId: groupId });
      }
    }

    return { decisions, unmatched, moves, shuaiFromDate: grp ? grp.date : null };
  };

  const handleSaveDay = async (groupId) => {
    dispatch({ type: "GROUP_COMPLETE", groupId });

    // 计算与上一份快照的 diff，用于 AI 备注
    let note = "";
    try {
      const listRes = await fetch("/api/snapshots");
      const snapList = await listRes.json();
      let diffText = "";
      if (snapList.length > 0) {
        const prevRes = await fetch(`/api/snapshot/${encodeURIComponent(snapList[0].file)}`);
        const prevData = await prevRes.json();
        const prevGroups = (prevData.schedule || {}).groups || [];
        const curGroups = schedule.groups || [];
        const prevById = Object.fromEntries(prevGroups.map((g) => [g.id, g]));
        const curById = Object.fromEntries(curGroups.map((g) => [g.id, g]));
        const lines = [];
        for (const g of curGroups) {
          const prev = prevById[g.id];
          const curCount = (g.sceneIds || []).length;
          const prevCount = prev ? (prev.sceneIds || []).length : 0;
          const dateLabel = g.date || g.id;
          if (!prev) {
            lines.push(`新增拍摄日 ${dateLabel}（${curCount} 场）`);
          } else if (curCount !== prevCount) {
            const delta = curCount - prevCount;
            lines.push(`${dateLabel} 场次${delta > 0 ? "增加" : "减少"} ${Math.abs(delta)} 场（${prevCount}→${curCount}）`);
          }
          if (!g.completed && prev && prev.completed) {
            lines.push(`${dateLabel} 恢复为未完成`);
          }
        }
        for (const g of prevGroups) {
          if (!curById[g.id]) lines.push(`移除拍摄日 ${g.date || g.id}`);
        }
        const triggerGroup = curGroups.find((g) => g.id === groupId);
        if (triggerGroup) lines.unshift(`标记完成：${triggerGroup.date || groupId}（${(triggerGroup.sceneIds || []).length} 场）`);
        diffText = lines.join("；");
      } else {
        const triggerGroup = (schedule.groups || []).find((g) => g.id === groupId);
        diffText = `首次保存快照，标记完成：${triggerGroup ? triggerGroup.date : groupId}`;
      }

      // 调 AI 生成一句话备注
      if (diffText) {
        const aiRes = await fetch("/api/ai_text", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: diffText,
            systemPrompt:
              "你是影视统筹助手。根据以下大计划变更摘要，用一句话（20字以内）写一条简洁的快照备注，直接输出备注内容，不加任何前缀或解释。",
          }),
        });
        const aiData = await aiRes.json();
        note = (aiData.result || aiData.text || "").trim();
      }
    } catch (_) {}

    try {
      await fetch("/api/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          savedAt: new Date().toISOString(),
          triggerGroupId: groupId,
          note,
          schedule,
        }),
      });
    } catch (_) {}
  };

  const handleUpload = async (groupId, file) => {
    // 防抖: 同一 group 正在上传时丢弃重复触发
    // (浏览器的 <input type="file"> onChange 有时会被连触, 或用户连点按钮)
    if (uploadingId) {
      console.warn("[day-report/upload] 忽略重复触发, 上一次尚在进行", { uploadingId, newGroupId: groupId });
      return;
    }
    setUploadingId(groupId);
    setUploadError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("groupId", groupId);
      const resp = await fetch("/api/upload_day_report", { method: "POST", body: form });
      const ct = resp.headers.get("content-type") || "";
      const data = ct.includes("application/json")
        ? await resp.json()
        : { error: `服务端返回非 JSON (HTTP ${resp.status})` };
      if (!resp.ok || !data.ok) {
        // 解析失败仍然把预览链接保存, 便于用户手工核对
        if (data.previewUrl) {
          dispatch({ type: "PR_APPLY_META", groupId, meta: { previewUrl: data.previewUrl, sourceFile: data.sourceFile } });
        }
        throw new Error(data.error || "解析失败");
      }
      const parsed = data.parsed;
      // 第一步: 元信息自动应用(时间/地点/预览 URL 等), 不动场次状态
      console.log("[day-report/meta] PR_APPLY_META dispatching:", { groupId, callTime: parsed.callTime, firstShot: parsed.firstShot, wrapTime: parsed.wrapTime, workHours: parsed.workHours });
      dispatch({ type: "PR_APPLY_META", groupId, meta: parsed, replaceParsed: true });
      // 第二步: 计算场次 diff, 打开确认弹窗
      const { decisions, unmatched, moves, shuaiFromDate } = computeDiff(groupId, parsed);
      // Debug log — 在浏览器 console 留一份记录, 方便排查"为什么没弹窗"
      console.log("[day-report/upload]", {
        groupId,
        completedScenes: parsed.completedScenes,
        uncompletedScenes: parsed.uncompletedScenes,
        addedScenes: parsed.addedScenes,
        removedScenes: parsed.removedScenes,
        matched: decisions.length,
        unmatched: unmatched.length,
      });
      if (decisions.length === 0 && unmatched.length === 0) {
        // Doubao 没识别到任何场次, 给用户显式提示而不是静默返回
        setUploadError(
          `第${perDay.find((d) => d.group.id === groupId)?.dayNum || "?"}天: ` +
          `PDF 元信息已更新(时间/地点/备注), 但没有识别到任何可匹配场号。请检查原始 PDF 的场号栏, 或手动在大计划/销场里调整状态。`
        );
        return;
      }
      setParseDiff({ groupId, parsed, decisions, unmatched, moves, shuaiFromDate });
    } catch (err) {
      const rawMsg = err?.message || String(err);
      const msg = rawMsg === "Failed to fetch"
        ? "无法连接本地后端。请确认当前页面地址是 http://127.0.0.1:8765 ，并保持启动窗口不要关闭后重试。"
        : rawMsg;
      console.error("[day-report/upload] failed", err);
      setUploadError(`第${perDay.find((d) => d.group.id === groupId)?.dayNum || "?"}天: ${msg}`);
    } finally {
      setUploadingId(null);
    }
  };

  const commitParseDiff = () => {
    if (!parseDiff) return;
    const accepted = parseDiff.decisions.filter((d) => d.checked);
    const acceptedIds = new Set(accepted.map((d) => d.sceneId));
    const acceptedMoves = parseDiff.moves.filter((m) => acceptedIds.has(m.sceneId));
    dispatch({
      type: "PR_APPLY_STATE_DIFF",
      groupId: parseDiff.groupId,
      decisions: accepted.map((d) => ({
        sceneId: d.sceneId,
        to: d.to,
        actualDate: d.actualDate,
        reason: d.reason,
      })),
      moves: acceptedMoves,
      shuaiFromDate: parseDiff.shuaiFromDate,
      replaceDayState: true,
    });
    setParseDiff(null);
  };

  // ----- 选区 / 上色 / 右键菜单 ---------------------------------------------
  const ppBucket = (viewStyles && viewStyles.production) || null;
  const cellStyleOf = (rowId, fieldId) => {
    const m = ppBucket && ppBucket[rowId];
    return (m && m[fieldId]) || null;
  };
  const cellProps = (rowId, fieldId) => {
    const isSel = ppSelection ? ppSelection.isSelected(rowId, fieldId) : false;
    const cs = cellStyleOf(rowId, fieldId);
    const style = {};
    if (cs) {
      if (cs.bg) style.background = cs.bg;
      if (cs.fg) style.color = cs.fg;
    }
    return {
      className: [isSel ? "cell-selected" : "", cs ? "cell-styled" : ""].filter(Boolean).join(" "),
      style,
      onMouseDown: (e) => {
        if (!ppSelection) return;
        // 不打断在 input/button 内的点击
        const tag = e.target && e.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
        ppSelection.onCellMouseDown(rowId, fieldId, e);
      },
      onMouseEnter: () => ppSelection && ppSelection.onCellMouseEnter(rowId, fieldId),
      onContextMenu: (e) => {
        e.preventDefault();
        // 右键时：若该格不在选区内，先把它单选
        if (ppSelection && !ppSelection.isSelected(rowId, fieldId)) {
          ppSelection.onCellMouseDown(rowId, fieldId, { shiftKey: false, metaKey: false, ctrlKey: false });
        }
        setRowMenu({ x: e.clientX, y: e.clientY, groupId: rowId });
      },
    };
  };
  const [rowMenu, setRowMenu] = useState(null); // {x,y,groupId}

  const handleInsertAbove = (groupId) => {
    const idx = groups.findIndex((g) => g.id === groupId);
    if (idx < 0) return;
    dispatch({ type: "GROUP_INSERT_BATCH_AT", insertIdx: idx, count: 1 });
  };
  const handleInsertBelow = (groupId) => {
    const idx = groups.findIndex((g) => g.id === groupId);
    if (idx < 0) return;
    dispatch({ type: "GROUP_INSERT_BATCH_AT", insertIdx: idx + 1, count: 1 });
  };
  const handleDeleteRow = (groupId) => {
    const g = groups.find((x) => x.id === groupId);
    if (!g) return;
    if (g.sceneIds && g.sceneIds.length > 0) {
      const proceed = onShowConfirm
        ? onShowConfirm({
            title: `删除「${g.date ? formatDateCN(g.date) : "草稿天"}」？`,
            message: `这一天下有 ${g.sceneIds.length} 场戏。删除后这些场要去哪里？`,
            options: [
              { label: "取消" },
              { label: "并到上一天", onSelect: () => dispatch({ type: "GROUP_DELETE_MERGE_UP", groupId }) },
              { label: "退回未排期", onSelect: () => dispatch({ type: "GROUP_DELETE_UNSCHEDULE", groupId }), primary: true },
            ],
          })
        : null;
      if (!onShowConfirm) {
        dispatch({ type: "GROUP_DELETE_UNSCHEDULE", groupId });
      }
    } else {
      dispatch({ type: "GROUP_DELETE_UNSCHEDULE", groupId });
    }
  };

  return (
    <div className="view-root pp-root">
      <div className="pp-header">
        <div className="pp-title">{profile?.projectName || ""} · 生产进度表</div>
        <div className="pp-subtitle">
          总页数: <b>{pageDisp(totals.pages)}</b>页 / 总场数: <b>{totals.scenes}</b>场
        </div>
        <div className="pp-stats">
          <div><span className="pp-stat-label">计划日均场数</span><b>{planAvgScenes.toFixed(2)}</b></div>
          <div><span className="pp-stat-label">计划日均页数</span><b>{planAvgPages.toFixed(2)}</b></div>
          <div><span className="pp-stat-label">实际日均场数</span><b>{actualAvgScenes.toFixed(2)}</b></div>
          <div><span className="pp-stat-label">实际日均页数</span><b>{actualAvgPages.toFixed(2)}</b></div>
          <div><span className="pp-stat-label">删场场数</span><b>{totals.discardedScenes}</b></div>
          <div><span className="pp-stat-label">删场页数</span><b>{pageDisp(totals.discardedPages)}</b></div>
        </div>
        <div className="pp-actions">
          <button className="icon-btn" onClick={() => dispatch({ type: "GROUP_INSERT", afterIndex: groups.length - 1 })}
            title="在末尾追加一天">+ 加一天</button>
          <button className="icon-btn" onClick={() => dispatch({ type: "GROUP_CASCADE_DATES" })}
            title="从首个有日期的天开始,后续所有天自动 +1 日">⇣ 顺延日期</button>
        </div>
      </div>
      {uploadError && <div className="pp-error">{uploadError}</div>}
      {weatherError && (
        <div className="modal-backdrop" onClick={() => setWeatherError(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{weatherError.kind}获取失败</h3>
            <p style={{whiteSpace:"pre-wrap"}}>{weatherError.msg}</p>
            <div className="modal-actions">
              <button className="icon-btn primary" onClick={() => setWeatherError(null)}>知道了</button>
            </div>
          </div>
        </div>
      )}
      <div className="table-wrap">
        <table className="table pp-table">
          <thead>
            <tr>
              <th className="col-handle col-rownum" style={{ width: 36 }} />
              {PP_COLUMNS.map((c) => (
                <th
                  key={c.id}
                  className="colhead-selectable"
                  style={c.width ? { width: c.width } : null}
                  onMouseDown={(e) => ppSelection && ppSelection.onColHeaderMouseDown(c.id, e)}
                  onMouseEnter={() => ppSelection && ppSelection.onColHeaderEnter(c.id)}
                  title={
                    c.id === "forecast" ? "预报天气：拍摄前/当天，由高德天气接口提供（今天起 4 天范围内）"
                    : c.id === "actual" ? "真实天气：拍摄当天实际天气，手动填写"
                    : "点击选整列 / 拖动多列（Shift = 区间，⌘ = 加选）"
                  }
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {perDay.map((d, rIdx) => {
              const rpt = productionReports[d.group.id] || {};
              if (rIdx === 0) console.log("[PP render] day1 gid:", d.group.id, "rpt.callTime:", rpt.callTime, "rpt.firstShot:", rpt.firstShot, "keys:", Object.keys(rpt).join(","));
              let fileInput = null;
              const isUp = uploadingId === d.group.id;
              const gid = d.group.id;
              const cell = (fid) => cellProps(gid, fid);
              const c = (fid) => {
                const p = cell(fid);
                return { className: p.className, style: p.style, onMouseDown: p.onMouseDown, onMouseEnter: p.onMouseEnter, onContextMenu: p.onContextMenu };
              };
              return (
                <tr key={gid}>
                  <td
                    className="col-handle col-rownum"
                    onMouseDown={(e) => ppSelection && ppSelection.onRowHandleMouseDown(gid, e)}
                    onMouseEnter={() => ppSelection && ppSelection.onRowHandleEnter(gid)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (ppSelection && !ppSelection.isSelected(gid, "date")) {
                        ppSelection.onRowHandleMouseDown(gid, { shiftKey: false, metaKey: false, ctrlKey: false });
                      }
                      setRowMenu({ x: e.clientX, y: e.clientY, groupId: gid });
                    }}
                    title="点击选整行（Shift = 区间，⌘ = 加选） · 右键弹出菜单"
                  >
                    <span className="rownum">{rIdx + 1}</span>
                  </td>
                  <td {...c("date")}>
                    <input
                      type="date"
                      className="date-input pp-date-input"
                      value={d.group.date || ""}
                      onChange={(e) => dispatch({
                        type: "GROUP_UPDATE",
                        groupId: gid,
                        patch: { date: e.target.value || null },
                      })}
                    />
                  </td>
                  <td {...c("dayNum")} style={{ ...(c("dayNum").style || {}), textAlign: "center" }}>
                    {d.dayNum ? <span className="pp-badge pp-badge-day">D{d.dayNum}</span> : "—"}
                  </td>
                  <td {...c("tagGroup")} style={{ ...(c("tagGroup").style || {}), textAlign: "center" }}>
                    {d.tagGroup ? <span className={`pp-badge pp-badge-group ${d.tagGroup.includes("B") ? "pp-badge-group-b" : ""}`}>{d.tagGroup}</span> : "—"}
                  </td>
                  <td {...c("location")} className={`pp-loc ${c("location").className || ""}`.trim()} title={d.locations.join("、")}>
                    {d.locations.length > 0
                      ? <span className="pp-loc-inner"><span className="pp-loc-icon">📍</span>{d.locations.join("、")}</span>
                      : <span className="pp-loc-empty">—</span>}
                  </td>
                  <WeatherCell
                    value={rpt.forecastWeather}
                    mode="forecast"
                    venue={d.locations[0] || ""}
                    date={d.group.date || ""}
                    onCommit={(summary, full) => dispatch({
                      type: "PR_PATCH",
                      groupId: gid,
                      patch: {
                        forecastWeather: summary,
                        forecastWeatherDetails: full,
                      },
                    })}
                    onError={(kind, msg) => setWeatherError({ kind, msg })}
                    tdClassName={c("forecast").className}
                    tdStyle={c("forecast").style}
                    tdOnMouseDown={c("forecast").onMouseDown}
                    tdOnMouseEnter={c("forecast").onMouseEnter}
                    tdOnContextMenu={c("forecast").onContextMenu}
                  />
                  <td {...c("actual")} className={`pp-weather-cell ${c("actual").className || ""}`.trim()}>
                    <CellInput
                      value={rpt.actualWeather || ""}
                      placeholder="如：阴/雾 22°/17° 东风 2级"
                      onCommit={(v) => dispatch({ type: "PR_PATCH", groupId: gid, patch: { actualWeather: v } })}
                    />
                  </td>
                  <td {...c("callTime")} className={`pp-time-cell ${c("callTime").className || ""}`.trim()}><span className="pp-time-icon">🚐</span><CellInput key={`ct-${rpt.lastParsedAt || ""}`} value={rpt.callTime || ""} placeholder="--:--"
                    onCommit={(v) => dispatch({ type: "PR_PATCH", groupId: gid, patch: { callTime: v }})} /></td>
                  <td {...c("firstShot")} className={`pp-time-cell ${c("firstShot").className || ""}`.trim()}><span className="pp-time-icon">🎬</span><CellInput key={`fs-${rpt.lastParsedAt || ""}`} value={rpt.firstShot || ""} placeholder="--:--"
                    onCommit={(v) => dispatch({ type: "PR_PATCH", groupId: gid, patch: { firstShot: v }})} /></td>
                  <td {...c("wrapTime")} className={`pp-time-cell ${c("wrapTime").className || ""}`.trim()}><span className="pp-time-icon">🏁</span><CellInput key={`wt-${rpt.lastParsedAt || ""}`} value={rpt.wrapTime || ""} placeholder="--:--"
                    onCommit={(v) => dispatch({ type: "PR_PATCH", groupId: gid, patch: { wrapTime: v }})} /></td>
                  <td {...c("workHours")} className={`pp-time-cell ${c("workHours").className || ""}`.trim()}><span className="pp-time-icon">⏱</span><CellInput key={`wh-${rpt.lastParsedAt || ""}`} value={rpt.workHours || ""} placeholder="0"
                    onCommit={(v) => dispatch({ type: "PR_PATCH", groupId: gid, patch: { workHours: v }})} /></td>
                  <td {...c("shootHours")} className={`pp-time-cell ${c("shootHours").className || ""}`.trim()}><span className="pp-time-icon">🎥</span><CellInput key={`sh-${rpt.lastParsedAt || ""}`} value={rpt.shootHours || ""} placeholder="0"
                    onCommit={(v) => dispatch({ type: "PR_PATCH", groupId: gid, patch: { shootHours: v }})} /></td>
                  <td {...c("xsChangHao")} className={`pp-labels ${c("xsChangHao").className || ""}`.trim()}>
                    {d.xsChangHao.length > 0
                      ? d.xsChangHao.map((item, i) => {
                          const hideRk = viewStyles?.hideStatusSuffix;
                          const cls = item.type === "added"   ? "pp-tag pp-tag-added"
                                    : item.type === "reshoot" ? "pp-tag pp-tag-reshoot"
                                    : item.type === "retake"  ? "pp-tag pp-tag-retake"
                                    : "pp-tag pp-tag-done";
                          const suffix = !hideRk && item.reshootKind === "reshoot" ? "(补)"
                                       : !hideRk && item.reshootKind === "retake"  ? "(重)"
                                       : "";
                          const handleClick = item.type !== "added" ? (e) => {
                            e.stopPropagation();
                            setReshootMenu({ x: e.clientX, y: e.clientY, sceneId: item.sceneId, current: item.reshootKind || null });
                          } : null;
                          return <span key={i} className={cls} onClick={handleClick} style={handleClick ? { cursor: "pointer" } : undefined}>{item.label}{suffix}</span>;
                        })
                      : "—"}
                  </td>
                  <td {...c("shuaiLabels")} className={`pp-labels ${c("shuaiLabels").className || ""}`.trim()}>
                    {d.shuaiLabels.length > 0
                      ? d.shuaiLabels.map((item, i) => {
                          const cls = item.type === "reshoot" ? "pp-tag pp-tag-reshoot"
                                    : item.type === "retake"  ? "pp-tag pp-tag-retake"
                                    : "pp-tag pp-tag-shuai";
                          return <span key={i} className={cls}>{item.label}</span>;
                        })
                      : "—"}
                  </td>
                  <td {...c("addDel")} className={`pp-labels ${c("addDel").className || ""}`.trim()}>
                    {d.addDel.length > 0
                      ? d.addDel.map((lbl, i) => <span key={i} className={`pp-tag ${lbl.startsWith("(加)") ? "pp-tag-add" : "pp-tag-del"}`}>{lbl}</span>)
                      : "—"}
                  </td>
                  <td {...c("planScenes")} className={`pp-num ${c("planScenes").className || ""}`.trim()}>{d.planScenes}</td>
                  <td {...c("planPages")} className={`pp-num ${c("planPages").className || ""}`.trim()}>{pageDisp(d.planPages)}</td>
                  <td {...c("doneScenes")} className={`pp-num pp-num-done ${c("doneScenes").className || ""}`.trim()}>{d.doneScenes}<span className="pp-num-frac">/{d.planScenes}</span></td>
                  <td {...c("donePages")} className={`pp-num pp-num-done ${c("donePages").className || ""}`.trim()}>{pageDisp(d.donePages)}<span className="pp-num-frac">/{pageDisp(d.planPages)}</span></td>
                  <td {...c("planCumScenes")} className={`pp-num ${c("planCumScenes").className || ""}`.trim()}>{d.planCumScenes}</td>
                  <td {...c("planCumPages")} className={`pp-num ${c("planCumPages").className || ""}`.trim()}>{pageDisp(d.planCumPages)}</td>
                  <td {...c("doneCumScenes")} className={`pp-num pp-num-done ${c("doneCumScenes").className || ""}`.trim()}>{d.doneCumScenes}<span className="pp-num-frac">/{d.planCumScenes}</span></td>
                  <td {...c("doneCumPages")} className={`pp-num pp-num-done ${c("doneCumPages").className || ""}`.trim()}>{pageDisp(d.doneCumPages)}<span className="pp-num-frac">/{pageDisp(d.planCumPages)}</span></td>
                  <td {...c("editingMinutes")} className={`pp-time-cell ${c("editingMinutes").className || ""}`.trim()}>
                    <span className="pp-time-icon">✂</span>
                    <CellInput
                      key={`em-${rpt.lastParsedAt || ""}`}
                      value={rpt.editingMinutes != null ? String(rpt.editingMinutes) : ""}
                      placeholder="如 1'32"
                      onCommit={(v) => {
                        if (v === "") {
                          dispatch({ type: "PR_PATCH", groupId: gid, patch: { editingMinutes: null } });
                          return;
                        }
                        // Support: "1'32" / "1:32" / "1m32s" / plain number
                        let mins = null;
                        const minsec = v.match(/^(\d+(?:\.\d+)?)[''':：\s]+(\d+(?:\.\d+)?)(?:s|秒)?$/);
                        if (minsec) {
                          mins = parseFloat(minsec[1]) + parseFloat(minsec[2]) / 60;
                        } else {
                          const plain = parseFloat(v.replace(/[m分]/g, ""));
                          if (!isNaN(plain)) mins = plain;
                        }
                        dispatch({ type: "PR_PATCH", groupId: gid, patch: { editingMinutes: mins != null ? Math.round(mins * 100) / 100 : null } });
                      }}
                    />
                  </td>
                  <td {...c("siteNote")} className={`pp-site-note ${c("siteNote").className || ""}`.trim()} title={rpt.siteNote || ""}>{rpt.siteNote || ""}</td>
                  <td {...c("personalNote")} className={`pp-note-cell ${c("personalNote").className || ""}`.trim()} onClick={() => setNoteModal({ groupId: gid })}>
                    <span className="pp-note-text" title={rpt.personalNote || "点击编辑备注"}>{rpt.personalNote || ""}</span>
                    <span className="pp-note-icon">✎</span>
                  </td>
                  <td {...c("upload")} className={`pp-upload-cell ${c("upload").className || ""}`.trim()}>
                    <input
                      ref={(el) => { fileInput = el; }}
                      type="file"
                      accept="application/pdf,image/*"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUpload(gid, f);
                        e.target.value = "";
                      }}
                    />
                    <div className="pp-upload-actions">
                      <button
                        className="icon-btn"
                        disabled={isUp}
                        onClick={() => fileInput?.click()}
                        title="上传日报 PDF,自动解析并回填"
                      >
                        {isUp ? "解析中…" : (rpt.lastParsedAt ? "↻ 重传" : "↑ 上传")}
                      </button>
                      <button
                        className="icon-btn"
                        onClick={() => openManualDiff(gid)}
                        title="手动选择场次状态（销场/甩戏/增拍/删场）"
                      >
                        ✏ 手动
                      </button>
                      {rpt.previewUrl && (
                        <a
                          className="icon-btn pp-preview-btn"
                          href={rpt.previewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="在新标签预览已上传的日报"
                          onMouseDown={(e) => e.stopPropagation()}
                        >
                          👁
                        </a>
                      )}
                    </div>
                    {d.group.completed ? (
                      <div className="pp-save-done" title={d.group.completedAt ? `保存于 ${new Date(d.group.completedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}` : "已保存"}>
                        ✓ 已保存
                        <button
                          className="pp-save-undo"
                          onClick={() => dispatch({ type: "GROUP_UNCOMPLETE", groupId: gid })}
                          title="撤销保存，恢复到大计划"
                        >↩</button>
                      </div>
                    ) : (
                      <button
                        className="pp-save-btn"
                        onClick={() => {
                          if (confirm(`保存「第${d.dayNum || "?"}天」？该天将从大计划中隐藏，并生成一份时空隧道快照。`)) {
                            handleSaveDay(gid);
                          }
                        }}
                        title="保存此天：从大计划隐藏并生成时空隧道快照"
                      >保存</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rowMenu && (
        <ContextMenu
          x={rowMenu.x}
          y={rowMenu.y}
          onClose={() => setRowMenu(null)}
          options={[
            { label: "在上方插入空行", onClick: () => handleInsertAbove(rowMenu.groupId) },
            { label: "在下方插入空行", onClick: () => handleInsertBelow(rowMenu.groupId) },
            { label: "删除此行",       onClick: () => handleDeleteRow(rowMenu.groupId), danger: true },
          ]}
        />
      )}
      {reshootMenu && (
        <ContextMenu
          x={reshootMenu.x}
          y={reshootMenu.y}
          onClose={() => setReshootMenu(null)}
          options={[
            reshootMenu.current !== "reshoot" && { label: "标记为补拍完成 (补)", onClick: () => { dispatch({ type: "SET_RESHOOT_KIND", sceneId: reshootMenu.sceneId, reshootKind: "reshoot" }); setReshootMenu(null); } },
            reshootMenu.current !== "retake"  && { label: "标记为重拍完成 (重)", onClick: () => { dispatch({ type: "SET_RESHOOT_KIND", sceneId: reshootMenu.sceneId, reshootKind: "retake"  }); setReshootMenu(null); } },
            reshootMenu.current !== null      && { label: "清除补/重标记",       onClick: () => { dispatch({ type: "SET_RESHOOT_KIND", sceneId: reshootMenu.sceneId, reshootKind: null      }); setReshootMenu(null); } },
          ].filter(Boolean)}
        />
      )}
      {parseDiff && (
        <ParseDiffBoard
          parseDiff={parseDiff}
          setParseDiff={setParseDiff}
          rows={rows}
          rowsById={rowsById}
          sceneLabelOf={sceneLabelOf}
          sceneState={sceneState}
          perDay={perDay}
          onCancel={() => setParseDiff(null)}
          onCommit={commitParseDiff}
        />
      )}
      {manualDiff && (
        <ManualDiffModal
          manualDiff={manualDiff}
          setManualDiff={setManualDiff}
          rowsById={rowsById}
          onCancel={() => setManualDiff(null)}
          onCommit={commitManualDiff}
        />
      )}
      {noteModal && (
        <NoteModal
          value={(productionReports[noteModal.groupId] || {}).personalNote || ""}
          onSave={(v) => dispatch({ type: "PR_PATCH", groupId: noteModal.groupId, patch: { personalNote: v }})}
          onClose={() => setNoteModal(null)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ManualDiffModal — 手动场次状态确认弹窗
// 列出当天大计划里的所有场次，每场可选：保持/销场/甩戏/增拍/删场
// ---------------------------------------------------------------------------
function ManualDiffModal({ manualDiff, setManualDiff, rowsById, onCancel, onCommit }) {
  const { groupId, date, items: initItems } = manualDiff;

  // Convert items to decisions-style objects with _uid for drag
  const [decisions, setDecisions] = useState(() => {
    const statusToKind = {
      "已拍": "completed", "已补拍": "completed", "已重拍": "completed",
      "增拍": "added",
      "甩戏": "shuai",
      "删场": "deleted",
      "补拍": "reshoot",
      "重拍": "retake",
    };
    // When re-opening a scene already marked 已补拍/已重拍, keep it in completed bucket
    // but the "to" value stays as 已拍 so it writes back correctly
    const statusToTo = {
      "已拍": "已拍", "已补拍": "已拍", "已重拍": "已拍",
      "增拍": "增拍",
      "甩戏": "甩戏",
      "删场": "删场",
      "补拍": "补拍",
      "重拍": "重拍",
    };
    return initItems.map((it, i) => {
      const kind = statusToKind[it.curStatus] || "unassigned";
      const to   = statusToTo[it.curStatus]   || "";
      return {
        _uid: `${it.sceneId}__${i}`,
        sceneId: it.sceneId,
        sceneLabel: it.label,
        label: it.label,
        scene: it.scene,
        curStatus: it.curStatus,
        kind,
        to,
        checked: kind !== "unassigned",
      };
    });
  });

  // Click-to-select: uid of the currently selected chip (null = none)
  const [selectedUid, setSelectedUid] = useState(null);

  // 增场：手动输入场号，加进来后直接合并进 decisions（可拖拽/快速标记）
  const [extraInput, setExtraInput] = useState("");
  const [extraError, setExtraError] = useState("");

  const addExtraScene = () => {
    const raw = extraInput.trim();
    if (!raw) return;
    const upper = raw.toUpperCase().replace(/\s+/g, "");
    let found = null;
    if (rowsById) {
      for (const [sid, row] of rowsById) {
        const f = row.fields || {};
        const lbl = f.ji ? `${f.ji}-${f.chang}`.toUpperCase() : String(f.chang || "").toUpperCase();
        if (lbl === upper) { found = { sceneId: sid, label: lbl, scene: f.scene || "" }; break; }
      }
    }
    if (!found) { setExtraError(`未找到场号「${raw}」，请检查格式（如 3-45 或 45）`); return; }
    if (decisions.some((d) => d.sceneId === found.sceneId)) {
      setExtraError(`场号「${raw}」已在列表中`); return;
    }
    const uid = `extra__${found.sceneId}`;
    setDecisions((prev) => [...prev, {
      _uid: uid,
      sceneId: found.sceneId,
      sceneLabel: found.label,
      label: found.label,
      scene: found.scene,
      curStatus: "pending",
      kind: "added",
      to: "增拍",
      checked: true,
      isExtra: true,
    }]);
    setExtraInput("");
    setExtraError("");
  };

  const buckets = {
    unassigned: decisions.filter((d) => d.kind === "unassigned"),
    completed:  decisions.filter((d) => d.kind === "completed"),
    added:      decisions.filter((d) => d.kind === "added"),
    deleted:    decisions.filter((d) => d.kind === "deleted"),
    shuai:      decisions.filter((d) => d.kind === "shuai"),
    reshoot:    decisions.filter((d) => d.kind === "reshoot"),
    retake:     decisions.filter((d) => d.kind === "retake"),
  };

  const KIND_TO_STATUS = {
    completed: "已拍",
    added:     "增拍",
    deleted:   "删场",
    shuai:     "甩戏",
    reshoot:   "补拍",
    retake:    "重拍",
  };

  const moveChip = (uid, targetKind) => {
    setDecisions((prev) => prev.map((d) => {
      if (d._uid !== uid) return d;
      if (targetKind === "unassigned") return { ...d, kind: "unassigned", to: "", checked: false };
      return { ...d, kind: targetKind, to: KIND_TO_STATUS[targetKind] || "", checked: true };
    }));
    setSelectedUid(null);
  };

  // Click chip: select it (or deselect if already selected)
  const onClickChip = (uid) => {
    setSelectedUid((prev) => prev === uid ? null : uid);
  };

  // Click bucket header/body when a chip is selected: move selected chip there
  const onClickBucket = (targetKind) => {
    if (selectedUid) moveChip(selectedUid, targetKind);
  };

  const onDragStart = (e, uid) => {
    e.dataTransfer.setData("text/plain", uid);
    e.dataTransfer.effectAllowed = "move";
    setSelectedUid(null);
  };
  const onDropToBucket = (e, targetKind) => {
    e.preventDefault();
    const uid = e.dataTransfer.getData("text/plain");
    if (uid) moveChip(uid, targetKind);
  };
  const onDragOver = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; };

  const totalWritten = decisions.filter((d) => d.checked).length;

  const handleCommit = () => {
    const items = decisions.map((d) => ({
      sceneId: d.sceneId,
      label: d.label,
      scene: d.scene,
      curStatus: d.curStatus,
      newStatus: d.checked ? d.to : "keep",
      isExtra: d.isExtra || false,
    }));
    onCommit(groupId, items, date);
  };

  return (
    <div className="modal-backdrop" onClick={() => { setSelectedUid(null); onCancel(); }}>
      <div className="modal pp-board-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pp-board-head">
          <div className="pp-board-title">
            <span className="pp-board-title-main">✏ 手动确认场次状态</span>
            {date && <span className="pp-board-title-sub">{date}</span>}
            <span className="pp-board-title-sub">{initItems.length} 场</span>
          </div>
          <div className="pp-board-meta">
            <span className="pp-board-hint">
              <strong>点击</strong>场号选中，再点目标桶移入；或直接<strong>拖拽</strong>；留在「待分配」的场不会变更
            </span>
          </div>
        </div>

        <div className="pp-board-body">
          <Bucket title="📋 待分配" tone="idle" count={buckets.unassigned.length}
            desc="未分配的场号不会写入任何状态"
            onDrop={(e) => onDropToBucket(e, "unassigned")} onDragOver={onDragOver}
            onClickBucket={selectedUid ? () => onClickBucket("unassigned") : null}>
            {buckets.unassigned.map((d) => (
              <ManualChip key={d._uid} d={d} selected={selectedUid === d._uid}
                onDragStart={onDragStart} onClick={onClickChip} />
            ))}
          </Bucket>

          <Bucket title="✅ 销场 (已拍)" tone="completed" count={buckets.completed.length}
            desc="大计划对应场标「已拍」"
            onDrop={(e) => onDropToBucket(e, "completed")} onDragOver={onDragOver}
            onClickBucket={selectedUid ? () => onClickBucket("completed") : null}>
            {buckets.completed.map((d) => (
              <ManualChip key={d._uid} d={d} selected={selectedUid === d._uid}
                onDragStart={onDragStart} onClick={onClickChip} />
            ))}
          </Bucket>

          <Bucket title="➕ 增拍" tone="added" count={buckets.added.length}
            desc="加拍的场 · 会自动挪到今天"
            onDrop={(e) => onDropToBucket(e, "added")} onDragOver={onDragOver}
            onClickBucket={selectedUid ? () => onClickBucket("added") : null}>
            {buckets.added.map((d) => (
              <ManualChip key={d._uid} d={d} selected={selectedUid === d._uid}
                onDragStart={onDragStart} onClick={onClickChip} />
            ))}
          </Bucket>

          <Bucket title="➖ 删场" tone="deleted" count={buckets.deleted.length}
            desc="删掉的场 · 大计划标「删场」"
            onDrop={(e) => onDropToBucket(e, "deleted")} onDragOver={onDragOver}
            onClickBucket={selectedUid ? () => onClickBucket("deleted") : null}>
            {buckets.deleted.map((d) => (
              <ManualChip key={d._uid} d={d} selected={selectedUid === d._uid}
                onDragStart={onDragStart} onClick={onClickChip} />
            ))}
          </Bucket>

          <Bucket title="↺ 甩戏" tone="shuai" count={buckets.shuai.length}
            desc="今天没拍成 · 恢复「未拍」并记录甩戏"
            onDrop={(e) => onDropToBucket(e, "shuai")} onDragOver={onDragOver}
            onClickBucket={selectedUid ? () => onClickBucket("shuai") : null}>
            {buckets.shuai.map((d) => (
              <ManualChip key={d._uid} d={d} selected={selectedUid === d._uid}
                onDragStart={onDragStart} onClick={onClickChip} />
            ))}
          </Bucket>

          <Bucket title="🔁 补拍" tone="reshoot" count={buckets.reshoot.length}
            desc="需要补拍 · 回到大计划未排期，标「补拍」"
            onDrop={(e) => onDropToBucket(e, "reshoot")} onDragOver={onDragOver}
            onClickBucket={selectedUid ? () => onClickBucket("reshoot") : null}>
            {buckets.reshoot.map((d) => (
              <ManualChip key={d._uid} d={d} selected={selectedUid === d._uid}
                onDragStart={onDragStart} onClick={onClickChip} />
            ))}
          </Bucket>

          <Bucket title="🔄 重拍" tone="retake" count={buckets.retake.length}
            desc="需要重拍 · 回到大计划未排期，标「重拍」"
            onDrop={(e) => onDropToBucket(e, "retake")} onDragOver={onDragOver}
            onClickBucket={selectedUid ? () => onClickBucket("retake") : null}>
            {buckets.retake.map((d) => (
              <ManualChip key={d._uid} d={d} selected={selectedUid === d._uid}
                onDragStart={onDragStart} onClick={onClickChip} />
            ))}
          </Bucket>
        </div>

        {/* Quick-assign list — same ub-row pattern as UnmatchedBinder */}
        <div className="pp-board-quicklist">
          <div className="pp-board-quicklist-title">快速标记 — 点击按钮直接分配场次</div>
          {decisions.map((d) => {
            const OPTS = [
              { kind: "unassigned", label: "待分配", cls: "ub-btn-pending"   },
              { kind: "completed",  label: "销场",   cls: "ub-btn-completed" },
              { kind: "shuai",      label: "甩戏",   cls: "ub-btn-shuai"    },
              { kind: "added",      label: "增拍",   cls: "ub-btn-added"    },
              { kind: "deleted",    label: "删场",   cls: "ub-btn-deleted"  },
              { kind: "reshoot",    label: "补拍",   cls: "ub-btn-reshoot"  },
              { kind: "retake",     label: "重拍",   cls: "ub-btn-retake"   },
            ];
            const activeKind = d.checked ? d.kind : "unassigned";
            return (
              <div key={d._uid} className="ub-row">
                <span className="ub-scene-chip" title={d.scene || d.label}>
                  {d.label}
                </span>
                {d.scene ? <span className="pp-quicklist-scene">{d.scene}</span> : null}
                <div className="ub-bucket-btns">
                  {OPTS.map((opt) => (
                    <button
                      key={opt.kind}
                      className={`ub-bucket-btn ${opt.cls}${activeKind === opt.kind ? " ub-btn-active" : ""}`}
                      onClick={() => moveChip(d._uid, opt.kind)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* 增场：输入不在当天大计划里的场号，加入后可在上方桶/快速标记里自由分配状态 */}
        <div className="pp-board-extra">
          <div className="pp-board-extra-title">🔍 添加计划外场次（增拍 / 删场 均可）</div>
          <div className="pp-board-extra-input">
            <input
              className="pp-extra-input"
              placeholder="输入场号，如 3-45 或 45，按 Enter 添加"
              value={extraInput}
              onChange={(e) => { setExtraInput(e.target.value); setExtraError(""); }}
              onKeyDown={(e) => e.key === "Enter" && addExtraScene()}
            />
            <button className="icon-btn" onClick={addExtraScene}>添加</button>
          </div>
          {extraError && <div className="pp-extra-error">{extraError}</div>}
          {decisions.some((d) => d.isExtra) && (
            <div className="pp-extra-hint">
              已添加的计划外场次显示在上方列表末尾（标有 <span className="pp-extra-badge-inline">计划外</span>），可拖拽或点击按钮分配状态
            </div>
          )}
        </div>

        <div className="pp-board-actions">
          <button className="icon-btn" onClick={onCancel}>取消</button>
          <button className="icon-btn primary" disabled={totalWritten === 0} onClick={handleCommit}>
            确认并写入 ({totalWritten})
          </button>
        </div>
      </div>
    </div>
  );
}

function ManualChip({ d, selected, onDragStart, onClick }) {
  const curLabel = d.curStatus === "completed" ? "已销场"
    : d.curStatus === "shuai" ? "甩戏"
    : d.curStatus === "added" ? "增拍"
    : d.curStatus === "deleted" ? "删场"
    : d.curStatus === "retake" ? "补拍"
    : d.curStatus === "redo" ? "重拍"
    : null;
  return (
    <div
      className={`pp-chip pp-chip-${d.kind === "unassigned" ? "idle" : d.kind}${selected ? " pp-chip-selected" : ""}`}
      draggable
      onDragStart={(e) => onDragStart(e, d._uid)}
      onClick={(e) => { e.stopPropagation(); onClick(d._uid); }}
      title={`${d.label}${d.scene ? " · " + d.scene : ""}${curLabel ? " · 当前:" + curLabel : ""}`}
    >
      <span className="pp-chip-id">{d.label}</span>
      {d.isExtra ? <span className="pp-extra-badge-inline">计划外</span> : null}
      {d.scene ? <span className="pp-chip-slug">{d.scene}</span> : null}
      {curLabel ? <span className="pp-chip-reason">({curLabel})</span> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ParseDiffBoard — 看板式日报确认弹窗
// 把 Doubao 解析出的场号以可拖拽 chip 形式放入 4 个桶:
//   unassigned(未分配) / completed(销场) / added+deleted(增删) / shuai(甩戏)
// 用户拖拽即 = 修改该场的 kind + to; 没拖走的 chip 不会被写入。
// 手动绑定未匹配场号的 UI 保留在 footer。
// ---------------------------------------------------------------------------
function ParseDiffBoard({
  parseDiff, setParseDiff, rows, rowsById, sceneLabelOf, sceneState, perDay,
  onCancel, onCommit,
}) {
  const parsed = parseDiff.parsed || {};
  const dayInfo = perDay.find((d) => d.group.id === parseDiff.groupId);
  const dayNum = dayInfo?.dayNum;
  const groupInfo = { tagGroup: dayInfo?.tagGroup || "" };

  // 给 decisions 每条一个稳定 id (chip 拖拽用)
  const decisionsWithId = parseDiff.decisions.map((d, i) => ({
    _uid: `${d.sceneId}__${i}`, ...d,
  }));

  // 桶分类
  const buckets = {
    completed: decisionsWithId.filter((d) => d.kind === "completed" && d.checked),
    added:     decisionsWithId.filter((d) => d.kind === "added"     && d.checked),
    deleted:   decisionsWithId.filter((d) => d.kind === "deleted"   && d.checked),
    shuai:     decisionsWithId.filter((d) => d.kind === "shuai"     && d.checked),
    reshoot:   decisionsWithId.filter((d) => d.kind === "reshoot"   && d.checked),
    retake:    decisionsWithId.filter((d) => d.kind === "retake"    && d.checked),
    unassigned: decisionsWithId.filter((d) => !d.checked),
  };

  // 迁移 chip 到目标桶 = 修改 kind/to/checked
  const moveChipToKind = (uid, targetKind) => {
    const next = parseDiff.decisions.map((d, i) => {
      if (`${d.sceneId}__${i}` !== uid) return d;
      if (targetKind === "unassigned") {
        return { ...d, checked: false };
      }
      const to = targetKind === "completed" ? "已拍"
        : targetKind === "added"    ? "增拍"
        : targetKind === "deleted"  ? "删场"
        : targetKind === "reshoot"  ? "补拍"
        : targetKind === "retake"   ? "重拍"
        : "甩戏";
      return {
        ...d,
        kind: targetKind,
        to,
        checked: true,
        actualDate: (targetKind === "shuai" || targetKind === "deleted" || targetKind === "reshoot" || targetKind === "retake")
          ? null
          : (parsed.shootDate || d.actualDate),
      };
    });
    setParseDiff({ ...parseDiff, decisions: next });
  };

  // HTML5 DnD: 把 uid 放进 dataTransfer
  const onDragStart = (e, uid) => {
    e.dataTransfer.setData("text/plain", uid);
    e.dataTransfer.effectAllowed = "move";
  };
  const onDropToBucket = (e, targetKind) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData("text/plain");
    if (!raw) return;
    // Check if it's an unmatched candidate drag
    if (raw.startsWith("{")) {
      try {
        const { unmatchedIdx, rowId } = JSON.parse(raw);
        const row = rowsById.get(rowId);
        if (row != null && unmatchedIdx != null) {
          bindUnmatched(unmatchedIdx, row, targetKind);
        }
      } catch {}
      return;
    }
    // Normal chip drag
    moveChipToKind(raw, targetKind);
  };
  const onDragOver = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; };

  // 手动绑定未匹配 label
  const [bindQ, setBindQ] = React.useState({});
  const bindUnmatched = (idx, row, kindOverride) => {
    const u = parseDiff.unmatched[idx];
    // "pending" = skip / dismiss without creating a decision
    if (kindOverride === "pending") {
      setParseDiff({ ...parseDiff, unmatched: parseDiff.unmatched.filter((_, j) => j !== idx) });
      return;
    }
    const prev = sceneState[row.id] || {};
    const kind = kindOverride || (u ? (u.kind === "removed" ? "deleted" : u.kind) : "completed");
    const to = kind === "completed" ? "已拍"
      : kind === "added" ? "增拍"
      : kind === "deleted" ? "删场"
      : "甩戏";
    const newDecision = {
      sceneId: row.id, label: u ? u.label : row.fields?.chang || "",
      sceneLabel: sceneLabelOf(row), kind, to,
      fromStatus: prev.status || "未拍",
      actualDate: (kind === "shuai" || kind === "deleted") ? null : (parsed.shootDate || null),
      reason: "", checked: true,
    };
    setParseDiff({
      ...parseDiff,
      decisions: [...parseDiff.decisions, newDecision],
      unmatched: parseDiff.unmatched.filter((_, j) => j !== idx),
    });
  };

  const totalWritten = parseDiff.decisions.filter((d) => d.checked).length;

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal pp-board-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header: 识别出的元信息摘要 */}
        <div className="pp-board-head">
          <div className="pp-board-title">
            <span className="pp-board-title-main">日报识别 · 预览并调整</span>
            {dayNum != null ? <span className="pp-board-title-sub">第 {dayNum} 天</span> : null}
            {parsed.shootDate ? <span className="pp-board-title-sub">{parsed.shootDate}</span> : null}
            {groupInfo.tagGroup ? <span className="pp-board-title-sub">{groupInfo.tagGroup}</span> : null}
          </div>
          <div className="pp-board-meta">
            {parsed.location ? <span className="pp-board-meta-item">📍 {parsed.location}</span> : null}
            {parsed.sceneSlug ? <span className="pp-board-meta-item">🎬 {parsed.sceneSlug}</span> : null}
            {parsed.callTime ? <span className="pp-board-meta-item">出工 {parsed.callTime}</span> : null}
            {parsed.firstShot ? <span className="pp-board-meta-item">第一镜 {parsed.firstShot}</span> : null}
            {parsed.wrapTime ? <span className="pp-board-meta-item">收工 {parsed.wrapTime}</span> : null}
            {parsed.workHours ? <span className="pp-board-meta-item">工作 {parsed.workHours}h</span> : null}
            {parsed.shootHours ? <span className="pp-board-meta-item">拍摄 {parsed.shootHours}h</span> : null}
            <span className="pp-board-meta-item pp-board-meta-count">
              识别 {parseDiff.decisions.length + parseDiff.unmatched.length} 场
            </span>
          </div>
          <div className="pp-board-hint">
            拖动场号卡片到对应分区 · 移动到某分区 = 该场状态变更 ·
            未拖动的场号留在「待分配」不会写入 ·
            <strong>增删的场会同步变更大计划当天和销场状态</strong>
          </div>
        </div>

        {/* 桶 */}
        <div className="pp-board-body">
          <Bucket
            title="📋 待分配" tone="idle" count={buckets.unassigned.length}
            desc="未拖动的场号不会写入任何状态"
            onDrop={(e) => onDropToBucket(e, "unassigned")} onDragOver={onDragOver}
          >
            {buckets.unassigned.map((d) => <Chip key={d._uid} d={d} onDragStart={onDragStart} rowsById={rowsById} />)}
          </Bucket>

          <Bucket
            title="✅ 销场 (已拍)" tone="completed" count={buckets.completed.length}
            desc="大计划对应场标「已拍」"
            onDrop={(e) => onDropToBucket(e, "completed")} onDragOver={onDragOver}
          >
            {buckets.completed.map((d) => <Chip key={d._uid} d={d} onDragStart={onDragStart} rowsById={rowsById} />)}
          </Bucket>

          <Bucket
            title="➕ 加拍" tone="added" count={buckets.added.length}
            desc="加拍的场 · 会自动挪到今天"
            onDrop={(e) => onDropToBucket(e, "added")} onDragOver={onDragOver}
          >
            {buckets.added.map((d) => <Chip key={d._uid} d={d} onDragStart={onDragStart} rowsById={rowsById} />)}
          </Bucket>

          <Bucket
            title="➖ 删场" tone="deleted" count={buckets.deleted.length}
            desc="删掉的场 · 大计划标「删场」"
            onDrop={(e) => onDropToBucket(e, "deleted")} onDragOver={onDragOver}
          >
            {buckets.deleted.map((d) => <Chip key={d._uid} d={d} onDragStart={onDragStart} rowsById={rowsById} />)}
          </Bucket>

          <Bucket
            title="↺ 甩戏" tone="shuai" count={buckets.shuai.length}
            desc="今天没拍成 · 恢复「未拍」并记录甩戏原因"
            onDrop={(e) => onDropToBucket(e, "shuai")} onDragOver={onDragOver}
          >
            {buckets.shuai.map((d) => (
              <Chip key={d._uid} d={d} onDragStart={onDragStart} rowsById={rowsById}>
                {d.reason ? <span className="pp-chip-reason">· {d.reason}</span> : null}
              </Chip>
            ))}
          </Bucket>

          <Bucket
            title="🔁 补拍" tone="reshoot" count={buckets.reshoot.length}
            desc="需要补拍 · 回到大计划未排期，标「补拍」"
            onDrop={(e) => onDropToBucket(e, "reshoot")} onDragOver={onDragOver}
          >
            {buckets.reshoot.map((d) => <Chip key={d._uid} d={d} onDragStart={onDragStart} rowsById={rowsById} />)}
          </Bucket>

          <Bucket
            title="🔄 重拍" tone="retake" count={buckets.retake.length}
            desc="需要重拍 · 回到大计划未排期，标「重拍」"
            onDrop={(e) => onDropToBucket(e, "retake")} onDragOver={onDragOver}
          >
            {buckets.retake.map((d) => <Chip key={d._uid} d={d} onDragStart={onDragStart} rowsById={rowsById} />)}
          </Bucket>
        </div>

        {/* 未匹配: 手动绑定区 */}
        {parseDiff.unmatched.length > 0 && (
          <UnmatchedBinder
            parseDiff={parseDiff}
            rows={rows}
            bindQ={bindQ}
            setBindQ={setBindQ}
            bindUnmatched={bindUnmatched}
            onDrop={(i) => setParseDiff({ ...parseDiff, unmatched: parseDiff.unmatched.filter((_, j) => j !== i) })}
          />
        )}

        {/* Footer actions */}
        <div className="pp-board-actions">
          <button className="icon-btn" onClick={onCancel}>取消</button>
          <button
            className="icon-btn primary"
            onClick={onCommit}
            disabled={totalWritten === 0}
          >
            确认并写入 ({totalWritten})
          </button>
        </div>
      </div>
    </div>
  );
}

function Bucket({ title, tone, count, desc, children, onDrop, onDragOver, onClickBucket }) {
  return (
    <div
      className={`pp-bucket pp-bucket-${tone}${onClickBucket ? " pp-bucket-clickable" : ""}`}
      onDrop={onDrop} onDragOver={onDragOver}
      onClick={onClickBucket || undefined}
    >
      <div className="pp-bucket-head">
        <span className="pp-bucket-title">{title}</span>
        <span className="pp-bucket-count">{count}</span>
        {onClickBucket && <span className="pp-bucket-click-hint">← 点击移入</span>}
      </div>
      {desc ? <div className="pp-bucket-desc">{desc}</div> : null}
      <div className="pp-bucket-body">{children}</div>
    </div>
  );
}

function Chip({ d, onDragStart, children, rowsById }) {
  const row = rowsById && rowsById.get(d.sceneId);
  const loc = row?.fields?.location || "";
  const slug = row?.fields?.sceneSlug || row?.fields?.scene || "";
  return (
    <div
      className={`pp-chip pp-chip-${d.kind}`}
      draggable
      onDragStart={(e) => onDragStart(e, d._uid)}
      title={`${d.sceneLabel || d.label} · ${loc || "无地点"} · ${d.fromStatus} → ${d.to}`}
    >
      <span className="pp-chip-id">{d.sceneLabel || d.label}</span>
      {slug ? <span className="pp-chip-slug">{slug}</span> : null}
      {loc ? <span className="pp-chip-loc">{loc}</span> : null}
      {children}
    </div>
  );
}

function UnmatchedBinder({ parseDiff, rows, bindQ, setBindQ, bindUnmatched, onDrop }) {
  const [manualQ, setManualQ] = React.useState("");
  const [manualOpen, setManualOpen] = React.useState(false);

  const BUCKET_OPTIONS = [
    { kind: "pending",   label: "待分配",    cls: "ub-btn-pending"   },
    { kind: "completed", label: "销场(已拍)", cls: "ub-btn-completed" },
    { kind: "added",     label: "加拍",      cls: "ub-btn-added"     },
    { kind: "deleted",   label: "删场",      cls: "ub-btn-deleted"   },
    { kind: "shuai",     label: "甩戏",      cls: "ub-btn-shuai"     },
    { kind: "reshoot",   label: "补拍",      cls: "ub-btn-reshoot"   },
    { kind: "retake",    label: "重拍",      cls: "ub-btn-retake"    },
  ];

  const getBestRow = (label) => {
    const raw = String(label || "").trim().toUpperCase().replace(/\s/g, "");
    if (!raw) return null;
    const exact = rows.find((r) => {
      const ch = String(r.fields?.chang || "").trim().toUpperCase().replace(/\s/g, "");
      return ch === raw;
    });
    if (exact) return exact;
    const numCore = raw.replace(/[^0-9]/g, "");
    if (!numCore) return null;
    return rows.find((r) => {
      const ch = String(r.fields?.chang || "").trim().toUpperCase();
      return ch.replace(/[^0-9]/g, "") === numCore;
    }) || null;
  };

  const searchRows = (q) => {
    if (!q.trim()) return [];
    const uq = q.trim().toUpperCase();
    return rows.filter((r) => {
      const ji = String(r.fields?.ji || "").trim();
      const ch = String(r.fields?.chang || "").trim().toUpperCase();
      if (!ch) return false;
      return `${ji}-${ch}`.toUpperCase().includes(uq) || ch.includes(uq);
    }).slice(0, 10);
  };

  const manualMatches = searchRows(manualQ);

  return (
    <div className="pp-board-unmatched">
      <div className="pp-board-unmatched-title">
        ⚠ {parseDiff.unmatched.length} 个场号未自动匹配 — 为每个场号选择去向，或拖拽到上方区域：
      </div>

      {parseDiff.unmatched.map((u, i) => {
        const bestRow = getBestRow(u.label);
        const q = (bindQ[i] || "").trim().toUpperCase();
        const searchMatches = searchRows(bindQ[i] || "");

        return (
          <div key={i} className="ub-row">
            <span
              className="ub-scene-chip"
              draggable={!!bestRow}
              onDragStart={(e) => {
                if (!bestRow) return;
                e.dataTransfer.setData("text/plain", JSON.stringify({ unmatchedIdx: i, rowId: bestRow.id }));
                e.dataTransfer.effectAllowed = "move";
              }}
              title={bestRow
                ? `${bestRow.fields?.ji ? bestRow.fields.ji + "-" : ""}${bestRow.fields?.chang || ""} ${bestRow.fields?.location || ""}`
                : u.label}
            >
              {u.label}
            </span>

            <div className="ub-bucket-btns">
              {BUCKET_OPTIONS.map((opt) => (
                <button
                  key={opt.kind}
                  className={`ub-bucket-btn ${opt.cls}${!bestRow ? " ub-btn-disabled" : ""}`}
                  onClick={() => {
                    if (bestRow) bindUnmatched(i, bestRow, opt.kind);
                  }}
                  title={bestRow ? `移入「${opt.label}」` : "未找到匹配场号，请在右侧搜索后选择"}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="ub-search-wrap" style={{ position: "relative" }}>
              <input
                className="pp-diff-bind-input"
                placeholder="搜索场号"
                value={bindQ[i] || ""}
                onChange={(e) => setBindQ({ ...bindQ, [i]: e.target.value })}
              />
              {q && searchMatches.length > 0 && (
                <div className="pp-diff-bind-list" style={{ position: "absolute", top: "100%", left: 0, zIndex: 20, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 6, minWidth: 220 }}>
                  {searchMatches.map((r) => (
                    <div key={r.id} className="ub-search-result-row">
                      <span className="ub-search-result-label">
                        <code>{r.fields.ji ? `${r.fields.ji}-${r.fields.chang}` : r.fields.chang}</code>
                        <span style={{ fontSize: 10, color: "var(--ink-3)", marginLeft: 4 }}>{(r.fields.location || "").slice(0, 12)}</span>
                      </span>
                      <div className="ub-search-result-btns">
                        {BUCKET_OPTIONS.map((opt) => (
                          <button
                            key={opt.kind}
                            className={`ub-bucket-btn ub-bucket-btn-sm ${opt.cls}`}
                            onClick={() => { bindUnmatched(i, r, opt.kind); setBindQ({ ...bindQ, [i]: "" }); }}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button className="pp-diff-bind-drop" onClick={() => onDrop(i)} title="忽略此条">×</button>
          </div>
        );
      })}

      <div className="ub-manual-add">
        <span className="ub-manual-label">手动添加：</span>
        <div style={{ position: "relative", display: "inline-block" }}>
          <input
            className="pp-diff-bind-input"
            placeholder="输入场号搜索"
            value={manualQ}
            onChange={(e) => { setManualQ(e.target.value); setManualOpen(true); }}
            onFocus={() => setManualOpen(true)}
            onBlur={() => setTimeout(() => setManualOpen(false), 200)}
          />
          {manualOpen && manualMatches.length > 0 && (
            <div className="pp-diff-bind-list" style={{ position: "absolute", top: "100%", left: 0, zIndex: 20, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 6, minWidth: 240 }}>
              {manualMatches.map((r) => (
                <div key={r.id} className="ub-search-result-row">
                  <span className="ub-search-result-label">
                    <code>{r.fields.ji ? `${r.fields.ji}-${r.fields.chang}` : r.fields.chang}</code>
                    <span style={{ fontSize: 10, color: "var(--ink-3)", marginLeft: 4 }}>{(r.fields.location || "").slice(0, 12)}</span>
                  </span>
                  <div className="ub-search-result-btns">
                    {BUCKET_OPTIONS.map((opt) => (
                      <button
                        key={opt.kind}
                        className={`ub-bucket-btn ub-bucket-btn-sm ${opt.cls}`}
                        onClick={() => {
                          const newIdx = parseDiff.unmatched.length;
                          bindUnmatched(newIdx, r, opt.kind);
                          setManualQ("");
                          setManualOpen(false);
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Help (帮助) — keyboard shortcuts and tab guide
// ---------------------------------------------------------------------------

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = IS_MAC ? "⌘" : "Ctrl";

function Kbd({ children }) {
  return <kbd className="kbd">{children}</kbd>;
}

function HelpView() {
  return (
    <div className="view-root help-root">
      <div className="help-card">
        <h1>影 · 统 使用帮助</h1>
        <p className="help-lead">
          一份给制片 / 统筹的全键盘 + 高效工作台。下面列出最常用的操作。
        </p>
        <div className="help-os-badge">
          当前系统：<Kbd>{IS_MAC ? "macOS — 使用 ⌘ Command" : "Windows — 使用 Ctrl"}</Kbd>
        </div>

        <h2>🎯 场次状态 (重点)</h2>
        <p>
          每一场戏有 6 种状态,可以在大计划 / 销场 / 未排期 的"状态"列下拉切换。
          状态修改后,会自动触发下面的规则:
        </p>
        <table className="help-table">
          <tbody>
            <tr><td><span className="help-pill">未拍</span></td><td>默认状态,还没拍或等待重排</td></tr>
            <tr><td><span className="help-pill">已拍</span></td><td>拍摄完成。实际拍摄日自动填入当天日期</td></tr>
            <tr><td><span className="help-pill">增拍</span></td><td>原本不在这天,但当天临时加拍。场号显示为 <code>1-33(加)</code></td></tr>
            <tr><td><span className="help-pill">补拍</span></td><td>需要再补拍一次。<b>自动从所在天移到未排期</b>,场号带 <code>(补)</code> 后缀,方便后续重新排期</td></tr>
            <tr><td><span className="help-pill">重拍</span></td><td>整场重拍。<b>自动从所在天移到未排期</b>,场号带 <code>(重)</code> 后缀</td></tr>
            <tr><td><span className="help-pill">甩戏</span></td><td>当天计划内但没拍完,留待后续。<b>自动从所在天移到未排期</b>,带 <code>(甩)</code> 后缀;生产进度表的"甩戏场号"列会自动展示</td></tr>
            <tr><td><span className="help-pill">删场</span></td><td>剧本删了这场。同步勾上"废场"标记,带删除线,不计入分场 / 角色统计,但大计划里保留以便追溯</td></tr>
          </tbody>
        </table>
        <div className="help-tip">
          💡 从大计划把一场拖回"未排期"区会自动把状态切成"甩戏";状态菜单手动选"甩戏"效果一样。
          把这场再排上某一天,状态会恢复为"未拍"。
        </div>

        <h2>📌 表格选择 + 填充</h2>
        <table className="help-table">
          <thead><tr><th>操作</th><th>macOS</th><th>Windows</th></tr></thead>
          <tbody>
            <tr><td>全选可编辑单元格</td><td><Kbd>⌘</Kbd>+<Kbd>A</Kbd></td><td><Kbd>Ctrl</Kbd>+<Kbd>A</Kbd></td></tr>
            <tr><td>向下填充选区</td><td><Kbd>Alt</Kbd>+<Kbd>↓</Kbd></td><td><Kbd>Alt</Kbd>+<Kbd>↓</Kbd></td></tr>
            <tr><td>向右填充选区</td><td><Kbd>Alt</Kbd>+<Kbd>→</Kbd></td><td><Kbd>Alt</Kbd>+<Kbd>→</Kbd></td></tr>
            <tr><td>立即保存</td><td><Kbd>⌘</Kbd>+<Kbd>S</Kbd></td><td><Kbd>Ctrl</Kbd>+<Kbd>S</Kbd></td></tr>
            <tr><td>清除选区</td><td><Kbd>Esc</Kbd></td><td><Kbd>Esc</Kbd></td></tr>
            <tr><td>区间选择</td><td>点击 + 拖动</td><td>点击 + 拖动</td></tr>
            <tr><td>区间扩展选择</td><td><Kbd>Shift</Kbd>+点击</td><td><Kbd>Shift</Kbd>+点击</td></tr>
            <tr><td>加选 / 取消单选</td><td><Kbd>⌘</Kbd>+点击</td><td><Kbd>Ctrl</Kbd>+点击</td></tr>
            <tr><td>选整行 / 整列</td><td colSpan="2">点击行号 / 列头（可拖动多行多列）</td></tr>
          </tbody>
        </table>

        <h2>📋 批量填充工作流 (重点)</h2>
        <p>
          想把同一个值快速填到多行/多列,流程如下:
        </p>
        <ol className="help-list">
          <li>填好一格(比如某场的"实拍地")作为"源值"</li>
          <li>点这一格,然后<b>按住鼠标拖到</b>要批量填的最后一行 — 形成一个矩形选区</li>
          <li>(或者点行号 / 列头来按整行整列选)</li>
          <li>按 <Kbd>Alt</Kbd> + <Kbd>↓</Kbd> → 选区第一行的值会复制到下面所有选中的行</li>
        </ol>
        <div className="help-tip">
          💡 例: 路回出租屋 17 场都在一个地方拍 →
          填好第 1 场的实拍地 → 从这格往下拖到第 17 场 → <Kbd>Alt</Kbd>+<Kbd>↓</Kbd> → 17 场全部填上
        </div>

        <h2>↩ 撤销 / 重做</h2>
        <table className="help-table">
          <thead><tr><th>操作</th><th>macOS</th><th>Windows</th></tr></thead>
          <tbody>
            <tr><td>撤销</td><td><Kbd>⌘</Kbd>+<Kbd>Z</Kbd></td><td><Kbd>Ctrl</Kbd>+<Kbd>Z</Kbd></td></tr>
            <tr><td>重做</td><td><Kbd>⌘</Kbd>+<Kbd>Shift</Kbd>+<Kbd>Z</Kbd></td><td><Kbd>Ctrl</Kbd>+<Kbd>Y</Kbd> 或 <Kbd>Ctrl</Kbd>+<Kbd>Shift</Kbd>+<Kbd>Z</Kbd></td></tr>
            <tr><td>搜索集-场跳转</td><td><Kbd>/</Kbd></td><td><Kbd>/</Kbd></td></tr>
          </tbody>
        </table>

        <h2>🗺 实拍地搜索</h2>
        <p>
          在任意视图点击"实拍地"格子,会弹出高德地图搜索框。
          输入关键字 (如「华美空间」「万丽酒店」) → 候选列表 → 回车选第一条 / 鼠标点选。
          如果想保留手动输入的文字,点底部"⤷ 直接保存"即可。
        </p>

        <h2>🎭 角色格操作</h2>
        <table className="help-table">
          <thead><tr><th>场景</th><th>操作</th><th>效果</th></tr></thead>
          <tbody>
            <tr><td>标记演员出场</td><td>双击空格</td><td>自动填入角色缩写（如"晨"）</td></tr>
            <tr><td>编辑出场内容</td><td>双击已有内容的格</td><td>弹出输入框，可自由修改（加序号①②、备注等）</td></tr>
            <tr><td>确认修改</td><td><Kbd>Enter</Kbd> 或点击其他格</td><td>保存新内容</td></tr>
            <tr><td>取消修改</td><td><Kbd>Esc</Kbd></td><td>恢复原内容</td></tr>
            <tr><td>取消出场</td><td>编辑后清空内容再确认</td><td>格子变回空（未出场）</td></tr>
            <tr><td>修改角色缩写</td><td>双击列头</td><td>弹出缩写编辑框，改完 Enter 保存</td></tr>
          </tbody>
        </table>
        <div className="help-tip">
          💡 批量标记：先双击第一格填入缩写 → 拖选多行 → <Kbd>Alt</Kbd>+<Kbd>↓</Kbd> 向下填充，快速标记连续场次的同一演员
        </div>

        <h2>⌨️ 单元格编辑快捷键</h2>
        <table className="help-table">
          <thead><tr><th>操作</th><th>macOS</th><th>Windows</th></tr></thead>
          <tbody>
            <tr><td>保存并退出编辑</td><td><Kbd>Enter</Kbd> 或 <Kbd>⌘</Kbd>+<Kbd>Enter</Kbd></td><td><Kbd>Enter</Kbd> 或 <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd></td></tr>
            <tr><td>换行（多行文本格）</td><td><Kbd>Shift</Kbd>+<Kbd>Enter</Kbd></td><td><Kbd>Shift</Kbd>+<Kbd>Enter</Kbd></td></tr>
            <tr><td>取消编辑</td><td><Kbd>Esc</Kbd></td><td><Kbd>Esc</Kbd></td></tr>
          </tbody>
        </table>
        <div className="help-tip">
          💡 多行文本格（如备注、拍摄说明）支持 <b>Shift+Enter</b> 换行；编辑完成后按 <b>Enter</b> 或 <b>⌘/Ctrl+Enter</b> 保存。
        </div>

        <h2>📅 大计划 (排期表) 专属</h2>
        <table className="help-table">
          <tbody>
            <tr><td>每天横条上的 <span className="help-pill">⇣ 顺延</span></td><td>以这一天为起点,后续所有天自动 +1 天</td></tr>
            <tr><td>分组之间的横线</td><td>点击 → 弹出"插入 N 天"输入框</td></tr>
            <tr><td>勾选场次 + 拖动</td><td>批量移动场次到任意一天</td></tr>
            <tr><td>拖动某场回未排期区</td><td>标记为"甩戏",生产进度表的"甩戏场号"列会记录</td></tr>
          </tbody>
        </table>

        <h2>📜 销场 / 🗓 生产进度</h2>
        <p>
          <b>销场</b> tab 是顺场表的镜像 + 状态/计划日/实拍日 3 列。
          状态、计划日、实拍日可直接修改,并同步回大计划和生产进度。
        </p>
        <p>
          <b>生产进度</b> tab 每行对应一个拍摄日,可编辑日期、出工/收工/备注等,
          自动派生: 销场场号、甩戏场号、增删场号、计划/完成场页数及累计。
        </p>

        <h2>📤 日报 PDF 上传 + 自动解析</h2>
        <p>
          在<b>生产进度</b>tab,每一天最右侧有"↑ 上传"按钮。
          上传当天的拍摄日报 PDF 后,系统会用豆包多模态模型自动提取:
        </p>
        <ul className="help-list">
          <li>出工 / 第一镜 / 收工时间、工时、拍摄时长</li>
          <li>场记备注 (异常、超时等)</li>
          <li>已完成的场次 → <b>自动在大计划里标记为"已拍"</b></li>
        </ul>
        <p>PDF 会保存到 <code>workspace/uploads/day_reports/</code>,以便随时翻看。</p>

        <h2>🎭 角色档期</h2>
        <p>
          自然语言描述档期 (例: "4月1日进组,周六日不来,5月20号婚礼请假"),
          点"解析为档期",DeepSeek 会自动拆成结构化的进组/请假时段,并提取演员名、合同天数等元信息。
        </p>

        <h2>💾 自动保存</h2>
        <p>
          所有改动每 300 毫秒自动保存到 <code>workspace/*.json</code>。
          顶部"保存中…"灰色文字表示正在写盘。
          所有数据都在本地文件,放心改不会丢。
        </p>

        <h2>📥 导出 Excel</h2>
        <p>
          顶部 <span className="help-pill">导出</span> 按钮一键生成
          <code>workspace/exports/项目名_统筹_时间戳.xlsx</code>,
          包含 6 个 sheet: 顺场表 / 分场表 / 角色戏份表 / 大计划 / 销场 / 生产进度。
          沿用原 Excel 模板的样式。
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main App
// ---------------------------------------------------------------------------

