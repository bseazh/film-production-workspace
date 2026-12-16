const CAST_STATUS_DISPLAY = ["\u672A\u5B9A", "\u5DF2\u63D0\u62A5\xB7\u6C9F\u901A\u4E2D", "\u5DF2\u63D0\u62A5\xB7\u6709\u610F\u5411", "\u5DF2\u5B9A\xB7\u672A\u7B7E", "\u5DF2\u5B9A\xB7\u5DF2\u7B7E", "\u5DF2\u6740\u9752"];
const normalizeCastStatus = (raw) => {
  if (!raw) return "\u672A\u5B9A";
  if (CAST_STATUS_DISPLAY.includes(raw)) return raw;
  const withDot = raw.replace(/^(已定)(已签|未签)$/, "\u5DF2\u5B9A\xB7$2");
  if (CAST_STATUS_DISPLAY.includes(withDot)) return withDot;
  return CAST_STATUS_DISPLAY.includes(raw) ? raw : "\u672A\u5B9A";
};
const CAST_STATUS_COLORS = {
  "\u672A\u5B9A": "#94a3b8",
  "\u5DF2\u63D0\u62A5\xB7\u6C9F\u901A\u4E2D": "#fbbf24",
  "\u5DF2\u63D0\u62A5\xB7\u6709\u610F\u5411": "#f97316",
  "\u5DF2\u5B9A\xB7\u672A\u7B7E": "#3b82f6",
  "\u5DF2\u5B9A\xB7\u5DF2\u7B7E": "#10b981",
  "\u5DF2\u6740\u9752": "#7c3aed"
};
const LOCATION_STATUS_COLORS = {
  "\u672A\u5B9A": "#94a3b8",
  "\u5DF2\u63D0\u62A5": "#fbbf24",
  "\u5DF2\u5B9A": "#10b981",
  "\u5DF2\u6740\u666F": "#7c3aed",
  "\u65E0\u6548": "#e2e8f0"
};
const CAST_STATUS_TEXT = {
  "\u672A\u5B9A": "#475569",
  "\u5DF2\u63D0\u62A5\xB7\u6C9F\u901A\u4E2D": "#92400e",
  "\u5DF2\u63D0\u62A5\xB7\u6709\u610F\u5411": "#9a3412",
  "\u5DF2\u5B9A\xB7\u672A\u7B7E": "#1e40af",
  "\u5DF2\u5B9A\xB7\u5DF2\u7B7E": "#065f46",
  "\u5DF2\u6740\u9752": "#4c1d95"
};
const LOCATION_STATUS_TEXT = {
  "\u672A\u5B9A": "#475569",
  "\u5DF2\u63D0\u62A5": "#92400e",
  "\u5DF2\u5B9A": "#065f46",
  "\u5DF2\u6740\u666F": "#4c1d95",
  "\u65E0\u6548": "#94a3b8"
};
const LOCATION_STATUS_ORDER = ["\u672A\u5B9A", "\u5DF2\u63D0\u62A5", "\u5DF2\u5B9A", "\u5DF2\u6740\u666F", "\u65E0\u6548"];
function ColorDot({ color }) {
  return React.createElement("span", {
    style: {
      display: "inline-block",
      width: 12,
      height: 12,
      borderRadius: "50%",
      background: color,
      flexShrink: 0
    }
  });
}
function PieChart({ data, labels, colors, textColors, rolesBySlice, onSliceClick, title, subtitle, hideCenterLabel, hideCount, sceneMode }) {
  const canvasRef = useRef(null);
  const chartRef = useRef(null);
  const [isHovered, setIsHovered] = useState(false);
  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }
    if (!window.Chart) return;
    const ctx = canvasRef.current.getContext("2d");
    const rawTotal = data.reduce((a, b) => a + b, 0);
    const minShare = 0.03;
    const chartData = rawTotal > 0 ? data.map((v) => Math.max(v, rawTotal * minShare)) : data;
    function hexToRgbPie(hex) {
      var h = hex.slice(0, 7);
      var n = parseInt(h.slice(1), 16);
      return [n >> 16 & 255, n >> 8 & 255, n & 255];
    }
    const patternPlugin = {
      id: "pieRadialGrad",
      afterDatasetsDraw: function(chart) {
        var c = chart.ctx;
        var meta = chart.getDatasetMeta(0);
        if (!meta || !meta.data) return;
        var activeEls = chart.getActiveElements();
        var hoveredIdx = activeEls.length > 0 ? activeEls[0].index : -1;
        meta.data.forEach(function(arc, i) {
          var hex = colors[i] || "#94a3b8";
          var rgb = hexToRgbPie(hex);
          var cx = arc.x, cy = arc.y;
          var inner = arc.innerRadius, outer = arc.outerRadius;
          var g = c.createRadialGradient(cx, cy, inner * 0.6, cx, cy, outer);
          g.addColorStop(0, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.15)");
          g.addColorStop(0.4, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.55)");
          g.addColorStop(1, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",1)");
          c.save();
          c.beginPath();
          c.arc(cx, cy, outer, arc.startAngle, arc.endAngle);
          c.arc(cx, cy, inner, arc.endAngle, arc.startAngle, true);
          c.closePath();
          c.clip();
          c.fillStyle = g;
          c.fillRect(cx - outer, cy - outer, outer * 2, outer * 2);
          if (hoveredIdx !== -1 && i !== hoveredIdx) {
            c.fillStyle = "rgba(255,255,255,0.52)";
            c.fillRect(cx - outer, cy - outer, outer * 2, outer * 2);
          }
          c.restore();
        });
      }
    };
    chartRef.current = new window.Chart(ctx, {
      type: "doughnut",
      data: {
        labels,
        datasets: [{
          data: chartData,
          backgroundColor: colors.map(function() {
            return "rgba(0,0,0,0)";
          }),
          borderColor: "#ffffff",
          borderWidth: 3,
          hoverOffset: 12,
          hoverBorderWidth: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "52%",
        onHover: (evt, elements) => {
          setIsHovered(elements.length > 0);
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            position: "nearest",
            backgroundColor: "rgba(17,24,39,0.92)",
            titleFont: { size: 13, weight: "bold" },
            bodyFont: { size: 12 },
            padding: 10,
            callbacks: {
              title: (items) => items[0].label,
              label: (item) => {
                const idx = item.dataIndex;
                const count = data[idx];
                const total2 = rawTotal;
                const pct = total2 ? Math.round(count / total2 * 100) : 0;
                const roles = rolesBySlice ? rolesBySlice[idx] : null;
                const displayCount = sceneMode && roles ? roles.length : count;
                const unit = sceneMode ? "\u4E2A\u4E3B\u573A\u666F" : "\u4E2A";
                const lines = [`  ${displayCount} ${unit}\uFF08${pct}%\uFF09`];
                if (roles && roles.length) {
                  roles.slice(0, 8).forEach((r) => lines.push(`  \xB7 ${r}`));
                  if (roles.length > 8) lines.push(`  \u2026 \u5171 ${roles.length} \u4E2A`);
                }
                return lines;
              }
            }
          }
        },
        onClick: (evt, elements) => {
          if (!elements.length || !onSliceClick) return;
          onSliceClick(elements[0].index);
        }
      },
      plugins: [patternPlugin]
    });
    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [data, labels, colors, rolesBySlice, onSliceClick]);
  const total = data.reduce((a, b) => a + b, 0);
  return /* @__PURE__ */ React.createElement("div", { className: "db-chart-card" }, /* @__PURE__ */ React.createElement("div", { className: "db-chart-header" }, /* @__PURE__ */ React.createElement("div", { className: "db-chart-title" }, title), subtitle && /* @__PURE__ */ React.createElement("div", { className: "db-chart-subtitle" }, subtitle)), /* @__PURE__ */ React.createElement("div", { className: "db-chart-body" }, /* @__PURE__ */ React.createElement("div", { className: "db-chart-canvas-wrap" }, /* @__PURE__ */ React.createElement("canvas", { ref: canvasRef }), !hideCenterLabel && !isHovered && /* @__PURE__ */ React.createElement("div", { className: "db-chart-center-label" }, /* @__PURE__ */ React.createElement("span", { className: "db-center-num" }, total), /* @__PURE__ */ React.createElement("span", { className: "db-center-unit" }, "\u4E2A"))), /* @__PURE__ */ React.createElement("div", { className: "db-legend" }, labels.map((lbl, i) => {
    const pct = total ? Math.round(data[i] / total * 100) : 0;
    const tc = textColors ? textColors[lbl] : "#374151";
    return /* @__PURE__ */ React.createElement("div", { key: lbl, className: "db-legend-row" }, /* @__PURE__ */ React.createElement(ColorDot, { color: colors[i] }), /* @__PURE__ */ React.createElement("span", { className: "db-legend-label" }, lbl), !hideCount && /* @__PURE__ */ React.createElement("span", { className: "db-legend-count", style: { color: tc } }, data[i]), /* @__PURE__ */ React.createElement("span", { className: "db-legend-pct" }, pct, "%"));
  }))), /* @__PURE__ */ React.createElement("div", { className: "db-chart-hint" }, "\u70B9\u51FB\u6247\u533A\u53EF\u8DF3\u8F6C"));
}
function PreProductionTab({ roleSchedule, master, profile, locationStatus, setTab, shootStartDate, onOpenDateModal }) {
  const dateInfo = useMemo(() => {
    if (!shootStartDate) return null;
    const today = /* @__PURE__ */ new Date();
    today.setHours(0, 0, 0, 0);
    const [ty, tm, td] = shootStartDate.split("-").map(Number);
    const target = new Date(ty, tm - 1, td);
    const diff = Math.round((target - today) / 864e5);
    return {
      label: `${target.getFullYear()}\u5E74${target.getMonth() + 1}\u6708${target.getDate()}\u65E5`,
      weekday: ["\u5468\u65E5", "\u5468\u4E00", "\u5468\u4E8C", "\u5468\u4E09", "\u5468\u56DB", "\u5468\u4E94", "\u5468\u516D"][target.getDay()],
      daysLeft: diff,
      isPast: diff < 0,
      isToday: diff === 0
    };
  }, [shootStartDate]);
  const castData = useMemo(() => {
    const statusByLabel = {};
    (roleSchedule?.roles || []).forEach((r) => {
      const lbl = (r.label || "").trim();
      if (lbl) statusByLabel[lbl] = normalizeCastStatus(r.castStatus);
    });
    const roleCols = (profile?.columns || []).filter((c) => c.type === "role");
    const counts = {};
    const rolesByStatus = {};
    CAST_STATUS_DISPLAY.forEach((s) => {
      counts[s] = 0;
      rolesByStatus[s] = [];
    });
    roleCols.forEach((col) => {
      const lbl = (col.label || col.id || "").trim();
      const status = statusByLabel[lbl] || "\u672A\u5B9A";
      counts[status]++;
      rolesByStatus[status].push(lbl);
    });
    const labels = CAST_STATUS_DISPLAY.filter((s) => counts[s] > 0);
    const data = labels.map((s) => counts[s]);
    const colors = labels.map((s) => CAST_STATUS_COLORS[s]);
    const rolesBySlice = labels.map((s) => rolesByStatus[s]);
    return { labels, data, colors, rolesBySlice, total: roleCols.length };
  }, [roleSchedule, profile]);
  const locationData = useMemo(() => {
    const rows = (master?.rows || []).filter((r) => {
      const status = (r.fields?.status || "").trim();
      return status !== "\u5E9F" && status !== "\u5E9F\u5F03";
    });
    const counts = {};
    const scenesByStatus = {};
    LOCATION_STATUS_ORDER.forEach((s) => {
      counts[s] = 0;
      scenesByStatus[s] = /* @__PURE__ */ new Set();
    });
    rows.forEach((r) => {
      const scene = r.fields?.scene || "";
      const subscene = r.fields?.subscene || "";
      const loc = (r.fields?.location || "").trim();
      const key = loc ? `location::${loc}` : `${scene}::${subscene}`;
      const rawStatus = locationStatus && locationStatus[key] || "\u672A\u5B9A";
      const status = rawStatus === "\u4E0D\u9002\u7528" ? "\u65E0\u6548" : rawStatus;
      if (counts[status] !== void 0) counts[status]++;
      else counts["\u672A\u5B9A"]++;
      const mainScene = scene.trim();
      if (mainScene) {
        const bucket = counts[status] !== void 0 ? status : "\u672A\u5B9A";
        (scenesByStatus[bucket] || (scenesByStatus[bucket] = /* @__PURE__ */ new Set())).add(mainScene);
      }
    });
    const naCount = counts["\u65E0\u6548"] || 0;
    const total = rows.length;
    const effective = total - naCount;
    const chartStatuses = ["\u672A\u5B9A", "\u5DF2\u63D0\u62A5", "\u5DF2\u5B9A", "\u5DF2\u6740\u666F"];
    const labels = chartStatuses.filter((s) => counts[s] > 0);
    const data = labels.map((s) => counts[s]);
    const colors = labels.map((s) => LOCATION_STATUS_COLORS[s]);
    const scenesBySlice = labels.map((s) => Array.from(scenesByStatus[s] || []));
    const allScenes = /* @__PURE__ */ new Set();
    LOCATION_STATUS_ORDER.forEach((s) => (scenesByStatus[s] || /* @__PURE__ */ new Set()).forEach((v) => allScenes.add(v)));
    const naScenes = scenesByStatus["\u65E0\u6548"] ? scenesByStatus["\u65E0\u6548"].size : 0;
    return { labels, data, colors, scenesBySlice, total, effective, naCount, totalScenes: allScenes.size, naScenes };
  }, [master, locationStatus]);
  const handleCastSliceClick = useCallback((idx) => {
    try {
      localStorage.setItem("fpw:rolesView:mode", "castSchedule");
    } catch {
    }
    setTab("roles");
  }, [setTab]);
  const handleLocationSliceClick = useCallback(() => {
    setTab("byScene");
  }, [setTab]);
  return /* @__PURE__ */ React.createElement("div", { className: "pp-quad-grid" }, /* @__PURE__ */ React.createElement(
    "div",
    {
      className: "pp-quad-card pp-quad-date",
      onClick: onOpenDateModal,
      title: shootStartDate ? "\u70B9\u51FB\u4FEE\u6539\u5F00\u673A\u65E5\u671F" : "\u70B9\u51FB\u8BBE\u7F6E\u5F00\u673A\u65E5\u671F"
    },
    /* @__PURE__ */ React.createElement("div", { className: "pp-quad-bg pp-quad-bg-date" }),
    /* @__PURE__ */ React.createElement("div", { className: "pp-quad-inner" }, /* @__PURE__ */ React.createElement("div", { className: "pp-quad-label" }, /* @__PURE__ */ React.createElement("span", { className: "pp-quad-icon" }, "\u{1F4C5}"), "\u5F00\u673A\u65E5\u671F"), dateInfo ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "pp-quad-date-main" }, dateInfo.label), /* @__PURE__ */ React.createElement("div", { className: "pp-quad-date-sub" }, dateInfo.weekday)) : /* @__PURE__ */ React.createElement("div", { className: "pp-quad-date-empty" }, "\u70B9\u51FB\u8BBE\u7F6E \u2192"))
  ), /* @__PURE__ */ React.createElement(
    "div",
    {
      className: `pp-quad-card pp-quad-count ${dateInfo?.isPast ? "pp-quad-past" : dateInfo?.isToday ? "pp-quad-today" : "pp-quad-future"}`,
      onClick: onOpenDateModal,
      title: shootStartDate ? "\u70B9\u51FB\u4FEE\u6539\u5F00\u673A\u65E5\u671F" : "\u70B9\u51FB\u8BBE\u7F6E\u5F00\u673A\u65E5\u671F"
    },
    /* @__PURE__ */ React.createElement("div", { className: "pp-quad-bg pp-quad-bg-count" }),
    /* @__PURE__ */ React.createElement("div", { className: "pp-quad-inner" }, /* @__PURE__ */ React.createElement("div", { className: "pp-quad-label" }, /* @__PURE__ */ React.createElement("span", { className: "pp-quad-icon" }, "\u23F3"), dateInfo?.isPast ? "\u5DF2\u5F00\u673A" : dateInfo?.isToday ? "\u4ECA\u65E5\u5F00\u673A" : "\u8DDD\u5F00\u673A"), dateInfo ? dateInfo.isToday ? /* @__PURE__ */ React.createElement("div", { className: "pp-quad-count-today" }, "\u{1F3AC}") : /* @__PURE__ */ React.createElement("div", { className: "pp-quad-count-main" }, /* @__PURE__ */ React.createElement("span", { className: "pp-quad-count-num" }, Math.abs(dateInfo.daysLeft)), /* @__PURE__ */ React.createElement("span", { className: "pp-quad-count-unit" }, "\u5929")) : /* @__PURE__ */ React.createElement("div", { className: "pp-quad-date-empty" }, "\u2014"), dateInfo && !dateInfo.isToday && /* @__PURE__ */ React.createElement("div", { className: "pp-quad-count-sub" }, dateInfo.isPast ? "\u524D\u5DF2\u5F00\u673A" : "\u540E\u5F00\u673A"))
  ), /* @__PURE__ */ React.createElement("div", { className: "pp-quad-card pp-quad-chart pp-quad-cast" }, /* @__PURE__ */ React.createElement("div", { className: "pp-quad-bg pp-quad-bg-cast" }), /* @__PURE__ */ React.createElement("div", { className: "pp-quad-inner pp-quad-chart-inner" }, castData.data.length > 0 ? /* @__PURE__ */ React.createElement(
    PieChart,
    {
      title: "\u89D2\u8272\u7B7E\u7EA6\u72B6\u6001",
      subtitle: `\u5171 ${castData.total} \u4E2A\u89D2\u8272`,
      data: castData.data,
      labels: castData.labels,
      colors: castData.colors,
      textColors: CAST_STATUS_TEXT,
      rolesBySlice: castData.rolesBySlice,
      onSliceClick: handleCastSliceClick
    }
  ) : /* @__PURE__ */ React.createElement("div", { className: "db-chart-empty pp-quad-empty" }, /* @__PURE__ */ React.createElement("div", { className: "db-chart-title" }, "\u89D2\u8272\u7B7E\u7EA6\u72B6\u6001"), /* @__PURE__ */ React.createElement("div", { className: "db-empty-msg" }, "\u6682\u65E0\u89D2\u8272\u6570\u636E")))), /* @__PURE__ */ React.createElement("div", { className: "pp-quad-card pp-quad-chart pp-quad-loc" }, /* @__PURE__ */ React.createElement("div", { className: "pp-quad-bg pp-quad-bg-loc" }), /* @__PURE__ */ React.createElement("div", { className: "pp-quad-inner pp-quad-chart-inner" }, locationData.data.length > 0 ? /* @__PURE__ */ React.createElement(
    PieChart,
    {
      title: "\u573A\u666F\u843D\u5B9E\u72B6\u6001",
      subtitle: locationData.naScenes > 0 ? `\u5171 ${locationData.totalScenes} \u4E2A\u4E3B\u573A\u666F\uFF08\u542B ${locationData.naScenes} \u4E2A\u65E0\u6548\uFF09` : `\u5171 ${locationData.totalScenes} \u4E2A\u4E3B\u573A\u666F`,
      data: locationData.data,
      labels: locationData.labels,
      colors: locationData.colors,
      textColors: LOCATION_STATUS_TEXT,
      rolesBySlice: locationData.scenesBySlice,
      onSliceClick: handleLocationSliceClick,
      hideCenterLabel: true,
      hideCount: true,
      sceneMode: true
    }
  ) : /* @__PURE__ */ React.createElement("div", { className: "db-chart-empty pp-quad-empty" }, /* @__PURE__ */ React.createElement("div", { className: "db-chart-title" }, "\u573A\u666F\u843D\u5B9E\u72B6\u6001"), /* @__PURE__ */ React.createElement("div", { className: "db-empty-msg" }, "\u6682\u65E0\u573A\u666F\u6570\u636E")))));
}
function ShootDateModal({ current, onSave, onClose }) {
  const [val, setVal] = useState(current || "");
  const handleKey = (e) => {
    if (e.key === "Escape") onClose();
  };
  return /* @__PURE__ */ React.createElement("div", { className: "sdm-overlay sdm-overlay-center", onClick: onClose, onKeyDown: handleKey }, /* @__PURE__ */ React.createElement("div", { className: "sdm-box", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "sdm-title" }, "\u8BBE\u7F6E\u5F00\u673A\u65E5\u671F"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      className: "sdm-input",
      value: val,
      onChange: (e) => setVal(e.target.value),
      autoFocus: true
    }
  ), /* @__PURE__ */ React.createElement("div", { className: "sdm-actions" }, /* @__PURE__ */ React.createElement("button", { className: "sdm-btn sdm-cancel", onClick: onClose }, "\u53D6\u6D88"), current && /* @__PURE__ */ React.createElement("button", { className: "sdm-btn sdm-clear", onClick: () => {
    onSave("");
    onClose();
  } }, "\u6E05\u9664"), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "sdm-btn sdm-save",
      disabled: !val,
      onClick: () => {
        if (val) {
          onSave(val);
          onClose();
        }
      }
    },
    "\u786E\u5B9A"
  ))));
}
function ShootDatePanel({ shootStartDate, onOpenModal }) {
  const today = /* @__PURE__ */ new Date();
  today.setHours(0, 0, 0, 0);
  let daysLeft = null;
  let dateLabel = null;
  let isPast = false;
  if (shootStartDate) {
    const [ty, tm, td] = shootStartDate.split("-").map(Number);
    const target = new Date(ty, tm - 1, td);
    const diff = Math.round((target - today) / 864e5);
    daysLeft = diff;
    isPast = diff < 0;
    const d = target;
    dateLabel = `${d.getFullYear()}\u5E74${d.getMonth() + 1}\u6708${d.getDate()}\u65E5`;
  }
  return /* @__PURE__ */ React.createElement("div", { className: "sdp-wrap" }, shootStartDate ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: `sdp-card sdp-date`, onClick: onOpenModal, title: "\u70B9\u51FB\u4FEE\u6539\u5F00\u673A\u65E5\u671F" }, /* @__PURE__ */ React.createElement("div", { className: "sdp-card-label" }, "\u5F00\u673A\u65E5\u671F"), /* @__PURE__ */ React.createElement("div", { className: "sdp-card-value" }, dateLabel)), /* @__PURE__ */ React.createElement("div", { className: `sdp-card sdp-countdown ${isPast ? "sdp-past" : daysLeft === 0 ? "sdp-today" : "sdp-future"}`, onClick: onOpenModal, title: "\u70B9\u51FB\u4FEE\u6539\u5F00\u673A\u65E5\u671F" }, /* @__PURE__ */ React.createElement("div", { className: "sdp-card-label" }, isPast ? "\u5DF2\u5F00\u673A" : daysLeft === 0 ? "\u4ECA\u65E5\u5F00\u673A" : "\u8DDD\u5F00\u673A"), /* @__PURE__ */ React.createElement("div", { className: "sdp-card-value" }, daysLeft === 0 ? "\u{1F3AC}" : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", { className: "sdp-num" }, Math.abs(daysLeft)), /* @__PURE__ */ React.createElement("span", { className: "sdp-unit" }, "\u5929"))))) : /* @__PURE__ */ React.createElement("button", { className: "sdp-set-btn", onClick: onOpenModal }, /* @__PURE__ */ React.createElement("span", { className: "sdp-set-icon" }, "\u{1F4C5}"), "\u8BBE\u7F6E\u5F00\u673A\u65E5\u671F"), /* @__PURE__ */ React.createElement("button", { className: "sdp-gear", onClick: onOpenModal, title: "\u8BBE\u7F6E\u5F00\u673A\u65E5\u671F" }, "\u2699"));
}
function ShootingConfigModal({ cfg, schedule, autoPpm, onSave, onClose }) {
  const [dateVal, setDateVal] = useState(cfg.shootingStartDate || "");
  const [cycleVal, setCycleVal] = useState(cfg.shootCycleDays != null ? String(cfg.shootCycleDays) : "");
  const [minutesVal, setMinutesVal] = useState(cfg.shootTotalMinutes != null ? String(cfg.shootTotalMinutes) : "");
  const [wrapVal, setWrapVal] = useState(cfg.shootWrapDate || "");
  const [wrapManual, setWrapManual] = useState(false);
  const [lossVal, setLossVal] = useState("1");
  const [hasHoliday, setHasHoliday] = useState((cfg.totalHolidayDays ?? 0) > 0);
  const [holidayVal, setHolidayVal] = useState(cfg.totalHolidayDays != null ? String(cfg.totalHolidayDays) : "0");
  const [elapsedHolidayVal, setElapsedHolidayVal] = useState(cfg.elapsedHolidayDays != null ? String(cfg.elapsedHolidayDays) : "0");
  const calcAutoWrap = (start, cycle) => {
    if (!start || !cycle || isNaN(parseInt(cycle)) || parseInt(cycle) <= 0) return "";
    const [y, m, day] = start.split("-").map(Number);
    const d = new Date(y, m - 1, day);
    d.setDate(d.getDate() + parseInt(cycle) - 1);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  };
  const handleDateChange = (v) => {
    setDateVal(v);
    if (!wrapManual) setWrapVal(calcAutoWrap(v, cycleVal));
  };
  const handleCycleChange = (v) => {
    setCycleVal(v);
    if (!wrapManual) setWrapVal(calcAutoWrap(dateVal, v));
  };
  const handleWrapChange = (v) => {
    setWrapVal(v);
    setWrapManual(true);
  };
  const handleResetWrap = () => {
    setWrapManual(false);
    setWrapVal(calcAutoWrap(dateVal, cycleVal));
  };
  const handleKey = (e) => {
    if (e.key === "Escape") onClose();
  };
  const handleSave = () => {
    const cycle = cycleVal === "" ? null : parseInt(cycleVal, 10);
    const minutes = minutesVal === "" ? null : parseInt(minutesVal, 10);
    const loss = lossVal === "" ? null : parseFloat(lossVal);
    const holiday = !hasHoliday ? 0 : holidayVal === "" ? 0 : parseInt(holidayVal, 10);
    const elapsed = !hasHoliday ? 0 : elapsedHolidayVal === "" ? 0 : parseInt(elapsedHolidayVal, 10);
    onSave({
      shootingStartDate: dateVal || null,
      shootCycleDays: isNaN(cycle) ? null : cycle,
      shootTotalMinutes: isNaN(minutes) ? null : minutes,
      shootWrapDate: wrapVal || null,
      editLossFactor: 1,
      totalHolidayDays: isNaN(holiday) ? 0 : Math.max(0, holiday),
      elapsedHolidayDays: isNaN(elapsed) ? 0 : Math.max(0, elapsed)
    });
    onClose();
  };
  return /* @__PURE__ */ React.createElement("div", { className: "sdm-overlay sdm-overlay-center", onClick: onClose, onKeyDown: handleKey }, /* @__PURE__ */ React.createElement("div", { className: "sdm-box scm-box", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "sdm-title" }, "\u62CD\u6444\u671F\u914D\u7F6E"), /* @__PURE__ */ React.createElement("div", { className: "scm-row3" }, /* @__PURE__ */ React.createElement("div", { className: "scm-field" }, /* @__PURE__ */ React.createElement("label", { className: "scm-label" }, "\u5F00\u673A\u65E5\u671F"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      className: "sdm-input",
      value: dateVal,
      onChange: (e) => handleDateChange(e.target.value),
      autoFocus: true
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "scm-field" }, /* @__PURE__ */ React.createElement("label", { className: "scm-label" }, "\u62CD\u6444\u5468\u671F\uFF08\u5929\uFF09"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "number",
      className: "sdm-input scm-number",
      value: cycleVal,
      min: "1",
      max: "999",
      placeholder: "\u4E0D\u542B\u5047\u671F",
      onChange: (e) => handleCycleChange(e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "scm-field" }, /* @__PURE__ */ React.createElement("label", { className: "scm-label" }, "\u6740\u9752\u65E5\u671F"), /* @__PURE__ */ React.createElement("div", { className: "scm-wrap-row" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      className: "sdm-input scm-wrap-input",
      value: wrapVal,
      onChange: (e) => handleWrapChange(e.target.value)
    }
  ), wrapManual && /* @__PURE__ */ React.createElement("button", { className: "scm-reset-btn", onClick: handleResetWrap, title: "\u91CD\u7F6E\u4E3A\u5F00\u673A\u65E5\u671F\uFF0B\u62CD\u6444\u5468\u671F" }, "\u21BA")), !wrapManual && dateVal && cycleVal && wrapVal && /* @__PURE__ */ React.createElement("span", { className: "scm-hint" }, "\u5DF2\u6839\u636E\u5F00\u673A\u65E5\u671F\uFF0B\u62CD\u6444\u5468\u671F\u81EA\u52A8\u63A8\u7B97"))), /* @__PURE__ */ React.createElement("div", { className: "scm-field scm-holiday-toggle-row" }, /* @__PURE__ */ React.createElement("span", { className: "scm-label" }, "\u5047\u671F"), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: `scm-toggle-btn${hasHoliday ? " scm-toggle-on" : ""}`,
      onClick: () => setHasHoliday(!hasHoliday)
    },
    hasHoliday ? "\u6709\u5047\u671F \u25B2" : "\u65E0\u5047\u671F \u25BC\uFF08\u70B9\u51FB\u5C55\u5F00\uFF09"
  )), hasHoliday && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "scm-field" }, /* @__PURE__ */ React.createElement("label", { className: "scm-label" }, "\u603B\u5047\u671F\u5929\u6570"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "number",
      className: "sdm-input scm-number",
      value: holidayVal,
      min: "0",
      max: "999",
      placeholder: "\u6574\u4E2A\u62CD\u6444\u671F\u7684\u5047\u671F\u603B\u5929\u6570",
      onChange: (e) => setHolidayVal(e.target.value)
    }
  ), /* @__PURE__ */ React.createElement("span", { className: "scm-hint" }, "\u6574\u4E2A\u62CD\u6444\u671F\u5185\u6240\u6709\u5047\u671F\u5929\u6570\u4E4B\u548C\uFF08\u4E0D\u542B\u62CD\u6444\u65E5\uFF09")), /* @__PURE__ */ React.createElement("div", { className: "scm-field" }, /* @__PURE__ */ React.createElement("label", { className: "scm-label" }, "\u5DF2\u8FC7\u5047\u671F\u5929\u6570"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "number",
      className: "sdm-input scm-number",
      value: elapsedHolidayVal,
      min: "0",
      max: "999",
      placeholder: "\u622A\u81F3\u4ECA\u65E5\u5DF2\u8FC7\u7684\u5047\u671F\u5929\u6570",
      onChange: (e) => setElapsedHolidayVal(e.target.value)
    }
  ), /* @__PURE__ */ React.createElement("span", { className: "scm-hint" }, "\u622A\u81F3\u4ECA\u65E5\uFF0C\u5DF2\u7ECF\u8FC7\u53BB\u7684\u5047\u671F\u5929\u6570\uFF08\u7528\u4E8E\u63A8\u7B97\u5269\u4F59\u5047\u671F\uFF09"))), /* @__PURE__ */ React.createElement("div", { className: "scm-field" }, /* @__PURE__ */ React.createElement("label", { className: "scm-label" }, "\u62CD\u6444\u603B\u5206\u949F\u6570"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "number",
      className: "sdm-input scm-number",
      value: minutesVal,
      min: "1",
      placeholder: "\u4F8B\u5982 4500",
      onChange: (e) => setMinutesVal(e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "scm-section-label" }, "\u526A\u8F91\u53C2\u6570"), autoPpm != null && /* @__PURE__ */ React.createElement("div", { className: "scm-derived-section" }, /* @__PURE__ */ React.createElement("div", { className: "scm-derived-row" }, /* @__PURE__ */ React.createElement("span", { className: "scm-derived-label" }, "\u6BCF\u5206\u949F\u7D20\u6750\u6298\u5408\u9875\u6570"), /* @__PURE__ */ React.createElement("span", { className: "scm-derived-val" }, autoPpm.value.toFixed(3), " \u9875/\u5206\u949F")), /* @__PURE__ */ React.createElement("div", { className: "scm-derived-row" }, /* @__PURE__ */ React.createElement("span", { className: "scm-derived-label scm-derived-label-sm" }, "= ", autoPpm.srcMinutes, " \u5206\u949F \xF7 ", autoPpm.srcPages?.toFixed(1), " \u9875"), /* @__PURE__ */ React.createElement("span", null))), /* @__PURE__ */ React.createElement("div", { className: "sdm-actions" }, /* @__PURE__ */ React.createElement("button", { className: "sdm-btn sdm-cancel", onClick: onClose }, "\u53D6\u6D88"), /* @__PURE__ */ React.createElement("button", { className: "sdm-btn sdm-save", onClick: handleSave }, "\u786E\u5B9A"))));
}
function BarChart({ groups, dimGroups, datasets, title, subtitle, yLabel, yLabels, yMax, dimTabs, wrapPassed, dualScale }) {
  const canvasRef = useRef(null);
  const chartRef = useRef(null);
  const [hoverInfo, setHoverInfo] = useState(null);
  const [pinnedInfo, setPinnedInfo] = useState(null);
  const [activeDim, setActiveDim] = useState(dimTabs ? dimTabs[0].key : null);
  const effectiveYLabel = dimTabs && yLabels && activeDim && yLabels[activeDim] ? yLabels[activeDim] : yLabel;
  const activeInfo = pinnedInfo || hoverInfo;
  const activeGroups = dimGroups && activeDim && dimGroups[activeDim] ? dimGroups[activeDim] : groups;
  const activeDatasets = useMemo(() => {
    if (!dimTabs) return datasets;
    return datasets.map((ds) => {
      const slice = ds.dimData && ds.dimData[activeDim] || {};
      return {
        label: ds.label,
        color: ds.color,
        yAxisID: ds.yAxisID,
        data: slice.data || [],
        tooltips: slice.tooltips || [],
        sources: slice.sources || []
      };
    });
  }, [datasets, dimTabs, activeDim]);
  useEffect(() => {
    if (!canvasRef.current || !window.Chart) return;
    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }
    const ctx = canvasRef.current.getContext("2d");
    const canvasH = canvasRef.current.offsetHeight || 240;
    var fadePlugin = {
      id: "fadeOverlay",
      afterDatasetsDraw: function(chart) {
        var c = chart.ctx;
        var activeEls = chart.getActiveElements();
        var hoveredIdx = activeEls.length > 0 ? activeEls[0].index : -1;
        chart.data.datasets.forEach(function(ds, dsIdx) {
          var meta = chart.getDatasetMeta(dsIdx);
          if (!meta || meta.hidden) return;
          meta.data.forEach(function(bar, barIdx) {
            var val = ds.data[barIdx];
            if (val == null) return;
            var hex = Array.isArray(ds._rawColors) ? ds._rawColors[barIdx] : ds._rawColors;
            if (!hex) return;
            var base = hex.length >= 7 ? hex.slice(0, 7) : hex;
            var props = bar.getProps(["x", "y", "width", "height", "base"], true);
            var bx = props.x, by = props.y, bw = props.width;
            var bh = props.base - props.y;
            var left = bx - bw / 2;
            var r = Math.min(7, bw / 2, bh / 2);
            c.save();
            c.beginPath();
            c.moveTo(left + r, by);
            c.lineTo(left + bw - r, by);
            c.quadraticCurveTo(left + bw, by, left + bw, by + r);
            c.lineTo(left + bw, by + bh);
            c.lineTo(left, by + bh);
            c.lineTo(left, by + r);
            c.quadraticCurveTo(left, by, left + r, by);
            c.closePath();
            c.clip();
            var g = c.createLinearGradient(0, by, 0, by + bh);
            g.addColorStop(0, base + "ff");
            g.addColorStop(0.55, base + "cc");
            g.addColorStop(1, base + "44");
            c.fillStyle = g;
            c.fillRect(left, by, bw, bh);
            if (hoveredIdx !== -1 && barIdx !== hoveredIdx) {
              c.fillStyle = "rgba(255,255,255,0.52)";
              c.fillRect(left, by, bw, bh);
            }
            c.restore();
            var numLabel = typeof val === "number" && !Number.isInteger(val) ? val.toFixed(val < 10 ? 2 : 1) : String(val);
            c.save();
            c.font = "700 11px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
            c.fillStyle = "#1e293b";
            c.textAlign = "center";
            c.textBaseline = "bottom";
            c.fillText(numLabel, bx, by - 4);
            c.restore();
          });
        });
      }
    };
    chartRef.current = new window.Chart(ctx, {
      type: "bar",
      plugins: [fadePlugin],
      data: {
        labels: activeGroups,
        datasets: activeDatasets.map(function(ds, dsIdx) {
          var colors = Array.isArray(ds.color) ? ds.color : activeGroups.map(function() {
            return ds.color;
          });
          return {
            label: ds.label,
            data: ds.data,
            yAxisID: ds.yAxisID || "y",
            _rawColors: Array.isArray(ds.color) ? ds.color : ds.color,
            backgroundColor: colors.map(function() {
              return "rgba(0,0,0,0)";
            }),
            borderColor: colors.map(function(c) {
              return c + "99";
            }),
            borderWidth: 1.5,
            borderRadius: { topLeft: 7, topRight: 7, bottomLeft: 0, bottomRight: 0 },
            borderSkipped: false,
            barPercentage: 0.95,
            categoryPercentage: dualScale ? 0.95 : 0.55
          };
        })
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        skipNull: true,
        interaction: { mode: "index", intersect: false },
        onHover: function(evt, elements) {
          if (pinnedInfo) return;
          if (!elements || elements.length === 0) {
            setHoverInfo(null);
            return;
          }
          var barIdx = elements[0].index;
          var rows = activeDatasets.filter(function(ds) {
            return ds.data[barIdx] != null;
          }).map(function(ds) {
            return {
              label: ds.label,
              value: ds.data[barIdx],
              formula: ds.tooltips && ds.tooltips[barIdx],
              source: ds.sources && ds.sources[barIdx],
              color: Array.isArray(ds.color) ? ds.color[barIdx] : ds.color
            };
          });
          setHoverInfo({ groupLabel: activeGroups[barIdx], rows });
        },
        plugins: {
          legend: { display: false },
          // we render HTML legend below
          tooltip: { enabled: false }
        },
        layout: { padding: { top: 8, left: 4, right: dualScale ? 4 : 4 } },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { size: 11, weight: "500" }, color: "#64748b", maxRotation: 0 },
            border: { display: false }
          },
          y: {
            beginAtZero: true,
            max: yMax,
            grid: { color: "rgba(0,0,0,0.04)", drawTicks: false },
            ticks: { font: { size: 10 }, color: "#94a3b8", padding: 6 },
            border: { display: false },
            title: { display: false }
          },
          ...dualScale ? {
            y1: {
              position: "right",
              beginAtZero: true,
              grid: { display: false, drawTicks: false },
              ticks: { font: { size: 10 }, color: "#94a3b8", padding: 6 },
              border: { display: false },
              title: { display: false }
            }
          } : {}
        }
      }
    });
    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [activeGroups, activeDatasets, effectiveYLabel, yMax, dualScale]);
  return /* @__PURE__ */ React.createElement("div", { className: "db-bar-card", onMouseLeave: () => {
    if (!pinnedInfo) setHoverInfo(null);
  } }, /* @__PURE__ */ React.createElement("div", { className: "db-chart-header bc-header-row" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "db-chart-title" }, title), subtitle && /* @__PURE__ */ React.createElement("div", { className: "db-chart-subtitle" }, subtitle)), dimTabs && /* @__PURE__ */ React.createElement("div", { className: "bc-dim-tabs" }, dimTabs.map((t) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: t.key,
      className: "bc-dim-tab" + (activeDim === t.key ? " bc-dim-tab-active" : ""),
      onClick: () => {
        setActiveDim(t.key);
        setHoverInfo(null);
        setPinnedInfo(null);
      }
    },
    t.label
  )))), wrapPassed && /* @__PURE__ */ React.createElement("div", { className: "bc-wrap-passed-hint" }, /* @__PURE__ */ React.createElement("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", style: { flexShrink: 0 } }, /* @__PURE__ */ React.createElement("circle", { cx: "12", cy: "12", r: "10" }), /* @__PURE__ */ React.createElement("line", { x1: "12", y1: "8", x2: "12", y2: "12" }), /* @__PURE__ */ React.createElement("line", { x1: "12", y1: "16", x2: "12.01", y2: "16" })), "\u5DF2\u8FC7\u6740\u9752\u65E5\u671F\uFF0C\u5269\u4F59\u5929\u6570\u4E3A 0\uFF0C\u300C\u672A\u6765\u9700\u65E5\u5747\u300D\u65E0\u6CD5\u8BA1\u7B97"), (effectiveYLabel || dualScale) && /* @__PURE__ */ React.createElement("div", { className: "bc-yaxis-label-row" }, dualScale ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", { className: "bc-yaxis-label bc-yaxis-left" }, yLabels && yLabels.left ? yLabels.left : "\u573A"), /* @__PURE__ */ React.createElement("span", { className: "bc-yaxis-label bc-yaxis-right" }, yLabels && yLabels.right ? yLabels.right : "\u9875")) : /* @__PURE__ */ React.createElement("span", { className: "bc-yaxis-label bc-yaxis-left" }, effectiveYLabel)), /* @__PURE__ */ React.createElement("div", { className: "db-bar-canvas-wrap", onClick: () => {
    if (hoverInfo) {
      setPinnedInfo((prev) => prev ? null : hoverInfo);
      setHoverInfo(null);
    } else if (pinnedInfo) {
      setPinnedInfo(null);
    }
  } }, /* @__PURE__ */ React.createElement("canvas", { ref: canvasRef, style: { cursor: "pointer" } })), /* @__PURE__ */ React.createElement("div", { className: "bc-legend" }, function() {
    var items = [];
    activeDatasets.forEach(function(ds) {
      var isPerBar = Array.isArray(ds.color);
      if (isPerBar) {
        ds.color.forEach(function(c, barIdx) {
          var barLabel = groups[barIdx] || ds.label;
          var label = dualScale ? `${barLabel}\uFF08${ds.label}\uFF09` : barLabel;
          items.push({ color: c, label });
        });
      } else {
        items.push({ color: ds.color, label: ds.label });
      }
    });
    return items.map(function(item, i) {
      return /* @__PURE__ */ React.createElement("div", { key: i, className: "bc-legend-item" }, /* @__PURE__ */ React.createElement("span", { className: "bc-legend-swatch", style: { background: item.color } }), /* @__PURE__ */ React.createElement("span", { className: "bc-legend-label" }, item.label));
    });
  }()), /* @__PURE__ */ React.createElement("div", { className: "bc-info-panel" + (activeInfo ? " bc-info-visible" : "") + (pinnedInfo ? " bc-info-pinned" : "") }, activeInfo ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "bc-info-group-row" }, /* @__PURE__ */ React.createElement("span", { className: "bc-info-group" }, activeInfo.groupLabel), pinnedInfo && /* @__PURE__ */ React.createElement("button", { className: "bc-info-unpin", onClick: () => setPinnedInfo(null), title: "\u53D6\u6D88\u56FA\u5B9A" }, /* @__PURE__ */ React.createElement("svg", { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.5", strokeLinecap: "round" }, /* @__PURE__ */ React.createElement("line", { x1: "18", y1: "6", x2: "6", y2: "18" }), /* @__PURE__ */ React.createElement("line", { x1: "6", y1: "6", x2: "18", y2: "18" }))), !pinnedInfo && /* @__PURE__ */ React.createElement("span", { className: "bc-info-pin-hint" }, "\u70B9\u51FB\u67F1\u5B50\u53EF\u56FA\u5B9A")), activeInfo.rows.map((row, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: "bc-info-row" }, /* @__PURE__ */ React.createElement("div", { className: "bc-info-row-head" }, /* @__PURE__ */ React.createElement("span", { className: "bc-info-dot", style: { background: row.color } }), /* @__PURE__ */ React.createElement("span", { className: "bc-info-label" }, row.label), /* @__PURE__ */ React.createElement("span", { className: "bc-info-val" }, row.value, effectiveYLabel && /* @__PURE__ */ React.createElement("span", { className: "bc-info-unit" }, " ", effectiveYLabel))), row.formula && /* @__PURE__ */ React.createElement("div", { className: "bc-info-formula-block" }, /* @__PURE__ */ React.createElement("span", { className: "bc-info-tag bc-info-tag-formula" }, "\u516C\u5F0F"), /* @__PURE__ */ React.createElement("span", { className: "bc-info-formula-text" }, row.formula)), row.source && /* @__PURE__ */ React.createElement("div", { className: "bc-info-source-block" }, /* @__PURE__ */ React.createElement("span", { className: "bc-info-tag bc-info-tag-source" }, "\u6765\u6E90"), /* @__PURE__ */ React.createElement("span", { className: "bc-info-source-text" }, row.source))))) : /* @__PURE__ */ React.createElement("div", { className: "bc-info-hint" }, "\u5C06\u9F20\u6807\u79FB\u5230\u67F1\u5B50\u4E0A\u67E5\u770B\u8BE6\u60C5")));
}
const SHOT_DONE = /* @__PURE__ */ new Set(["\u5DF2\u62CD", "\u589E\u62CD", "\u5220\u573A", "\u5DF2\u8865\u62CD", "\u5DF2\u91CD\u62CD"]);
function ShootingPeriodTab({ master, schedule, productionReports, viewStyles, dispatch, showConfig, setShowConfig, roleSchedule, profile, locationStatus, setTab }) {
  const cfg = {
    shootingStartDate: viewStyles?.shootingStartDate || "",
    shootCycleDays: viewStyles?.shootCycleDays ?? null,
    shootTotalMinutes: viewStyles?.shootTotalMinutes ?? null,
    shootWrapDate: viewStyles?.shootWrapDate || "",
    editLossFactor: viewStyles?.editLossFactor ?? 1,
    pagesPerMinute: viewStyles?.pagesPerMinute ?? null,
    totalHolidayDays: viewStyles?.totalHolidayDays ?? 0,
    elapsedHolidayDays: viewStyles?.elapsedHolidayDays ?? 0
  };
  const handleSaveConfig = (patch) => {
    dispatch({ type: "PATCH_VIEW_STYLES", patch });
  };
  const spCastData = useMemo(() => {
    const statusByLabel = {};
    (roleSchedule?.roles || []).forEach((r) => {
      const lbl = (r.label || "").trim();
      if (lbl) statusByLabel[lbl] = normalizeCastStatus(r.castStatus);
    });
    const roleCols = (profile?.columns || []).filter((c) => c.type === "role");
    const counts = {};
    const rolesByStatus = {};
    CAST_STATUS_DISPLAY.forEach((s) => {
      counts[s] = 0;
      rolesByStatus[s] = [];
    });
    roleCols.forEach((col) => {
      const lbl = (col.label || col.id || "").trim();
      const status = statusByLabel[lbl] || "\u672A\u5B9A";
      counts[status]++;
      rolesByStatus[status].push(lbl);
    });
    const labels = CAST_STATUS_DISPLAY.filter((s) => counts[s] > 0);
    const data = labels.map((s) => counts[s]);
    const colors = labels.map((s) => CAST_STATUS_COLORS[s]);
    const rolesBySlice = labels.map((s) => rolesByStatus[s]);
    return { labels, data, colors, rolesBySlice, total: roleCols.length };
  }, [roleSchedule, profile]);
  const spLocationData = useMemo(() => {
    const rows = (master?.rows || []).filter((r) => {
      const status = (r.fields?.status || "").trim();
      return status !== "\u5E9F" && status !== "\u5E9F\u5F03";
    });
    const counts = {};
    const scenesByStatus = {};
    LOCATION_STATUS_ORDER.forEach((s) => {
      counts[s] = 0;
      scenesByStatus[s] = /* @__PURE__ */ new Set();
    });
    rows.forEach((r) => {
      const scene = r.fields?.scene || "";
      const subscene = r.fields?.subscene || "";
      const loc = (r.fields?.location || "").trim();
      const key = loc ? `location::${loc}` : `${scene}::${subscene}`;
      const rawStatus = locationStatus && locationStatus[key] || "\u672A\u5B9A";
      const status = rawStatus === "\u4E0D\u9002\u7528" ? "\u65E0\u6548" : rawStatus;
      if (counts[status] !== void 0) counts[status]++;
      else counts["\u672A\u5B9A"]++;
      const mainScene = scene.trim();
      if (mainScene) {
        const bucket = counts[status] !== void 0 ? status : "\u672A\u5B9A";
        (scenesByStatus[bucket] || (scenesByStatus[bucket] = /* @__PURE__ */ new Set())).add(mainScene);
      }
    });
    const naCount = counts["\u65E0\u6548"] || 0;
    const total = rows.length;
    const chartStatuses = ["\u672A\u5B9A", "\u5DF2\u63D0\u62A5", "\u5DF2\u5B9A", "\u5DF2\u6740\u666F"];
    const labels = chartStatuses.filter((s) => counts[s] > 0);
    const data = labels.map((s) => counts[s]);
    const colors = labels.map((s) => LOCATION_STATUS_COLORS[s]);
    const scenesBySlice = labels.map((s) => Array.from(scenesByStatus[s] || []));
    const allScenes2 = /* @__PURE__ */ new Set();
    LOCATION_STATUS_ORDER.forEach((s) => (scenesByStatus[s] || /* @__PURE__ */ new Set()).forEach((v) => allScenes2.add(v)));
    const naScenes2 = scenesByStatus["\u65E0\u6548"] ? scenesByStatus["\u65E0\u6548"].size : 0;
    return { labels, data, colors, scenesBySlice, total, naCount, totalScenes: allScenes2.size, naScenes: naScenes2 };
  }, [master, locationStatus]);
  const handleSpCastSliceClick = useCallback(() => {
    try {
      localStorage.setItem("fpw:rolesView:mode", "castSchedule");
    } catch {
    }
    setTab("roles");
  }, [setTab]);
  const handleSpLocationSliceClick = useCallback(() => {
    setTab("byScene");
  }, [setTab]);
  const stats = useMemo(() => {
    const shootingStartDate = viewStyles?.shootingStartDate || "";
    const shootCycleDays = viewStyles?.shootCycleDays ?? null;
    const shootTotalMinutes = viewStyles?.shootTotalMinutes ?? null;
    const shootWrapDate = viewStyles?.shootWrapDate || "";
    const editLossFactor = viewStyles?.editLossFactor ?? 1;
    const cfgPpm = viewStyles?.pagesPerMinute ?? null;
    const totalHolidayDays = viewStyles?.totalHolidayDays ?? 0;
    const elapsedHolidayDays = viewStyles?.elapsedHolidayDays ?? 0;
    if (!shootingStartDate) return null;
    const today = /* @__PURE__ */ new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0")
    ].join("-");
    const [sy, sm, sd] = shootingStartDate.split("-").map(Number);
    const start = new Date(sy, sm - 1, sd);
    if (today < start) return { notStarted: true };
    const groups = schedule?.groups || [];
    const allDays = groups.filter((g) => !g.archived && g.date).sort((a, b) => a.date.localeCompare(b.date));
    const futureDays = allDays.filter((g) => g.date > todayStr);
    const shotDays = Math.round((today - start) / 864e5) + 1;
    const cycleDays = shootCycleDays ?? null;
    let remainDays, remainIsCalendar = false;
    if (shootWrapDate) {
      const [wy, wm, wd] = shootWrapDate.split("-").map(Number);
      const wrap = new Date(wy, wm - 1, wd);
      remainDays = Math.max(0, Math.round((wrap - today) / 864e5));
      remainIsCalendar = true;
    } else if (shootCycleDays > 0) {
      remainDays = Math.max(0, shootCycleDays - shotDays);
    } else {
      remainDays = futureDays.length;
    }
    const rows = master?.rows || [];
    const sceneState = schedule?.sceneState || {};
    let totalScenes = 0, doneScenes = 0;
    let totalPages = 0, donePages = 0;
    rows.forEach((row) => {
      if (row.discarded) return;
      const pages = (parseFloat(row.fields?.pages) || 0) / 100;
      const st = (sceneState[row.id] || {}).status || "";
      totalScenes += 1;
      totalPages += pages;
      if (SHOT_DONE.has(st)) {
        doneScenes += 1;
        donePages += pages;
      }
    });
    let rawEditedMinutes = 0;
    Object.values(productionReports || {}).forEach((rpt) => {
      rawEditedMinutes += parseFloat(rpt.editingMinutes) || 0;
    });
    const lossFactor = 1;
    const editedMinutes = rawEditedMinutes * lossFactor;
    const ppmAuto = shootTotalMinutes > 0 && totalPages > 0 ? shootTotalMinutes / totalPages : null;
    const pagesPerMinute = cfgPpm != null ? cfgPpm : ppmAuto;
    let overdue1_min = null, overdue1_max = null;
    let _o1_timeRatio = 0, _o1_pageRatio = 0, _o1_sceneRatio = 0;
    if (shotDays > 0 && cycleDays > 0 && totalPages > 0) {
      _o1_timeRatio = shotDays / cycleDays;
      _o1_pageRatio = totalPages > 0 ? donePages / totalPages : 0;
      _o1_sceneRatio = totalScenes > 0 ? doneScenes / totalScenes : 0;
      const byPage = cycleDays * (_o1_pageRatio - _o1_timeRatio);
      const byScene = cycleDays * (_o1_sceneRatio - _o1_timeRatio);
      overdue1_min = Math.min(byPage, byScene);
      overdue1_max = Math.max(byPage, byScene);
    }
    const overdue1 = overdue1_min;
    const totalHolidays = totalHolidayDays ?? 0;
    const elapsedHolidays = elapsedHolidayDays ?? 0;
    const remainHolidays = Math.max(0, totalHolidays - elapsedHolidays);
    let overdue2 = null, overdue2_effectiveRemain = null;
    if (shotDays > 0 && totalPages > 0 && donePages > 0) {
      const remainPages = totalPages - donePages;
      const dailyPages = donePages / shotDays;
      const daysNeeded = remainPages / dailyPages;
      const effectiveRemain = remainIsCalendar ? Math.max(0, remainDays - remainHolidays) : remainDays;
      overdue2_effectiveRemain = effectiveRemain;
      overdue2 = effectiveRemain - daysNeeded;
    }
    return {
      notStarted: false,
      shotDays,
      remainDays,
      remainIsCalendar,
      cycleDays,
      totalScenes,
      doneScenes,
      totalPages,
      donePages,
      rawEditedMinutes,
      editedMinutes,
      lossFactor,
      shootTotalMinutes,
      pagesPerMinute,
      ppmIsAuto: cfgPpm == null,
      ppmAuto,
      ppmSrcMinutes: shootTotalMinutes,
      ppmSrcPages: totalPages,
      overdue1,
      overdue1_min,
      overdue1_max,
      _o1_timeRatio,
      _o1_pageRatio,
      _o1_sceneRatio,
      overdue2,
      overdue2_effectiveRemain,
      totalHolidays,
      elapsedHolidays,
      remainHolidays
    };
  }, [viewStyles, master, schedule, productionReports]);
  const chartData = useMemo(() => {
    if (!stats || stats.notStarted) return null;
    const {
      shotDays,
      cycleDays,
      remainDays,
      totalScenes,
      doneScenes,
      totalPages,
      donePages,
      rawEditedMinutes,
      editedMinutes,
      lossFactor,
      shootTotalMinutes,
      pagesPerMinute,
      ppmIsAuto
    } = stats;
    const timeRatio = cycleDays > 0 ? Math.round(shotDays / cycleDays * 100) : 0;
    const sceneRatio = totalScenes > 0 ? Math.round(doneScenes / totalScenes * 100) : 0;
    const pageRatio = totalPages > 0 ? Math.round(donePages / totalPages * 100) : 0;
    const editRatio = shootTotalMinutes > 0 ? Math.round(editedMinutes / shootTotalMinutes * 100) : 0;
    const lossNote = lossFactor < 1 ? `\uFF08\u539F\u59CB ${rawEditedMinutes.toFixed(0)} \u5206\u949F \xD7 \u635F\u8017\u7CFB\u6570 ${lossFactor} = ${editedMinutes.toFixed(0)} \u5206\u949F\u6709\u6548\uFF09` : "";
    const chart1 = {
      labels: ["\u5929\u6570\u8FDB\u5EA6", "\u573A\u6570\u8FDB\u5EA6", "\u9875\u6570\u8FDB\u5EA6", "\u526A\u8F91\u8FDB\u5EA6"],
      datasets: [{
        label: "\u5B8C\u6210\u767E\u5206\u6BD4",
        data: [timeRatio, sceneRatio, pageRatio, editRatio],
        color: ["#60a5fa", "#34d399", "#f97316", "#a78bfa"],
        tooltips: [
          `\u5DF2\u62CD\u5929\u6570 ${shotDays} \xF7 \u603B\u5929\u6570 ${cycleDays} = ${timeRatio}%`,
          `\u5DF2\u5B8C\u6210\u573A\u6570 ${doneScenes} \xF7 \u603B\u573A\u6570 ${totalScenes} = ${sceneRatio}%`,
          `\u5DF2\u5B8C\u6210\u9875\u6570 ${donePages.toFixed(1)} \xF7 \u603B\u9875\u6570 ${totalPages.toFixed(1)} = ${pageRatio}%`,
          shootTotalMinutes > 0 ? `\u6709\u6548\u526A\u8F91 ${editedMinutes.toFixed(0)}\u5206\u949F \xF7 \u603B\u65F6\u957F ${shootTotalMinutes}\u5206\u949F = ${editRatio}%${lossNote}` : "\u672A\u5728\u914D\u7F6E\u4E2D\u8BBE\u7F6E\u62CD\u6444\u603B\u5206\u949F\u6570"
        ],
        sources: [
          "\u300C\u5927\u8BA1\u5212\u300D\u2192 \u62CD\u6444\u671F\u914D\u7F6E \u2192 \u62CD\u6444\u5468\u671F\uFF08\u5929\u6570\uFF09",
          "\u300C\u987A\u573A\u8868\u300D\u2192 \u6BCF\u884C\u72B6\u6001\u5217\uFF08\u5DF2\u62CD / \u589E\u62CD / \u5220\u573A \u8BA1\u4E3A\u5B8C\u6210\uFF09",
          "\u300C\u987A\u573A\u8868\u300D\u2192 \u6BCF\u884C\u9875\u6570\u5217\uFF08\u5DF2\u62CD / \u589E\u62CD / \u5220\u573A \u7684\u9875\u6570\u7D2F\u52A0\uFF09",
          "\u300C\u751F\u4EA7\u8FDB\u5EA6\u300D\u2192 \u6BCF\u4E2A\u62CD\u6444\u65E5\u7684\u300C\u526A\u8F91\u65F6\u957F(\u5206)\u300D\u5B57\u6BB5\u7D2F\u52A0"
        ]
      }]
    };
    const chart2 = {
      groups: ["\u573A\u6570", "\u9875\u6570"],
      datasets: [
        {
          label: "\u8BA1\u5212(\u573A)",
          color: "#93c5fd",
          yAxisID: "y",
          data: [totalScenes, null],
          tooltips: [`\u603B\u8BA1\u5212\u573A\u6570 = ${totalScenes} \u573A`, null],
          sources: ["\u300C\u987A\u573A\u8868\u300D\u2192 \u5168\u90E8\u975E\u5E9F\u5F03\u573A\u6B21\u6570\u91CF", null]
        },
        {
          label: "\u5B9E\u62CD(\u573A)",
          color: "#34d399",
          yAxisID: "y",
          data: [doneScenes, null],
          tooltips: [`\u5DF2\u5B8C\u6210\u573A\u6570 = ${doneScenes} \u573A\uFF08\u5DF2\u62CD+\u589E\u62CD+\u5220\u573A\uFF09`, null],
          sources: ["\u300C\u5927\u8BA1\u5212\u300D\u2192 \u6BCF\u573A\u72B6\u6001\u5217\uFF08\u5DF2\u62CD / \u589E\u62CD / \u5220\u573A \u8BA1\u4E3A\u5B8C\u6210\uFF09", null]
        },
        {
          label: "\u8BA1\u5212(\u9875)",
          color: "#a78bfa",
          yAxisID: "y1",
          data: [null, parseFloat(totalPages.toFixed(1))],
          tooltips: [null, `\u603B\u8BA1\u5212\u9875\u6570 = ${totalPages.toFixed(1)} \u9875`],
          sources: [null, "\u300C\u987A\u573A\u8868\u300D\u2192 \u5168\u90E8\u975E\u5E9F\u5F03\u573A\u6B21\u7684\u9875\u6570\u5217\u7D2F\u52A0"]
        },
        {
          label: "\u5B9E\u62CD(\u9875)",
          color: "#fb923c",
          yAxisID: "y1",
          data: [null, parseFloat(donePages.toFixed(1))],
          tooltips: [null, `\u5DF2\u5B8C\u6210\u9875\u6570 = ${donePages.toFixed(1)} \u9875\uFF08\u5DF2\u62CD+\u589E\u62CD+\u5220\u573A\uFF09`],
          sources: [null, "\u300C\u5927\u8BA1\u5212\u300D\u2192 \u6BCF\u573A\u72B6\u6001\u5217 \xD7 \u300C\u987A\u573A\u8868\u300D\u5BF9\u5E94\u884C\u7684\u9875\u6570"]
        }
      ]
    };
    const planDailyScenes = cycleDays > 0 ? totalScenes / cycleDays : 0;
    const planDailyPages = cycleDays > 0 ? totalPages / cycleDays : 0;
    const actDailyScenes = shotDays > 0 ? doneScenes / shotDays : 0;
    const actDailyPages = shotDays > 0 ? donePages / shotDays : 0;
    const remDailyScenes = remainDays > 0 ? (totalScenes - doneScenes) / remainDays : 0;
    const remDailyPages = remainDays > 0 ? (totalPages - donePages) / remainDays : 0;
    const hasEditDim = shootTotalMinutes > 0 && cycleDays > 0 && pagesPerMinute != null && pagesPerMinute > 0;
    const targetRawMinutes = hasEditDim ? shootTotalMinutes / lossFactor : 0;
    const remEditMinutes = hasEditDim ? Math.max(0, targetRawMinutes - rawEditedMinutes) : 0;
    const remDailyEditMin = hasEditDim && remainDays > 0 ? remEditMinutes / remainDays : 0;
    const remDailyPagesByEdit = hasEditDim ? remDailyEditMin * pagesPerMinute : null;
    const fmt = (n) => parseFloat(n.toFixed(2));
    const chart3 = {
      dimTabs: [{ key: "scene", label: "\u573A" }, { key: "page", label: "\u9875" }],
      groups: ["\u8BA1\u5212\u65E5\u5747", "\u5B9E\u9645\u65E5\u5747", "\u672A\u6765\u9700\u65E5\u5747"],
      dimGroups: {
        scene: ["\u8BA1\u5212\u65E5\u5747", "\u5B9E\u9645\u65E5\u5747", "\u672A\u6765\u9700\u65E5\u5747"],
        page: remDailyPagesByEdit != null ? ["\u8BA1\u5212\u65E5\u5747", "\u5B9E\u9645\u65E5\u5747", "\u6309\u9875\u6570\u9884\u6D4B", "\u6309\u526A\u8F91\u63A8\u7B97"] : ["\u8BA1\u5212\u65E5\u5747", "\u5B9E\u9645\u65E5\u5747", "\u672A\u6765\u9700\u65E5\u5747"]
      },
      datasets: [
        {
          label: "\u65E5\u5747\u6570\u91CF",
          color: remDailyPagesByEdit != null ? ["#60a5fa", "#34d399", "#fb923c", "#a78bfa"] : ["#60a5fa", "#34d399", "#fb923c"],
          dimData: {
            scene: {
              data: [fmt(planDailyScenes), fmt(actDailyScenes), fmt(remDailyScenes)],
              tooltips: [
                `\u8BA1\u5212\u65E5\u5747\u573A\u6570 = \u603B\u573A\u6570${totalScenes} \xF7 \u603B\u5929\u6570${cycleDays} = ${fmt(planDailyScenes)} \u573A/\u5929`,
                `\u5B9E\u9645\u65E5\u5747\u573A\u6570 = \u5DF2\u5B8C\u6210${doneScenes}\u573A \xF7 \u5DF2\u62CD${shotDays}\u5929 = ${fmt(actDailyScenes)} \u573A/\u5929`,
                remainDays > 0 ? `\u672A\u6765\u9700\u65E5\u5747\u573A\u6570 = \u5269\u4F59\u573A(${totalScenes}-${doneScenes}) \xF7 \u5269\u4F59\u5929\u6570${remainDays} = ${fmt(remDailyScenes)} \u573A/\u5929` : "\u5269\u4F59\u5929\u6570\u4E3A 0\uFF0C\u65E0\u6CD5\u8BA1\u7B97"
              ],
              sources: [
                "\u300C\u987A\u573A\u8868\u300D\u603B\u573A\u6570 \xF7 \u300C\u5927\u8BA1\u5212\u300D\u62CD\u6444\u671F\u914D\u7F6E\u7684\u62CD\u6444\u5468\u671F",
                "\u300C\u5927\u8BA1\u5212\u300D\u2192 \u6BCF\u573A\u72B6\u6001\u5217\uFF08\u5DF2\u62CD/\u589E\u62CD/\u5220\u573A\uFF09\xF7\u300C\u5927\u8BA1\u5212\u300D\u5DF2\u6392\u62CD\u6444\u65E5\u6570",
                "\uFF08\u300C\u987A\u573A\u8868\u300D\u5269\u4F59\u573A\u6570\uFF09\xF7\uFF08\u300C\u5927\u8BA1\u5212\u300D\u5269\u4F59\u6392\u671F\u5929\u6570\uFF09"
              ]
            },
            page: remDailyPagesByEdit != null ? {
              data: [fmt(planDailyPages), fmt(actDailyPages), fmt(remDailyPages), fmt(remDailyPagesByEdit)],
              tooltips: [
                `\u8BA1\u5212\u65E5\u5747\u9875\u6570 = \u603B\u9875\u6570${totalPages.toFixed(1)} \xF7 \u603B\u5929\u6570${cycleDays} = ${fmt(planDailyPages)} \u9875/\u5929`,
                `\u5B9E\u9645\u65E5\u5747\u9875\u6570 = \u5DF2\u5B8C\u6210${donePages.toFixed(1)}\u9875 \xF7 \u5DF2\u62CD${shotDays}\u5929 = ${fmt(actDailyPages)} \u9875/\u5929`,
                remainDays > 0 ? `\u6309\u9875\u6570\u9884\u6D4B = \u5269\u4F59\u9875(${totalPages.toFixed(1)}-${donePages.toFixed(1)}) \xF7 \u5269\u4F59\u5929\u6570${remainDays} = ${fmt(remDailyPages)} \u9875/\u5929` : "\u5269\u4F59\u5929\u6570\u4E3A 0\uFF0C\u65E0\u6CD5\u8BA1\u7B97",
                `\u6309\u526A\u8F91\u63A8\u7B97 = \u5269\u4F59\u7D20\u6750${remEditMinutes.toFixed(1)}\u5206\u949F \xF7 \u5269\u4F59${remainDays}\u5929 \xD7 ${pagesPerMinute.toFixed(3)}\u9875/\u5206\u949F = ${fmt(remDailyPagesByEdit)} \u9875/\u5929`
              ],
              sources: [
                "\u300C\u987A\u573A\u8868\u300D\u603B\u9875\u6570 \xF7 \u300C\u5927\u8BA1\u5212\u300D\u62CD\u6444\u671F\u914D\u7F6E\u7684\u62CD\u6444\u5468\u671F",
                "\u300C\u5927\u8BA1\u5212\u300D\u2192 \u6BCF\u573A\u72B6\u6001\u5217 \xD7 \u300C\u987A\u573A\u8868\u300D\u5BF9\u5E94\u884C\u9875\u6570 \xF7\u300C\u5927\u8BA1\u5212\u300D\u5DF2\u6392\u62CD\u6444\u65E5\u6570",
                "\uFF08\u300C\u987A\u573A\u8868\u300D\u5269\u4F59\u9875\u6570\uFF09\xF7\uFF08\u300C\u5927\u8BA1\u5212\u300D\u5269\u4F59\u6392\u671F\u5929\u6570\uFF09",
                `\u5269\u4F59\u539F\u59CB\u7D20\u6750(\u76EE\u6807${targetRawMinutes.toFixed(1)}\u5206\u949F \u2212 \u5DF2\u62CD${rawEditedMinutes.toFixed(1)}\u5206\u949F) \xF7 \u5269\u4F59\u5929\u6570 \xD7 \u9875/\u5206\u949F\u6362\u7B97\u7CFB\u6570`
              ]
            } : {
              data: [fmt(planDailyPages), fmt(actDailyPages), fmt(remDailyPages)],
              tooltips: [
                `\u8BA1\u5212\u65E5\u5747\u9875\u6570 = \u603B\u9875\u6570${totalPages.toFixed(1)} \xF7 \u603B\u5929\u6570${cycleDays} = ${fmt(planDailyPages)} \u9875/\u5929`,
                `\u5B9E\u9645\u65E5\u5747\u9875\u6570 = \u5DF2\u5B8C\u6210${donePages.toFixed(1)}\u9875 \xF7 \u5DF2\u62CD${shotDays}\u5929 = ${fmt(actDailyPages)} \u9875/\u5929`,
                remainDays > 0 ? `\u672A\u6765\u9700\u65E5\u5747\u9875\u6570 = \u5269\u4F59\u9875(${totalPages.toFixed(1)}-${donePages.toFixed(1)}) \xF7 \u5269\u4F59\u5929\u6570${remainDays} = ${fmt(remDailyPages)} \u9875/\u5929` : "\u5269\u4F59\u5929\u6570\u4E3A 0\uFF0C\u65E0\u6CD5\u8BA1\u7B97"
              ],
              sources: [
                "\u300C\u987A\u573A\u8868\u300D\u603B\u9875\u6570 \xF7 \u300C\u5927\u8BA1\u5212\u300D\u62CD\u6444\u671F\u914D\u7F6E\u7684\u62CD\u6444\u5468\u671F",
                "\u300C\u5927\u8BA1\u5212\u300D\u2192 \u6BCF\u573A\u72B6\u6001\u5217 \xD7 \u300C\u987A\u573A\u8868\u300D\u5BF9\u5E94\u884C\u9875\u6570 \xF7\u300C\u5927\u8BA1\u5212\u300D\u5DF2\u6392\u62CD\u6444\u65E5\u6570",
                "\uFF08\u300C\u987A\u573A\u8868\u300D\u5269\u4F59\u9875\u6570\uFF09\xF7\uFF08\u300C\u5927\u8BA1\u5212\u300D\u5269\u4F59\u6392\u671F\u5929\u6570\uFF09"
              ]
            }
          }
        }
      ]
    };
    return { chart1, chart2, chart3, wrapPassed: remainDays <= 0 };
  }, [stats]);
  const [hoveredCard, setHoveredCard] = useState(null);
  const [pinnedCard, setPinnedCard] = useState(null);
  const [showFormula2, setShowFormula2] = useState(false);
  const activeCard = pinnedCard || hoveredCard;
  const handleCardClick = (key) => setPinnedCard((prev) => prev === key ? null : key);
  const handleCardEnter = (key) => setHoveredCard(key);
  const handleCardLeave = () => setHoveredCard(null);
  const renderOverdue = (val, label, hint, cardKey, maxVal) => {
    const cardColor = cardKey === "overdue1" ? "sp-card-amber" : "sp-card-rose";
    const signHint = /* @__PURE__ */ React.createElement("span", { className: "sp-card-sign-hint" }, "\u6B63\u6570\u8D85\u524D \xB7 \u8D1F\u6570\u903E\u671F");
    if (val === null || val === void 0) {
      return /* @__PURE__ */ React.createElement("div", { className: `sp-card ${cardColor}` }, /* @__PURE__ */ React.createElement("div", { className: "sp-card-label-row" }, label, signHint), /* @__PURE__ */ React.createElement("div", { className: "sp-card-value sp-card-dim" }, "\u9700\u914D\u7F6E\u53C2\u6570"), /* @__PURE__ */ React.createElement("div", { className: "sp-card-sub" }, hint));
    }
    const days = Math.round(Math.abs(val) * 10) / 10;
    const sign = val < 0 ? "-" : val > 0 ? "+" : "";
    const numColor = val < -0.05 ? "sp-card-val-neg" : val > 0.05 ? "sp-card-val-pos" : "sp-card-val-neutral";
    const statusLabel = val < -0.05 ? "\u843D\u540E \u2717" : val > 0.05 ? "\u8D85\u524D \u2713" : "\u6301\u5E73";
    const active = activeCard === cardKey;
    const pinned = pinnedCard === cardKey;
    let maxLine = null;
    if (maxVal != null && Math.abs(maxVal - val) > 0.05) {
      const maxDays = Math.round(Math.abs(maxVal) * 10) / 10;
      const maxSign = maxVal < 0 ? "-" : maxVal > 0 ? "+" : "";
      maxLine = /* @__PURE__ */ React.createElement("div", { className: "sp-card-sub sp-card-sub-max" }, "\u4E50\u89C2 ", maxSign, maxDays, " \u5929");
    }
    return /* @__PURE__ */ React.createElement(
      "div",
      {
        className: `sp-card ${cardColor} sp-card-has-tip${active ? " sp-card-active" : ""}${pinned ? " sp-card-pinned" : ""}`,
        onClick: () => handleCardClick(cardKey),
        onMouseEnter: () => handleCardEnter(cardKey),
        onMouseLeave: () => handleCardLeave()
      },
      /* @__PURE__ */ React.createElement("div", { className: "sp-card-label-row" }, label, signHint),
      /* @__PURE__ */ React.createElement("div", { className: "sp-card-value" }, /* @__PURE__ */ React.createElement("span", { className: `sp-card-num ${numColor}` }, sign, days), /* @__PURE__ */ React.createElement("span", { className: "sp-card-unit" }, "\u5929"), /* @__PURE__ */ React.createElement("span", { className: `sp-card-status-badge ${numColor}` }, statusLabel)),
      /* @__PURE__ */ React.createElement("div", { className: "sp-card-sub" }, maxVal != null ? `\u60B2\u89C2 \xB7 ${hint}` : hint),
      maxLine,
      /* @__PURE__ */ React.createElement("div", { className: "sp-card-tip-hint" }, pinned ? "\u70B9\u51FB\u5361\u7247\u5173\u95ED \xB7 \u70B9\u51FB\u5176\u4ED6\u5730\u65B9\u5173\u95ED" : "\u60AC\u505C/\u70B9\u51FB\u67E5\u770B\u8BA1\u7B97\u8FC7\u7A0B")
    );
  };
  const hasConfig = !!cfg.shootingStartDate;
  return /* @__PURE__ */ React.createElement("div", { className: "sp-root", onClick: (e) => {
    if (pinnedCard && !e.target.closest(".sp-card") && !e.target.closest(".sp-formula-panel")) {
      setPinnedCard(null);
    }
  } }, !hasConfig ? /* @__PURE__ */ React.createElement("div", { className: "db-placeholder" }, /* @__PURE__ */ React.createElement("button", { className: "sdp-set-btn", onClick: () => setShowConfig(true) }, /* @__PURE__ */ React.createElement("span", { className: "sdp-set-icon" }, "\u{1F3AC}"), "\u8BBE\u7F6E\u5F00\u673A\u65E5\u671F\u4E0E\u62CD\u6444\u5468\u671F")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "sp-cards-row" }, /* @__PURE__ */ React.createElement("div", { className: "sp-cards-main" }, /* @__PURE__ */ React.createElement("div", { className: "sp-card sp-card-blue" }, /* @__PURE__ */ React.createElement("div", { className: "sp-card-label" }, "\u5F00\u673A\u5929\u6570"), stats?.notStarted ? /* @__PURE__ */ React.createElement("div", { className: "sp-card-value sp-card-dim" }, "\u672A\u5F00\u673A") : /* @__PURE__ */ React.createElement("div", { className: "sp-card-value" }, /* @__PURE__ */ React.createElement("span", { className: "sp-card-num" }, stats?.shotDays ?? "\u2014"), /* @__PURE__ */ React.createElement("span", { className: "sp-card-unit" }, "\u5929")), stats && !stats.notStarted && stats.cycleDays > 0 && /* @__PURE__ */ React.createElement("div", { className: "sp-card-sub" }, "\u5171 ", stats.cycleDays, " \u5929\u62CD\u6444\u5468\u671F")), /* @__PURE__ */ React.createElement("div", { className: "sp-card sp-card-purple" }, /* @__PURE__ */ React.createElement("div", { className: "sp-card-label" }, "\u5269\u4F59\u5929\u6570"), stats?.notStarted ? /* @__PURE__ */ React.createElement("div", { className: "sp-card-value sp-card-dim" }, "\u672A\u5F00\u673A") : /* @__PURE__ */ React.createElement("div", { className: "sp-card-value" }, /* @__PURE__ */ React.createElement("span", { className: "sp-card-num" }, stats?.remainDays ?? "\u2014"), /* @__PURE__ */ React.createElement("span", { className: "sp-card-unit" }, "\u5929")), stats && !stats.notStarted && /* @__PURE__ */ React.createElement("div", { className: "sp-card-sub" }, stats.remainIsCalendar ? "\u81F3\u6740\u9752\u65E5\uFF08\u65E5\u5386\u5929\uFF09" : stats.cycleDays > 0 ? `\u5171 ${stats.cycleDays} \u5929\u62CD\u6444\u5468\u671F` : "")), renderOverdue(
    stats?.notStarted ? null : stats?.overdue1_min,
    "\u903E\u671F\u5929\u6570\uFF08\u516C\u5F0F\u4E00\uFF09",
    "\u8FDB\u5EA6\u6BD4\u4F8B\u6CD5",
    "overdue1",
    stats?.notStarted ? null : stats?.overdue1_max
  ), showFormula2 && renderOverdue(
    stats?.notStarted ? null : stats?.overdue2,
    "\u903E\u671F\u5929\u6570\uFF08\u516C\u5F0F\u4E8C\uFF09",
    "\u901F\u7387\u9884\u6D4B\u6CD5",
    "overdue2"
  )), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: `sp-f2-toggle ${showFormula2 ? "active" : ""}`,
      onClick: () => {
        setShowFormula2((v) => !v);
        if (pinnedCard === "overdue2") setPinnedCard(null);
      },
      title: showFormula2 ? "\u9690\u85CF\u516C\u5F0F\u4E8C" : "\u5C55\u5F00\u516C\u5F0F\u4E8C\uFF08\u901F\u7387\u9884\u6D4B\u6CD5\uFF09"
    },
    /* @__PURE__ */ React.createElement("span", null, showFormula2 ? "\u25C0" : "\u25B6"),
    /* @__PURE__ */ React.createElement("span", null, "\u516C"),
    /* @__PURE__ */ React.createElement("span", null, "\u5F0F"),
    /* @__PURE__ */ React.createElement("span", null, "\u4E8C")
  )), activeCard && stats && !stats.notStarted && (() => {
    const {
      shotDays,
      cycleDays,
      donePages,
      totalPages,
      doneScenes,
      totalScenes,
      remainDays,
      remainIsCalendar,
      overdue1,
      overdue2,
      rawEditedMinutes,
      editedMinutes,
      lossFactor,
      pagesPerMinute,
      ppmIsAuto
    } = stats;
    const pct = (v) => (v * 100).toFixed(1) + "%";
    if (activeCard === "overdue1" && overdue1 != null) {
      const {
        _o1_timeRatio: timeRatio,
        _o1_pageRatio: pageRatio,
        _o1_sceneRatio: sceneRatio,
        overdue1_min,
        overdue1_max
      } = stats;
      const byPage = cycleDays * (pageRatio - timeRatio);
      const byScene = cycleDays * (sceneRatio - timeRatio);
      const pageWins = pageRatio <= sceneRatio;
      return /* @__PURE__ */ React.createElement("div", { className: "sp-formula-panel" }, /* @__PURE__ */ React.createElement("div", { className: "sp-fp-head" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-title" }, "\u516C\u5F0F\u4E00\uFF1A\u8FDB\u5EA6\u6BD4\u4F8B\u6CD5"), /* @__PURE__ */ React.createElement("span", { className: "sp-fp-desc" }, '\u5224\u65AD"\u5B9E\u9645\u5B8C\u6210\u8FDB\u5EA6\uFF0C\u6709\u6CA1\u6709\u8DDF\u4E0A\u65F6\u95F4\u8FDB\u5EA6"')), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-cols" }, /* @__PURE__ */ React.createElement("div", { className: "sp-fp-steps" }, /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u2460 \u65F6\u95F4\u8D70\u4E86\u591A\u5C11"), /* @__PURE__ */ React.createElement("span", { className: "sp-fp-val" }, "\u5DF2\u62CD ", /* @__PURE__ */ React.createElement("b", null, shotDays), " \u5929 \xF7 \u603B\u5171 ", /* @__PURE__ */ React.createElement("b", null, cycleDays), " \u5929 = ", /* @__PURE__ */ React.createElement("b", null, pct(timeRatio)))), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u2461 \u4E24\u79CD\u8FDB\u5EA6\u4F30\u7B97"), /* @__PURE__ */ React.createElement("span", { className: "sp-fp-val" }, "\u603B\u5929\u6570 \xD7 (\u5185\u5BB9\u8FDB\u5EA6 \u2212 \u65F6\u95F4\u8FDB\u5EA6)\uFF0C\u6B63\u6570\u8D85\u524D\uFF0C\u8D1F\u6570\u843D\u540E")), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row sp-fp-indent" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u6309\u9875\u6570"), /* @__PURE__ */ React.createElement("span", { className: "sp-fp-val" }, cycleDays, " \xD7 (", pct(pageRatio), " \u2212 ", pct(timeRatio), ") = ", /* @__PURE__ */ React.createElement("b", null, byPage.toFixed(1), " \u5929"), pageWins ? "  \u2190 \u60B2\u89C2" : "  \u2190 \u4E50\u89C2")), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row sp-fp-indent" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u6309\u573A\u6B21"), /* @__PURE__ */ React.createElement("span", { className: "sp-fp-val" }, cycleDays, " \xD7 (", pct(sceneRatio), " \u2212 ", pct(timeRatio), ") = ", /* @__PURE__ */ React.createElement("b", null, byScene.toFixed(1), " \u5929"), !pageWins ? "  \u2190 \u60B2\u89C2" : "  \u2190 \u4E50\u89C2")), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row sp-fp-result" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u2462 \u60B2\u89C2\u7ED3\u679C min()"), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("b", null, overdue1_min.toFixed(1), " \u5929"), "\u3000", overdue1_min > 0.05 ? "\u8D85\u524D \u2713" : overdue1_min < -0.05 ? "\u843D\u540E \u2717" : "\u6301\u5E73")), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row sp-fp-result sp-fp-result-opt" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u2462 \u4E50\u89C2\u7ED3\u679C max()"), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("b", null, overdue1_max.toFixed(1), " \u5929"), "\u3000", overdue1_max > 0.05 ? "\u8D85\u524D \u2713" : overdue1_max < -0.05 ? "\u843D\u540E \u2717" : "\u6301\u5E73")), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row sp-fp-note" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u8BF4\u660E"), /* @__PURE__ */ React.createElement("span", null, "\u5361\u7247\u663E\u793A\u60B2\u89C2\u503C\uFF08\u6700\u574F\u60C5\u51B5\uFF09\uFF1B\u4E50\u89C2\u503C\u4E3A\u6700\u597D\u60C5\u51B5\u3002\u4E24\u8005\u4E4B\u95F4\u662F\u771F\u5B9E\u533A\u95F4\u3002"))), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src" }, /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-title" }, "\u6570\u636E\u6765\u6E90"), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-row" }, "\u5DF2\u62CD ", shotDays, " \u5929", /* @__PURE__ */ React.createElement("span", null, "\u5F00\u673A\u65E5\u671F\u81F3\u4ECA\u7684\u65E5\u5386\u5929\u6570")), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-row" }, "\u603B\u5171 ", cycleDays, " \u5929", /* @__PURE__ */ React.createElement("span", null, "\u62CD\u6444\u671F\u914D\u7F6E \xB7 \u62CD\u6444\u5468\u671F\uFF08\u516C\u5F0F\u4E58\u6570\uFF09")), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-row" }, "\u65F6\u95F4\u8FDB\u5EA6 ", pct(timeRatio), /* @__PURE__ */ React.createElement("span", null, shotDays, " \xF7 ", cycleDays)), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-row" }, "\u9875\u6570\u8FDB\u5EA6 ", pct(pageRatio), /* @__PURE__ */ React.createElement("span", null, "\u5DF2\u5B8C\u6210 ", donePages.toFixed(1), " \u9875 \xF7 \u603B ", totalPages.toFixed(1), " \u9875")), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-row" }, "\u573A\u6B21\u8FDB\u5EA6 ", pct(sceneRatio), /* @__PURE__ */ React.createElement("span", null, "\u5DF2\u5B8C\u6210 ", doneScenes, " \u573A \xF7 \u603B ", totalScenes, " \u573A")))));
    }
    if (activeCard === "overdue2" && overdue2 != null) {
      const dailyPages = donePages / shotDays;
      const remainPages = totalPages - donePages;
      const daysNeeded = remainPages / dailyPages;
      const remainSrc = remainIsCalendar ? "\u6740\u9752\u65E5\u671F\u81F3\u4ECA\u7684\u65E5\u5386\u5929\u6570" : "\u5927\u8BA1\u5212\u4ECA\u65E5\u540E\u7684\u6392\u671F\u5929\u6570";
      const { totalHolidays, elapsedHolidays, remainHolidays, overdue2_effectiveRemain } = stats;
      const hasHolidayConfig = totalHolidays > 0;
      const remainEditMinutes = stats.shootTotalMinutes > 0 ? stats.shootTotalMinutes * lossFactor - editedMinutes : null;
      const effectiveRemain = overdue2_effectiveRemain ?? remainDays;
      const dailyNeedMinutes = remainEditMinutes != null && effectiveRemain > 0 ? remainEditMinutes / effectiveRemain : null;
      const dailyNeedPages = dailyNeedMinutes != null && pagesPerMinute != null ? dailyNeedMinutes * pagesPerMinute : null;
      return /* @__PURE__ */ React.createElement("div", { className: "sp-formula-panel" }, /* @__PURE__ */ React.createElement("div", { className: "sp-fp-head" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-title" }, "\u516C\u5F0F\u4E8C\uFF1A\u901F\u7387\u9884\u6D4B\u6CD5"), /* @__PURE__ */ React.createElement("span", { className: "sp-fp-desc" }, "\u6309\u73B0\u5728\u7684\u62CD\u6444\u901F\u5EA6\uFF0C\u5269\u4F59\u6709\u6548\u62CD\u6444\u5929\u6570\u591F\u4E0D\u591F\u62CD\u5B8C\u5269\u4F59\u5185\u5BB9")), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-cols" }, /* @__PURE__ */ React.createElement("div", { className: "sp-fp-steps" }, /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u2460 \u73B0\u5728\u7684\u901F\u5EA6"), /* @__PURE__ */ React.createElement("span", { className: "sp-fp-val" }, "\u5DF2\u5B8C\u6210 ", /* @__PURE__ */ React.createElement("b", null, donePages.toFixed(1)), " \u9875 \xF7 \u5DF2\u62CD ", /* @__PURE__ */ React.createElement("b", null, shotDays), " \u5929 = ", /* @__PURE__ */ React.createElement("b", null, dailyPages.toFixed(2), " \u9875/\u5929"))), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u2461 \u8FD8\u5269\u591A\u5C11\u5185\u5BB9"), /* @__PURE__ */ React.createElement("span", { className: "sp-fp-val" }, totalPages.toFixed(1), " \u2212 ", donePages.toFixed(1), " = ", /* @__PURE__ */ React.createElement("b", null, remainPages.toFixed(1), " \u9875"))), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u2462 \u6309\u8FD9\u4E2A\u901F\u5EA6\u8FD8\u9700"), /* @__PURE__ */ React.createElement("span", { className: "sp-fp-val" }, remainPages.toFixed(1), " \xF7 ", dailyPages.toFixed(2), " = ", /* @__PURE__ */ React.createElement("b", null, daysNeeded.toFixed(1), " \u5929"))), remainIsCalendar && hasHolidayConfig && /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row sp-fp-note" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u2463 \u6263\u9664\u5269\u4F59\u5047\u671F"), /* @__PURE__ */ React.createElement("span", null, "\u65E5\u5386\u5269\u4F59 ", /* @__PURE__ */ React.createElement("b", null, remainDays), " \u5929 \u2212 \u5269\u4F59\u5047\u671F ", /* @__PURE__ */ React.createElement("b", null, remainHolidays), " \u5929 = \u6709\u6548\u62CD\u6444 ", /* @__PURE__ */ React.createElement("b", null, effectiveRemain), " \u5929", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "0.85em", opacity: 0.7 } }, "\uFF08\u5047\u671F\u4E0D\u62CD\u620F\uFF0C\u9700\u4ECE\u5269\u4F59\u5929\u6570\u4E2D\u6263\u9664\u624D\u80FD\u51C6\u786E\u5224\u65AD\u662F\u5426\u903E\u671F\uFF09"))), remainIsCalendar && !hasHolidayConfig && /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row sp-fp-note" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u26A0 \u5047\u671F\u672A\u914D\u7F6E"), /* @__PURE__ */ React.createElement("span", null, "\u5F53\u524D\u4F7F\u7528\u65E5\u5386\u5929\u6570\uFF08\u542B\u5047\u671F\uFF09\u3002\u82E5\u62CD\u6444\u671F\u6709\u5047\u671F\uFF0C\u8BF7\u5728\u914D\u7F6E\u4E2D\u586B\u5199\u5047\u671F\u5929\u6570\uFF0C\u516C\u5F0F\u4F1A\u81EA\u52A8\u6263\u9664\u5269\u4F59\u5047\u671F\uFF0C\u7ED3\u679C\u66F4\u51C6\u786E\u3002")), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row sp-fp-result" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, remainIsCalendar && hasHolidayConfig ? "\u2464" : "\u2463", " \u7ED3\u679C"), /* @__PURE__ */ React.createElement("span", null, "\u6709\u6548\u5269\u4F59 ", /* @__PURE__ */ React.createElement("b", null, effectiveRemain), " \u5929 \u2212 \u9700\u8981 ", /* @__PURE__ */ React.createElement("b", null, daysNeeded.toFixed(1)), " \u5929 = ", /* @__PURE__ */ React.createElement("b", null, overdue2.toFixed(1), " \u5929"), "\u3000", overdue2 > 0.05 ? "\u6765\u5F97\u53CA \u2713" : overdue2 < -0.05 ? "\u6765\u4E0D\u53CA \u2717" : "\u521A\u597D")), dailyNeedPages != null && /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row sp-fp-note" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u526A\u8F91\u7EF4\u5EA6"), /* @__PURE__ */ React.createElement("span", null, "\u6BCF\u5929\u9700\u62CD ", /* @__PURE__ */ React.createElement("b", null, dailyNeedMinutes.toFixed(1)), " \u5206\u949F\u7D20\u6750 \xD7 ", pagesPerMinute.toFixed(3), " \u9875/\u5206\u949F = ", /* @__PURE__ */ React.createElement("b", null, dailyNeedPages.toFixed(1), " \u9875/\u5929"))), dailyNeedPages == null && pagesPerMinute == null && editedMinutes > 0 && /* @__PURE__ */ React.createElement("div", { className: "sp-fp-row sp-fp-note" }, /* @__PURE__ */ React.createElement("span", { className: "sp-fp-lbl" }, "\u526A\u8F91\u7EF4\u5EA6"), /* @__PURE__ */ React.createElement("span", null, "\u9700\u5728\u914D\u7F6E\u4E2D\u586B\u5199\u300C\u62CD\u6444\u603B\u5206\u949F\u6570\u300D\u540E\u81EA\u52A8\u63A8\u7B97\u6BCF\u65E5\u9700\u62CD\u9875\u6570"))), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src" }, /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-title" }, "\u6570\u636E\u6765\u6E90"), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-row" }, "\u5DF2\u5B8C\u6210 ", donePages.toFixed(1), " \u9875", /* @__PURE__ */ React.createElement("span", null, "\u987A\u573A\u8868 \xB7 \u5DF2\u62CD/\u589E\u62CD/\u5220\u573A")), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-row" }, "\u5DF2\u62CD ", shotDays, " \u5929", /* @__PURE__ */ React.createElement("span", null, "\u5F00\u673A\u65E5\u671F\u81F3\u4ECA\u7684\u65E5\u5386\u5929\u6570")), /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-row" }, "\u5269\u4F59 ", remainDays, " \u5929", /* @__PURE__ */ React.createElement("span", null, remainSrc)), hasHolidayConfig && /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-row" }, "\u5269\u4F59\u5047\u671F ", remainHolidays, " \u5929", /* @__PURE__ */ React.createElement("span", null, "\u914D\u7F6E \xB7 \u603B\u5047\u671F", totalHolidays, "\u5929 \u2212 \u5DF2\u8FC7", elapsedHolidays, "\u5929")), lossFactor < 1 && /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-row" }, "\u635F\u8017\u7CFB\u6570 ", lossFactor, /* @__PURE__ */ React.createElement("span", null, "\u914D\u7F6E \xB7 \u526A\u8F91\u635F\u8017\u7CFB\u6570")), pagesPerMinute != null && /* @__PURE__ */ React.createElement("div", { className: "sp-fp-src-row" }, pagesPerMinute.toFixed(3), " \u9875/\u5206\u949F", /* @__PURE__ */ React.createElement("span", null, "\u76EE\u6807\u603B\u5206\u949F\u6570 ", stats.shootTotalMinutes, " \xF7 \u603B\u9875\u6570 ", totalPages.toFixed(1))))));
    }
    return null;
  })(), chartData ? /* @__PURE__ */ React.createElement("div", { className: "sp-charts-grid" }, /* @__PURE__ */ React.createElement(
    BarChart,
    {
      title: "\u5360\u6BD4\u8FDB\u5EA6",
      subtitle: "\u5404\u7EF4\u5EA6\u5B8C\u6210\u767E\u5206\u6BD4",
      groups: chartData.chart1.labels,
      datasets: chartData.chart1.datasets,
      yLabel: "%",
      yMax: 100
    }
  ), /* @__PURE__ */ React.createElement(
    BarChart,
    {
      title: "\u6570\u503C\u5BF9\u6BD4",
      subtitle: "\u8BA1\u5212 vs \u5B9E\u9645\u5B8C\u6210",
      groups: chartData.chart2.groups,
      datasets: chartData.chart2.datasets,
      yLabels: { left: "\u573A", right: "\u9875" },
      dualScale: true
    }
  ), /* @__PURE__ */ React.createElement(
    BarChart,
    {
      title: "\u65E5\u5747\u5BF9\u6BD4",
      subtitle: "\u8BA1\u5212 / \u5B9E\u9645 / \u672A\u6765\u9700\u5B8C\u6210",
      groups: chartData.chart3.groups,
      dimGroups: chartData.chart3.dimGroups,
      datasets: chartData.chart3.datasets,
      dimTabs: chartData.chart3.dimTabs,
      yLabel: "\u65E5\u5747\u6570\u91CF",
      yLabels: { scene: "\u573A/\u5929", page: "\u9875/\u5929" },
      wrapPassed: chartData.wrapPassed
    }
  )) : /* @__PURE__ */ React.createElement("div", { className: "db-placeholder", style: { marginTop: 24 } }, /* @__PURE__ */ React.createElement("span", null, "\u6682\u65E0\u6570\u636E\uFF0C\u8BF7\u5148\u914D\u7F6E\u5F00\u673A\u65E5\u671F\u5E76\u5728\u5927\u8BA1\u5212\u4E2D\u5B89\u6392\u62CD\u6444\u65E5")), /* @__PURE__ */ React.createElement("div", { className: "sp-pie-row" }, /* @__PURE__ */ React.createElement("div", { className: "sp-pie-card" }, spCastData.data.length > 0 ? /* @__PURE__ */ React.createElement(
    PieChart,
    {
      title: "\u89D2\u8272\u7B7E\u7EA6\u72B6\u6001",
      subtitle: `\u5171 ${spCastData.total} \u4E2A\u89D2\u8272`,
      data: spCastData.data,
      labels: spCastData.labels,
      colors: spCastData.colors,
      textColors: CAST_STATUS_TEXT,
      rolesBySlice: spCastData.rolesBySlice,
      onSliceClick: handleSpCastSliceClick
    }
  ) : /* @__PURE__ */ React.createElement("div", { className: "db-chart-empty" }, /* @__PURE__ */ React.createElement("div", { className: "db-chart-title" }, "\u89D2\u8272\u7B7E\u7EA6\u72B6\u6001"), /* @__PURE__ */ React.createElement("div", { className: "db-empty-msg" }, "\u6682\u65E0\u89D2\u8272\u6570\u636E"))), /* @__PURE__ */ React.createElement("div", { className: "sp-pie-card" }, spLocationData.data.length > 0 ? /* @__PURE__ */ React.createElement(
    PieChart,
    {
      title: "\u573A\u666F\u843D\u5B9E\u72B6\u6001",
      subtitle: spLocationData.naScenes > 0 ? `\u5171 ${spLocationData.totalScenes} \u4E2A\u4E3B\u573A\u666F\uFF08\u542B ${spLocationData.naScenes} \u4E2A\u65E0\u6548\uFF09` : `\u5171 ${spLocationData.totalScenes} \u4E2A\u4E3B\u573A\u666F`,
      data: spLocationData.data,
      labels: spLocationData.labels,
      colors: spLocationData.colors,
      textColors: LOCATION_STATUS_TEXT,
      rolesBySlice: spLocationData.scenesBySlice,
      onSliceClick: handleSpLocationSliceClick,
      hideCenterLabel: true,
      hideCount: true,
      sceneMode: true
    }
  ) : /* @__PURE__ */ React.createElement("div", { className: "db-chart-empty" }, /* @__PURE__ */ React.createElement("div", { className: "db-chart-title" }, "\u573A\u666F\u843D\u5B9E\u72B6\u6001"), /* @__PURE__ */ React.createElement("div", { className: "db-empty-msg" }, "\u6682\u65E0\u573A\u666F\u6570\u636E"))))), showConfig && /* @__PURE__ */ React.createElement(
    ShootingConfigModal,
    {
      cfg,
      schedule,
      autoPpm: stats && !stats.notStarted && stats.ppmAuto != null ? { value: stats.ppmAuto, srcMinutes: stats.ppmSrcMinutes, srcPages: stats.ppmSrcPages } : null,
      onSave: handleSaveConfig,
      onClose: () => setShowConfig(false)
    }
  ));
}
function DashboardView({ roleSchedule, master, schedule, profile, locationStatus, productionReports, viewStyles, dispatch, setTab, zoom, onZoom }) {
  const [subTab, setSubTab] = useState("preproduction");
  const [showDateModal, setShowDateModal] = useState(false);
  const [showShootConfig, setShowShootConfig] = useState(false);
  const shootStartDate = viewStyles?.shootingStartDate || "";
  const handleSaveDate = (date) => {
    dispatch({ type: "PATCH_VIEW_STYLES", patch: { shootingStartDate: date } });
  };
  return /* @__PURE__ */ React.createElement("div", { className: "dashboard-view" }, /* @__PURE__ */ React.createElement("div", { className: "db-topbar" }, /* @__PURE__ */ React.createElement("div", { className: "db-subtabs" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      className: `db-subtab${subTab === "preproduction" ? " active" : ""}`,
      onClick: () => setSubTab("preproduction")
    },
    "\u7B79\u5907\u671F"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: `db-subtab${subTab === "shooting" ? " active" : ""}`,
      onClick: () => setSubTab("shooting")
    },
    "\u62CD\u6444\u671F"
  )), subTab === "preproduction" && /* @__PURE__ */ React.createElement("button", { className: "db-config-btn", onClick: () => setShowDateModal(true) }, /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 20 20", fill: "none", xmlns: "http://www.w3.org/2000/svg", width: "14", height: "14" }, /* @__PURE__ */ React.createElement("rect", { x: "3", y: "4", width: "14", height: "13", rx: "2", stroke: "currentColor", strokeWidth: "1.6" }), /* @__PURE__ */ React.createElement("path", { d: "M3 8h14M7 2v3M13 2v3", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round" })), "\u7B79\u5907\u671F\u8BBE\u7F6E"), subTab === "shooting" && /* @__PURE__ */ React.createElement("button", { className: "db-config-btn", onClick: () => setShowShootConfig(true) }, /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 20 20", fill: "none", xmlns: "http://www.w3.org/2000/svg", width: "14", height: "14" }, /* @__PURE__ */ React.createElement("path", { d: "M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round" }), /* @__PURE__ */ React.createElement("path", { d: "M10 2v1.5M10 16.5V18M3.22 5.22l1.06 1.06M15.72 13.72l1.06 1.06M2 10h1.5M16.5 10H18M3.22 14.78l1.06-1.06M15.72 6.28l1.06-1.06", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round" })), "\u62CD\u6444\u671F\u914D\u7F6E"), onZoom && /* @__PURE__ */ React.createElement("div", { className: "palette-zoom", style: { marginLeft: "auto" } }, /* @__PURE__ */ React.createElement("button", { className: "zoom-btn", onClick: () => onZoom((z) => Math.max(60, z - 10)), disabled: zoom <= 60, title: "\u7F29\u5C0F" }, "\uFF0D"), /* @__PURE__ */ React.createElement("span", { className: "zoom-label", onClick: () => onZoom(100), title: "\u70B9\u51FB\u91CD\u7F6E\u4E3A 100%" }, zoom, "%"), /* @__PURE__ */ React.createElement("button", { className: "zoom-btn", onClick: () => onZoom((z) => Math.min(150, z + 10)), disabled: zoom >= 150, title: "\u653E\u5927" }, "\uFF0B"))), subTab === "preproduction" && /* @__PURE__ */ React.createElement(
    PreProductionTab,
    {
      roleSchedule,
      master,
      profile,
      locationStatus,
      setTab,
      shootStartDate,
      onOpenDateModal: () => setShowDateModal(true)
    }
  ), subTab === "shooting" && /* @__PURE__ */ React.createElement(
    ShootingPeriodTab,
    {
      master,
      schedule,
      productionReports,
      viewStyles,
      dispatch,
      showConfig: showShootConfig,
      setShowConfig: setShowShootConfig,
      roleSchedule,
      profile,
      locationStatus,
      setTab
    }
  ), showDateModal && /* @__PURE__ */ React.createElement(
    ShootDateModal,
    {
      current: shootStartDate,
      onSave: handleSaveDate,
      onClose: () => setShowDateModal(false)
    }
  ));
}
