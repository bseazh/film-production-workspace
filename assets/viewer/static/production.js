function isActionRow(r) {
  const v = r?.fields?.special_dept;
  return typeof v === "string" && v.includes("\u52A8\u4F5C");
}
function isDensityRow(r) {
  const v = r?.fields?.tod;
  return v === "\u6668" || v === "\u660F";
}
function computeOverviewStats(rows) {
  const live = rows.filter((r) => !r.discarded);
  const tally = (filter) => {
    const arr = live.filter(filter);
    return { count: arr.length, pages: sumPages(arr) };
  };
  return {
    total: tally(() => true),
    day: tally((r) => r.fields.tod === "\u65E5"),
    night: tally((r) => r.fields.tod === "\u591C"),
    density: tally(isDensityRow),
    interior: tally((r) => (r.fields.io || "").startsWith("\u5185")),
    exterior: tally((r) => (r.fields.io || "").startsWith("\u5916")),
    action: tally(isActionRow)
  };
}
function computeScheduleStats(schedule, master) {
  const groups = schedule?.groups || [];
  const tags = schedule?.tags || [];
  const tagsById = new Map(tags.map((t) => [t.id, t]));
  const rowsById = new Map(
    (master?.rows || []).filter((r) => !r.discarded).map((r) => [r.id, r])
  );
  const buckets = /* @__PURE__ */ new Map();
  for (const g of groups) {
    const k = g.tagId || "";
    if (!buckets.has(k)) buckets.set(k, { days: 0, sceneIds: /* @__PURE__ */ new Set() });
    const b = buckets.get(k);
    b.days += 1;
    for (const sid of g.sceneIds || []) b.sceneIds.add(sid);
  }
  const order = [];
  const seen = /* @__PURE__ */ new Set();
  for (const g of groups) {
    const k = g.tagId || "";
    if (!seen.has(k)) {
      seen.add(k);
      order.push(k);
    }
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
      groupLabel: k ? tagsById.get(k)?.name || "(\u672A\u77E5\u7EC4\u522B)" : "\u672A\u5206\u7EC4",
      count,
      pages,
      days,
      avgScenes: days > 0 ? count / days : 0,
      avgPages: days > 0 ? pages / days : 0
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
    { idx: 1, name: "\u603B\u573A\u6570/\u603B\u9875\u6570", count: overview.total.count, pages: overview.total.pages },
    { idx: 2, name: "\u65E5\u620F", count: overview.day.count, pages: overview.day.pages },
    { idx: 3, name: "\u591C\u620F", count: overview.night.count, pages: overview.night.pages },
    { idx: 4, name: "\u5BC6\u5EA6\u620F", count: overview.density.count, pages: overview.density.pages, hint: "\u5149\u666F\u4E3A\u300C\u6668\u300D\u300C\u660F\u300D" },
    { idx: 5, name: "\u5185\u666F", count: overview.interior.count, pages: overview.interior.pages },
    { idx: 6, name: "\u5916\u666F", count: overview.exterior.count, pages: overview.exterior.pages },
    { idx: 7, name: "\u52A8\u4F5C\u620F", count: overview.action.count, pages: overview.action.pages, hint: "\u7279\u62CD\u63D0\u793A\u542B\u300C\u52A8\u4F5C\u300D" }
  ];
  const sceneRows = useMemo(() => {
    return sceneGroups.filter((g) => !g.isOS && !g.isDiscarded).map((g, i) => ({
      idx: i + 1,
      name: g.key,
      count: g.rows.length,
      pages: g.pagesInt
    }));
  }, [sceneGroups]);
  const onExport = async () => {
    try {
      const resp = await apiPost("/api/export_synopsis", {});
      if (resp.error) throw new Error(resp.error);
      if (resp.filename) await triggerDownload(resp.filename);
      alert(`\u5DF2\u5BFC\u51FA: ${resp.relativePath || resp.filename}`);
    } catch (err) {
      alert("\u5BFC\u51FA\u5931\u8D25: " + (err.message || err));
    }
  };
  return /* @__PURE__ */ React.createElement("div", { className: "view-root sy-view" }, /* @__PURE__ */ React.createElement("div", { className: "sy-top-bar" }, /* @__PURE__ */ React.createElement("span", { className: "sy-top-title" }, "\u300A", projectName, "\u300B\u5267\u672C\u6982\u8FF0"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: onExport }, "\u5BFC\u51FA\u5267\u672C\u6982\u8FF0 Excel")), /* @__PURE__ */ React.createElement("div", { className: "sy-section" }, /* @__PURE__ */ React.createElement("div", { className: "sy-section-head sy-head-blue" }, "\u5267\u672C\u603B\u6570\u636E"), /* @__PURE__ */ React.createElement("table", { className: "table sy-table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", { style: { width: 50 } }, "\u5E8F\u53F7"), /* @__PURE__ */ React.createElement("th", null, "\u7C7B\u76EE"), /* @__PURE__ */ React.createElement("th", { style: { width: 140 } }, "\u573A\u6570"), /* @__PURE__ */ React.createElement("th", { style: { width: 140 } }, "\u9875\u6570"), /* @__PURE__ */ React.createElement("th", null, "\u5907\u6CE8"))), /* @__PURE__ */ React.createElement("tbody", null, overviewRows.map((r) => /* @__PURE__ */ React.createElement("tr", { key: r.name }, /* @__PURE__ */ React.createElement("td", { className: "sy-num" }, r.idx), /* @__PURE__ */ React.createElement("td", { className: "sy-name" }, r.name), /* @__PURE__ */ React.createElement("td", { className: "sy-mono" }, r.count != null ? `${r.count}#` : ""), /* @__PURE__ */ React.createElement("td", { className: "sy-mono" }, r.pages != null ? `${fmtPg(r.pages)}\u9875` : ""), /* @__PURE__ */ React.createElement("td", { className: "sy-dim" }, r.hint || "")))))), /* @__PURE__ */ React.createElement("div", { className: "sy-section" }, /* @__PURE__ */ React.createElement("div", { className: "sy-section-head sy-head-blue" }, "\u751F\u4EA7\u8FDB\u5EA6\u5747\u91CF\u5206\u6790"), scheduleStats.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "sy-empty-tip" }, "\u5F53\u524D\u5927\u8BA1\u5212\u6CA1\u6709\u4EFB\u4F55\u5929 \u2014 \u8BF7\u5230\u300C\u5927\u8BA1\u5212\u300Dtab \u6392\u51E0\u5929\u518D\u56DE\u6765\u3002") : /* @__PURE__ */ React.createElement("table", { className: "table sy-table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "\u7EC4\u522B"), /* @__PURE__ */ React.createElement("th", { style: { width: 130 } }, "\u6BCF\u5929\u573A\u6570"), /* @__PURE__ */ React.createElement("th", { style: { width: 130 } }, "\u6BCF\u5929\u9875\u6570"), /* @__PURE__ */ React.createElement("th", { style: { width: 90 } }, "\u5929\u6570"), /* @__PURE__ */ React.createElement("th", { style: { width: 160 } }, "\u5408\u8BA1\u573A\xD7\u9875"))), /* @__PURE__ */ React.createElement("tbody", null, scheduleStats.map((s) => /* @__PURE__ */ React.createElement("tr", { key: s.tagKey || "_none" }, /* @__PURE__ */ React.createElement("td", { className: "sy-name" }, s.groupLabel), /* @__PURE__ */ React.createElement("td", { className: "sy-mono" }, s.avgScenes.toFixed(2), "#/\u5929"), /* @__PURE__ */ React.createElement("td", { className: "sy-mono" }, s.avgPages.toFixed(2), "\u9875/\u5929"), /* @__PURE__ */ React.createElement("td", { className: "sy-mono" }, s.days, "\u5929"), /* @__PURE__ */ React.createElement("td", { className: "sy-mono sy-dim" }, s.count, "\u573A / ", fmtPg(s.pages), "\u9875")))))), /* @__PURE__ */ React.createElement("div", { className: "sy-section" }, /* @__PURE__ */ React.createElement("div", { className: "sy-section-head sy-head-green" }, "\u4E3B\u573A\u666F\u620F\u4EFD\u5206\u6790"), /* @__PURE__ */ React.createElement("table", { className: "table sy-table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", { style: { width: 50 } }, "\u5E8F\u53F7"), /* @__PURE__ */ React.createElement("th", null, "\u4E3B\u573A\u666F\u540D\u79F0"), /* @__PURE__ */ React.createElement("th", { style: { width: 140 } }, "\u573A\u6570"), /* @__PURE__ */ React.createElement("th", { style: { width: 140 } }, "\u9875\u6570"), /* @__PURE__ */ React.createElement("th", null, "\u5907\u6CE8"))), /* @__PURE__ */ React.createElement("tbody", null, sceneRows.map((r) => /* @__PURE__ */ React.createElement("tr", { key: r.name }, /* @__PURE__ */ React.createElement("td", { className: "sy-num" }, r.idx), /* @__PURE__ */ React.createElement("td", { className: "sy-name" }, r.name), /* @__PURE__ */ React.createElement("td", { className: "sy-mono" }, r.count, "#"), /* @__PURE__ */ React.createElement("td", { className: "sy-mono" }, fmtPg(r.pages), "\u9875"), /* @__PURE__ */ React.createElement("td", null)))))), /* @__PURE__ */ React.createElement("div", { className: "sy-section" }, /* @__PURE__ */ React.createElement("div", { className: "sy-section-head sy-head-pink" }, "\u6F14\u5458\u620F\u4EFD\u5206\u6790"), /* @__PURE__ */ React.createElement("table", { className: "table sy-table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", { style: { width: 50 } }, "\u5E8F\u53F7"), /* @__PURE__ */ React.createElement("th", null, "\u89D2\u8272\u540D\u79F0"), /* @__PURE__ */ React.createElement("th", { style: { width: 140 } }, "\u573A\u6570"), /* @__PURE__ */ React.createElement("th", { style: { width: 140 } }, "\u9875\u6570"), /* @__PURE__ */ React.createElement("th", { style: { width: 80 } }, "\u6027\u522B"))), /* @__PURE__ */ React.createElement("tbody", null, roleStats.slice().sort((a, b) => b.totalScenes - a.totalScenes).map((s, i) => /* @__PURE__ */ React.createElement("tr", { key: s.label }, /* @__PURE__ */ React.createElement("td", { className: "sy-num" }, i + 1), /* @__PURE__ */ React.createElement("td", { className: "sy-name" }, s.label), /* @__PURE__ */ React.createElement("td", { className: "sy-mono" }, s.totalScenes, "#"), /* @__PURE__ */ React.createElement("td", { className: "sy-mono" }, fmtPg(s.totalPages), "\u9875"), /* @__PURE__ */ React.createElement("td", { className: `sy-gender ${s.gender === "\u7537" ? "male" : s.gender === "\u5973" ? "female" : "unknown"}` }, s.gender || /* @__PURE__ */ React.createElement("span", { className: "sy-dim" }, "\u2014"))))))));
}
function ScreenplayView({ master, schedule, profile, dispatch, onShowConfirm, selection }) {
  const summary = useMemo(() => {
    const rows = master.rows || [];
    const by = { "\u672A\u62CD": 0, "\u5DF2\u62CD": 0, "\u589E\u62CD": 0, "\u8865\u62CD": 0, "\u91CD\u62CD": 0, "\u7529\u620F": 0, "\u5220\u573A": 0 };
    for (const r of rows) {
      const status = r.discarded ? "\u5220\u573A" : ((schedule.sceneState || {})[r.id] || {}).status || "\u672A\u62CD";
      by[status] = (by[status] || 0) + 1;
    }
    return { total: rows.length, by };
  }, [master, schedule]);
  const rowsById = useMemo(() => {
    const m = /* @__PURE__ */ new Map();
    for (const r of master.rows) m.set(r.id, r);
    return m;
  }, [master.rows]);
  return /* @__PURE__ */ React.createElement("div", { className: "view-root" }, /* @__PURE__ */ React.createElement("div", { className: "sp-summary" }, /* @__PURE__ */ React.createElement("span", null, "\u5171 ", /* @__PURE__ */ React.createElement("b", null, summary.total), " \u573A"), /* @__PURE__ */ React.createElement("span", { className: "sp-pill sp-shot" }, "\u5DF2\u62CD ", summary.by["\u5DF2\u62CD"]), /* @__PURE__ */ React.createElement("span", { className: "sp-pill sp-added" }, "\u589E\u62CD ", summary.by["\u589E\u62CD"]), /* @__PURE__ */ React.createElement("span", { className: "sp-pill sp-retake" }, "\u8865\u62CD ", summary.by["\u8865\u62CD"]), /* @__PURE__ */ React.createElement("span", { className: "sp-pill sp-redo" }, "\u91CD\u62CD ", summary.by["\u91CD\u62CD"]), /* @__PURE__ */ React.createElement("span", { className: "sp-pill sp-shuai" }, "\u7529\u620F ", summary.by["\u7529\u620F"]), /* @__PURE__ */ React.createElement("span", { className: "sp-pill sp-untaken" }, "\u672A\u62CD ", summary.by["\u672A\u62CD"]), /* @__PURE__ */ React.createElement("span", { className: "sp-pill sp-discard" }, "\u5220\u573A ", summary.by["\u5220\u573A"])), /* @__PURE__ */ React.createElement(
    MasterTable,
    {
      master,
      profile,
      dispatch,
      onShowConfirm,
      selection,
      schedule,
      showStatusColumns: true,
      hideStatuses: ["\u672A\u62CD", "\u7529\u620F", "\u8865\u62CD", "\u91CD\u62CD"]
    }
  ));
}
function WeatherCell({ value, mode, venue, date, onCommit, onError, disabled, tdClassName, tdStyle, tdOnMouseDown, tdOnMouseEnter, tdOnContextMenu }) {
  const [busy, setBusy] = useState(false);
  const venueEmpty = !venue || !venue.trim();
  const dateEmpty = !date;
  const kindLabel = mode === "historical" ? "\u771F\u5B9E\u5929\u6C14" : "\u9884\u62A5\u5929\u6C14";
  const refresh = async () => {
    console.log(`[weather] refresh mode=${mode} venue="${venue}" date="${date}"`);
    if (venueEmpty) {
      onError(kindLabel, "\u62CD\u6444\u5730\u4E3A\u7A7A \u2014 \u8BF7\u5148\u5728\u5927\u8BA1\u5212\u91CC\u7ED9\u8FD9\u4E00\u5929\u7684\u573A\u6B21\u586B\u4E0A\u300C\u5B9E\u666F\u5730\u300D\u540E\u518D\u5237\u65B0\u3002\n\u63D0\u793A\uFF1A\u751F\u4EA7\u8FDB\u5EA6\u8868\u7684\u300C\u62CD\u6444\u5730\u300D\u5217\u662F\u81EA\u52A8\u6C47\u603B,\u53EA\u8BFB;\u8981\u6539\u8981\u53BB\u5927\u8BA1\u5212\u6539\u3002");
      return;
    }
    if (dateEmpty) {
      onError(kindLabel, "\u65E5\u671F\u4E3A\u7A7A \u2014 \u8BF7\u5148\u5728\u5927\u8BA1\u5212 banner \u4E0A\u9009\u597D\u8FD9\u4E00\u5929\u7684\u62CD\u6444\u65E5\u671F\u3002");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/weather", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ venue, date, mode })
      });
      const ct = r.headers.get("content-type") || "";
      if (!ct.includes("application/json")) {
        const txt = await r.text();
        console.warn(`[weather] non-json response (HTTP ${r.status})`, txt.slice(0, 400));
        if (r.status === 404) {
          onError(kindLabel, "\u63A5\u53E3\u4E0D\u5B58\u5728 \u2014 \u4F60\u8FD0\u884C\u7684 viewer \u8FD8\u662F\u65E7\u7248\u3002\u8BF7\u5173\u95ED\u5F53\u524D\u7EC8\u7AEF\u7A97\u53E3\uFF0C\u91CD\u65B0\u53CC\u51FB\u300C\u542F\u52A8\u300D\u8F7D\u5165\u65B0\u7248\u4EE3\u7801\u3002");
        } else {
          onError(kindLabel, `\u670D\u52A1\u7AEF\u8FD4\u56DE\u975E JSON (HTTP ${r.status})
${txt.slice(0, 200)}`);
        }
        return;
      }
      const data = await r.json();
      console.log(`[weather] \u2190 ok=${data.ok} summary="${data.summary || ""}" reason="${data.reason || ""}"`);
      if (!r.ok || !data.ok) {
        onError(kindLabel, data.reason || `HTTP ${r.status}`);
        return;
      }
      onCommit(data.summary, data);
    } catch (err) {
      console.error("[weather] fetch error", err);
      onError(kindLabel, String(err));
    } finally {
      setBusy(false);
    }
  };
  const btnTitle = venueEmpty ? "\u6B64\u884C\u62CD\u6444\u5730\u4E3A\u7A7A \u2014 \u53BB\u5927\u8BA1\u5212\u7ED9\u8FD9\u4E00\u5929\u7684\u573A\u586B\u5B9E\u666F\u5730" : dateEmpty ? "\u6B64\u884C\u65E5\u671F\u4E3A\u7A7A \u2014 \u53BB\u5927\u8BA1\u5212 banner \u9009\u65E5\u671F" : mode === "historical" ? "\u62C9\u53D6\u548C\u98CE\u5386\u53F2\u5929\u6C14\uFF08\u4EC5\u6700\u8FD1 10 \u5929\uFF09" : "\u62C9\u53D6\u9AD8\u5FB7\u9884\u62A5\u5929\u6C14\uFF08\u4ECA\u5929\u8D77 4 \u5929\u5185\uFF09";
  return /* @__PURE__ */ React.createElement(
    "td",
    {
      className: `pp-weather-cell ${tdClassName || ""} ${venueEmpty ? "pp-weather-noloc" : ""}`.trim(),
      style: tdStyle,
      onMouseDown: tdOnMouseDown,
      onMouseEnter: tdOnMouseEnter,
      onContextMenu: tdOnContextMenu,
      title: value || (venueEmpty ? "\u6B64\u884C\u65E0\u62CD\u6444\u5730,\u65E0\u6CD5\u83B7\u53D6\u5929\u6C14" : "\u5C1A\u672A\u83B7\u53D6,\u70B9\u51FB \u{1F504} \u5237\u65B0")
    },
    /* @__PURE__ */ React.createElement("span", { className: "pp-weather-text" }, value || /* @__PURE__ */ React.createElement("span", { className: "pp-weather-empty" }, venueEmpty ? "\u65E0\u62CD\u6444\u5730" : "\u2014")),
    /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "pp-weather-refresh",
        onClick: refresh,
        disabled: busy || disabled,
        title: btnTitle
      },
      busy ? "\u27F3" : "\u{1F504}"
    )
  );
}
const PP_COLUMNS = [
  { id: "date", label: "\u{1F4C5} \u62CD\u6444\u65E5\u671F", width: 130 },
  { id: "dayNum", label: "D#", width: 46 },
  { id: "tagGroup", label: "\u{1F3F7} \u7EC4\u522B", width: 64 },
  { id: "location", label: "\u{1F4CD} \u62CD\u6444\u5730", width: 160 },
  { id: "forecast", label: "\u{1F324} \u9884\u62A5\u5929\u6C14", width: 130 },
  { id: "actual", label: "\u{1F321} \u771F\u5B9E\u5929\u6C14", width: 130 },
  { id: "callTime", label: "\u{1F690} \u51FA\u5DE5", width: 82 },
  { id: "firstShot", label: "\u{1F3AC} \u7B2C\u4E00\u955C", width: 88 },
  { id: "wrapTime", label: "\u{1F3C1} \u6536\u5DE5", width: 82 },
  { id: "workHours", label: "\u23F1 \u5DE5\u65F6", width: 74 },
  { id: "shootHours", label: "\u{1F3A5} \u62CD\u6444h", width: 78 },
  { id: "xsChangHao", label: "\u2705 \u9500\u573A\u573A\u53F7" },
  { id: "shuaiLabels", label: "\u21BA \u7529/\u8865/\u91CD \u573A\u53F7" },
  { id: "addDel", label: "\xB1  \u589E\u5220\u573A\u53F7" },
  { id: "planScenes", label: "\u8BA1\u5212\u573A" },
  { id: "planPages", label: "\u8BA1\u5212\u9875" },
  { id: "doneScenes", label: "\u5B8C\u6210\u573A" },
  { id: "donePages", label: "\u5B8C\u6210\u9875" },
  { id: "planCumScenes", label: "\u7D2F\u8BA1\u8BA1\u5212\u573A" },
  { id: "planCumPages", label: "\u7D2F\u8BA1\u8BA1\u5212\u9875" },
  { id: "doneCumScenes", label: "\u7D2F\u8BA1\u5B8C\u6210\u573A" },
  { id: "doneCumPages", label: "\u7D2F\u8BA1\u5B8C\u6210\u9875" },
  { id: "editingMinutes", label: "\u2702 \u526A\u8F91\u65F6\u957F(\u5206)", width: 100 },
  { id: "siteNote", label: "\u{1F4DD} \u573A\u8BB0\u5907\u6CE8" },
  { id: "personalNote", label: "\u270E \u4E2A\u4EBA\u5907\u6CE8" },
  { id: "upload", label: "\u{1F4CE} \u65E5\u62A5" }
];
function ProductionProgressView({ master, schedule, profile, productionReports, viewStyles, ppSelection, dispatch, onShowConfirm }) {
  const [uploadingId, setUploadingId] = useState(null);
  const [uploadError, setUploadError] = useState(null);
  const [weatherError, setWeatherError] = useState(null);
  const [noteModal, setNoteModal] = useState(null);
  const rows = useMemo(() => master.rows || [], [master]);
  const rowsById = useMemo(() => {
    const m = /* @__PURE__ */ new Map();
    for (const r of rows) m.set(r.id, r);
    return m;
  }, [rows]);
  const groups = schedule.groups || [];
  const sceneState = schedule.sceneState || {};
  const sceneLabelOf = (r) => r.fields.ji ? `${r.fields.ji}-${r.fields.chang}` : String(r.fields.chang || "");
  const totals = useMemo(() => {
    const active = rows.filter((r) => !r.discarded);
    const discarded = rows.filter((r) => r.discarded);
    return {
      scenes: active.length,
      pages: sumPages(active),
      discardedScenes: discarded.length,
      discardedPages: sumPages(discarded)
    };
  }, [rows]);
  const perDay = useMemo(() => {
    const dateDayMap = {};
    const sortedDates = [...new Set(groups.map((g) => g.date).filter(Boolean))].sort();
    sortedDates.forEach((d, i) => {
      dateDayMap[d] = i + 1;
    });
    let planCum = 0, planPagesCum = 0, doneCum = 0, donePagesCum = 0;
    return groups.map((g) => {
      const sceneRows = (g.sceneIds || []).map((sid) => rowsById.get(sid)).filter(Boolean);
      const active = sceneRows.filter((r) => !r.discarded);
      const discardedInGroup = sceneRows.filter((r) => r.discarded);
      const planScenes = active.length;
      const planPages = sumPages(active);
      const shotInGroup = active.filter((r) => {
        const s = (sceneState[r.id] || {}).status;
        return s === "\u5DF2\u62CD" || s === "\u589E\u62CD" || s === "\u5DF2\u8865\u62CD" || s === "\u5DF2\u91CD\u62CD";
      });
      const doneScenes = shotInGroup.length;
      const donePages = sumPages(shotInGroup);
      planCum += planScenes;
      planPagesCum += planPages;
      doneCum += doneScenes;
      donePagesCum += donePages;
      const xsChangHao = shotInGroup.filter((r) => (sceneState[r.id] || {}).status !== "\u589E\u62CD").map((r) => {
        const st = sceneState[r.id] || {};
        const lbl = sceneLabelOf(r);
        const rk = st.reshootKind || (st.status === "\u5DF2\u8865\u62CD" ? "reshoot" : st.status === "\u5DF2\u91CD\u62CD" ? "retake" : null);
        if (rk === "reshoot") return { label: lbl, type: "reshoot", reshootKind: "reshoot", sceneId: r.id };
        if (rk === "retake") return { label: lbl, type: "retake", reshootKind: "retake", sceneId: r.id };
        return { label: lbl, type: "done", sceneId: r.id };
      });
      const addDel = [
        ...shotInGroup.filter((r) => (sceneState[r.id] || {}).status === "\u589E\u62CD").map((r) => `(\u52A0)${sceneLabelOf(r)}`),
        ...discardedInGroup.map((r) => `(\u5220)${sceneLabelOf(r)}`)
      ];
      const shuaiLabels = rows.filter((r) => {
        const st = sceneState[r.id] || {};
        const isShuai = st.status === "\u7529\u620F" && (st.shuaiFromGroupId === g.id || !st.shuaiFromGroupId && st.shuaiFromDate === g.date && g.sceneIds.includes(r.id));
        const isReshoot = st.status === "\u8865\u62CD" && (st.shuaiFromGroupId === g.id || !st.shuaiFromGroupId && st.shuaiFromDate === g.date && g.sceneIds.includes(r.id));
        const isRetake = st.status === "\u91CD\u62CD" && (st.shuaiFromGroupId === g.id || !st.shuaiFromGroupId && st.shuaiFromDate === g.date && g.sceneIds.includes(r.id));
        return isShuai || isReshoot || isRetake;
      }).map((r) => {
        const st = sceneState[r.id] || {};
        const lbl = sceneLabelOf(r);
        if (st.status === "\u8865\u62CD") return { label: `(\u8865)${lbl}`, type: "reshoot" };
        if (st.status === "\u91CD\u62CD") return { label: `(\u91CD)${lbl}`, type: "retake" };
        return { label: `(\u7529)${lbl}`, type: "shuai" };
      });
      const locations = [...new Set(
        [...active, ...discardedInGroup].map((r) => r.fields.location).filter(Boolean)
      )];
      return {
        group: g,
        dayNum: g.date ? dateDayMap[g.date] : null,
        tagGroup: g.subGroup || "",
        planScenes,
        planPages,
        doneScenes,
        donePages,
        planCumScenes: planCum,
        planCumPages: planPagesCum,
        doneCumScenes: doneCum,
        doneCumPages: donePagesCum,
        xsChangHao,
        addDel,
        shuaiLabels,
        locations
      };
    });
  }, [groups, rows, rowsById, sceneState]);
  const planDays = groups.length;
  const planAvgScenes = planDays > 0 ? totals.scenes / planDays : 0;
  const planAvgPages = planDays > 0 ? totals.pages / planDays : 0;
  const completedDays = perDay.filter((d) => d.doneScenes > 0).length;
  const totalDoneScenes = perDay.reduce((a, d) => a + d.doneScenes, 0);
  const totalDonePages = perDay.reduce((a, d) => a + d.donePages, 0);
  const actualAvgScenes = completedDays > 0 ? totalDoneScenes / completedDays : 0;
  const actualAvgPages = completedDays > 0 ? totalDonePages / completedDays : 0;
  const [parseDiff, setParseDiff] = useState(null);
  const [manualDiff, setManualDiff] = useState(null);
  const [reshootMenu, setReshootMenu] = useState(null);
  const openManualDiff = (groupId) => {
    const grp = groups.find((g) => g.id === groupId);
    if (!grp) return;
    const items = (grp.sceneIds || []).map((sid) => {
      const row = rowsById.get(sid);
      if (!row) return null;
      const f = row.fields || {};
      const label = f.ji ? `${f.ji}-${f.chang}` : String(f.chang || "");
      const st = sceneState[sid];
      const curStatus = st?.status || "\u672A\u62CD";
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
      if (item.newStatus === "\u5DF2\u62CD" || item.newStatus === "\u9500\u573A") {
        decisions.push({ sceneId: item.sceneId, to: "\u5DF2\u62CD", actualDate });
      } else if (item.newStatus === "\u7529\u620F") {
        decisions.push({ sceneId: item.sceneId, to: "\u7529\u620F", actualDate: null, unschedule: true });
      } else if (item.newStatus === "\u589E\u62CD") {
        decisions.push({ sceneId: item.sceneId, to: "\u589E\u62CD", actualDate });
      } else if (item.newStatus === "\u5220\u573A") {
        decisions.push({ sceneId: item.sceneId, to: "\u5220\u573A", actualDate: null });
      } else if (item.newStatus === "\u8865\u62CD") {
        decisions.push({ sceneId: item.sceneId, to: "\u8865\u62CD", actualDate: null, unschedule: true });
      } else if (item.newStatus === "\u91CD\u62CD") {
        decisions.push({ sceneId: item.sceneId, to: "\u91CD\u62CD", actualDate: null, unschedule: true });
      }
      if (item.isExtra) {
        const ownerGroup = groups.find((g) => g.sceneIds.includes(item.sceneId));
        moves.push({ sceneId: item.sceneId, fromGroupId: ownerGroup?.id || null, toGroupId: groupId });
      }
    }
    if (decisions.length === 0) {
      setManualDiff(null);
      return;
    }
    dispatch({
      type: "PR_APPLY_STATE_DIFF",
      groupId,
      decisions,
      moves,
      shuaiFromDate: actualDate,
      shuaiFromGroupId: groupId,
      replaceDayState: false
    });
    setManualDiff(null);
  };
  const computeDiff = (groupId, parsed) => {
    const grp = groups.find((g) => g.id === groupId);
    const actualDate = parsed.shootDate || (grp ? grp.date : null);
    const STRIP_PREFIX = /^[（(]?(加拍|增拍|加|补拍|补|改|删|NG)[）)]?[\s·\-]*/;
    const normalizeChang = (c) => String(c == null ? "" : c).trim().toUpperCase().replace(/\s+/g, "");
    const dayJi = (() => {
      if (!grp) return null;
      const freq = /* @__PURE__ */ new Map();
      for (const sid of grp.sceneIds) {
        const row = rowsById.get(sid);
        const ji = row?.fields?.ji;
        if (ji != null && ji !== "") {
          const k = String(ji).trim();
          freq.set(k, (freq.get(k) || 0) + 1);
        }
      }
      let best = null, bestN = 0;
      for (const [k, n] of freq) {
        if (n > bestN) {
          best = k;
          bestN = n;
        }
      }
      return best;
    })();
    const expandMergedLabel = (raw) => {
      const s = String(raw || "").trim();
      if (!s) return [];
      const stripped = s.replace(STRIP_PREFIX, "");
      let ji = null, changPart = stripped;
      const m = stripped.match(/^(\d+)\s*[-—–]\s*(.+)$/);
      if (m) {
        ji = m[1];
        changPart = m[2];
      }
      const parts = changPart.split(/[\/,，、+＋]/).map((p) => p.trim()).filter(Boolean);
      if (parts.length === 0) return [];
      return parts.map((p) => ji ? `${ji}-${p}` : p);
    };
    const targetSceneIds = new Set(grp?.sceneIds || []);
    const addMap = (map, key, id) => {
      if (!key) return;
      const arr = map.get(key) || [];
      if (!arr.includes(id)) arr.push(id);
      map.set(key, arr);
    };
    const fullMap = /* @__PURE__ */ new Map();
    const changToIds = /* @__PURE__ */ new Map();
    const targetFullMap = /* @__PURE__ */ new Map();
    const targetChangMap = /* @__PURE__ */ new Map();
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
    const resolveOne = (raw, { allowOutside = true } = {}) => {
      const s = String(raw || "").trim();
      if (!s) return { ids: [] };
      const stripped = s.replace(STRIP_PREFIX, "");
      const m = stripped.match(/^(\d+)\s*[-—–]\s*(.+)$/);
      let ji = m ? m[1] : dayJi;
      let changStr = m ? m[2] : stripped;
      const hasExplicitJi = !!m;
      const nc = normalizeChang(changStr);
      const targetFull = idsForFull(targetFullMap, ji, nc);
      if (targetFull.length) return { ids: targetFull };
      if (!hasExplicitJi) {
        const targetChang = targetChangMap.get(nc) || [];
        if (targetChang.length) return { ids: targetChang };
      }
      if (!allowOutside) return { ids: [] };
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
      if (cands.length === 1) return { ids: cands };
      return { ids: [] };
    };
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
    const completed = parsed.completedScenes || [];
    const uncompleted = parsed.uncompletedScenes || [];
    const uncompletedReasons = parsed.uncompletedReasons || [];
    const added = parsed.addedScenes || [];
    const removed = parsed.removedScenes || [];
    const seenDecisionSceneIds = /* @__PURE__ */ new Set();
    const addedIds = /* @__PURE__ */ new Set();
    for (const lbl of added) {
      const { ids } = resolve(lbl, { allowOutside: true });
      for (const id of ids) addedIds.add(id);
    }
    const sceneToGroup = /* @__PURE__ */ new Map();
    for (const g of groups) for (const sid of g.sceneIds) sceneToGroup.set(sid, g.id);
    const decisions = [];
    const unmatched = [];
    const seenUnmatched = /* @__PURE__ */ new Set();
    const pushUnmatched = (label, kind) => {
      const key = `${kind}::${String(label || "").trim().toUpperCase()}`;
      if (seenUnmatched.has(key)) return;
      seenUnmatched.add(key);
      unmatched.push({ label, kind });
    };
    const pushDecision = (sceneId, origLabel, kind, extra = {}) => {
      if (seenDecisionSceneIds.has(sceneId)) return;
      seenDecisionSceneIds.add(sceneId);
      const row = rowsById.get(sceneId);
      const prev = sceneState[sceneId] || {};
      decisions.push({
        sceneId,
        label: origLabel,
        sceneLabel: sceneLabelOf(row),
        kind,
        fromStatus: prev.status || "\u672A\u62CD",
        actualDate,
        checked: true,
        ...extra
      });
    };
    for (const lbl of completed) {
      const { ids } = resolve(lbl, { allowOutside: false });
      if (ids.length === 0) {
        pushUnmatched(lbl, "completed");
        continue;
      }
      for (const id of ids) {
        pushDecision(id, lbl, addedIds.has(id) ? "added" : "completed", {
          to: addedIds.has(id) ? "\u589E\u62CD" : "\u5DF2\u62CD"
        });
      }
    }
    for (let i = 0; i < uncompleted.length; i++) {
      const lbl = uncompleted[i];
      const { ids } = resolve(lbl, { allowOutside: false });
      if (ids.length === 0) {
        pushUnmatched(lbl, "uncompleted");
        continue;
      }
      for (const id of ids) {
        pushDecision(id, lbl, "shuai", {
          to: "\u7529\u620F",
          reason: uncompletedReasons[i] || "",
          actualDate: null
        });
      }
    }
    for (const lbl of added) {
      const { ids } = resolve(lbl, { allowOutside: true });
      if (ids.length === 0) {
        pushUnmatched(lbl, "added");
        continue;
      }
      for (const id of ids) {
        pushDecision(id, lbl, "added", { to: "\u589E\u62CD" });
      }
    }
    for (const lbl of removed) {
      const { ids } = resolve(lbl, { allowOutside: false });
      if (ids.length === 0) {
        pushUnmatched(lbl, "removed");
        continue;
      }
      for (const id of ids) {
        pushDecision(id, lbl, "deleted", {
          to: "\u5220\u573A",
          actualDate: null
        });
      }
    }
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
            lines.push(`\u65B0\u589E\u62CD\u6444\u65E5 ${dateLabel}\uFF08${curCount} \u573A\uFF09`);
          } else if (curCount !== prevCount) {
            const delta = curCount - prevCount;
            lines.push(`${dateLabel} \u573A\u6B21${delta > 0 ? "\u589E\u52A0" : "\u51CF\u5C11"} ${Math.abs(delta)} \u573A\uFF08${prevCount}\u2192${curCount}\uFF09`);
          }
          if (!g.completed && prev && prev.completed) {
            lines.push(`${dateLabel} \u6062\u590D\u4E3A\u672A\u5B8C\u6210`);
          }
        }
        for (const g of prevGroups) {
          if (!curById[g.id]) lines.push(`\u79FB\u9664\u62CD\u6444\u65E5 ${g.date || g.id}`);
        }
        const triggerGroup = curGroups.find((g) => g.id === groupId);
        if (triggerGroup) lines.unshift(`\u6807\u8BB0\u5B8C\u6210\uFF1A${triggerGroup.date || groupId}\uFF08${(triggerGroup.sceneIds || []).length} \u573A\uFF09`);
        diffText = lines.join("\uFF1B");
      } else {
        const triggerGroup = (schedule.groups || []).find((g) => g.id === groupId);
        diffText = `\u9996\u6B21\u4FDD\u5B58\u5FEB\u7167\uFF0C\u6807\u8BB0\u5B8C\u6210\uFF1A${triggerGroup ? triggerGroup.date : groupId}`;
      }
      if (diffText) {
        const aiRes = await fetch("/api/ai_text", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: diffText,
            systemPrompt: "\u4F60\u662F\u5F71\u89C6\u7EDF\u7B79\u52A9\u624B\u3002\u6839\u636E\u4EE5\u4E0B\u5927\u8BA1\u5212\u53D8\u66F4\u6458\u8981\uFF0C\u7528\u4E00\u53E5\u8BDD\uFF0820\u5B57\u4EE5\u5185\uFF09\u5199\u4E00\u6761\u7B80\u6D01\u7684\u5FEB\u7167\u5907\u6CE8\uFF0C\u76F4\u63A5\u8F93\u51FA\u5907\u6CE8\u5185\u5BB9\uFF0C\u4E0D\u52A0\u4EFB\u4F55\u524D\u7F00\u6216\u89E3\u91CA\u3002"
          })
        });
        const aiData = await aiRes.json();
        note = (aiData.result || aiData.text || "").trim();
      }
    } catch (_) {
    }
    try {
      await fetch("/api/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          savedAt: (/* @__PURE__ */ new Date()).toISOString(),
          triggerGroupId: groupId,
          note,
          schedule
        })
      });
    } catch (_) {
    }
  };
  const handleUpload = async (groupId, file) => {
    if (uploadingId) {
      console.warn("[day-report/upload] \u5FFD\u7565\u91CD\u590D\u89E6\u53D1, \u4E0A\u4E00\u6B21\u5C1A\u5728\u8FDB\u884C", { uploadingId, newGroupId: groupId });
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
      const data = ct.includes("application/json") ? await resp.json() : { error: `\u670D\u52A1\u7AEF\u8FD4\u56DE\u975E JSON (HTTP ${resp.status})` };
      if (!resp.ok || !data.ok) {
        if (data.previewUrl) {
          dispatch({ type: "PR_APPLY_META", groupId, meta: { previewUrl: data.previewUrl, sourceFile: data.sourceFile } });
        }
        throw new Error(data.error || "\u89E3\u6790\u5931\u8D25");
      }
      const parsed = data.parsed;
      console.log("[day-report/meta] PR_APPLY_META dispatching:", { groupId, callTime: parsed.callTime, firstShot: parsed.firstShot, wrapTime: parsed.wrapTime, workHours: parsed.workHours });
      dispatch({ type: "PR_APPLY_META", groupId, meta: parsed, replaceParsed: true });
      const { decisions, unmatched, moves, shuaiFromDate } = computeDiff(groupId, parsed);
      console.log("[day-report/upload]", {
        groupId,
        completedScenes: parsed.completedScenes,
        uncompletedScenes: parsed.uncompletedScenes,
        addedScenes: parsed.addedScenes,
        removedScenes: parsed.removedScenes,
        matched: decisions.length,
        unmatched: unmatched.length
      });
      if (decisions.length === 0 && unmatched.length === 0) {
        setUploadError(
          `\u7B2C${perDay.find((d) => d.group.id === groupId)?.dayNum || "?"}\u5929: PDF \u5143\u4FE1\u606F\u5DF2\u66F4\u65B0(\u65F6\u95F4/\u5730\u70B9/\u5907\u6CE8), \u4F46\u6CA1\u6709\u8BC6\u522B\u5230\u4EFB\u4F55\u53EF\u5339\u914D\u573A\u53F7\u3002\u8BF7\u68C0\u67E5\u539F\u59CB PDF \u7684\u573A\u53F7\u680F, \u6216\u624B\u52A8\u5728\u5927\u8BA1\u5212/\u9500\u573A\u91CC\u8C03\u6574\u72B6\u6001\u3002`
        );
        return;
      }
      setParseDiff({ groupId, parsed, decisions, unmatched, moves, shuaiFromDate });
    } catch (err) {
      const rawMsg = err?.message || String(err);
      const msg = rawMsg === "Failed to fetch" ? "\u65E0\u6CD5\u8FDE\u63A5\u672C\u5730\u540E\u7AEF\u3002\u8BF7\u786E\u8BA4\u5F53\u524D\u9875\u9762\u5730\u5740\u662F http://127.0.0.1:8765 \uFF0C\u5E76\u4FDD\u6301\u542F\u52A8\u7A97\u53E3\u4E0D\u8981\u5173\u95ED\u540E\u91CD\u8BD5\u3002" : rawMsg;
      console.error("[day-report/upload] failed", err);
      setUploadError(`\u7B2C${perDay.find((d) => d.group.id === groupId)?.dayNum || "?"}\u5929: ${msg}`);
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
        reason: d.reason
      })),
      moves: acceptedMoves,
      shuaiFromDate: parseDiff.shuaiFromDate,
      replaceDayState: true
    });
    setParseDiff(null);
  };
  const ppBucket = viewStyles && viewStyles.production || null;
  const cellStyleOf = (rowId, fieldId) => {
    const m = ppBucket && ppBucket[rowId];
    return m && m[fieldId] || null;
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
        const tag = e.target && e.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
        ppSelection.onCellMouseDown(rowId, fieldId, e);
      },
      onMouseEnter: () => ppSelection && ppSelection.onCellMouseEnter(rowId, fieldId),
      onContextMenu: (e) => {
        e.preventDefault();
        if (ppSelection && !ppSelection.isSelected(rowId, fieldId)) {
          ppSelection.onCellMouseDown(rowId, fieldId, { shiftKey: false, metaKey: false, ctrlKey: false });
        }
        setRowMenu({ x: e.clientX, y: e.clientY, groupId: rowId });
      }
    };
  };
  const [rowMenu, setRowMenu] = useState(null);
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
      const proceed = onShowConfirm ? onShowConfirm({
        title: `\u5220\u9664\u300C${g.date ? formatDateCN(g.date) : "\u8349\u7A3F\u5929"}\u300D\uFF1F`,
        message: `\u8FD9\u4E00\u5929\u4E0B\u6709 ${g.sceneIds.length} \u573A\u620F\u3002\u5220\u9664\u540E\u8FD9\u4E9B\u573A\u8981\u53BB\u54EA\u91CC\uFF1F`,
        options: [
          { label: "\u53D6\u6D88" },
          { label: "\u5E76\u5230\u4E0A\u4E00\u5929", onSelect: () => dispatch({ type: "GROUP_DELETE_MERGE_UP", groupId }) },
          { label: "\u9000\u56DE\u672A\u6392\u671F", onSelect: () => dispatch({ type: "GROUP_DELETE_UNSCHEDULE", groupId }), primary: true }
        ]
      }) : null;
      if (!onShowConfirm) {
        dispatch({ type: "GROUP_DELETE_UNSCHEDULE", groupId });
      }
    } else {
      dispatch({ type: "GROUP_DELETE_UNSCHEDULE", groupId });
    }
  };
  return /* @__PURE__ */ React.createElement("div", { className: "view-root pp-root" }, /* @__PURE__ */ React.createElement("div", { className: "pp-header" }, /* @__PURE__ */ React.createElement("div", { className: "pp-title" }, profile?.projectName || "", " \xB7 \u751F\u4EA7\u8FDB\u5EA6\u8868"), /* @__PURE__ */ React.createElement("div", { className: "pp-subtitle" }, "\u603B\u9875\u6570: ", /* @__PURE__ */ React.createElement("b", null, pageDisp(totals.pages)), "\u9875 / \u603B\u573A\u6570: ", /* @__PURE__ */ React.createElement("b", null, totals.scenes), "\u573A"), /* @__PURE__ */ React.createElement("div", { className: "pp-stats" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { className: "pp-stat-label" }, "\u8BA1\u5212\u65E5\u5747\u573A\u6570"), /* @__PURE__ */ React.createElement("b", null, planAvgScenes.toFixed(2))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { className: "pp-stat-label" }, "\u8BA1\u5212\u65E5\u5747\u9875\u6570"), /* @__PURE__ */ React.createElement("b", null, planAvgPages.toFixed(2))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { className: "pp-stat-label" }, "\u5B9E\u9645\u65E5\u5747\u573A\u6570"), /* @__PURE__ */ React.createElement("b", null, actualAvgScenes.toFixed(2))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { className: "pp-stat-label" }, "\u5B9E\u9645\u65E5\u5747\u9875\u6570"), /* @__PURE__ */ React.createElement("b", null, actualAvgPages.toFixed(2))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { className: "pp-stat-label" }, "\u5220\u573A\u573A\u6570"), /* @__PURE__ */ React.createElement("b", null, totals.discardedScenes)), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { className: "pp-stat-label" }, "\u5220\u573A\u9875\u6570"), /* @__PURE__ */ React.createElement("b", null, pageDisp(totals.discardedPages)))), /* @__PURE__ */ React.createElement("div", { className: "pp-actions" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn",
      onClick: () => dispatch({ type: "GROUP_INSERT", afterIndex: groups.length - 1 }),
      title: "\u5728\u672B\u5C3E\u8FFD\u52A0\u4E00\u5929"
    },
    "+ \u52A0\u4E00\u5929"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn",
      onClick: () => dispatch({ type: "GROUP_CASCADE_DATES" }),
      title: "\u4ECE\u9996\u4E2A\u6709\u65E5\u671F\u7684\u5929\u5F00\u59CB,\u540E\u7EED\u6240\u6709\u5929\u81EA\u52A8 +1 \u65E5"
    },
    "\u21E3 \u987A\u5EF6\u65E5\u671F"
  ))), uploadError && /* @__PURE__ */ React.createElement("div", { className: "pp-error" }, uploadError), weatherError && /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: () => setWeatherError(null) }, /* @__PURE__ */ React.createElement("div", { className: "modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, weatherError.kind, "\u83B7\u53D6\u5931\u8D25"), /* @__PURE__ */ React.createElement("p", { style: { whiteSpace: "pre-wrap" } }, weatherError.msg), /* @__PURE__ */ React.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: () => setWeatherError(null) }, "\u77E5\u9053\u4E86")))), /* @__PURE__ */ React.createElement("div", { className: "table-wrap" }, /* @__PURE__ */ React.createElement("table", { className: "table pp-table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", { className: "col-handle col-rownum", style: { width: 36 } }), PP_COLUMNS.map((c) => /* @__PURE__ */ React.createElement(
    "th",
    {
      key: c.id,
      className: "colhead-selectable",
      style: c.width ? { width: c.width } : null,
      onMouseDown: (e) => ppSelection && ppSelection.onColHeaderMouseDown(c.id, e),
      onMouseEnter: () => ppSelection && ppSelection.onColHeaderEnter(c.id),
      title: c.id === "forecast" ? "\u9884\u62A5\u5929\u6C14\uFF1A\u62CD\u6444\u524D/\u5F53\u5929\uFF0C\u7531\u9AD8\u5FB7\u5929\u6C14\u63A5\u53E3\u63D0\u4F9B\uFF08\u4ECA\u5929\u8D77 4 \u5929\u8303\u56F4\u5185\uFF09" : c.id === "actual" ? "\u771F\u5B9E\u5929\u6C14\uFF1A\u62CD\u6444\u5F53\u5929\u5B9E\u9645\u5929\u6C14\uFF0C\u624B\u52A8\u586B\u5199" : "\u70B9\u51FB\u9009\u6574\u5217 / \u62D6\u52A8\u591A\u5217\uFF08Shift = \u533A\u95F4\uFF0C\u2318 = \u52A0\u9009\uFF09"
    },
    c.label
  )))), /* @__PURE__ */ React.createElement("tbody", null, perDay.map((d, rIdx) => {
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
    return /* @__PURE__ */ React.createElement("tr", { key: gid }, /* @__PURE__ */ React.createElement(
      "td",
      {
        className: "col-handle col-rownum",
        onMouseDown: (e) => ppSelection && ppSelection.onRowHandleMouseDown(gid, e),
        onMouseEnter: () => ppSelection && ppSelection.onRowHandleEnter(gid),
        onContextMenu: (e) => {
          e.preventDefault();
          if (ppSelection && !ppSelection.isSelected(gid, "date")) {
            ppSelection.onRowHandleMouseDown(gid, { shiftKey: false, metaKey: false, ctrlKey: false });
          }
          setRowMenu({ x: e.clientX, y: e.clientY, groupId: gid });
        },
        title: "\u70B9\u51FB\u9009\u6574\u884C\uFF08Shift = \u533A\u95F4\uFF0C\u2318 = \u52A0\u9009\uFF09 \xB7 \u53F3\u952E\u5F39\u51FA\u83DC\u5355"
      },
      /* @__PURE__ */ React.createElement("span", { className: "rownum" }, rIdx + 1)
    ), /* @__PURE__ */ React.createElement("td", { ...c("date") }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "date",
        className: "date-input pp-date-input",
        value: d.group.date || "",
        onChange: (e) => dispatch({
          type: "GROUP_UPDATE",
          groupId: gid,
          patch: { date: e.target.value || null }
        })
      }
    )), /* @__PURE__ */ React.createElement("td", { ...c("dayNum"), style: { ...c("dayNum").style || {}, textAlign: "center" } }, d.dayNum ? /* @__PURE__ */ React.createElement("span", { className: "pp-badge pp-badge-day" }, "D", d.dayNum) : "\u2014"), /* @__PURE__ */ React.createElement("td", { ...c("tagGroup"), style: { ...c("tagGroup").style || {}, textAlign: "center" } }, d.tagGroup ? /* @__PURE__ */ React.createElement("span", { className: `pp-badge pp-badge-group ${d.tagGroup.includes("B") ? "pp-badge-group-b" : ""}` }, d.tagGroup) : "\u2014"), /* @__PURE__ */ React.createElement("td", { ...c("location"), className: `pp-loc ${c("location").className || ""}`.trim(), title: d.locations.join("\u3001") }, d.locations.length > 0 ? /* @__PURE__ */ React.createElement("span", { className: "pp-loc-inner" }, /* @__PURE__ */ React.createElement("span", { className: "pp-loc-icon" }, "\u{1F4CD}"), d.locations.join("\u3001")) : /* @__PURE__ */ React.createElement("span", { className: "pp-loc-empty" }, "\u2014")), /* @__PURE__ */ React.createElement(
      WeatherCell,
      {
        value: rpt.forecastWeather,
        mode: "forecast",
        venue: d.locations[0] || "",
        date: d.group.date || "",
        onCommit: (summary, full) => dispatch({
          type: "PR_PATCH",
          groupId: gid,
          patch: {
            forecastWeather: summary,
            forecastWeatherDetails: full
          }
        }),
        onError: (kind, msg) => setWeatherError({ kind, msg }),
        tdClassName: c("forecast").className,
        tdStyle: c("forecast").style,
        tdOnMouseDown: c("forecast").onMouseDown,
        tdOnMouseEnter: c("forecast").onMouseEnter,
        tdOnContextMenu: c("forecast").onContextMenu
      }
    ), /* @__PURE__ */ React.createElement("td", { ...c("actual"), className: `pp-weather-cell ${c("actual").className || ""}`.trim() }, /* @__PURE__ */ React.createElement(
      CellInput,
      {
        value: rpt.actualWeather || "",
        placeholder: "\u5982\uFF1A\u9634/\u96FE 22\xB0/17\xB0 \u4E1C\u98CE 2\u7EA7",
        onCommit: (v) => dispatch({ type: "PR_PATCH", groupId: gid, patch: { actualWeather: v } })
      }
    )), /* @__PURE__ */ React.createElement("td", { ...c("callTime"), className: `pp-time-cell ${c("callTime").className || ""}`.trim() }, /* @__PURE__ */ React.createElement("span", { className: "pp-time-icon" }, "\u{1F690}"), /* @__PURE__ */ React.createElement(
      CellInput,
      {
        key: `ct-${rpt.lastParsedAt || ""}`,
        value: rpt.callTime || "",
        placeholder: "--:--",
        onCommit: (v) => dispatch({ type: "PR_PATCH", groupId: gid, patch: { callTime: v } })
      }
    )), /* @__PURE__ */ React.createElement("td", { ...c("firstShot"), className: `pp-time-cell ${c("firstShot").className || ""}`.trim() }, /* @__PURE__ */ React.createElement("span", { className: "pp-time-icon" }, "\u{1F3AC}"), /* @__PURE__ */ React.createElement(
      CellInput,
      {
        key: `fs-${rpt.lastParsedAt || ""}`,
        value: rpt.firstShot || "",
        placeholder: "--:--",
        onCommit: (v) => dispatch({ type: "PR_PATCH", groupId: gid, patch: { firstShot: v } })
      }
    )), /* @__PURE__ */ React.createElement("td", { ...c("wrapTime"), className: `pp-time-cell ${c("wrapTime").className || ""}`.trim() }, /* @__PURE__ */ React.createElement("span", { className: "pp-time-icon" }, "\u{1F3C1}"), /* @__PURE__ */ React.createElement(
      CellInput,
      {
        key: `wt-${rpt.lastParsedAt || ""}`,
        value: rpt.wrapTime || "",
        placeholder: "--:--",
        onCommit: (v) => dispatch({ type: "PR_PATCH", groupId: gid, patch: { wrapTime: v } })
      }
    )), /* @__PURE__ */ React.createElement("td", { ...c("workHours"), className: `pp-time-cell ${c("workHours").className || ""}`.trim() }, /* @__PURE__ */ React.createElement("span", { className: "pp-time-icon" }, "\u23F1"), /* @__PURE__ */ React.createElement(
      CellInput,
      {
        key: `wh-${rpt.lastParsedAt || ""}`,
        value: rpt.workHours || "",
        placeholder: "0",
        onCommit: (v) => dispatch({ type: "PR_PATCH", groupId: gid, patch: { workHours: v } })
      }
    )), /* @__PURE__ */ React.createElement("td", { ...c("shootHours"), className: `pp-time-cell ${c("shootHours").className || ""}`.trim() }, /* @__PURE__ */ React.createElement("span", { className: "pp-time-icon" }, "\u{1F3A5}"), /* @__PURE__ */ React.createElement(
      CellInput,
      {
        key: `sh-${rpt.lastParsedAt || ""}`,
        value: rpt.shootHours || "",
        placeholder: "0",
        onCommit: (v) => dispatch({ type: "PR_PATCH", groupId: gid, patch: { shootHours: v } })
      }
    )), /* @__PURE__ */ React.createElement("td", { ...c("xsChangHao"), className: `pp-labels ${c("xsChangHao").className || ""}`.trim() }, d.xsChangHao.length > 0 ? d.xsChangHao.map((item, i) => {
      const hideRk = viewStyles?.hideStatusSuffix;
      const cls = item.type === "added" ? "pp-tag pp-tag-added" : item.type === "reshoot" ? "pp-tag pp-tag-reshoot" : item.type === "retake" ? "pp-tag pp-tag-retake" : "pp-tag pp-tag-done";
      const suffix = !hideRk && item.reshootKind === "reshoot" ? "(\u8865)" : !hideRk && item.reshootKind === "retake" ? "(\u91CD)" : "";
      const handleClick = item.type !== "added" ? (e) => {
        e.stopPropagation();
        setReshootMenu({ x: e.clientX, y: e.clientY, sceneId: item.sceneId, current: item.reshootKind || null });
      } : null;
      return /* @__PURE__ */ React.createElement("span", { key: i, className: cls, onClick: handleClick, style: handleClick ? { cursor: "pointer" } : void 0 }, item.label, suffix);
    }) : "\u2014"), /* @__PURE__ */ React.createElement("td", { ...c("shuaiLabels"), className: `pp-labels ${c("shuaiLabels").className || ""}`.trim() }, d.shuaiLabels.length > 0 ? d.shuaiLabels.map((item, i) => {
      const cls = item.type === "reshoot" ? "pp-tag pp-tag-reshoot" : item.type === "retake" ? "pp-tag pp-tag-retake" : "pp-tag pp-tag-shuai";
      return /* @__PURE__ */ React.createElement("span", { key: i, className: cls }, item.label);
    }) : "\u2014"), /* @__PURE__ */ React.createElement("td", { ...c("addDel"), className: `pp-labels ${c("addDel").className || ""}`.trim() }, d.addDel.length > 0 ? d.addDel.map((lbl, i) => /* @__PURE__ */ React.createElement("span", { key: i, className: `pp-tag ${lbl.startsWith("(\u52A0)") ? "pp-tag-add" : "pp-tag-del"}` }, lbl)) : "\u2014"), /* @__PURE__ */ React.createElement("td", { ...c("planScenes"), className: `pp-num ${c("planScenes").className || ""}`.trim() }, d.planScenes), /* @__PURE__ */ React.createElement("td", { ...c("planPages"), className: `pp-num ${c("planPages").className || ""}`.trim() }, pageDisp(d.planPages)), /* @__PURE__ */ React.createElement("td", { ...c("doneScenes"), className: `pp-num pp-num-done ${c("doneScenes").className || ""}`.trim() }, d.doneScenes, /* @__PURE__ */ React.createElement("span", { className: "pp-num-frac" }, "/", d.planScenes)), /* @__PURE__ */ React.createElement("td", { ...c("donePages"), className: `pp-num pp-num-done ${c("donePages").className || ""}`.trim() }, pageDisp(d.donePages), /* @__PURE__ */ React.createElement("span", { className: "pp-num-frac" }, "/", pageDisp(d.planPages))), /* @__PURE__ */ React.createElement("td", { ...c("planCumScenes"), className: `pp-num ${c("planCumScenes").className || ""}`.trim() }, d.planCumScenes), /* @__PURE__ */ React.createElement("td", { ...c("planCumPages"), className: `pp-num ${c("planCumPages").className || ""}`.trim() }, pageDisp(d.planCumPages)), /* @__PURE__ */ React.createElement("td", { ...c("doneCumScenes"), className: `pp-num pp-num-done ${c("doneCumScenes").className || ""}`.trim() }, d.doneCumScenes, /* @__PURE__ */ React.createElement("span", { className: "pp-num-frac" }, "/", d.planCumScenes)), /* @__PURE__ */ React.createElement("td", { ...c("doneCumPages"), className: `pp-num pp-num-done ${c("doneCumPages").className || ""}`.trim() }, pageDisp(d.doneCumPages), /* @__PURE__ */ React.createElement("span", { className: "pp-num-frac" }, "/", pageDisp(d.planCumPages))), /* @__PURE__ */ React.createElement("td", { ...c("editingMinutes"), className: `pp-time-cell ${c("editingMinutes").className || ""}`.trim() }, /* @__PURE__ */ React.createElement("span", { className: "pp-time-icon" }, "\u2702"), /* @__PURE__ */ React.createElement(
      CellInput,
      {
        key: `em-${rpt.lastParsedAt || ""}`,
        value: rpt.editingMinutes != null ? String(rpt.editingMinutes) : "",
        placeholder: "\u5982 1'32",
        onCommit: (v) => {
          if (v === "") {
            dispatch({ type: "PR_PATCH", groupId: gid, patch: { editingMinutes: null } });
            return;
          }
          let mins = null;
          const minsec = v.match(/^(\d+(?:\.\d+)?)[''':：\s]+(\d+(?:\.\d+)?)(?:s|秒)?$/);
          if (minsec) {
            mins = parseFloat(minsec[1]) + parseFloat(minsec[2]) / 60;
          } else {
            const plain = parseFloat(v.replace(/[m分]/g, ""));
            if (!isNaN(plain)) mins = plain;
          }
          dispatch({ type: "PR_PATCH", groupId: gid, patch: { editingMinutes: mins != null ? Math.round(mins * 100) / 100 : null } });
        }
      }
    )), /* @__PURE__ */ React.createElement("td", { ...c("siteNote"), className: `pp-site-note ${c("siteNote").className || ""}`.trim(), title: rpt.siteNote || "" }, rpt.siteNote || ""), /* @__PURE__ */ React.createElement("td", { ...c("personalNote"), className: `pp-note-cell ${c("personalNote").className || ""}`.trim(), onClick: () => setNoteModal({ groupId: gid }) }, /* @__PURE__ */ React.createElement("span", { className: "pp-note-text", title: rpt.personalNote || "\u70B9\u51FB\u7F16\u8F91\u5907\u6CE8" }, rpt.personalNote || ""), /* @__PURE__ */ React.createElement("span", { className: "pp-note-icon" }, "\u270E")), /* @__PURE__ */ React.createElement("td", { ...c("upload"), className: `pp-upload-cell ${c("upload").className || ""}`.trim() }, /* @__PURE__ */ React.createElement(
      "input",
      {
        ref: (el) => {
          fileInput = el;
        },
        type: "file",
        accept: "application/pdf,image/*",
        style: { display: "none" },
        onChange: (e) => {
          const f = e.target.files?.[0];
          if (f) handleUpload(gid, f);
          e.target.value = "";
        }
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "pp-upload-actions" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "icon-btn",
        disabled: isUp,
        onClick: () => fileInput?.click(),
        title: "\u4E0A\u4F20\u65E5\u62A5 PDF,\u81EA\u52A8\u89E3\u6790\u5E76\u56DE\u586B"
      },
      isUp ? "\u89E3\u6790\u4E2D\u2026" : rpt.lastParsedAt ? "\u21BB \u91CD\u4F20" : "\u2191 \u4E0A\u4F20"
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "icon-btn",
        onClick: () => openManualDiff(gid),
        title: "\u624B\u52A8\u9009\u62E9\u573A\u6B21\u72B6\u6001\uFF08\u9500\u573A/\u7529\u620F/\u589E\u62CD/\u5220\u573A\uFF09"
      },
      "\u270F \u624B\u52A8"
    ), rpt.previewUrl && /* @__PURE__ */ React.createElement(
      "a",
      {
        className: "icon-btn pp-preview-btn",
        href: rpt.previewUrl,
        target: "_blank",
        rel: "noopener noreferrer",
        title: "\u5728\u65B0\u6807\u7B7E\u9884\u89C8\u5DF2\u4E0A\u4F20\u7684\u65E5\u62A5",
        onMouseDown: (e) => e.stopPropagation()
      },
      "\u{1F441}"
    )), d.group.completed ? /* @__PURE__ */ React.createElement("div", { className: "pp-save-done", title: d.group.completedAt ? `\u4FDD\u5B58\u4E8E ${new Date(d.group.completedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}` : "\u5DF2\u4FDD\u5B58" }, "\u2713 \u5DF2\u4FDD\u5B58", /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "pp-save-undo",
        onClick: () => dispatch({ type: "GROUP_UNCOMPLETE", groupId: gid }),
        title: "\u64A4\u9500\u4FDD\u5B58\uFF0C\u6062\u590D\u5230\u5927\u8BA1\u5212"
      },
      "\u21A9"
    )) : /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "pp-save-btn",
        onClick: () => {
          if (confirm(`\u4FDD\u5B58\u300C\u7B2C${d.dayNum || "?"}\u5929\u300D\uFF1F\u8BE5\u5929\u5C06\u4ECE\u5927\u8BA1\u5212\u4E2D\u9690\u85CF\uFF0C\u5E76\u751F\u6210\u4E00\u4EFD\u65F6\u7A7A\u96A7\u9053\u5FEB\u7167\u3002`)) {
            handleSaveDay(gid);
          }
        },
        title: "\u4FDD\u5B58\u6B64\u5929\uFF1A\u4ECE\u5927\u8BA1\u5212\u9690\u85CF\u5E76\u751F\u6210\u65F6\u7A7A\u96A7\u9053\u5FEB\u7167"
      },
      "\u4FDD\u5B58"
    )));
  })))), rowMenu && /* @__PURE__ */ React.createElement(
    ContextMenu,
    {
      x: rowMenu.x,
      y: rowMenu.y,
      onClose: () => setRowMenu(null),
      options: [
        { label: "\u5728\u4E0A\u65B9\u63D2\u5165\u7A7A\u884C", onClick: () => handleInsertAbove(rowMenu.groupId) },
        { label: "\u5728\u4E0B\u65B9\u63D2\u5165\u7A7A\u884C", onClick: () => handleInsertBelow(rowMenu.groupId) },
        { label: "\u5220\u9664\u6B64\u884C", onClick: () => handleDeleteRow(rowMenu.groupId), danger: true }
      ]
    }
  ), reshootMenu && /* @__PURE__ */ React.createElement(
    ContextMenu,
    {
      x: reshootMenu.x,
      y: reshootMenu.y,
      onClose: () => setReshootMenu(null),
      options: [
        reshootMenu.current !== "reshoot" && { label: "\u6807\u8BB0\u4E3A\u8865\u62CD\u5B8C\u6210 (\u8865)", onClick: () => {
          dispatch({ type: "SET_RESHOOT_KIND", sceneId: reshootMenu.sceneId, reshootKind: "reshoot" });
          setReshootMenu(null);
        } },
        reshootMenu.current !== "retake" && { label: "\u6807\u8BB0\u4E3A\u91CD\u62CD\u5B8C\u6210 (\u91CD)", onClick: () => {
          dispatch({ type: "SET_RESHOOT_KIND", sceneId: reshootMenu.sceneId, reshootKind: "retake" });
          setReshootMenu(null);
        } },
        reshootMenu.current !== null && { label: "\u6E05\u9664\u8865/\u91CD\u6807\u8BB0", onClick: () => {
          dispatch({ type: "SET_RESHOOT_KIND", sceneId: reshootMenu.sceneId, reshootKind: null });
          setReshootMenu(null);
        } }
      ].filter(Boolean)
    }
  ), parseDiff && /* @__PURE__ */ React.createElement(
    ParseDiffBoard,
    {
      parseDiff,
      setParseDiff,
      rows,
      rowsById,
      sceneLabelOf,
      sceneState,
      perDay,
      onCancel: () => setParseDiff(null),
      onCommit: commitParseDiff
    }
  ), manualDiff && /* @__PURE__ */ React.createElement(
    ManualDiffModal,
    {
      manualDiff,
      setManualDiff,
      rowsById,
      onCancel: () => setManualDiff(null),
      onCommit: commitManualDiff
    }
  ), noteModal && /* @__PURE__ */ React.createElement(
    NoteModal,
    {
      value: (productionReports[noteModal.groupId] || {}).personalNote || "",
      onSave: (v) => dispatch({ type: "PR_PATCH", groupId: noteModal.groupId, patch: { personalNote: v } }),
      onClose: () => setNoteModal(null)
    }
  ));
}
function ManualDiffModal({ manualDiff, setManualDiff, rowsById, onCancel, onCommit }) {
  const { groupId, date, items: initItems } = manualDiff;
  const [decisions, setDecisions] = useState(() => {
    const statusToKind = {
      "\u5DF2\u62CD": "completed",
      "\u5DF2\u8865\u62CD": "completed",
      "\u5DF2\u91CD\u62CD": "completed",
      "\u589E\u62CD": "added",
      "\u7529\u620F": "shuai",
      "\u5220\u573A": "deleted",
      "\u8865\u62CD": "reshoot",
      "\u91CD\u62CD": "retake"
    };
    const statusToTo = {
      "\u5DF2\u62CD": "\u5DF2\u62CD",
      "\u5DF2\u8865\u62CD": "\u5DF2\u62CD",
      "\u5DF2\u91CD\u62CD": "\u5DF2\u62CD",
      "\u589E\u62CD": "\u589E\u62CD",
      "\u7529\u620F": "\u7529\u620F",
      "\u5220\u573A": "\u5220\u573A",
      "\u8865\u62CD": "\u8865\u62CD",
      "\u91CD\u62CD": "\u91CD\u62CD"
    };
    return initItems.map((it, i) => {
      const kind = statusToKind[it.curStatus] || "unassigned";
      const to = statusToTo[it.curStatus] || "";
      return {
        _uid: `${it.sceneId}__${i}`,
        sceneId: it.sceneId,
        sceneLabel: it.label,
        label: it.label,
        scene: it.scene,
        curStatus: it.curStatus,
        kind,
        to,
        checked: kind !== "unassigned"
      };
    });
  });
  const [selectedUid, setSelectedUid] = useState(null);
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
        if (lbl === upper) {
          found = { sceneId: sid, label: lbl, scene: f.scene || "" };
          break;
        }
      }
    }
    if (!found) {
      setExtraError(`\u672A\u627E\u5230\u573A\u53F7\u300C${raw}\u300D\uFF0C\u8BF7\u68C0\u67E5\u683C\u5F0F\uFF08\u5982 3-45 \u6216 45\uFF09`);
      return;
    }
    if (decisions.some((d) => d.sceneId === found.sceneId)) {
      setExtraError(`\u573A\u53F7\u300C${raw}\u300D\u5DF2\u5728\u5217\u8868\u4E2D`);
      return;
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
      to: "\u589E\u62CD",
      checked: true,
      isExtra: true
    }]);
    setExtraInput("");
    setExtraError("");
  };
  const buckets = {
    unassigned: decisions.filter((d) => d.kind === "unassigned"),
    completed: decisions.filter((d) => d.kind === "completed"),
    added: decisions.filter((d) => d.kind === "added"),
    deleted: decisions.filter((d) => d.kind === "deleted"),
    shuai: decisions.filter((d) => d.kind === "shuai"),
    reshoot: decisions.filter((d) => d.kind === "reshoot"),
    retake: decisions.filter((d) => d.kind === "retake")
  };
  const KIND_TO_STATUS = {
    completed: "\u5DF2\u62CD",
    added: "\u589E\u62CD",
    deleted: "\u5220\u573A",
    shuai: "\u7529\u620F",
    reshoot: "\u8865\u62CD",
    retake: "\u91CD\u62CD"
  };
  const moveChip = (uid, targetKind) => {
    setDecisions((prev) => prev.map((d) => {
      if (d._uid !== uid) return d;
      if (targetKind === "unassigned") return { ...d, kind: "unassigned", to: "", checked: false };
      return { ...d, kind: targetKind, to: KIND_TO_STATUS[targetKind] || "", checked: true };
    }));
    setSelectedUid(null);
  };
  const onClickChip = (uid) => {
    setSelectedUid((prev) => prev === uid ? null : uid);
  };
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
  const onDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };
  const totalWritten = decisions.filter((d) => d.checked).length;
  const handleCommit = () => {
    const items = decisions.map((d) => ({
      sceneId: d.sceneId,
      label: d.label,
      scene: d.scene,
      curStatus: d.curStatus,
      newStatus: d.checked ? d.to : "keep",
      isExtra: d.isExtra || false
    }));
    onCommit(groupId, items, date);
  };
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: () => {
    setSelectedUid(null);
    onCancel();
  } }, /* @__PURE__ */ React.createElement("div", { className: "modal pp-board-modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "pp-board-head" }, /* @__PURE__ */ React.createElement("div", { className: "pp-board-title" }, /* @__PURE__ */ React.createElement("span", { className: "pp-board-title-main" }, "\u270F \u624B\u52A8\u786E\u8BA4\u573A\u6B21\u72B6\u6001"), date && /* @__PURE__ */ React.createElement("span", { className: "pp-board-title-sub" }, date), /* @__PURE__ */ React.createElement("span", { className: "pp-board-title-sub" }, initItems.length, " \u573A")), /* @__PURE__ */ React.createElement("div", { className: "pp-board-meta" }, /* @__PURE__ */ React.createElement("span", { className: "pp-board-hint" }, /* @__PURE__ */ React.createElement("strong", null, "\u70B9\u51FB"), "\u573A\u53F7\u9009\u4E2D\uFF0C\u518D\u70B9\u76EE\u6807\u6876\u79FB\u5165\uFF1B\u6216\u76F4\u63A5", /* @__PURE__ */ React.createElement("strong", null, "\u62D6\u62FD"), "\uFF1B\u7559\u5728\u300C\u5F85\u5206\u914D\u300D\u7684\u573A\u4E0D\u4F1A\u53D8\u66F4"))), /* @__PURE__ */ React.createElement("div", { className: "pp-board-body" }, /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u{1F4CB} \u5F85\u5206\u914D",
      tone: "idle",
      count: buckets.unassigned.length,
      desc: "\u672A\u5206\u914D\u7684\u573A\u53F7\u4E0D\u4F1A\u5199\u5165\u4EFB\u4F55\u72B6\u6001",
      onDrop: (e) => onDropToBucket(e, "unassigned"),
      onDragOver,
      onClickBucket: selectedUid ? () => onClickBucket("unassigned") : null
    },
    buckets.unassigned.map((d) => /* @__PURE__ */ React.createElement(
      ManualChip,
      {
        key: d._uid,
        d,
        selected: selectedUid === d._uid,
        onDragStart,
        onClick: onClickChip
      }
    ))
  ), /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u2705 \u9500\u573A (\u5DF2\u62CD)",
      tone: "completed",
      count: buckets.completed.length,
      desc: "\u5927\u8BA1\u5212\u5BF9\u5E94\u573A\u6807\u300C\u5DF2\u62CD\u300D",
      onDrop: (e) => onDropToBucket(e, "completed"),
      onDragOver,
      onClickBucket: selectedUid ? () => onClickBucket("completed") : null
    },
    buckets.completed.map((d) => /* @__PURE__ */ React.createElement(
      ManualChip,
      {
        key: d._uid,
        d,
        selected: selectedUid === d._uid,
        onDragStart,
        onClick: onClickChip
      }
    ))
  ), /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u2795 \u589E\u62CD",
      tone: "added",
      count: buckets.added.length,
      desc: "\u52A0\u62CD\u7684\u573A \xB7 \u4F1A\u81EA\u52A8\u632A\u5230\u4ECA\u5929",
      onDrop: (e) => onDropToBucket(e, "added"),
      onDragOver,
      onClickBucket: selectedUid ? () => onClickBucket("added") : null
    },
    buckets.added.map((d) => /* @__PURE__ */ React.createElement(
      ManualChip,
      {
        key: d._uid,
        d,
        selected: selectedUid === d._uid,
        onDragStart,
        onClick: onClickChip
      }
    ))
  ), /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u2796 \u5220\u573A",
      tone: "deleted",
      count: buckets.deleted.length,
      desc: "\u5220\u6389\u7684\u573A \xB7 \u5927\u8BA1\u5212\u6807\u300C\u5220\u573A\u300D",
      onDrop: (e) => onDropToBucket(e, "deleted"),
      onDragOver,
      onClickBucket: selectedUid ? () => onClickBucket("deleted") : null
    },
    buckets.deleted.map((d) => /* @__PURE__ */ React.createElement(
      ManualChip,
      {
        key: d._uid,
        d,
        selected: selectedUid === d._uid,
        onDragStart,
        onClick: onClickChip
      }
    ))
  ), /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u21BA \u7529\u620F",
      tone: "shuai",
      count: buckets.shuai.length,
      desc: "\u4ECA\u5929\u6CA1\u62CD\u6210 \xB7 \u6062\u590D\u300C\u672A\u62CD\u300D\u5E76\u8BB0\u5F55\u7529\u620F",
      onDrop: (e) => onDropToBucket(e, "shuai"),
      onDragOver,
      onClickBucket: selectedUid ? () => onClickBucket("shuai") : null
    },
    buckets.shuai.map((d) => /* @__PURE__ */ React.createElement(
      ManualChip,
      {
        key: d._uid,
        d,
        selected: selectedUid === d._uid,
        onDragStart,
        onClick: onClickChip
      }
    ))
  ), /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u{1F501} \u8865\u62CD",
      tone: "reshoot",
      count: buckets.reshoot.length,
      desc: "\u9700\u8981\u8865\u62CD \xB7 \u56DE\u5230\u5927\u8BA1\u5212\u672A\u6392\u671F\uFF0C\u6807\u300C\u8865\u62CD\u300D",
      onDrop: (e) => onDropToBucket(e, "reshoot"),
      onDragOver,
      onClickBucket: selectedUid ? () => onClickBucket("reshoot") : null
    },
    buckets.reshoot.map((d) => /* @__PURE__ */ React.createElement(
      ManualChip,
      {
        key: d._uid,
        d,
        selected: selectedUid === d._uid,
        onDragStart,
        onClick: onClickChip
      }
    ))
  ), /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u{1F504} \u91CD\u62CD",
      tone: "retake",
      count: buckets.retake.length,
      desc: "\u9700\u8981\u91CD\u62CD \xB7 \u56DE\u5230\u5927\u8BA1\u5212\u672A\u6392\u671F\uFF0C\u6807\u300C\u91CD\u62CD\u300D",
      onDrop: (e) => onDropToBucket(e, "retake"),
      onDragOver,
      onClickBucket: selectedUid ? () => onClickBucket("retake") : null
    },
    buckets.retake.map((d) => /* @__PURE__ */ React.createElement(
      ManualChip,
      {
        key: d._uid,
        d,
        selected: selectedUid === d._uid,
        onDragStart,
        onClick: onClickChip
      }
    ))
  )), /* @__PURE__ */ React.createElement("div", { className: "pp-board-quicklist" }, /* @__PURE__ */ React.createElement("div", { className: "pp-board-quicklist-title" }, "\u5FEB\u901F\u6807\u8BB0 \u2014 \u70B9\u51FB\u6309\u94AE\u76F4\u63A5\u5206\u914D\u573A\u6B21"), decisions.map((d) => {
    const OPTS = [
      { kind: "unassigned", label: "\u5F85\u5206\u914D", cls: "ub-btn-pending" },
      { kind: "completed", label: "\u9500\u573A", cls: "ub-btn-completed" },
      { kind: "shuai", label: "\u7529\u620F", cls: "ub-btn-shuai" },
      { kind: "added", label: "\u589E\u62CD", cls: "ub-btn-added" },
      { kind: "deleted", label: "\u5220\u573A", cls: "ub-btn-deleted" },
      { kind: "reshoot", label: "\u8865\u62CD", cls: "ub-btn-reshoot" },
      { kind: "retake", label: "\u91CD\u62CD", cls: "ub-btn-retake" }
    ];
    const activeKind = d.checked ? d.kind : "unassigned";
    return /* @__PURE__ */ React.createElement("div", { key: d._uid, className: "ub-row" }, /* @__PURE__ */ React.createElement("span", { className: "ub-scene-chip", title: d.scene || d.label }, d.label), d.scene ? /* @__PURE__ */ React.createElement("span", { className: "pp-quicklist-scene" }, d.scene) : null, /* @__PURE__ */ React.createElement("div", { className: "ub-bucket-btns" }, OPTS.map((opt) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: opt.kind,
        className: `ub-bucket-btn ${opt.cls}${activeKind === opt.kind ? " ub-btn-active" : ""}`,
        onClick: () => moveChip(d._uid, opt.kind)
      },
      opt.label
    ))));
  })), /* @__PURE__ */ React.createElement("div", { className: "pp-board-extra" }, /* @__PURE__ */ React.createElement("div", { className: "pp-board-extra-title" }, "\u{1F50D} \u6DFB\u52A0\u8BA1\u5212\u5916\u573A\u6B21\uFF08\u589E\u62CD / \u5220\u573A \u5747\u53EF\uFF09"), /* @__PURE__ */ React.createElement("div", { className: "pp-board-extra-input" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      className: "pp-extra-input",
      placeholder: "\u8F93\u5165\u573A\u53F7\uFF0C\u5982 3-45 \u6216 45\uFF0C\u6309 Enter \u6DFB\u52A0",
      value: extraInput,
      onChange: (e) => {
        setExtraInput(e.target.value);
        setExtraError("");
      },
      onKeyDown: (e) => e.key === "Enter" && addExtraScene()
    }
  ), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: addExtraScene }, "\u6DFB\u52A0")), extraError && /* @__PURE__ */ React.createElement("div", { className: "pp-extra-error" }, extraError), decisions.some((d) => d.isExtra) && /* @__PURE__ */ React.createElement("div", { className: "pp-extra-hint" }, "\u5DF2\u6DFB\u52A0\u7684\u8BA1\u5212\u5916\u573A\u6B21\u663E\u793A\u5728\u4E0A\u65B9\u5217\u8868\u672B\u5C3E\uFF08\u6807\u6709 ", /* @__PURE__ */ React.createElement("span", { className: "pp-extra-badge-inline" }, "\u8BA1\u5212\u5916"), "\uFF09\uFF0C\u53EF\u62D6\u62FD\u6216\u70B9\u51FB\u6309\u94AE\u5206\u914D\u72B6\u6001")), /* @__PURE__ */ React.createElement("div", { className: "pp-board-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onCancel }, "\u53D6\u6D88"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", disabled: totalWritten === 0, onClick: handleCommit }, "\u786E\u8BA4\u5E76\u5199\u5165 (", totalWritten, ")"))));
}
function ManualChip({ d, selected, onDragStart, onClick }) {
  const curLabel = d.curStatus === "completed" ? "\u5DF2\u9500\u573A" : d.curStatus === "shuai" ? "\u7529\u620F" : d.curStatus === "added" ? "\u589E\u62CD" : d.curStatus === "deleted" ? "\u5220\u573A" : d.curStatus === "retake" ? "\u8865\u62CD" : d.curStatus === "redo" ? "\u91CD\u62CD" : null;
  return /* @__PURE__ */ React.createElement(
    "div",
    {
      className: `pp-chip pp-chip-${d.kind === "unassigned" ? "idle" : d.kind}${selected ? " pp-chip-selected" : ""}`,
      draggable: true,
      onDragStart: (e) => onDragStart(e, d._uid),
      onClick: (e) => {
        e.stopPropagation();
        onClick(d._uid);
      },
      title: `${d.label}${d.scene ? " \xB7 " + d.scene : ""}${curLabel ? " \xB7 \u5F53\u524D:" + curLabel : ""}`
    },
    /* @__PURE__ */ React.createElement("span", { className: "pp-chip-id" }, d.label),
    d.isExtra ? /* @__PURE__ */ React.createElement("span", { className: "pp-extra-badge-inline" }, "\u8BA1\u5212\u5916") : null,
    d.scene ? /* @__PURE__ */ React.createElement("span", { className: "pp-chip-slug" }, d.scene) : null,
    curLabel ? /* @__PURE__ */ React.createElement("span", { className: "pp-chip-reason" }, "(", curLabel, ")") : null
  );
}
function ParseDiffBoard({
  parseDiff,
  setParseDiff,
  rows,
  rowsById,
  sceneLabelOf,
  sceneState,
  perDay,
  onCancel,
  onCommit
}) {
  const parsed = parseDiff.parsed || {};
  const dayInfo = perDay.find((d) => d.group.id === parseDiff.groupId);
  const dayNum = dayInfo?.dayNum;
  const groupInfo = { tagGroup: dayInfo?.tagGroup || "" };
  const decisionsWithId = parseDiff.decisions.map((d, i) => ({
    _uid: `${d.sceneId}__${i}`,
    ...d
  }));
  const buckets = {
    completed: decisionsWithId.filter((d) => d.kind === "completed" && d.checked),
    added: decisionsWithId.filter((d) => d.kind === "added" && d.checked),
    deleted: decisionsWithId.filter((d) => d.kind === "deleted" && d.checked),
    shuai: decisionsWithId.filter((d) => d.kind === "shuai" && d.checked),
    reshoot: decisionsWithId.filter((d) => d.kind === "reshoot" && d.checked),
    retake: decisionsWithId.filter((d) => d.kind === "retake" && d.checked),
    unassigned: decisionsWithId.filter((d) => !d.checked)
  };
  const moveChipToKind = (uid, targetKind) => {
    const next = parseDiff.decisions.map((d, i) => {
      if (`${d.sceneId}__${i}` !== uid) return d;
      if (targetKind === "unassigned") {
        return { ...d, checked: false };
      }
      const to = targetKind === "completed" ? "\u5DF2\u62CD" : targetKind === "added" ? "\u589E\u62CD" : targetKind === "deleted" ? "\u5220\u573A" : targetKind === "reshoot" ? "\u8865\u62CD" : targetKind === "retake" ? "\u91CD\u62CD" : "\u7529\u620F";
      return {
        ...d,
        kind: targetKind,
        to,
        checked: true,
        actualDate: targetKind === "shuai" || targetKind === "deleted" || targetKind === "reshoot" || targetKind === "retake" ? null : parsed.shootDate || d.actualDate
      };
    });
    setParseDiff({ ...parseDiff, decisions: next });
  };
  const onDragStart = (e, uid) => {
    e.dataTransfer.setData("text/plain", uid);
    e.dataTransfer.effectAllowed = "move";
  };
  const onDropToBucket = (e, targetKind) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData("text/plain");
    if (!raw) return;
    if (raw.startsWith("{")) {
      try {
        const { unmatchedIdx, rowId } = JSON.parse(raw);
        const row = rowsById.get(rowId);
        if (row != null && unmatchedIdx != null) {
          bindUnmatched(unmatchedIdx, row, targetKind);
        }
      } catch {
      }
      return;
    }
    moveChipToKind(raw, targetKind);
  };
  const onDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };
  const [bindQ, setBindQ] = React.useState({});
  const bindUnmatched = (idx, row, kindOverride) => {
    const u = parseDiff.unmatched[idx];
    if (kindOverride === "pending") {
      setParseDiff({ ...parseDiff, unmatched: parseDiff.unmatched.filter((_, j) => j !== idx) });
      return;
    }
    const prev = sceneState[row.id] || {};
    const kind = kindOverride || (u ? u.kind === "removed" ? "deleted" : u.kind : "completed");
    const to = kind === "completed" ? "\u5DF2\u62CD" : kind === "added" ? "\u589E\u62CD" : kind === "deleted" ? "\u5220\u573A" : "\u7529\u620F";
    const newDecision = {
      sceneId: row.id,
      label: u ? u.label : row.fields?.chang || "",
      sceneLabel: sceneLabelOf(row),
      kind,
      to,
      fromStatus: prev.status || "\u672A\u62CD",
      actualDate: kind === "shuai" || kind === "deleted" ? null : parsed.shootDate || null,
      reason: "",
      checked: true
    };
    setParseDiff({
      ...parseDiff,
      decisions: [...parseDiff.decisions, newDecision],
      unmatched: parseDiff.unmatched.filter((_, j) => j !== idx)
    });
  };
  const totalWritten = parseDiff.decisions.filter((d) => d.checked).length;
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onCancel }, /* @__PURE__ */ React.createElement("div", { className: "modal pp-board-modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "pp-board-head" }, /* @__PURE__ */ React.createElement("div", { className: "pp-board-title" }, /* @__PURE__ */ React.createElement("span", { className: "pp-board-title-main" }, "\u65E5\u62A5\u8BC6\u522B \xB7 \u9884\u89C8\u5E76\u8C03\u6574"), dayNum != null ? /* @__PURE__ */ React.createElement("span", { className: "pp-board-title-sub" }, "\u7B2C ", dayNum, " \u5929") : null, parsed.shootDate ? /* @__PURE__ */ React.createElement("span", { className: "pp-board-title-sub" }, parsed.shootDate) : null, groupInfo.tagGroup ? /* @__PURE__ */ React.createElement("span", { className: "pp-board-title-sub" }, groupInfo.tagGroup) : null), /* @__PURE__ */ React.createElement("div", { className: "pp-board-meta" }, parsed.location ? /* @__PURE__ */ React.createElement("span", { className: "pp-board-meta-item" }, "\u{1F4CD} ", parsed.location) : null, parsed.sceneSlug ? /* @__PURE__ */ React.createElement("span", { className: "pp-board-meta-item" }, "\u{1F3AC} ", parsed.sceneSlug) : null, parsed.callTime ? /* @__PURE__ */ React.createElement("span", { className: "pp-board-meta-item" }, "\u51FA\u5DE5 ", parsed.callTime) : null, parsed.firstShot ? /* @__PURE__ */ React.createElement("span", { className: "pp-board-meta-item" }, "\u7B2C\u4E00\u955C ", parsed.firstShot) : null, parsed.wrapTime ? /* @__PURE__ */ React.createElement("span", { className: "pp-board-meta-item" }, "\u6536\u5DE5 ", parsed.wrapTime) : null, parsed.workHours ? /* @__PURE__ */ React.createElement("span", { className: "pp-board-meta-item" }, "\u5DE5\u4F5C ", parsed.workHours, "h") : null, parsed.shootHours ? /* @__PURE__ */ React.createElement("span", { className: "pp-board-meta-item" }, "\u62CD\u6444 ", parsed.shootHours, "h") : null, /* @__PURE__ */ React.createElement("span", { className: "pp-board-meta-item pp-board-meta-count" }, "\u8BC6\u522B ", parseDiff.decisions.length + parseDiff.unmatched.length, " \u573A")), /* @__PURE__ */ React.createElement("div", { className: "pp-board-hint" }, "\u62D6\u52A8\u573A\u53F7\u5361\u7247\u5230\u5BF9\u5E94\u5206\u533A \xB7 \u79FB\u52A8\u5230\u67D0\u5206\u533A = \u8BE5\u573A\u72B6\u6001\u53D8\u66F4 \xB7 \u672A\u62D6\u52A8\u7684\u573A\u53F7\u7559\u5728\u300C\u5F85\u5206\u914D\u300D\u4E0D\u4F1A\u5199\u5165 \xB7", /* @__PURE__ */ React.createElement("strong", null, "\u589E\u5220\u7684\u573A\u4F1A\u540C\u6B65\u53D8\u66F4\u5927\u8BA1\u5212\u5F53\u5929\u548C\u9500\u573A\u72B6\u6001"))), /* @__PURE__ */ React.createElement("div", { className: "pp-board-body" }, /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u{1F4CB} \u5F85\u5206\u914D",
      tone: "idle",
      count: buckets.unassigned.length,
      desc: "\u672A\u62D6\u52A8\u7684\u573A\u53F7\u4E0D\u4F1A\u5199\u5165\u4EFB\u4F55\u72B6\u6001",
      onDrop: (e) => onDropToBucket(e, "unassigned"),
      onDragOver
    },
    buckets.unassigned.map((d) => /* @__PURE__ */ React.createElement(Chip, { key: d._uid, d, onDragStart, rowsById }))
  ), /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u2705 \u9500\u573A (\u5DF2\u62CD)",
      tone: "completed",
      count: buckets.completed.length,
      desc: "\u5927\u8BA1\u5212\u5BF9\u5E94\u573A\u6807\u300C\u5DF2\u62CD\u300D",
      onDrop: (e) => onDropToBucket(e, "completed"),
      onDragOver
    },
    buckets.completed.map((d) => /* @__PURE__ */ React.createElement(Chip, { key: d._uid, d, onDragStart, rowsById }))
  ), /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u2795 \u52A0\u62CD",
      tone: "added",
      count: buckets.added.length,
      desc: "\u52A0\u62CD\u7684\u573A \xB7 \u4F1A\u81EA\u52A8\u632A\u5230\u4ECA\u5929",
      onDrop: (e) => onDropToBucket(e, "added"),
      onDragOver
    },
    buckets.added.map((d) => /* @__PURE__ */ React.createElement(Chip, { key: d._uid, d, onDragStart, rowsById }))
  ), /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u2796 \u5220\u573A",
      tone: "deleted",
      count: buckets.deleted.length,
      desc: "\u5220\u6389\u7684\u573A \xB7 \u5927\u8BA1\u5212\u6807\u300C\u5220\u573A\u300D",
      onDrop: (e) => onDropToBucket(e, "deleted"),
      onDragOver
    },
    buckets.deleted.map((d) => /* @__PURE__ */ React.createElement(Chip, { key: d._uid, d, onDragStart, rowsById }))
  ), /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u21BA \u7529\u620F",
      tone: "shuai",
      count: buckets.shuai.length,
      desc: "\u4ECA\u5929\u6CA1\u62CD\u6210 \xB7 \u6062\u590D\u300C\u672A\u62CD\u300D\u5E76\u8BB0\u5F55\u7529\u620F\u539F\u56E0",
      onDrop: (e) => onDropToBucket(e, "shuai"),
      onDragOver
    },
    buckets.shuai.map((d) => /* @__PURE__ */ React.createElement(Chip, { key: d._uid, d, onDragStart, rowsById }, d.reason ? /* @__PURE__ */ React.createElement("span", { className: "pp-chip-reason" }, "\xB7 ", d.reason) : null))
  ), /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u{1F501} \u8865\u62CD",
      tone: "reshoot",
      count: buckets.reshoot.length,
      desc: "\u9700\u8981\u8865\u62CD \xB7 \u56DE\u5230\u5927\u8BA1\u5212\u672A\u6392\u671F\uFF0C\u6807\u300C\u8865\u62CD\u300D",
      onDrop: (e) => onDropToBucket(e, "reshoot"),
      onDragOver
    },
    buckets.reshoot.map((d) => /* @__PURE__ */ React.createElement(Chip, { key: d._uid, d, onDragStart, rowsById }))
  ), /* @__PURE__ */ React.createElement(
    Bucket,
    {
      title: "\u{1F504} \u91CD\u62CD",
      tone: "retake",
      count: buckets.retake.length,
      desc: "\u9700\u8981\u91CD\u62CD \xB7 \u56DE\u5230\u5927\u8BA1\u5212\u672A\u6392\u671F\uFF0C\u6807\u300C\u91CD\u62CD\u300D",
      onDrop: (e) => onDropToBucket(e, "retake"),
      onDragOver
    },
    buckets.retake.map((d) => /* @__PURE__ */ React.createElement(Chip, { key: d._uid, d, onDragStart, rowsById }))
  )), parseDiff.unmatched.length > 0 && /* @__PURE__ */ React.createElement(
    UnmatchedBinder,
    {
      parseDiff,
      rows,
      bindQ,
      setBindQ,
      bindUnmatched,
      onDrop: (i) => setParseDiff({ ...parseDiff, unmatched: parseDiff.unmatched.filter((_, j) => j !== i) })
    }
  ), /* @__PURE__ */ React.createElement("div", { className: "pp-board-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onCancel }, "\u53D6\u6D88"), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn primary",
      onClick: onCommit,
      disabled: totalWritten === 0
    },
    "\u786E\u8BA4\u5E76\u5199\u5165 (",
    totalWritten,
    ")"
  ))));
}
function Bucket({ title, tone, count, desc, children, onDrop, onDragOver, onClickBucket }) {
  return /* @__PURE__ */ React.createElement(
    "div",
    {
      className: `pp-bucket pp-bucket-${tone}${onClickBucket ? " pp-bucket-clickable" : ""}`,
      onDrop,
      onDragOver,
      onClick: onClickBucket || void 0
    },
    /* @__PURE__ */ React.createElement("div", { className: "pp-bucket-head" }, /* @__PURE__ */ React.createElement("span", { className: "pp-bucket-title" }, title), /* @__PURE__ */ React.createElement("span", { className: "pp-bucket-count" }, count), onClickBucket && /* @__PURE__ */ React.createElement("span", { className: "pp-bucket-click-hint" }, "\u2190 \u70B9\u51FB\u79FB\u5165")),
    desc ? /* @__PURE__ */ React.createElement("div", { className: "pp-bucket-desc" }, desc) : null,
    /* @__PURE__ */ React.createElement("div", { className: "pp-bucket-body" }, children)
  );
}
function Chip({ d, onDragStart, children, rowsById }) {
  const row = rowsById && rowsById.get(d.sceneId);
  const loc = row?.fields?.location || "";
  const slug = row?.fields?.sceneSlug || row?.fields?.scene || "";
  return /* @__PURE__ */ React.createElement(
    "div",
    {
      className: `pp-chip pp-chip-${d.kind}`,
      draggable: true,
      onDragStart: (e) => onDragStart(e, d._uid),
      title: `${d.sceneLabel || d.label} \xB7 ${loc || "\u65E0\u5730\u70B9"} \xB7 ${d.fromStatus} \u2192 ${d.to}`
    },
    /* @__PURE__ */ React.createElement("span", { className: "pp-chip-id" }, d.sceneLabel || d.label),
    slug ? /* @__PURE__ */ React.createElement("span", { className: "pp-chip-slug" }, slug) : null,
    loc ? /* @__PURE__ */ React.createElement("span", { className: "pp-chip-loc" }, loc) : null,
    children
  );
}
function UnmatchedBinder({ parseDiff, rows, bindQ, setBindQ, bindUnmatched, onDrop }) {
  const [manualQ, setManualQ] = React.useState("");
  const [manualOpen, setManualOpen] = React.useState(false);
  const BUCKET_OPTIONS = [
    { kind: "pending", label: "\u5F85\u5206\u914D", cls: "ub-btn-pending" },
    { kind: "completed", label: "\u9500\u573A(\u5DF2\u62CD)", cls: "ub-btn-completed" },
    { kind: "added", label: "\u52A0\u62CD", cls: "ub-btn-added" },
    { kind: "deleted", label: "\u5220\u573A", cls: "ub-btn-deleted" },
    { kind: "shuai", label: "\u7529\u620F", cls: "ub-btn-shuai" },
    { kind: "reshoot", label: "\u8865\u62CD", cls: "ub-btn-reshoot" },
    { kind: "retake", label: "\u91CD\u62CD", cls: "ub-btn-retake" }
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
  return /* @__PURE__ */ React.createElement("div", { className: "pp-board-unmatched" }, /* @__PURE__ */ React.createElement("div", { className: "pp-board-unmatched-title" }, "\u26A0 ", parseDiff.unmatched.length, " \u4E2A\u573A\u53F7\u672A\u81EA\u52A8\u5339\u914D \u2014 \u4E3A\u6BCF\u4E2A\u573A\u53F7\u9009\u62E9\u53BB\u5411\uFF0C\u6216\u62D6\u62FD\u5230\u4E0A\u65B9\u533A\u57DF\uFF1A"), parseDiff.unmatched.map((u, i) => {
    const bestRow = getBestRow(u.label);
    const q = (bindQ[i] || "").trim().toUpperCase();
    const searchMatches = searchRows(bindQ[i] || "");
    return /* @__PURE__ */ React.createElement("div", { key: i, className: "ub-row" }, /* @__PURE__ */ React.createElement(
      "span",
      {
        className: "ub-scene-chip",
        draggable: !!bestRow,
        onDragStart: (e) => {
          if (!bestRow) return;
          e.dataTransfer.setData("text/plain", JSON.stringify({ unmatchedIdx: i, rowId: bestRow.id }));
          e.dataTransfer.effectAllowed = "move";
        },
        title: bestRow ? `${bestRow.fields?.ji ? bestRow.fields.ji + "-" : ""}${bestRow.fields?.chang || ""} ${bestRow.fields?.location || ""}` : u.label
      },
      u.label
    ), /* @__PURE__ */ React.createElement("div", { className: "ub-bucket-btns" }, BUCKET_OPTIONS.map((opt) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: opt.kind,
        className: `ub-bucket-btn ${opt.cls}${!bestRow ? " ub-btn-disabled" : ""}`,
        onClick: () => {
          if (bestRow) bindUnmatched(i, bestRow, opt.kind);
        },
        title: bestRow ? `\u79FB\u5165\u300C${opt.label}\u300D` : "\u672A\u627E\u5230\u5339\u914D\u573A\u53F7\uFF0C\u8BF7\u5728\u53F3\u4FA7\u641C\u7D22\u540E\u9009\u62E9"
      },
      opt.label
    ))), /* @__PURE__ */ React.createElement("div", { className: "ub-search-wrap", style: { position: "relative" } }, /* @__PURE__ */ React.createElement(
      "input",
      {
        className: "pp-diff-bind-input",
        placeholder: "\u641C\u7D22\u573A\u53F7",
        value: bindQ[i] || "",
        onChange: (e) => setBindQ({ ...bindQ, [i]: e.target.value })
      }
    ), q && searchMatches.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "pp-diff-bind-list", style: { position: "absolute", top: "100%", left: 0, zIndex: 20, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 6, minWidth: 220 } }, searchMatches.map((r) => /* @__PURE__ */ React.createElement("div", { key: r.id, className: "ub-search-result-row" }, /* @__PURE__ */ React.createElement("span", { className: "ub-search-result-label" }, /* @__PURE__ */ React.createElement("code", null, r.fields.ji ? `${r.fields.ji}-${r.fields.chang}` : r.fields.chang), /* @__PURE__ */ React.createElement("span", { style: { fontSize: 10, color: "var(--ink-3)", marginLeft: 4 } }, (r.fields.location || "").slice(0, 12))), /* @__PURE__ */ React.createElement("div", { className: "ub-search-result-btns" }, BUCKET_OPTIONS.map((opt) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: opt.kind,
        className: `ub-bucket-btn ub-bucket-btn-sm ${opt.cls}`,
        onClick: () => {
          bindUnmatched(i, r, opt.kind);
          setBindQ({ ...bindQ, [i]: "" });
        }
      },
      opt.label
    ))))))), /* @__PURE__ */ React.createElement("button", { className: "pp-diff-bind-drop", onClick: () => onDrop(i), title: "\u5FFD\u7565\u6B64\u6761" }, "\xD7"));
  }), /* @__PURE__ */ React.createElement("div", { className: "ub-manual-add" }, /* @__PURE__ */ React.createElement("span", { className: "ub-manual-label" }, "\u624B\u52A8\u6DFB\u52A0\uFF1A"), /* @__PURE__ */ React.createElement("div", { style: { position: "relative", display: "inline-block" } }, /* @__PURE__ */ React.createElement(
    "input",
    {
      className: "pp-diff-bind-input",
      placeholder: "\u8F93\u5165\u573A\u53F7\u641C\u7D22",
      value: manualQ,
      onChange: (e) => {
        setManualQ(e.target.value);
        setManualOpen(true);
      },
      onFocus: () => setManualOpen(true),
      onBlur: () => setTimeout(() => setManualOpen(false), 200)
    }
  ), manualOpen && manualMatches.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "pp-diff-bind-list", style: { position: "absolute", top: "100%", left: 0, zIndex: 20, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 6, minWidth: 240 } }, manualMatches.map((r) => /* @__PURE__ */ React.createElement("div", { key: r.id, className: "ub-search-result-row" }, /* @__PURE__ */ React.createElement("span", { className: "ub-search-result-label" }, /* @__PURE__ */ React.createElement("code", null, r.fields.ji ? `${r.fields.ji}-${r.fields.chang}` : r.fields.chang), /* @__PURE__ */ React.createElement("span", { style: { fontSize: 10, color: "var(--ink-3)", marginLeft: 4 } }, (r.fields.location || "").slice(0, 12))), /* @__PURE__ */ React.createElement("div", { className: "ub-search-result-btns" }, BUCKET_OPTIONS.map((opt) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: opt.kind,
      className: `ub-bucket-btn ub-bucket-btn-sm ${opt.cls}`,
      onClick: () => {
        const newIdx = parseDiff.unmatched.length;
        bindUnmatched(newIdx, r, opt.kind);
        setManualQ("");
        setManualOpen(false);
      }
    },
    opt.label
  )))))))));
}
const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = IS_MAC ? "\u2318" : "Ctrl";
function Kbd({ children }) {
  return /* @__PURE__ */ React.createElement("kbd", { className: "kbd" }, children);
}
function HelpView() {
  return /* @__PURE__ */ React.createElement("div", { className: "view-root help-root" }, /* @__PURE__ */ React.createElement("div", { className: "help-card" }, /* @__PURE__ */ React.createElement("h1", null, "\u5F71 \xB7 \u7EDF \u4F7F\u7528\u5E2E\u52A9"), /* @__PURE__ */ React.createElement("p", { className: "help-lead" }, "\u4E00\u4EFD\u7ED9\u5236\u7247 / \u7EDF\u7B79\u7684\u5168\u952E\u76D8 + \u9AD8\u6548\u5DE5\u4F5C\u53F0\u3002\u4E0B\u9762\u5217\u51FA\u6700\u5E38\u7528\u7684\u64CD\u4F5C\u3002"), /* @__PURE__ */ React.createElement("div", { className: "help-os-badge" }, "\u5F53\u524D\u7CFB\u7EDF\uFF1A", /* @__PURE__ */ React.createElement(Kbd, null, IS_MAC ? "macOS \u2014 \u4F7F\u7528 \u2318 Command" : "Windows \u2014 \u4F7F\u7528 Ctrl")), /* @__PURE__ */ React.createElement("h2", null, "\u{1F3AF} \u573A\u6B21\u72B6\u6001 (\u91CD\u70B9)"), /* @__PURE__ */ React.createElement("p", null, '\u6BCF\u4E00\u573A\u620F\u6709 6 \u79CD\u72B6\u6001,\u53EF\u4EE5\u5728\u5927\u8BA1\u5212 / \u9500\u573A / \u672A\u6392\u671F \u7684"\u72B6\u6001"\u5217\u4E0B\u62C9\u5207\u6362\u3002 \u72B6\u6001\u4FEE\u6539\u540E,\u4F1A\u81EA\u52A8\u89E6\u53D1\u4E0B\u9762\u7684\u89C4\u5219:'), /* @__PURE__ */ React.createElement("table", { className: "help-table" }, /* @__PURE__ */ React.createElement("tbody", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("span", { className: "help-pill" }, "\u672A\u62CD")), /* @__PURE__ */ React.createElement("td", null, "\u9ED8\u8BA4\u72B6\u6001,\u8FD8\u6CA1\u62CD\u6216\u7B49\u5F85\u91CD\u6392")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("span", { className: "help-pill" }, "\u5DF2\u62CD")), /* @__PURE__ */ React.createElement("td", null, "\u62CD\u6444\u5B8C\u6210\u3002\u5B9E\u9645\u62CD\u6444\u65E5\u81EA\u52A8\u586B\u5165\u5F53\u5929\u65E5\u671F")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("span", { className: "help-pill" }, "\u589E\u62CD")), /* @__PURE__ */ React.createElement("td", null, "\u539F\u672C\u4E0D\u5728\u8FD9\u5929,\u4F46\u5F53\u5929\u4E34\u65F6\u52A0\u62CD\u3002\u573A\u53F7\u663E\u793A\u4E3A ", /* @__PURE__ */ React.createElement("code", null, "1-33(\u52A0)"))), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("span", { className: "help-pill" }, "\u8865\u62CD")), /* @__PURE__ */ React.createElement("td", null, "\u9700\u8981\u518D\u8865\u62CD\u4E00\u6B21\u3002", /* @__PURE__ */ React.createElement("b", null, "\u81EA\u52A8\u4ECE\u6240\u5728\u5929\u79FB\u5230\u672A\u6392\u671F"), ",\u573A\u53F7\u5E26 ", /* @__PURE__ */ React.createElement("code", null, "(\u8865)"), " \u540E\u7F00,\u65B9\u4FBF\u540E\u7EED\u91CD\u65B0\u6392\u671F")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("span", { className: "help-pill" }, "\u91CD\u62CD")), /* @__PURE__ */ React.createElement("td", null, "\u6574\u573A\u91CD\u62CD\u3002", /* @__PURE__ */ React.createElement("b", null, "\u81EA\u52A8\u4ECE\u6240\u5728\u5929\u79FB\u5230\u672A\u6392\u671F"), ",\u573A\u53F7\u5E26 ", /* @__PURE__ */ React.createElement("code", null, "(\u91CD)"), " \u540E\u7F00")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("span", { className: "help-pill" }, "\u7529\u620F")), /* @__PURE__ */ React.createElement("td", null, "\u5F53\u5929\u8BA1\u5212\u5185\u4F46\u6CA1\u62CD\u5B8C,\u7559\u5F85\u540E\u7EED\u3002", /* @__PURE__ */ React.createElement("b", null, "\u81EA\u52A8\u4ECE\u6240\u5728\u5929\u79FB\u5230\u672A\u6392\u671F"), ",\u5E26 ", /* @__PURE__ */ React.createElement("code", null, "(\u7529)"), ' \u540E\u7F00;\u751F\u4EA7\u8FDB\u5EA6\u8868\u7684"\u7529\u620F\u573A\u53F7"\u5217\u4F1A\u81EA\u52A8\u5C55\u793A')), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("span", { className: "help-pill" }, "\u5220\u573A")), /* @__PURE__ */ React.createElement("td", null, '\u5267\u672C\u5220\u4E86\u8FD9\u573A\u3002\u540C\u6B65\u52FE\u4E0A"\u5E9F\u573A"\u6807\u8BB0,\u5E26\u5220\u9664\u7EBF,\u4E0D\u8BA1\u5165\u5206\u573A / \u89D2\u8272\u7EDF\u8BA1,\u4F46\u5927\u8BA1\u5212\u91CC\u4FDD\u7559\u4EE5\u4FBF\u8FFD\u6EAF')))), /* @__PURE__ */ React.createElement("div", { className: "help-tip" }, '\u{1F4A1} \u4ECE\u5927\u8BA1\u5212\u628A\u4E00\u573A\u62D6\u56DE"\u672A\u6392\u671F"\u533A\u4F1A\u81EA\u52A8\u628A\u72B6\u6001\u5207\u6210"\u7529\u620F";\u72B6\u6001\u83DC\u5355\u624B\u52A8\u9009"\u7529\u620F"\u6548\u679C\u4E00\u6837\u3002 \u628A\u8FD9\u573A\u518D\u6392\u4E0A\u67D0\u4E00\u5929,\u72B6\u6001\u4F1A\u6062\u590D\u4E3A"\u672A\u62CD"\u3002'), /* @__PURE__ */ React.createElement("h2", null, "\u{1F4CC} \u8868\u683C\u9009\u62E9 + \u586B\u5145"), /* @__PURE__ */ React.createElement("table", { className: "help-table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "\u64CD\u4F5C"), /* @__PURE__ */ React.createElement("th", null, "macOS"), /* @__PURE__ */ React.createElement("th", null, "Windows"))), /* @__PURE__ */ React.createElement("tbody", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u5168\u9009\u53EF\u7F16\u8F91\u5355\u5143\u683C"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "\u2318"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "A")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Ctrl"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "A"))), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u5411\u4E0B\u586B\u5145\u9009\u533A"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Alt"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "\u2193")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Alt"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "\u2193"))), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u5411\u53F3\u586B\u5145\u9009\u533A"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Alt"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "\u2192")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Alt"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "\u2192"))), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u7ACB\u5373\u4FDD\u5B58"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "\u2318"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "S")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Ctrl"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "S"))), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u6E05\u9664\u9009\u533A"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Esc")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Esc"))), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u533A\u95F4\u9009\u62E9"), /* @__PURE__ */ React.createElement("td", null, "\u70B9\u51FB + \u62D6\u52A8"), /* @__PURE__ */ React.createElement("td", null, "\u70B9\u51FB + \u62D6\u52A8")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u533A\u95F4\u6269\u5C55\u9009\u62E9"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Shift"), "+\u70B9\u51FB"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Shift"), "+\u70B9\u51FB")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u52A0\u9009 / \u53D6\u6D88\u5355\u9009"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "\u2318"), "+\u70B9\u51FB"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Ctrl"), "+\u70B9\u51FB")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u9009\u6574\u884C / \u6574\u5217"), /* @__PURE__ */ React.createElement("td", { colSpan: "2" }, "\u70B9\u51FB\u884C\u53F7 / \u5217\u5934\uFF08\u53EF\u62D6\u52A8\u591A\u884C\u591A\u5217\uFF09")))), /* @__PURE__ */ React.createElement("h2", null, "\u{1F4CB} \u6279\u91CF\u586B\u5145\u5DE5\u4F5C\u6D41 (\u91CD\u70B9)"), /* @__PURE__ */ React.createElement("p", null, "\u60F3\u628A\u540C\u4E00\u4E2A\u503C\u5FEB\u901F\u586B\u5230\u591A\u884C/\u591A\u5217,\u6D41\u7A0B\u5982\u4E0B:"), /* @__PURE__ */ React.createElement("ol", { className: "help-list" }, /* @__PURE__ */ React.createElement("li", null, '\u586B\u597D\u4E00\u683C(\u6BD4\u5982\u67D0\u573A\u7684"\u5B9E\u62CD\u5730")\u4F5C\u4E3A"\u6E90\u503C"'), /* @__PURE__ */ React.createElement("li", null, "\u70B9\u8FD9\u4E00\u683C,\u7136\u540E", /* @__PURE__ */ React.createElement("b", null, "\u6309\u4F4F\u9F20\u6807\u62D6\u5230"), "\u8981\u6279\u91CF\u586B\u7684\u6700\u540E\u4E00\u884C \u2014 \u5F62\u6210\u4E00\u4E2A\u77E9\u5F62\u9009\u533A"), /* @__PURE__ */ React.createElement("li", null, "(\u6216\u8005\u70B9\u884C\u53F7 / \u5217\u5934\u6765\u6309\u6574\u884C\u6574\u5217\u9009)"), /* @__PURE__ */ React.createElement("li", null, "\u6309 ", /* @__PURE__ */ React.createElement(Kbd, null, "Alt"), " + ", /* @__PURE__ */ React.createElement(Kbd, null, "\u2193"), " \u2192 \u9009\u533A\u7B2C\u4E00\u884C\u7684\u503C\u4F1A\u590D\u5236\u5230\u4E0B\u9762\u6240\u6709\u9009\u4E2D\u7684\u884C")), /* @__PURE__ */ React.createElement("div", { className: "help-tip" }, "\u{1F4A1} \u4F8B: \u8DEF\u56DE\u51FA\u79DF\u5C4B 17 \u573A\u90FD\u5728\u4E00\u4E2A\u5730\u65B9\u62CD \u2192 \u586B\u597D\u7B2C 1 \u573A\u7684\u5B9E\u62CD\u5730 \u2192 \u4ECE\u8FD9\u683C\u5F80\u4E0B\u62D6\u5230\u7B2C 17 \u573A \u2192 ", /* @__PURE__ */ React.createElement(Kbd, null, "Alt"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "\u2193"), " \u2192 17 \u573A\u5168\u90E8\u586B\u4E0A"), /* @__PURE__ */ React.createElement("h2", null, "\u21A9 \u64A4\u9500 / \u91CD\u505A"), /* @__PURE__ */ React.createElement("table", { className: "help-table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "\u64CD\u4F5C"), /* @__PURE__ */ React.createElement("th", null, "macOS"), /* @__PURE__ */ React.createElement("th", null, "Windows"))), /* @__PURE__ */ React.createElement("tbody", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u64A4\u9500"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "\u2318"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "Z")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Ctrl"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "Z"))), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u91CD\u505A"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "\u2318"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "Shift"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "Z")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Ctrl"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "Y"), " \u6216 ", /* @__PURE__ */ React.createElement(Kbd, null, "Ctrl"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "Shift"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "Z"))), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u641C\u7D22\u96C6-\u573A\u8DF3\u8F6C"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "/")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "/"))))), /* @__PURE__ */ React.createElement("h2", null, "\u{1F5FA} \u5B9E\u62CD\u5730\u641C\u7D22"), /* @__PURE__ */ React.createElement("p", null, '\u5728\u4EFB\u610F\u89C6\u56FE\u70B9\u51FB"\u5B9E\u62CD\u5730"\u683C\u5B50,\u4F1A\u5F39\u51FA\u9AD8\u5FB7\u5730\u56FE\u641C\u7D22\u6846\u3002 \u8F93\u5165\u5173\u952E\u5B57 (\u5982\u300C\u534E\u7F8E\u7A7A\u95F4\u300D\u300C\u4E07\u4E3D\u9152\u5E97\u300D) \u2192 \u5019\u9009\u5217\u8868 \u2192 \u56DE\u8F66\u9009\u7B2C\u4E00\u6761 / \u9F20\u6807\u70B9\u9009\u3002 \u5982\u679C\u60F3\u4FDD\u7559\u624B\u52A8\u8F93\u5165\u7684\u6587\u5B57,\u70B9\u5E95\u90E8"\u2937 \u76F4\u63A5\u4FDD\u5B58"\u5373\u53EF\u3002'), /* @__PURE__ */ React.createElement("h2", null, "\u{1F3AD} \u89D2\u8272\u683C\u64CD\u4F5C"), /* @__PURE__ */ React.createElement("table", { className: "help-table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "\u573A\u666F"), /* @__PURE__ */ React.createElement("th", null, "\u64CD\u4F5C"), /* @__PURE__ */ React.createElement("th", null, "\u6548\u679C"))), /* @__PURE__ */ React.createElement("tbody", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u6807\u8BB0\u6F14\u5458\u51FA\u573A"), /* @__PURE__ */ React.createElement("td", null, "\u53CC\u51FB\u7A7A\u683C"), /* @__PURE__ */ React.createElement("td", null, '\u81EA\u52A8\u586B\u5165\u89D2\u8272\u7F29\u5199\uFF08\u5982"\u6668"\uFF09')), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u7F16\u8F91\u51FA\u573A\u5185\u5BB9"), /* @__PURE__ */ React.createElement("td", null, "\u53CC\u51FB\u5DF2\u6709\u5185\u5BB9\u7684\u683C"), /* @__PURE__ */ React.createElement("td", null, "\u5F39\u51FA\u8F93\u5165\u6846\uFF0C\u53EF\u81EA\u7531\u4FEE\u6539\uFF08\u52A0\u5E8F\u53F7\u2460\u2461\u3001\u5907\u6CE8\u7B49\uFF09")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u786E\u8BA4\u4FEE\u6539"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Enter"), " \u6216\u70B9\u51FB\u5176\u4ED6\u683C"), /* @__PURE__ */ React.createElement("td", null, "\u4FDD\u5B58\u65B0\u5185\u5BB9")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u53D6\u6D88\u4FEE\u6539"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Esc")), /* @__PURE__ */ React.createElement("td", null, "\u6062\u590D\u539F\u5185\u5BB9")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u53D6\u6D88\u51FA\u573A"), /* @__PURE__ */ React.createElement("td", null, "\u7F16\u8F91\u540E\u6E05\u7A7A\u5185\u5BB9\u518D\u786E\u8BA4"), /* @__PURE__ */ React.createElement("td", null, "\u683C\u5B50\u53D8\u56DE\u7A7A\uFF08\u672A\u51FA\u573A\uFF09")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u4FEE\u6539\u89D2\u8272\u7F29\u5199"), /* @__PURE__ */ React.createElement("td", null, "\u53CC\u51FB\u5217\u5934"), /* @__PURE__ */ React.createElement("td", null, "\u5F39\u51FA\u7F29\u5199\u7F16\u8F91\u6846\uFF0C\u6539\u5B8C Enter \u4FDD\u5B58")))), /* @__PURE__ */ React.createElement("div", { className: "help-tip" }, "\u{1F4A1} \u6279\u91CF\u6807\u8BB0\uFF1A\u5148\u53CC\u51FB\u7B2C\u4E00\u683C\u586B\u5165\u7F29\u5199 \u2192 \u62D6\u9009\u591A\u884C \u2192 ", /* @__PURE__ */ React.createElement(Kbd, null, "Alt"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "\u2193"), " \u5411\u4E0B\u586B\u5145\uFF0C\u5FEB\u901F\u6807\u8BB0\u8FDE\u7EED\u573A\u6B21\u7684\u540C\u4E00\u6F14\u5458"), /* @__PURE__ */ React.createElement("h2", null, "\u2328\uFE0F \u5355\u5143\u683C\u7F16\u8F91\u5FEB\u6377\u952E"), /* @__PURE__ */ React.createElement("table", { className: "help-table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "\u64CD\u4F5C"), /* @__PURE__ */ React.createElement("th", null, "macOS"), /* @__PURE__ */ React.createElement("th", null, "Windows"))), /* @__PURE__ */ React.createElement("tbody", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u4FDD\u5B58\u5E76\u9000\u51FA\u7F16\u8F91"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Enter"), " \u6216 ", /* @__PURE__ */ React.createElement(Kbd, null, "\u2318"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "Enter")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Enter"), " \u6216 ", /* @__PURE__ */ React.createElement(Kbd, null, "Ctrl"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "Enter"))), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u6362\u884C\uFF08\u591A\u884C\u6587\u672C\u683C\uFF09"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Shift"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "Enter")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Shift"), "+", /* @__PURE__ */ React.createElement(Kbd, null, "Enter"))), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u53D6\u6D88\u7F16\u8F91"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Esc")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(Kbd, null, "Esc"))))), /* @__PURE__ */ React.createElement("div", { className: "help-tip" }, "\u{1F4A1} \u591A\u884C\u6587\u672C\u683C\uFF08\u5982\u5907\u6CE8\u3001\u62CD\u6444\u8BF4\u660E\uFF09\u652F\u6301 ", /* @__PURE__ */ React.createElement("b", null, "Shift+Enter"), " \u6362\u884C\uFF1B\u7F16\u8F91\u5B8C\u6210\u540E\u6309 ", /* @__PURE__ */ React.createElement("b", null, "Enter"), " \u6216 ", /* @__PURE__ */ React.createElement("b", null, "\u2318/Ctrl+Enter"), " \u4FDD\u5B58\u3002"), /* @__PURE__ */ React.createElement("h2", null, "\u{1F4C5} \u5927\u8BA1\u5212 (\u6392\u671F\u8868) \u4E13\u5C5E"), /* @__PURE__ */ React.createElement("table", { className: "help-table" }, /* @__PURE__ */ React.createElement("tbody", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u6BCF\u5929\u6A2A\u6761\u4E0A\u7684 ", /* @__PURE__ */ React.createElement("span", { className: "help-pill" }, "\u21E3 \u987A\u5EF6")), /* @__PURE__ */ React.createElement("td", null, "\u4EE5\u8FD9\u4E00\u5929\u4E3A\u8D77\u70B9,\u540E\u7EED\u6240\u6709\u5929\u81EA\u52A8 +1 \u5929")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u5206\u7EC4\u4E4B\u95F4\u7684\u6A2A\u7EBF"), /* @__PURE__ */ React.createElement("td", null, '\u70B9\u51FB \u2192 \u5F39\u51FA"\u63D2\u5165 N \u5929"\u8F93\u5165\u6846')), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u52FE\u9009\u573A\u6B21 + \u62D6\u52A8"), /* @__PURE__ */ React.createElement("td", null, "\u6279\u91CF\u79FB\u52A8\u573A\u6B21\u5230\u4EFB\u610F\u4E00\u5929")), /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", null, "\u62D6\u52A8\u67D0\u573A\u56DE\u672A\u6392\u671F\u533A"), /* @__PURE__ */ React.createElement("td", null, '\u6807\u8BB0\u4E3A"\u7529\u620F",\u751F\u4EA7\u8FDB\u5EA6\u8868\u7684"\u7529\u620F\u573A\u53F7"\u5217\u4F1A\u8BB0\u5F55')))), /* @__PURE__ */ React.createElement("h2", null, "\u{1F4DC} \u9500\u573A / \u{1F5D3} \u751F\u4EA7\u8FDB\u5EA6"), /* @__PURE__ */ React.createElement("p", null, /* @__PURE__ */ React.createElement("b", null, "\u9500\u573A"), " tab \u662F\u987A\u573A\u8868\u7684\u955C\u50CF + \u72B6\u6001/\u8BA1\u5212\u65E5/\u5B9E\u62CD\u65E5 3 \u5217\u3002 \u72B6\u6001\u3001\u8BA1\u5212\u65E5\u3001\u5B9E\u62CD\u65E5\u53EF\u76F4\u63A5\u4FEE\u6539,\u5E76\u540C\u6B65\u56DE\u5927\u8BA1\u5212\u548C\u751F\u4EA7\u8FDB\u5EA6\u3002"), /* @__PURE__ */ React.createElement("p", null, /* @__PURE__ */ React.createElement("b", null, "\u751F\u4EA7\u8FDB\u5EA6"), " tab \u6BCF\u884C\u5BF9\u5E94\u4E00\u4E2A\u62CD\u6444\u65E5,\u53EF\u7F16\u8F91\u65E5\u671F\u3001\u51FA\u5DE5/\u6536\u5DE5/\u5907\u6CE8\u7B49, \u81EA\u52A8\u6D3E\u751F: \u9500\u573A\u573A\u53F7\u3001\u7529\u620F\u573A\u53F7\u3001\u589E\u5220\u573A\u53F7\u3001\u8BA1\u5212/\u5B8C\u6210\u573A\u9875\u6570\u53CA\u7D2F\u8BA1\u3002"), /* @__PURE__ */ React.createElement("h2", null, "\u{1F4E4} \u65E5\u62A5 PDF \u4E0A\u4F20 + \u81EA\u52A8\u89E3\u6790"), /* @__PURE__ */ React.createElement("p", null, "\u5728", /* @__PURE__ */ React.createElement("b", null, "\u751F\u4EA7\u8FDB\u5EA6"), 'tab,\u6BCF\u4E00\u5929\u6700\u53F3\u4FA7\u6709"\u2191 \u4E0A\u4F20"\u6309\u94AE\u3002 \u4E0A\u4F20\u5F53\u5929\u7684\u62CD\u6444\u65E5\u62A5 PDF \u540E,\u7CFB\u7EDF\u4F1A\u7528\u8C46\u5305\u591A\u6A21\u6001\u6A21\u578B\u81EA\u52A8\u63D0\u53D6:'), /* @__PURE__ */ React.createElement("ul", { className: "help-list" }, /* @__PURE__ */ React.createElement("li", null, "\u51FA\u5DE5 / \u7B2C\u4E00\u955C / \u6536\u5DE5\u65F6\u95F4\u3001\u5DE5\u65F6\u3001\u62CD\u6444\u65F6\u957F"), /* @__PURE__ */ React.createElement("li", null, "\u573A\u8BB0\u5907\u6CE8 (\u5F02\u5E38\u3001\u8D85\u65F6\u7B49)"), /* @__PURE__ */ React.createElement("li", null, "\u5DF2\u5B8C\u6210\u7684\u573A\u6B21 \u2192 ", /* @__PURE__ */ React.createElement("b", null, '\u81EA\u52A8\u5728\u5927\u8BA1\u5212\u91CC\u6807\u8BB0\u4E3A"\u5DF2\u62CD"'))), /* @__PURE__ */ React.createElement("p", null, "PDF \u4F1A\u4FDD\u5B58\u5230 ", /* @__PURE__ */ React.createElement("code", null, "workspace/uploads/day_reports/"), ",\u4EE5\u4FBF\u968F\u65F6\u7FFB\u770B\u3002"), /* @__PURE__ */ React.createElement("h2", null, "\u{1F3AD} \u89D2\u8272\u6863\u671F"), /* @__PURE__ */ React.createElement("p", null, '\u81EA\u7136\u8BED\u8A00\u63CF\u8FF0\u6863\u671F (\u4F8B: "4\u67081\u65E5\u8FDB\u7EC4,\u5468\u516D\u65E5\u4E0D\u6765,5\u670820\u53F7\u5A5A\u793C\u8BF7\u5047"), \u70B9"\u89E3\u6790\u4E3A\u6863\u671F",DeepSeek \u4F1A\u81EA\u52A8\u62C6\u6210\u7ED3\u6784\u5316\u7684\u8FDB\u7EC4/\u8BF7\u5047\u65F6\u6BB5,\u5E76\u63D0\u53D6\u6F14\u5458\u540D\u3001\u5408\u540C\u5929\u6570\u7B49\u5143\u4FE1\u606F\u3002'), /* @__PURE__ */ React.createElement("h2", null, "\u{1F4BE} \u81EA\u52A8\u4FDD\u5B58"), /* @__PURE__ */ React.createElement("p", null, "\u6240\u6709\u6539\u52A8\u6BCF 300 \u6BEB\u79D2\u81EA\u52A8\u4FDD\u5B58\u5230 ", /* @__PURE__ */ React.createElement("code", null, "workspace/*.json"), '\u3002 \u9876\u90E8"\u4FDD\u5B58\u4E2D\u2026"\u7070\u8272\u6587\u5B57\u8868\u793A\u6B63\u5728\u5199\u76D8\u3002 \u6240\u6709\u6570\u636E\u90FD\u5728\u672C\u5730\u6587\u4EF6,\u653E\u5FC3\u6539\u4E0D\u4F1A\u4E22\u3002'), /* @__PURE__ */ React.createElement("h2", null, "\u{1F4E5} \u5BFC\u51FA Excel"), /* @__PURE__ */ React.createElement("p", null, "\u9876\u90E8 ", /* @__PURE__ */ React.createElement("span", { className: "help-pill" }, "\u5BFC\u51FA"), " \u6309\u94AE\u4E00\u952E\u751F\u6210", /* @__PURE__ */ React.createElement("code", null, "workspace/exports/\u9879\u76EE\u540D_\u7EDF\u7B79_\u65F6\u95F4\u6233.xlsx"), ", \u5305\u542B 6 \u4E2A sheet: \u987A\u573A\u8868 / \u5206\u573A\u8868 / \u89D2\u8272\u620F\u4EFD\u8868 / \u5927\u8BA1\u5212 / \u9500\u573A / \u751F\u4EA7\u8FDB\u5EA6\u3002 \u6CBF\u7528\u539F Excel \u6A21\u677F\u7684\u6837\u5F0F\u3002")));
}
