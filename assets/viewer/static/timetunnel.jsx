// 时空隧道 — 胶片风格日历 + 快照浏览 + Diff 对比
function TimeTunnelView({ master, profile, roleSchedule, productionReports }) {
  const [snapshots, setSnapshots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedSnap, setSelectedSnap] = useState(null);
  const [snapData, setSnapData] = useState(null);
  const [snapLoading, setSnapLoading] = useState(false);
  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [hoveredDate, setHoveredDate] = useState(null);

  const loadSnapshots = () => {
    setLoading(true);
    fetch("/api/snapshots")
      .then((r) => r.json())
      .then((list) => {
        setSnapshots(list);
        setLoading(false);
        if (list.length > 0) {
          const d = new Date(list[0].savedAt);
          if (!isNaN(d)) setCalMonth({ year: d.getFullYear(), month: d.getMonth() });
        }
      })
      .catch(() => setLoading(false));
  };

  useEffect(() => { loadSnapshots(); }, []);

  const snapsByDate = useMemo(() => {
    const m = {};
    for (const s of snapshots) {
      const d = s.date || s.savedAt?.slice(0, 10) || "";
      if (!m[d]) m[d] = [];
      m[d].push(s);
    }
    return m;
  }, [snapshots]);

  // production_reports 按 key 前缀日期（上传/处理日）索引，多条取完成场数最多的
  const reportByDate = useMemo(() => {
    if (!productionReports) return {};
    const m = {};
    for (const [key, rpt] of Object.entries(productionReports)) {
      const d = key.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      if (!m[d] || (rpt.completedScenesCount || 0) > (m[d].completedScenesCount || 0)) m[d] = rpt;
    }
    return m;
  }, [productionReports]);

  const fetchSnap = async (snap) => {
    const r = await fetch(`/api/snapshot/${encodeURIComponent(snap.file)}`);
    const data = await r.json();
    if (data && data.schedule && data.schedule.groups) {
      data.schedule = {
        ...data.schedule,
        groups: data.schedule.groups.map((g) =>
          g.completed ? { ...g, completed: false, completedAt: null } : g
        ),
      };
    }
    return data;
  };

  const openSnap = async (snap) => {
    setSelectedSnap(snap);
    setSnapData(null);
    setSnapLoading(true);
    try {
      setSnapData(await fetchSnap(snap));
    } catch (_) { setSnapData(null); }
    setSnapLoading(false);
  };

  const prevMonth = () => setCalMonth(({ year: y, month: m }) => {
    const d = new Date(y, m - 1, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const nextMonth = () => setCalMonth(({ year: y, month: m }) => {
    const d = new Date(y, m + 1, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
  const MONTHS_CN = ["一月","二月","三月","四月","五月","六月","七月","八月","九月","十月","十一月","十二月"];

  const buildCalDays = () => {
    const { year, month } = calMonth;
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;
    const days = [];
    for (let i = 0; i < firstDay; i++) days.push({ empty: true, key: `e${i}` });
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
      const snaps = snapsByDate[dateStr] || [];
      days.push({ day: d, dateStr, snaps, isToday: dateStr === todayStr });
    }
    return days;
  };

  const monthSnaps = useMemo(() => {
    const { year, month } = calMonth;
    const prefix = `${year}-${String(month+1).padStart(2,"0")}`;
    return snapshots.filter((s) => (s.date || "").startsWith(prefix));
  }, [snapshots, calMonth]);

  // 快照查看器
  if (selectedSnap) {
    const dt = new Date(selectedSnap.savedAt);
    const timeLabel = isNaN(dt) ? selectedSnap.savedAt : dt.toLocaleString("zh-CN", {
      year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit",
    });
    const summary = selectedSnap.summary || {};
    const note = summary.note || "";

    return (
      <div className="tt-viewer">
        <div className="tt-viewer-bar">
          <button className="tt-back-btn" onClick={() => { setSelectedSnap(null); setSnapData(null); }}>
            ← 返回时空隧道
          </button>
          <div className="tt-viewer-meta">
            <span className="tt-viewer-title">📋 {timeLabel}</span>
            {summary.totalDays > 0 && (
              <span className="tt-viewer-summary">{summary.totalDays} 天 · {summary.totalScenes} 场</span>
            )}
            <span className="tt-viewer-badge">只读快照</span>
          </div>
        </div>

        {note && (
          <div className="tt-snap-note-bar">
            <span className="tt-snap-note-icon">✦</span>
            <span className="tt-snap-note-text">{note}</span>
          </div>
        )}

        {snapLoading && (
          <div className="tt-center-msg"><div className="tt-spinner" /><span>载入快照中…</span></div>
        )}
        {!snapLoading && snapData && snapData.schedule && (
          <BigPlanView
            master={master}
            schedule={snapData.schedule}
            roleSchedule={roleSchedule}
            profile={profile}
            dispatch={() => {}}
            onShowConfirm={() => {}}
            readOnly={true}
          />
        )}
        {!snapLoading && (!snapData || !snapData.schedule) && (
          <div className="tt-center-msg">快照数据无效或已损坏</div>
        )}
      </div>
    );
  }

  const calDays = buildCalDays();
  const { year, month } = calMonth;

  return (
    <div className="tt-page">
      <div className="tt-film-strip tt-film-strip-left">
        {Array.from({ length: 18 }).map((_, i) => <div key={i} className="tt-film-hole" />)}
      </div>

      <div className="tt-body">
        <div className="tt-header">
          <div className="tt-title-row">
            <span className="tt-film-icon">🎞</span>
            <h2 className="tt-title">时空隧道</h2>
            <span className="tt-total-badge">{snapshots.length} 份快照</span>
          </div>
          <p className="tt-subtitle">每次在生产进度表点击"保存"，大计划会自动留存一份历史版本</p>
        </div>

        <div className="tt-content">
          <div className="tt-cal-wrap">
            <div className="tt-cal-card">
              <div className="tt-cal-sprocket">
                {Array.from({ length: 10 }).map((_, i) => <div key={i} className="tt-sprocket-hole" />)}
              </div>
              <div className="tt-cal-inner">
                <div className="tt-cal-header">
                  <button className="tt-nav-btn" onClick={prevMonth}>‹</button>
                  <div className="tt-cal-month-label">
                    <span className="tt-cal-year">{year}</span>
                    <span className="tt-cal-month-name">{MONTHS_CN[month]}</span>
                  </div>
                  <button className="tt-nav-btn" onClick={nextMonth}>›</button>
                </div>
                <div className="tt-cal-grid">
                  {WEEKDAYS.map((w) => <div key={w} className="tt-cal-weekday">{w}</div>)}
                  {calDays.map((cell) => {
                    if (cell.empty) return <div key={cell.key} className="tt-cal-cell tt-cal-cell-empty" />;
                    const hasSnap = cell.snaps.length > 0;
                    const isHovered = hoveredDate === cell.dateStr;
                    return (
                      <div
                        key={cell.dateStr}
                        className={["tt-cal-cell", hasSnap ? "tt-cal-cell-snap" : "", cell.isToday ? "tt-cal-cell-today" : "", isHovered && hasSnap ? "tt-cal-cell-hover" : ""].filter(Boolean).join(" ")}
                        onClick={() => hasSnap && openSnap(cell.snaps[0])}
                        onMouseEnter={() => hasSnap && setHoveredDate(cell.dateStr)}
                        onMouseLeave={() => setHoveredDate(null)}
                        title={hasSnap ? `${cell.snaps.length} 份快照 — 点击查看` : ""}
                      >
                        <span className="tt-cal-day-num">{cell.day}</span>
                        {hasSnap && <span className="tt-cal-snap-dot" />}
                        {cell.isToday && !hasSnap && <span className="tt-cal-today-dot" />}
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="tt-cal-sprocket">
                {Array.from({ length: 10 }).map((_, i) => <div key={i} className="tt-sprocket-hole" />)}
              </div>
            </div>
          </div>

          <div className="tt-sidebar">
            <div className="tt-sidebar-header">
              <span className="tt-sidebar-title">{MONTHS_CN[month]} 快照记录</span>
              {monthSnaps.length > 0 && <span className="tt-sidebar-count">{monthSnaps.length} 份</span>}
            </div>

            {loading ? (
              <div className="tt-center-msg"><div className="tt-spinner" /><span>载入中…</span></div>
            ) : snapshots.length === 0 ? (
              <div className="tt-empty-state">
                <div className="tt-empty-icon">🎞️</div>
                <div className="tt-empty-title">暂无快照</div>
                <div className="tt-empty-desc">在生产进度表中点击"保存"，大计划会自动留存一份历史版本</div>
              </div>
            ) : monthSnaps.length === 0 ? (
              <div className="tt-empty-state">
                <div className="tt-empty-icon">📭</div>
                <div className="tt-empty-title">本月暂无记录</div>
                <div className="tt-empty-desc">切换月份查看其他时间的快照</div>
              </div>
            ) : (
              <div className="tt-snap-list">
                {monthSnaps.map((s, idx) => {
                  const dt = new Date(s.savedAt);
                  const dateLabel = isNaN(dt) ? s.date : dt.toLocaleDateString("zh-CN", { month: "long", day: "numeric" });
                  const timeLabel = isNaN(dt) ? "" : dt.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
                  const summary = s.summary || {};
                  const note = summary.note || "";
                  return (
                    <button key={s.file} className="tt-snap-card" onClick={() => openSnap(s)}>
                      <div className="tt-snap-card-num">{String(monthSnaps.length - idx).padStart(2, "0")}</div>
                      <div className="tt-snap-card-body">
                        <div className="tt-snap-card-date">{dateLabel}</div>
                        <div className="tt-snap-card-time">{timeLabel} 保存{summary.totalScenes > 0 ? ` · ${summary.totalScenes} 场` : ""}</div>
                        {note && <div className="tt-snap-card-note">{note}</div>}
                        {(() => {
                          const rpt = reportByDate[s.date];
                          if (!rpt) return null;
                          const locs = (rpt.location || rpt.sceneSlug || "").split(/[,，、]/)[0].trim();
                          const cnt = rpt.completedScenesCount || 0;
                          const callTime = rpt.callTime || "";
                          const firstShot = rpt.firstShot || "";
                          return (
                            <div className="tt-snap-card-prod">
                              {locs && <span className="tt-scp-loc" title={rpt.location || rpt.sceneSlug}>{locs}</span>}
                              {cnt > 0 && <span className="tt-scp-scenes">✓ {cnt} 场</span>}
                              {(callTime || firstShot) && (
                                <span className="tt-scp-time">
                                  {callTime ? `通告 ${callTime}` : ""}
                                  {callTime && firstShot ? " · " : ""}
                                  {firstShot ? `开拍 ${firstShot}` : ""}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                      <div className="tt-snap-card-arrow">▶</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="tt-film-strip tt-film-strip-right">
        {Array.from({ length: 18 }).map((_, i) => <div key={i} className="tt-film-hole" />)}
      </div>
    </div>
  );
}
