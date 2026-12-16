function TimeTunnelView({ master, profile, roleSchedule, productionReports }) {
  const [snapshots, setSnapshots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedSnap, setSelectedSnap] = useState(null);
  const [snapData, setSnapData] = useState(null);
  const [snapLoading, setSnapLoading] = useState(false);
  const [calMonth, setCalMonth] = useState(() => {
    const now = /* @__PURE__ */ new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [hoveredDate, setHoveredDate] = useState(null);
  const loadSnapshots = () => {
    setLoading(true);
    fetch("/api/snapshots").then((r) => r.json()).then((list) => {
      setSnapshots(list);
      setLoading(false);
      if (list.length > 0) {
        const d = new Date(list[0].savedAt);
        if (!isNaN(d)) setCalMonth({ year: d.getFullYear(), month: d.getMonth() });
      }
    }).catch(() => setLoading(false));
  };
  useEffect(() => {
    loadSnapshots();
  }, []);
  const snapsByDate = useMemo(() => {
    const m = {};
    for (const s of snapshots) {
      const d = s.date || s.savedAt?.slice(0, 10) || "";
      if (!m[d]) m[d] = [];
      m[d].push(s);
    }
    return m;
  }, [snapshots]);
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
        groups: data.schedule.groups.map(
          (g) => g.completed ? { ...g, completed: false, completedAt: null } : g
        )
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
    } catch (_) {
      setSnapData(null);
    }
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
  const WEEKDAYS = ["\u65E5", "\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D"];
  const MONTHS_CN = ["\u4E00\u6708", "\u4E8C\u6708", "\u4E09\u6708", "\u56DB\u6708", "\u4E94\u6708", "\u516D\u6708", "\u4E03\u6708", "\u516B\u6708", "\u4E5D\u6708", "\u5341\u6708", "\u5341\u4E00\u6708", "\u5341\u4E8C\u6708"];
  const buildCalDays = () => {
    const { year: year2, month: month2 } = calMonth;
    const firstDay = new Date(year2, month2, 1).getDay();
    const daysInMonth = new Date(year2, month2 + 1, 0).getDate();
    const today = /* @__PURE__ */ new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const days = [];
    for (let i = 0; i < firstDay; i++) days.push({ empty: true, key: `e${i}` });
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year2}-${String(month2 + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const snaps = snapsByDate[dateStr] || [];
      days.push({ day: d, dateStr, snaps, isToday: dateStr === todayStr });
    }
    return days;
  };
  const monthSnaps = useMemo(() => {
    const { year: year2, month: month2 } = calMonth;
    const prefix = `${year2}-${String(month2 + 1).padStart(2, "0")}`;
    return snapshots.filter((s) => (s.date || "").startsWith(prefix));
  }, [snapshots, calMonth]);
  if (selectedSnap) {
    const dt = new Date(selectedSnap.savedAt);
    const timeLabel = isNaN(dt) ? selectedSnap.savedAt : dt.toLocaleString("zh-CN", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
    const summary = selectedSnap.summary || {};
    const note = summary.note || "";
    return /* @__PURE__ */ React.createElement("div", { className: "tt-viewer" }, /* @__PURE__ */ React.createElement("div", { className: "tt-viewer-bar" }, /* @__PURE__ */ React.createElement("button", { className: "tt-back-btn", onClick: () => {
      setSelectedSnap(null);
      setSnapData(null);
    } }, "\u2190 \u8FD4\u56DE\u65F6\u7A7A\u96A7\u9053"), /* @__PURE__ */ React.createElement("div", { className: "tt-viewer-meta" }, /* @__PURE__ */ React.createElement("span", { className: "tt-viewer-title" }, "\u{1F4CB} ", timeLabel), summary.totalDays > 0 && /* @__PURE__ */ React.createElement("span", { className: "tt-viewer-summary" }, summary.totalDays, " \u5929 \xB7 ", summary.totalScenes, " \u573A"), /* @__PURE__ */ React.createElement("span", { className: "tt-viewer-badge" }, "\u53EA\u8BFB\u5FEB\u7167"))), note && /* @__PURE__ */ React.createElement("div", { className: "tt-snap-note-bar" }, /* @__PURE__ */ React.createElement("span", { className: "tt-snap-note-icon" }, "\u2726"), /* @__PURE__ */ React.createElement("span", { className: "tt-snap-note-text" }, note)), snapLoading && /* @__PURE__ */ React.createElement("div", { className: "tt-center-msg" }, /* @__PURE__ */ React.createElement("div", { className: "tt-spinner" }), /* @__PURE__ */ React.createElement("span", null, "\u8F7D\u5165\u5FEB\u7167\u4E2D\u2026")), !snapLoading && snapData && snapData.schedule && /* @__PURE__ */ React.createElement(
      BigPlanView,
      {
        master,
        schedule: snapData.schedule,
        roleSchedule,
        profile,
        dispatch: () => {
        },
        onShowConfirm: () => {
        },
        readOnly: true
      }
    ), !snapLoading && (!snapData || !snapData.schedule) && /* @__PURE__ */ React.createElement("div", { className: "tt-center-msg" }, "\u5FEB\u7167\u6570\u636E\u65E0\u6548\u6216\u5DF2\u635F\u574F"));
  }
  const calDays = buildCalDays();
  const { year, month } = calMonth;
  return /* @__PURE__ */ React.createElement("div", { className: "tt-page" }, /* @__PURE__ */ React.createElement("div", { className: "tt-film-strip tt-film-strip-left" }, Array.from({ length: 18 }).map((_, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: "tt-film-hole" }))), /* @__PURE__ */ React.createElement("div", { className: "tt-body" }, /* @__PURE__ */ React.createElement("div", { className: "tt-header" }, /* @__PURE__ */ React.createElement("div", { className: "tt-title-row" }, /* @__PURE__ */ React.createElement("span", { className: "tt-film-icon" }, "\u{1F39E}"), /* @__PURE__ */ React.createElement("h2", { className: "tt-title" }, "\u65F6\u7A7A\u96A7\u9053"), /* @__PURE__ */ React.createElement("span", { className: "tt-total-badge" }, snapshots.length, " \u4EFD\u5FEB\u7167")), /* @__PURE__ */ React.createElement("p", { className: "tt-subtitle" }, '\u6BCF\u6B21\u5728\u751F\u4EA7\u8FDB\u5EA6\u8868\u70B9\u51FB"\u4FDD\u5B58"\uFF0C\u5927\u8BA1\u5212\u4F1A\u81EA\u52A8\u7559\u5B58\u4E00\u4EFD\u5386\u53F2\u7248\u672C')), /* @__PURE__ */ React.createElement("div", { className: "tt-content" }, /* @__PURE__ */ React.createElement("div", { className: "tt-cal-wrap" }, /* @__PURE__ */ React.createElement("div", { className: "tt-cal-card" }, /* @__PURE__ */ React.createElement("div", { className: "tt-cal-sprocket" }, Array.from({ length: 10 }).map((_, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: "tt-sprocket-hole" }))), /* @__PURE__ */ React.createElement("div", { className: "tt-cal-inner" }, /* @__PURE__ */ React.createElement("div", { className: "tt-cal-header" }, /* @__PURE__ */ React.createElement("button", { className: "tt-nav-btn", onClick: prevMonth }, "\u2039"), /* @__PURE__ */ React.createElement("div", { className: "tt-cal-month-label" }, /* @__PURE__ */ React.createElement("span", { className: "tt-cal-year" }, year), /* @__PURE__ */ React.createElement("span", { className: "tt-cal-month-name" }, MONTHS_CN[month])), /* @__PURE__ */ React.createElement("button", { className: "tt-nav-btn", onClick: nextMonth }, "\u203A")), /* @__PURE__ */ React.createElement("div", { className: "tt-cal-grid" }, WEEKDAYS.map((w) => /* @__PURE__ */ React.createElement("div", { key: w, className: "tt-cal-weekday" }, w)), calDays.map((cell) => {
    if (cell.empty) return /* @__PURE__ */ React.createElement("div", { key: cell.key, className: "tt-cal-cell tt-cal-cell-empty" });
    const hasSnap = cell.snaps.length > 0;
    const isHovered = hoveredDate === cell.dateStr;
    return /* @__PURE__ */ React.createElement(
      "div",
      {
        key: cell.dateStr,
        className: ["tt-cal-cell", hasSnap ? "tt-cal-cell-snap" : "", cell.isToday ? "tt-cal-cell-today" : "", isHovered && hasSnap ? "tt-cal-cell-hover" : ""].filter(Boolean).join(" "),
        onClick: () => hasSnap && openSnap(cell.snaps[0]),
        onMouseEnter: () => hasSnap && setHoveredDate(cell.dateStr),
        onMouseLeave: () => setHoveredDate(null),
        title: hasSnap ? `${cell.snaps.length} \u4EFD\u5FEB\u7167 \u2014 \u70B9\u51FB\u67E5\u770B` : ""
      },
      /* @__PURE__ */ React.createElement("span", { className: "tt-cal-day-num" }, cell.day),
      hasSnap && /* @__PURE__ */ React.createElement("span", { className: "tt-cal-snap-dot" }),
      cell.isToday && !hasSnap && /* @__PURE__ */ React.createElement("span", { className: "tt-cal-today-dot" })
    );
  }))), /* @__PURE__ */ React.createElement("div", { className: "tt-cal-sprocket" }, Array.from({ length: 10 }).map((_, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: "tt-sprocket-hole" }))))), /* @__PURE__ */ React.createElement("div", { className: "tt-sidebar" }, /* @__PURE__ */ React.createElement("div", { className: "tt-sidebar-header" }, /* @__PURE__ */ React.createElement("span", { className: "tt-sidebar-title" }, MONTHS_CN[month], " \u5FEB\u7167\u8BB0\u5F55"), monthSnaps.length > 0 && /* @__PURE__ */ React.createElement("span", { className: "tt-sidebar-count" }, monthSnaps.length, " \u4EFD")), loading ? /* @__PURE__ */ React.createElement("div", { className: "tt-center-msg" }, /* @__PURE__ */ React.createElement("div", { className: "tt-spinner" }), /* @__PURE__ */ React.createElement("span", null, "\u8F7D\u5165\u4E2D\u2026")) : snapshots.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "tt-empty-state" }, /* @__PURE__ */ React.createElement("div", { className: "tt-empty-icon" }, "\u{1F39E}\uFE0F"), /* @__PURE__ */ React.createElement("div", { className: "tt-empty-title" }, "\u6682\u65E0\u5FEB\u7167"), /* @__PURE__ */ React.createElement("div", { className: "tt-empty-desc" }, '\u5728\u751F\u4EA7\u8FDB\u5EA6\u8868\u4E2D\u70B9\u51FB"\u4FDD\u5B58"\uFF0C\u5927\u8BA1\u5212\u4F1A\u81EA\u52A8\u7559\u5B58\u4E00\u4EFD\u5386\u53F2\u7248\u672C')) : monthSnaps.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "tt-empty-state" }, /* @__PURE__ */ React.createElement("div", { className: "tt-empty-icon" }, "\u{1F4ED}"), /* @__PURE__ */ React.createElement("div", { className: "tt-empty-title" }, "\u672C\u6708\u6682\u65E0\u8BB0\u5F55"), /* @__PURE__ */ React.createElement("div", { className: "tt-empty-desc" }, "\u5207\u6362\u6708\u4EFD\u67E5\u770B\u5176\u4ED6\u65F6\u95F4\u7684\u5FEB\u7167")) : /* @__PURE__ */ React.createElement("div", { className: "tt-snap-list" }, monthSnaps.map((s, idx) => {
    const dt = new Date(s.savedAt);
    const dateLabel = isNaN(dt) ? s.date : dt.toLocaleDateString("zh-CN", { month: "long", day: "numeric" });
    const timeLabel = isNaN(dt) ? "" : dt.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    const summary = s.summary || {};
    const note = summary.note || "";
    return /* @__PURE__ */ React.createElement("button", { key: s.file, className: "tt-snap-card", onClick: () => openSnap(s) }, /* @__PURE__ */ React.createElement("div", { className: "tt-snap-card-num" }, String(monthSnaps.length - idx).padStart(2, "0")), /* @__PURE__ */ React.createElement("div", { className: "tt-snap-card-body" }, /* @__PURE__ */ React.createElement("div", { className: "tt-snap-card-date" }, dateLabel), /* @__PURE__ */ React.createElement("div", { className: "tt-snap-card-time" }, timeLabel, " \u4FDD\u5B58", summary.totalScenes > 0 ? ` \xB7 ${summary.totalScenes} \u573A` : ""), note && /* @__PURE__ */ React.createElement("div", { className: "tt-snap-card-note" }, note), (() => {
      const rpt = reportByDate[s.date];
      if (!rpt) return null;
      const locs = (rpt.location || rpt.sceneSlug || "").split(/[,，、]/)[0].trim();
      const cnt = rpt.completedScenesCount || 0;
      const callTime = rpt.callTime || "";
      const firstShot = rpt.firstShot || "";
      return /* @__PURE__ */ React.createElement("div", { className: "tt-snap-card-prod" }, locs && /* @__PURE__ */ React.createElement("span", { className: "tt-scp-loc", title: rpt.location || rpt.sceneSlug }, locs), cnt > 0 && /* @__PURE__ */ React.createElement("span", { className: "tt-scp-scenes" }, "\u2713 ", cnt, " \u573A"), (callTime || firstShot) && /* @__PURE__ */ React.createElement("span", { className: "tt-scp-time" }, callTime ? `\u901A\u544A ${callTime}` : "", callTime && firstShot ? " \xB7 " : "", firstShot ? `\u5F00\u62CD ${firstShot}` : ""));
    })()), /* @__PURE__ */ React.createElement("div", { className: "tt-snap-card-arrow" }, "\u25B6"));
  }))))), /* @__PURE__ */ React.createElement("div", { className: "tt-film-strip tt-film-strip-right" }, Array.from({ length: 18 }).map((_, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: "tt-film-hole" }))));
}
