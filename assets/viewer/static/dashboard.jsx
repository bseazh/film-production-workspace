// ---------------------------------------------------------------------------
// DashboardView — 预警面板
// ---------------------------------------------------------------------------

// Display labels (with ·) — these are what the user sees
const CAST_STATUS_DISPLAY = ["未定", "已提报·沟通中", "已提报·有意向", "已定·未签", "已定·已签", "已杀青"];

// Normalize any stored value to a display label
// Data may be stored with or without the middle dot (·)
const normalizeCastStatus = (raw) => {
  if (!raw) return "未定";
  // exact match first
  if (CAST_STATUS_DISPLAY.includes(raw)) return raw;
  // try adding dots: "已定已签" → "已定·已签"
  const withDot = raw.replace(/^(已定)(已签|未签)$/, "已定·$2");
  if (CAST_STATUS_DISPLAY.includes(withDot)) return withDot;
  // already has dot but different form — just return as-is if in list, else 未定
  return CAST_STATUS_DISPLAY.includes(raw) ? raw : "未定";
};

const CAST_STATUS_COLORS = {
  "未定":          "#94a3b8",
  "已提报·沟通中": "#fbbf24",
  "已提报·有意向": "#f97316",
  "已定·未签":     "#3b82f6",
  "已定·已签":     "#10b981",
  "已杀青":        "#7c3aed",
};

const LOCATION_STATUS_COLORS = {
  "未定":   "#94a3b8",
  "已提报": "#fbbf24",
  "已定":   "#10b981",
  "已杀景": "#7c3aed",
  "无效":   "#e2e8f0",
};

const CAST_STATUS_TEXT = {
  "未定":          "#475569",
  "已提报·沟通中": "#92400e",
  "已提报·有意向": "#9a3412",
  "已定·未签":     "#1e40af",
  "已定·已签":     "#065f46",
  "已杀青":        "#4c1d95",
};

const LOCATION_STATUS_TEXT = {
  "未定":   "#475569",
  "已提报": "#92400e",
  "已定":   "#065f46",
  "已杀景": "#4c1d95",
  "无效":   "#94a3b8",
};

const LOCATION_STATUS_ORDER = ["未定", "已提报", "已定", "已杀景", "无效"];

// ---------------------------------------------------------------------------
// ColorDot — plain solid circle legend swatch
// ---------------------------------------------------------------------------
function ColorDot({ color }) {
  return React.createElement("span", {
    style: {
      display: "inline-block",
      width: 12,
      height: 12,
      borderRadius: "50%",
      background: color,
      flexShrink: 0,
    }
  });
}

// ---------------------------------------------------------------------------
// PieChart — wraps a Chart.js canvas + custom legend
// ---------------------------------------------------------------------------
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

    // 保证极小扇区可见：最小占总量的 3%（约 11°），图例仍显示原始值
    const rawTotal = data.reduce((a, b) => a + b, 0);
    const minShare = 0.03;
    const chartData = rawTotal > 0
      ? data.map((v) => Math.max(v, rawTotal * minShare))
      : data;

    // Style F for pie: radial gradient inner-fade → outer-deep per slice
    function hexToRgbPie(hex) {
      var h = hex.slice(0, 7);
      var n = parseInt(h.slice(1), 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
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
          g.addColorStop(0,   "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.15)");
          g.addColorStop(0.4, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.55)");
          g.addColorStop(1,   "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",1)");
          c.save();
          c.beginPath();
          c.arc(cx, cy, outer, arc.startAngle, arc.endAngle);
          c.arc(cx, cy, inner, arc.endAngle, arc.startAngle, true);
          c.closePath();
          c.clip();
          c.fillStyle = g;
          c.fillRect(cx - outer, cy - outer, outer * 2, outer * 2);
          // dim non-hovered slices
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
          backgroundColor: colors.map(function() { return "rgba(0,0,0,0)"; }),
          borderColor: "#ffffff",
          borderWidth: 3,
          hoverOffset: 12,
          hoverBorderWidth: 3,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "52%",
        onHover: (evt, elements) => { setIsHovered(elements.length > 0); },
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
                const count = data[idx];  // 原始值，不用撑大后的 chartData
                const total = rawTotal;
                const pct = total ? Math.round(count / total * 100) : 0;
                const roles = rolesBySlice ? rolesBySlice[idx] : null;
                const displayCount = (sceneMode && roles) ? roles.length : count;
                const unit = sceneMode ? "个主场景" : "个";
                const lines = [`  ${displayCount} ${unit}（${pct}%）`];
                if (roles && roles.length) {
                  roles.slice(0, 8).forEach((r) => lines.push(`  · ${r}`));
                  if (roles.length > 8) lines.push(`  … 共 ${roles.length} 个`);
                }
                return lines;
              },
            },
          },
        },
        onClick: (evt, elements) => {
          if (!elements.length || !onSliceClick) return;
          onSliceClick(elements[0].index);
        },
      },
      plugins: [patternPlugin],
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [data, labels, colors, rolesBySlice, onSliceClick]);

  const total = data.reduce((a, b) => a + b, 0);

  return (
    <div className="db-chart-card">
      <div className="db-chart-header">
        <div className="db-chart-title">{title}</div>
        {subtitle && <div className="db-chart-subtitle">{subtitle}</div>}
      </div>
      <div className="db-chart-body">
        <div className="db-chart-canvas-wrap">
          <canvas ref={canvasRef} />
          {!hideCenterLabel && !isHovered && (
            <div className="db-chart-center-label">
              <span className="db-center-num">{total}</span>
              <span className="db-center-unit">个</span>
            </div>
          )}
        </div>
        <div className="db-legend">
          {labels.map((lbl, i) => {
            const pct = total ? Math.round(data[i] / total * 100) : 0;
            const tc = textColors ? textColors[lbl] : "#374151";
            return (
              <div key={lbl} className="db-legend-row">
                <ColorDot color={colors[i]} />
                <span className="db-legend-label">{lbl}</span>
                {!hideCount && <span className="db-legend-count" style={{ color: tc }}>{data[i]}</span>}
                <span className="db-legend-pct">{pct}%</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="db-chart-hint">点击扇区可跳转</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// PreProductionTab — 筹备期
// ---------------------------------------------------------------------------
function PreProductionTab({ roleSchedule, master, profile, locationStatus, setTab, shootStartDate, onOpenDateModal }) {
  // --- 开机日期 / 剩余天数 ---
  const dateInfo = useMemo(() => {
    if (!shootStartDate) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [ty, tm, td] = shootStartDate.split("-").map(Number);
    const target = new Date(ty, tm - 1, td);
    const diff = Math.round((target - today) / 86400000);
    return {
      label: `${target.getFullYear()}年${target.getMonth() + 1}月${target.getDate()}日`,
      weekday: ["周日","周一","周二","周三","周四","周五","周六"][target.getDay()],
      daysLeft: diff,
      isPast: diff < 0,
      isToday: diff === 0,
    };
  }, [shootStartDate]);
  // --- 角色签约状态 ---
  // Source of truth: profile.columns with type="role" (all roles in the project)
  // castStatus comes from roleSchedule.roles, keyed by role column id
  const castData = useMemo(() => {
    // Build a lookup: role label → castStatus (normalized display label)
    // roleSchedule.roles uses random IDs (r_xxxxx), profile.columns uses role_<name>
    // The only reliable join key is the label (role name)
    const statusByLabel = {};
    (roleSchedule?.roles || []).forEach((r) => {
      const lbl = (r.label || "").trim();
      if (lbl) statusByLabel[lbl] = normalizeCastStatus(r.castStatus);
    });

    // All role columns from profile = every role in the project
    const roleCols = (profile?.columns || []).filter((c) => c.type === "role");

    const counts = {};
    const rolesByStatus = {};
    CAST_STATUS_DISPLAY.forEach((s) => { counts[s] = 0; rolesByStatus[s] = []; });

    roleCols.forEach((col) => {
      const lbl = (col.label || col.id || "").trim();
      const status = statusByLabel[lbl] || "未定";
      counts[status]++;
      rolesByStatus[status].push(lbl);
    });

    const labels = CAST_STATUS_DISPLAY.filter((s) => counts[s] > 0);
    const data = labels.map((s) => counts[s]);
    const colors = labels.map((s) => CAST_STATUS_COLORS[s]);
    const rolesBySlice = labels.map((s) => rolesByStatus[s]);
    return { labels, data, colors, rolesBySlice, total: roleCols.length };
  }, [roleSchedule, profile]);

  // --- 场地勘景状态 ---
  const locationData = useMemo(() => {
    const rows = (master?.rows || []).filter((r) => {
      const status = (r.fields?.status || "").trim();
      return status !== "废" && status !== "废弃";
    });

    // Count every scene row individually (not deduplicated by location).
    // The locationStatus key follows the same rule as master.jsx:
    // non-empty location → "location::<location>"; otherwise → "scene::subscene"
    const counts = {};
    const scenesByStatus = {};
    LOCATION_STATUS_ORDER.forEach((s) => { counts[s] = 0; scenesByStatus[s] = new Set(); });
    rows.forEach((r) => {
      const scene = r.fields?.scene || "";
      const subscene = r.fields?.subscene || "";
      const loc = (r.fields?.location || "").trim();
      const key = loc ? `location::${loc}` : `${scene}::${subscene}`;
      const rawStatus = (locationStatus && locationStatus[key]) || "未定";
      // migrate legacy "不适用" → "无效"
      const status = rawStatus === "不适用" ? "无效" : rawStatus;
      if (counts[status] !== undefined) counts[status]++;
      else counts["未定"]++;
      // collect main scene name for tooltip
      const mainScene = scene.trim();
      if (mainScene) {
        const bucket = counts[status] !== undefined ? status : "未定";
        (scenesByStatus[bucket] || (scenesByStatus[bucket] = new Set())).add(mainScene);
      }
    });

    const naCount = counts["无效"] || 0;
    const total = rows.length;           // all non-discarded scenes
    const effective = total - naCount;   // scenes that need scouting

    // Include "已杀景" in chart; exclude "无效" from pie (show as subtitle note)
    const chartStatuses = ["未定", "已提报", "已定", "已杀景"];
    const labels = chartStatuses.filter((s) => counts[s] > 0);
    const data = labels.map((s) => counts[s]);
    const colors = labels.map((s) => LOCATION_STATUS_COLORS[s]);
    const scenesBySlice = labels.map((s) => Array.from(scenesByStatus[s] || []));
    // total unique main scenes across all statuses (for subtitle)
    const allScenes = new Set();
    LOCATION_STATUS_ORDER.forEach((s) => (scenesByStatus[s] || new Set()).forEach((v) => allScenes.add(v)));
    const naScenes = scenesByStatus["无效"] ? scenesByStatus["无效"].size : 0;
    return { labels, data, colors, scenesBySlice, total, effective, naCount, totalScenes: allScenes.size, naScenes };
  }, [master, locationStatus]);

  const handleCastSliceClick = useCallback((idx) => {
    try { localStorage.setItem("fpw:rolesView:mode", "castSchedule"); } catch {}
    setTab("roles");
  }, [setTab]);

  const handleLocationSliceClick = useCallback(() => {
    setTab("byScene");
  }, [setTab]);

  return (
    <div className="pp-quad-grid">
      {/* 左上：开机日期 */}
      <div
        className="pp-quad-card pp-quad-date"
        onClick={onOpenDateModal}
        title={shootStartDate ? "点击修改开机日期" : "点击设置开机日期"}
      >
        <div className="pp-quad-bg pp-quad-bg-date" />
        <div className="pp-quad-inner">
          <div className="pp-quad-label">
            <span className="pp-quad-icon">📅</span>开机日期
          </div>
          {dateInfo ? (
            <>
              <div className="pp-quad-date-main">{dateInfo.label}</div>
              <div className="pp-quad-date-sub">{dateInfo.weekday}</div>
            </>
          ) : (
            <div className="pp-quad-date-empty">点击设置 →</div>
          )}
        </div>
      </div>

      {/* 右上：剩余天数 */}
      <div
        className={`pp-quad-card pp-quad-count ${
          dateInfo?.isPast ? "pp-quad-past" :
          dateInfo?.isToday ? "pp-quad-today" : "pp-quad-future"
        }`}
        onClick={onOpenDateModal}
        title={shootStartDate ? "点击修改开机日期" : "点击设置开机日期"}
      >
        <div className="pp-quad-bg pp-quad-bg-count" />
        <div className="pp-quad-inner">
          <div className="pp-quad-label">
            <span className="pp-quad-icon">⏳</span>
            {dateInfo?.isPast ? "已开机" : dateInfo?.isToday ? "今日开机" : "距开机"}
          </div>
          {dateInfo ? (
            dateInfo.isToday ? (
              <div className="pp-quad-count-today">🎬</div>
            ) : (
              <div className="pp-quad-count-main">
                <span className="pp-quad-count-num">{Math.abs(dateInfo.daysLeft)}</span>
                <span className="pp-quad-count-unit">天</span>
              </div>
            )
          ) : (
            <div className="pp-quad-date-empty">—</div>
          )}
          {dateInfo && !dateInfo.isToday && (
            <div className="pp-quad-count-sub">
              {dateInfo.isPast ? "前已开机" : "后开机"}
            </div>
          )}
        </div>
      </div>

      {/* 左下：角色签约状态饼图 */}
      <div className="pp-quad-card pp-quad-chart pp-quad-cast">
        <div className="pp-quad-bg pp-quad-bg-cast" />
        <div className="pp-quad-inner pp-quad-chart-inner">
          {castData.data.length > 0 ? (
            <PieChart
              title="角色签约状态"
              subtitle={`共 ${castData.total} 个角色`}
              data={castData.data}
              labels={castData.labels}
              colors={castData.colors}
              textColors={CAST_STATUS_TEXT}
              rolesBySlice={castData.rolesBySlice}
              onSliceClick={handleCastSliceClick}
            />
          ) : (
            <div className="db-chart-empty pp-quad-empty">
              <div className="db-chart-title">角色签约状态</div>
              <div className="db-empty-msg">暂无角色数据</div>
            </div>
          )}
        </div>
      </div>

      {/* 右下：场地勘景状态饼图 */}
      <div className="pp-quad-card pp-quad-chart pp-quad-loc">
        <div className="pp-quad-bg pp-quad-bg-loc" />
        <div className="pp-quad-inner pp-quad-chart-inner">
          {locationData.data.length > 0 ? (
            <PieChart
              title="场景落实状态"
              subtitle={locationData.naScenes > 0
                ? `共 ${locationData.totalScenes} 个主场景（含 ${locationData.naScenes} 个无效）`
                : `共 ${locationData.totalScenes} 个主场景`}
              data={locationData.data}
              labels={locationData.labels}
              colors={locationData.colors}
              textColors={LOCATION_STATUS_TEXT}
              rolesBySlice={locationData.scenesBySlice}
              onSliceClick={handleLocationSliceClick}
              hideCenterLabel={true}
              hideCount={true}
              sceneMode={true}
            />
          ) : (
            <div className="db-chart-empty pp-quad-empty">
              <div className="db-chart-title">场景落实状态</div>
              <div className="db-empty-msg">暂无场景数据</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ShootDateModal — calendar picker popup
// ---------------------------------------------------------------------------
function ShootDateModal({ current, onSave, onClose }) {
  const [val, setVal] = useState(current || "");

  const handleKey = (e) => {
    if (e.key === "Escape") onClose();
  };

  return (
    <div className="sdm-overlay sdm-overlay-center" onClick={onClose} onKeyDown={handleKey}>
      <div className="sdm-box" onClick={(e) => e.stopPropagation()}>
        <div className="sdm-title">设置开机日期</div>
        <input
          type="date"
          className="sdm-input"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          autoFocus
        />
        <div className="sdm-actions">
          <button className="sdm-btn sdm-cancel" onClick={onClose}>取消</button>
          {current && (
            <button className="sdm-btn sdm-clear" onClick={() => { onSave(""); onClose(); }}>清除</button>
          )}
          <button
            className="sdm-btn sdm-save"
            disabled={!val}
            onClick={() => { if (val) { onSave(val); onClose(); } }}
          >确定</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ShootDatePanel — the two stat cards + config button
// ---------------------------------------------------------------------------
function ShootDatePanel({ shootStartDate, onOpenModal }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let daysLeft = null;
  let dateLabel = null;
  let isPast = false;

  if (shootStartDate) {
    const [ty, tm, td] = shootStartDate.split("-").map(Number);
    const target = new Date(ty, tm - 1, td);
    const diff = Math.round((target - today) / 86400000);
    daysLeft = diff;
    isPast = diff < 0;
    const d = target;
    dateLabel = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  }

  return (
    <div className="sdp-wrap">
      {shootStartDate ? (
        <>
          <div className={`sdp-card sdp-date`} onClick={onOpenModal} title="点击修改开机日期">
            <div className="sdp-card-label">开机日期</div>
            <div className="sdp-card-value">{dateLabel}</div>
          </div>
          <div className={`sdp-card sdp-countdown ${isPast ? "sdp-past" : daysLeft === 0 ? "sdp-today" : "sdp-future"}`} onClick={onOpenModal} title="点击修改开机日期">
            <div className="sdp-card-label">{isPast ? "已开机" : daysLeft === 0 ? "今日开机" : "距开机"}</div>
            <div className="sdp-card-value">
              {daysLeft === 0 ? "🎬" : (
                <><span className="sdp-num">{Math.abs(daysLeft)}</span><span className="sdp-unit">天</span></>
              )}
            </div>
          </div>
        </>
      ) : (
        <button className="sdp-set-btn" onClick={onOpenModal}>
          <span className="sdp-set-icon">📅</span>设置开机日期
        </button>
      )}
      <button className="sdp-gear" onClick={onOpenModal} title="设置开机日期">⚙</button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ShootingConfigModal — 拍摄期配置弹窗
// ---------------------------------------------------------------------------
function ShootingConfigModal({ cfg, schedule, autoPpm, onSave, onClose }) {
  const [dateVal,      setDateVal]      = useState(cfg.shootingStartDate || "");
  const [cycleVal,     setCycleVal]     = useState(cfg.shootCycleDays    != null ? String(cfg.shootCycleDays)    : "");
  const [minutesVal,   setMinutesVal]   = useState(cfg.shootTotalMinutes != null ? String(cfg.shootTotalMinutes) : "");
  const [wrapVal,      setWrapVal]      = useState(cfg.shootWrapDate || "");
  const [wrapManual,   setWrapManual]   = useState(false);
  const [lossVal,          setLossVal]          = useState("1");
  const [hasHoliday,       setHasHoliday]       = useState((cfg.totalHolidayDays ?? 0) > 0);
  const [holidayVal,       setHolidayVal]       = useState(cfg.totalHolidayDays   != null ? String(cfg.totalHolidayDays)   : "0");
  const [elapsedHolidayVal, setElapsedHolidayVal] = useState(cfg.elapsedHolidayDays != null ? String(cfg.elapsedHolidayDays) : "0");

  const calcAutoWrap = (start, cycle) => {
    if (!start || !cycle || isNaN(parseInt(cycle)) || parseInt(cycle) <= 0) return "";
    const [y, m, day] = start.split("-").map(Number);
    const d = new Date(y, m - 1, day);
    d.setDate(d.getDate() + parseInt(cycle) - 1);
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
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

  const handleKey  = (e) => { if (e.key === "Escape") onClose(); };
  const handleSave = () => {
    const cycle   = cycleVal   === "" ? null : parseInt(cycleVal,   10);
    const minutes = minutesVal === "" ? null : parseInt(minutesVal, 10);
    const loss    = lossVal    === "" ? null : parseFloat(lossVal);
    const holiday = !hasHoliday ? 0 : (holidayVal === "" ? 0 : parseInt(holidayVal, 10));
    const elapsed = !hasHoliday ? 0 : (elapsedHolidayVal === "" ? 0 : parseInt(elapsedHolidayVal, 10));
    onSave({
      shootingStartDate:  dateVal || null,
      shootCycleDays:     isNaN(cycle)   ? null : cycle,
      shootTotalMinutes:  isNaN(minutes) ? null : minutes,
      shootWrapDate:      wrapVal  || null,
      editLossFactor:     1,
      totalHolidayDays:   isNaN(holiday) ? 0 : Math.max(0, holiday),
      elapsedHolidayDays: isNaN(elapsed) ? 0 : Math.max(0, elapsed),
    });
    onClose();
  };

  return (
    <div className="sdm-overlay sdm-overlay-center" onClick={onClose} onKeyDown={handleKey}>
      <div className="sdm-box scm-box" onClick={(e) => e.stopPropagation()}>
        <div className="sdm-title">拍摄期配置</div>

        {/* 开机日期 / 拍摄周期 / 杀青日期 — 横排三列 */}
        <div className="scm-row3">
          <div className="scm-field">
            <label className="scm-label">开机日期</label>
            <input type="date" className="sdm-input" value={dateVal}
              onChange={(e) => handleDateChange(e.target.value)} autoFocus />
          </div>
          <div className="scm-field">
            <label className="scm-label">拍摄周期（天）</label>
            <input type="number" className="sdm-input scm-number" value={cycleVal}
              min="1" max="999" placeholder="不含假期"
              onChange={(e) => handleCycleChange(e.target.value)} />
          </div>
          <div className="scm-field">
            <label className="scm-label">杀青日期</label>
            <div className="scm-wrap-row">
              <input type="date" className="sdm-input scm-wrap-input" value={wrapVal}
                onChange={(e) => handleWrapChange(e.target.value)} />
              {wrapManual && (
                <button className="scm-reset-btn" onClick={handleResetWrap} title="重置为开机日期＋拍摄周期">↺</button>
              )}
            </div>
            {!wrapManual && dateVal && cycleVal && wrapVal && (
              <span className="scm-hint">已根据开机日期＋拍摄周期自动推算</span>
            )}
          </div>
        </div>

        <div className="scm-field scm-holiday-toggle-row">
          <span className="scm-label">假期</span>
          <button
            className={`scm-toggle-btn${hasHoliday ? " scm-toggle-on" : ""}`}
            onClick={() => setHasHoliday(!hasHoliday)}
          >
            {hasHoliday ? "有假期 ▲" : "无假期 ▼（点击展开）"}
          </button>
        </div>

        {hasHoliday && (
          <>
            <div className="scm-field">
              <label className="scm-label">总假期天数</label>
              <input type="number" className="sdm-input scm-number" value={holidayVal}
                min="0" max="999" placeholder="整个拍摄期的假期总天数"
                onChange={(e) => setHolidayVal(e.target.value)} />
              <span className="scm-hint">整个拍摄期内所有假期天数之和（不含拍摄日）</span>
            </div>
            <div className="scm-field">
              <label className="scm-label">已过假期天数</label>
              <input type="number" className="sdm-input scm-number" value={elapsedHolidayVal}
                min="0" max="999" placeholder="截至今日已过的假期天数"
                onChange={(e) => setElapsedHolidayVal(e.target.value)} />
              <span className="scm-hint">截至今日，已经过去的假期天数（用于推算剩余假期）</span>
            </div>
          </>
        )}

        <div className="scm-field">
          <label className="scm-label">拍摄总分钟数</label>
          <input type="number" className="sdm-input scm-number" value={minutesVal}
            min="1" placeholder="例如 4500"
            onChange={(e) => setMinutesVal(e.target.value)} />
        </div>

        <div className="scm-section-label">剪辑参数</div>

        {autoPpm != null && (
          <div className="scm-derived-section">
            <div className="scm-derived-row">
              <span className="scm-derived-label">每分钟素材折合页数</span>
              <span className="scm-derived-val">{autoPpm.value.toFixed(3)} 页/分钟</span>
            </div>
            <div className="scm-derived-row">
              <span className="scm-derived-label scm-derived-label-sm">= {autoPpm.srcMinutes} 分钟 ÷ {autoPpm.srcPages?.toFixed(1)} 页</span>
              <span></span>
            </div>
          </div>
        )}

        <div className="sdm-actions">
          <button className="sdm-btn sdm-cancel" onClick={onClose}>取消</button>
          <button className="sdm-btn sdm-save" onClick={handleSave}>确定</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// BarChart — grouped bar chart via Chart.js
// Hover info shown in a panel BELOW the chart (no floating tooltip overlay).
//
// Optional dimTabs prop: [{ key, label }, ...]
//   When provided, a tab strip appears in the card header.
//   Each dataset must have dimData: { [key]: { data, tooltips, sources } }
//   instead of top-level data/tooltips/sources.
// ---------------------------------------------------------------------------
function BarChart({ groups, dimGroups, datasets, title, subtitle, yLabel, yLabels, yMax, dimTabs, wrapPassed, dualScale }) {
  const canvasRef  = useRef(null);
  const chartRef   = useRef(null);
  const [hoverInfo, setHoverInfo] = useState(null);
  const [pinnedInfo, setPinnedInfo] = useState(null);
  const [activeDim, setActiveDim] = useState(dimTabs ? dimTabs[0].key : null);
  const effectiveYLabel = (dimTabs && yLabels && activeDim && yLabels[activeDim]) ? yLabels[activeDim] : yLabel;
  const activeInfo = pinnedInfo || hoverInfo;

  // Per-dim groups (optional) — falls back to global groups
  const activeGroups = (dimGroups && activeDim && dimGroups[activeDim]) ? dimGroups[activeDim] : groups;

  // Resolve the active slice of each dataset
  const activeDatasets = useMemo(() => {
    if (!dimTabs) return datasets;
    return datasets.map((ds) => {
      const slice = (ds.dimData && ds.dimData[activeDim]) || {};
      return {
        label:    ds.label,
        color:    ds.color,
        yAxisID:  ds.yAxisID,
        data:     slice.data     || [],
        tooltips: slice.tooltips || [],
        sources:  slice.sources  || [],
      };
    });
  }, [datasets, dimTabs, activeDim]);

  useEffect(() => {
    if (!canvasRef.current || !window.Chart) return;
    if (chartRef.current) { chartRef.current.destroy(); chartRef.current = null; }

    const ctx = canvasRef.current.getContext("2d");
    const canvasH = canvasRef.current.offsetHeight || 240;

    // Style F: top-deep bottom-fade gradient per bar, with hover dimming
    var fadePlugin = {
      id: "fadeOverlay",
      afterDatasetsDraw: function(chart) {
        var c = chart.ctx;
        // detect hovered bar index from Chart.js active elements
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

            var props = bar.getProps(["x","y","width","height","base"], true);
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

            // F style: top full opacity → bottom fade out
            var g = c.createLinearGradient(0, by, 0, by + bh);
            g.addColorStop(0,    base + "ff");
            g.addColorStop(0.55, base + "cc");
            g.addColorStop(1,    base + "44");
            c.fillStyle = g;
            c.fillRect(left, by, bw, bh);

            // hover: dim non-active bars with white overlay
            if (hoveredIdx !== -1 && barIdx !== hoveredIdx) {
              c.fillStyle = "rgba(255,255,255,0.52)";
              c.fillRect(left, by, bw, bh);
            }

            c.restore();

            // Value label above bar
            var numLabel = typeof val === "number" && !Number.isInteger(val)
              ? val.toFixed(val < 10 ? 2 : 1)
              : String(val);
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
          var colors = Array.isArray(ds.color) ? ds.color : activeGroups.map(function() { return ds.color; });
          return {
            label: ds.label,
            data: ds.data,
            yAxisID: ds.yAxisID || "y",
            _rawColors: Array.isArray(ds.color) ? ds.color : ds.color,
            backgroundColor: colors.map(function() { return "rgba(0,0,0,0)"; }),
            borderColor: colors.map(function(c) { return c + "99"; }),
            borderWidth: 1.5,
            borderRadius: { topLeft: 7, topRight: 7, bottomLeft: 0, bottomRight: 0 },
            borderSkipped: false,
            barPercentage: 0.95,
            categoryPercentage: dualScale ? 0.95 : 0.55,
          };
        }),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        skipNull: true,
        interaction: { mode: "index", intersect: false },
        onHover: function(evt, elements) {
          if (pinnedInfo) return;
          if (!elements || elements.length === 0) { setHoverInfo(null); return; }
          var barIdx = elements[0].index;
          var rows = activeDatasets
            .filter(function(ds) { return ds.data[barIdx] != null; })
            .map(function(ds) {
              return {
                label:   ds.label,
                value:   ds.data[barIdx],
                formula: ds.tooltips && ds.tooltips[barIdx],
                source:  ds.sources  && ds.sources[barIdx],
                color:   Array.isArray(ds.color) ? ds.color[barIdx] : ds.color,
              };
            });
          setHoverInfo({ groupLabel: activeGroups[barIdx], rows: rows });
        },
        plugins: {
          legend: { display: false },   // we render HTML legend below
          tooltip: { enabled: false },
        },
        layout: { padding: { top: 8, left: 4, right: dualScale ? 4 : 4 } },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { size: 11, weight: "500" }, color: "#64748b", maxRotation: 0 },
            border: { display: false },
          },
          y: {
            beginAtZero: true,
            max: yMax,
            grid: { color: "rgba(0,0,0,0.04)", drawTicks: false },
            ticks: { font: { size: 10 }, color: "#94a3b8", padding: 6 },
            border: { display: false },
            title: { display: false },
          },
          ...(dualScale ? {
            y1: {
              position: "right",
              beginAtZero: true,
              grid: { display: false, drawTicks: false },
              ticks: { font: { size: 10 }, color: "#94a3b8", padding: 6 },
              border: { display: false },
              title: { display: false },
            },
          } : {}),
        },
      },
    });

    return () => { if (chartRef.current) { chartRef.current.destroy(); chartRef.current = null; } };
  }, [activeGroups, activeDatasets, effectiveYLabel, yMax, dualScale]);

  return (
    <div className="db-bar-card" onMouseLeave={() => { if (!pinnedInfo) setHoverInfo(null); }}>
      <div className="db-chart-header bc-header-row">
        <div>
          <div className="db-chart-title">{title}</div>
          {subtitle && <div className="db-chart-subtitle">{subtitle}</div>}
        </div>
        {dimTabs && (
          <div className="bc-dim-tabs">
            {dimTabs.map((t) => (
              <button
                key={t.key}
                className={"bc-dim-tab" + (activeDim === t.key ? " bc-dim-tab-active" : "")}
                onClick={() => { setActiveDim(t.key); setHoverInfo(null); setPinnedInfo(null); }}
              >{t.label}</button>
            ))}
          </div>
        )}
      </div>
      {wrapPassed && (
        <div className="bc-wrap-passed-hint">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{flexShrink:0}}>
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          已过杀青日期，剩余天数为 0，「未来需日均」无法计算
        </div>
      )}
      {(effectiveYLabel || dualScale) && (
        <div className="bc-yaxis-label-row">
          {dualScale ? (
            <>
              <span className="bc-yaxis-label bc-yaxis-left">{yLabels && yLabels.left ? yLabels.left : "场"}</span>
              <span className="bc-yaxis-label bc-yaxis-right">{yLabels && yLabels.right ? yLabels.right : "页"}</span>
            </>
          ) : (
            <span className="bc-yaxis-label bc-yaxis-left">{effectiveYLabel}</span>
          )}
        </div>
      )}
      <div className="db-bar-canvas-wrap" onClick={() => {
        if (hoverInfo) {
          setPinnedInfo(prev => prev ? null : hoverInfo);
          setHoverInfo(null);
        } else if (pinnedInfo) {
          setPinnedInfo(null);
        }
      }}>
        <canvas ref={canvasRef} style={{ cursor: "pointer" }} />
      </div>
      <div className="bc-legend">
        {(function() {
          var items = [];
          activeDatasets.forEach(function(ds) {
            var isPerBar = Array.isArray(ds.color);
            if (isPerBar) {
              ds.color.forEach(function(c, barIdx) {
                var barLabel = groups[barIdx] || ds.label;
                var label = dualScale ? `${barLabel}（${ds.label}）` : barLabel;
                items.push({ color: c, label: label });
              });
            } else {
              items.push({ color: ds.color, label: ds.label });
            }
          });
          return items.map(function(item, i) {
            return (
              <div key={i} className="bc-legend-item">
                <span className="bc-legend-swatch" style={{ background: item.color }} />
                <span className="bc-legend-label">{item.label}</span>
              </div>
            );
          });
        })()}
      </div>
      <div className={"bc-info-panel" + (activeInfo ? " bc-info-visible" : "") + (pinnedInfo ? " bc-info-pinned" : "")}>
        {activeInfo ? (
          <>
            <div className="bc-info-group-row">
              <span className="bc-info-group">{activeInfo.groupLabel}</span>
              {pinnedInfo && (
                <button className="bc-info-unpin" onClick={() => setPinnedInfo(null)} title="取消固定">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              )}
              {!pinnedInfo && <span className="bc-info-pin-hint">点击柱子可固定</span>}
            </div>
            {activeInfo.rows.map((row, i) => (
              <div key={i} className="bc-info-row">
                <div className="bc-info-row-head">
                  <span className="bc-info-dot" style={{ background: row.color }} />
                  <span className="bc-info-label">{row.label}</span>
                  <span className="bc-info-val">
                    {row.value}
                    {effectiveYLabel && <span className="bc-info-unit"> {effectiveYLabel}</span>}
                  </span>
                </div>
                {row.formula && (
                  <div className="bc-info-formula-block">
                    <span className="bc-info-tag bc-info-tag-formula">公式</span>
                    <span className="bc-info-formula-text">{row.formula}</span>
                  </div>
                )}
                {row.source && (
                  <div className="bc-info-source-block">
                    <span className="bc-info-tag bc-info-tag-source">来源</span>
                    <span className="bc-info-source-text">{row.source}</span>
                  </div>
                )}
              </div>
            ))}
          </>
        ) : (
          <div className="bc-info-hint">将鼠标移到柱子上查看详情</div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ShootingPeriodTab — 拍摄期
// ---------------------------------------------------------------------------
// 完成状态：已拍 / 增拍 / 删场 / 已补拍 / 已重拍 均算完成
const SHOT_DONE = new Set(["已拍", "增拍", "删场", "已补拍", "已重拍"]);

function ShootingPeriodTab({ master, schedule, productionReports, viewStyles, dispatch, showConfig, setShowConfig, roleSchedule, profile, locationStatus, setTab }) {

  const cfg = {
    shootingStartDate: viewStyles?.shootingStartDate || "",
    shootCycleDays:    viewStyles?.shootCycleDays    ?? null,
    shootTotalMinutes: viewStyles?.shootTotalMinutes ?? null,
    shootWrapDate:     viewStyles?.shootWrapDate     || "",
    editLossFactor:    viewStyles?.editLossFactor    ?? 1.0,
    pagesPerMinute:    viewStyles?.pagesPerMinute    ?? null,
    totalHolidayDays:  viewStyles?.totalHolidayDays  ?? 0,
    elapsedHolidayDays: viewStyles?.elapsedHolidayDays ?? 0,
  };

  const handleSaveConfig = (patch) => {
    dispatch({ type: "PATCH_VIEW_STYLES", patch });
  };

  // ── 角色签约 & 场景落实（复用 PreProductionTab 逻辑）──────────────────────
  const spCastData = useMemo(() => {
    const statusByLabel = {};
    (roleSchedule?.roles || []).forEach((r) => {
      const lbl = (r.label || "").trim();
      if (lbl) statusByLabel[lbl] = normalizeCastStatus(r.castStatus);
    });
    const roleCols = (profile?.columns || []).filter((c) => c.type === "role");
    const counts = {};
    const rolesByStatus = {};
    CAST_STATUS_DISPLAY.forEach((s) => { counts[s] = 0; rolesByStatus[s] = []; });
    roleCols.forEach((col) => {
      const lbl = (col.label || col.id || "").trim();
      const status = statusByLabel[lbl] || "未定";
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
      return status !== "废" && status !== "废弃";
    });
    const counts = {};
    const scenesByStatus = {};
    LOCATION_STATUS_ORDER.forEach((s) => { counts[s] = 0; scenesByStatus[s] = new Set(); });
    rows.forEach((r) => {
      const scene = r.fields?.scene || "";
      const subscene = r.fields?.subscene || "";
      const loc = (r.fields?.location || "").trim();
      const key = loc ? `location::${loc}` : `${scene}::${subscene}`;
      const rawStatus = (locationStatus && locationStatus[key]) || "未定";
      const status = rawStatus === "不适用" ? "无效" : rawStatus;
      if (counts[status] !== undefined) counts[status]++;
      else counts["未定"]++;
      const mainScene = scene.trim();
      if (mainScene) {
        const bucket = counts[status] !== undefined ? status : "未定";
        (scenesByStatus[bucket] || (scenesByStatus[bucket] = new Set())).add(mainScene);
      }
    });
    const naCount = counts["无效"] || 0;
    const total = rows.length;
    const chartStatuses = ["未定", "已提报", "已定", "已杀景"];
    const labels = chartStatuses.filter((s) => counts[s] > 0);
    const data = labels.map((s) => counts[s]);
    const colors = labels.map((s) => LOCATION_STATUS_COLORS[s]);
    const scenesBySlice = labels.map((s) => Array.from(scenesByStatus[s] || []));
    const allScenes2 = new Set();
    LOCATION_STATUS_ORDER.forEach((s) => (scenesByStatus[s] || new Set()).forEach((v) => allScenes2.add(v)));
    const naScenes2 = scenesByStatus["无效"] ? scenesByStatus["无效"].size : 0;
    return { labels, data, colors, scenesBySlice, total, naCount, totalScenes: allScenes2.size, naScenes: naScenes2 };
  }, [master, locationStatus]);

  const handleSpCastSliceClick = useCallback(() => {
    try { localStorage.setItem("fpw:rolesView:mode", "castSchedule"); } catch {}
    setTab("roles");
  }, [setTab]);

  const handleSpLocationSliceClick = useCallback(() => {
    setTab("byScene");
  }, [setTab]);

  // ── 全局统计 ──────────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const shootingStartDate = viewStyles?.shootingStartDate || "";
    const shootCycleDays    = viewStyles?.shootCycleDays    ?? null;
    const shootTotalMinutes = viewStyles?.shootTotalMinutes ?? null;
    const shootWrapDate     = viewStyles?.shootWrapDate     || "";
    const editLossFactor    = viewStyles?.editLossFactor    ?? 1.0;
    const cfgPpm            = viewStyles?.pagesPerMinute    ?? null;
    const totalHolidayDays  = viewStyles?.totalHolidayDays  ?? 0;
    const elapsedHolidayDays = viewStyles?.elapsedHolidayDays ?? 0;
    if (!shootingStartDate) return null;

    const today = new Date(); today.setHours(0, 0, 0, 0);
    // 用本地日期字符串，避免时区偏移导致日期差一天
    const todayStr = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0"),
    ].join("-");
    // 开机日期也用本地解析（避免 new Date('YYYY-MM-DD') 按 UTC 解析）
    const [sy, sm, sd] = shootingStartDate.split("-").map(Number);
    const start = new Date(sy, sm - 1, sd);
    if (today < start) return { notStarted: true };

    // 大计划拍摄日（非归档、有日期）— 仅用于剩余天数 fallback 和场次状态
    const groups = schedule?.groups || [];
    const allDays = groups.filter((g) => !g.archived && g.date).sort((a, b) => a.date.localeCompare(b.date));
    const futureDays = allDays.filter((g) => g.date > todayStr);

    // 开机天数 = 今天 − 开机日期 + 1（日历天，不依赖大计划排期）
    const shotDays = Math.round((today - start) / 86400000) + 1;
    // 总天数：必须配置 shootCycleDays，否则无法计算
    const cycleDays = shootCycleDays ?? null;

    // 剩余天数：有杀青日期时用日历天数，否则用大计划剩余排期天数
    let remainDays, remainIsCalendar = false;
    if (shootWrapDate) {
      const [wy, wm, wd] = shootWrapDate.split("-").map(Number);
      const wrap = new Date(wy, wm - 1, wd);
      remainDays = Math.max(0, Math.round((wrap - today) / 86400000));
      remainIsCalendar = true;
    } else if (shootCycleDays > 0) {
      // 无杀青日期但有拍摄周期：剩余 = 周期 − 已拍天数
      remainDays = Math.max(0, shootCycleDays - shotDays);
    } else {
      // 最后 fallback：大计划剩余排期天数
      remainDays = futureDays.length;
    }

    // 场次 & 页数
    const rows = master?.rows || [];
    const sceneState = schedule?.sceneState || {};
    let totalScenes = 0, doneScenes = 0;
    let totalPages  = 0, donePages  = 0;

    rows.forEach((row) => {
      if (row.discarded) return;
      const pages = (parseFloat(row.fields?.pages) || 0) / 100;
      const st = (sceneState[row.id] || {}).status || "";
      totalScenes += 1;
      totalPages  += pages;
      if (SHOT_DONE.has(st)) { doneScenes += 1; donePages += pages; }
    });

    // 累计剪辑时长（分钟）
    let rawEditedMinutes = 0;
    Object.values(productionReports || {}).forEach((rpt) => {
      rawEditedMinutes += parseFloat(rpt.editingMinutes) || 0;
    });
    // 有效剪辑分钟数 = 原始剪辑分钟（损耗系数固定 1.0，不受配置影响）
    const lossFactor     = 1.0;
    const editedMinutes  = rawEditedMinutes * lossFactor;

    // 每分钟素材折合页数：目标总分钟数 ÷ 总页数（固定项目参数，不随进度变化）
    // cfgPpm 保留作为手动覆盖入口，但配置弹窗不再暴露输入框
    const ppmAuto = shootTotalMinutes > 0 && totalPages > 0
      ? shootTotalMinutes / totalPages
      : null;
    const pagesPerMinute = cfgPpm != null ? cfgPpm : ppmAuto;

    // 逾期公式一：进度比例法
    // 正数 = 超前，负数 = 落后
    // byPage / byScene = 总天数 × (各自进度比 − 时间比)
    // min = 悲观估算（取较落后的那个），max = 乐观估算（取较超前的那个）
    let overdue1_min = null, overdue1_max = null;
    let _o1_timeRatio = 0, _o1_pageRatio = 0, _o1_sceneRatio = 0;
    if (shotDays > 0 && cycleDays > 0 && totalPages > 0) {
      _o1_timeRatio  = shotDays / cycleDays;
      _o1_pageRatio  = totalPages  > 0 ? donePages  / totalPages  : 0;
      _o1_sceneRatio = totalScenes > 0 ? doneScenes / totalScenes : 0;
      const byPage  = cycleDays * (_o1_pageRatio  - _o1_timeRatio);
      const byScene = cycleDays * (_o1_sceneRatio - _o1_timeRatio);
      overdue1_min = Math.min(byPage, byScene);  // 悲观：取较落后的
      overdue1_max = Math.max(byPage, byScene);  // 乐观：取较超前的
    }
    const overdue1 = overdue1_min;

    // 假期天数（手动配置）
    const totalHolidays   = totalHolidayDays   ?? 0;
    const elapsedHolidays = elapsedHolidayDays ?? 0;
    const remainHolidays  = Math.max(0, totalHolidays - elapsedHolidays);

    // 逾期公式二：速率预测法
    // 按当前日均速率，预测完成剩余内容需要多少天，与有效剩余天数对比
    // 有效剩余天数 = 剩余天数 − 剩余假期天数（仅当使用日历天模式时才扣除假期）
    let overdue2 = null, overdue2_effectiveRemain = null;
    if (shotDays > 0 && totalPages > 0 && donePages > 0) {
      const remainPages = totalPages - donePages;
      const dailyPages  = donePages / shotDays;
      const daysNeeded  = remainPages / dailyPages;
      // 日历天模式下，剩余天数包含假期，需扣除剩余假期才是有效拍摄天数
      const effectiveRemain = remainIsCalendar
        ? Math.max(0, remainDays - remainHolidays)
        : remainDays;
      overdue2_effectiveRemain = effectiveRemain;
      // 正数 = 超前（有效剩余天数 > 需要天数），负数 = 逾期
      overdue2 = effectiveRemain - daysNeeded;
    }

    return {
      notStarted: false,
      shotDays, remainDays, remainIsCalendar, cycleDays,
      totalScenes, doneScenes,
      totalPages, donePages,
      rawEditedMinutes, editedMinutes, lossFactor, shootTotalMinutes,
      pagesPerMinute, ppmIsAuto: cfgPpm == null,
      ppmAuto, ppmSrcMinutes: shootTotalMinutes, ppmSrcPages: totalPages,
      overdue1, overdue1_min, overdue1_max,
      _o1_timeRatio, _o1_pageRatio, _o1_sceneRatio,
      overdue2, overdue2_effectiveRemain,
      totalHolidays, elapsedHolidays, remainHolidays,
    };
  }, [viewStyles, master, schedule, productionReports]);

  // ── 图表数据 ──────────────────────────────────────────────────────────────
  const chartData = useMemo(() => {
    if (!stats || stats.notStarted) return null;
    const { shotDays, cycleDays, remainDays,
            totalScenes, doneScenes, totalPages, donePages,
            rawEditedMinutes, editedMinutes, lossFactor, shootTotalMinutes,
            pagesPerMinute, ppmIsAuto } = stats;

    // 图1：占比型（百分比）— 每根柱子独立配色
    const timeRatio  = cycleDays > 0 ? Math.round(shotDays  / cycleDays  * 100) : 0;
    const sceneRatio = totalScenes > 0 ? Math.round(doneScenes / totalScenes * 100) : 0;
    const pageRatio  = totalPages  > 0 ? Math.round(donePages  / totalPages  * 100) : 0;
    const editRatio  = shootTotalMinutes > 0 ? Math.round(editedMinutes / shootTotalMinutes * 100) : 0;

    const lossNote = lossFactor < 1
      ? `（原始 ${rawEditedMinutes.toFixed(0)} 分钟 × 损耗系数 ${lossFactor} = ${editedMinutes.toFixed(0)} 分钟有效）`
      : "";

    const chart1 = {
      labels: ["天数进度", "场数进度", "页数进度", "剪辑进度"],
      datasets: [{
        label: "完成百分比",
        data: [timeRatio, sceneRatio, pageRatio, editRatio],
        color: ["#60a5fa", "#34d399", "#f97316", "#a78bfa"],
        tooltips: [
          `已拍天数 ${shotDays} ÷ 总天数 ${cycleDays} = ${timeRatio}%`,
          `已完成场数 ${doneScenes} ÷ 总场数 ${totalScenes} = ${sceneRatio}%`,
          `已完成页数 ${donePages.toFixed(1)} ÷ 总页数 ${totalPages.toFixed(1)} = ${pageRatio}%`,
          shootTotalMinutes > 0
            ? `有效剪辑 ${editedMinutes.toFixed(0)}分钟 ÷ 总时长 ${shootTotalMinutes}分钟 = ${editRatio}%${lossNote}`
            : "未在配置中设置拍摄总分钟数",
        ],
        sources: [
          "「大计划」→ 拍摄期配置 → 拍摄周期（天数）",
          "「顺场表」→ 每行状态列（已拍 / 增拍 / 删场 计为完成）",
          "「顺场表」→ 每行页数列（已拍 / 增拍 / 删场 的页数累加）",
          "「生产进度」→ 每个拍摄日的「剪辑时长(分)」字段累加",
        ],
      }],
    };

    // 图2：双刻度 — X轴=["场数","页数"]
    // 4个dataset + null占位，使左轴只刻度场数，右轴只刻度页数
    const chart2 = {
      groups: ["场数", "页数"],
      datasets: [
        {
          label: "计划(场)",
          color: "#93c5fd",
          yAxisID: "y",
          data: [totalScenes, null],
          tooltips: [`总计划场数 = ${totalScenes} 场`, null],
          sources: ["「顺场表」→ 全部非废弃场次数量", null],
        },
        {
          label: "实拍(场)",
          color: "#34d399",
          yAxisID: "y",
          data: [doneScenes, null],
          tooltips: [`已完成场数 = ${doneScenes} 场（已拍+增拍+删场）`, null],
          sources: ["「大计划」→ 每场状态列（已拍 / 增拍 / 删场 计为完成）", null],
        },
        {
          label: "计划(页)",
          color: "#a78bfa",
          yAxisID: "y1",
          data: [null, parseFloat(totalPages.toFixed(1))],
          tooltips: [null, `总计划页数 = ${totalPages.toFixed(1)} 页`],
          sources: [null, "「顺场表」→ 全部非废弃场次的页数列累加"],
        },
        {
          label: "实拍(页)",
          color: "#fb923c",
          yAxisID: "y1",
          data: [null, parseFloat(donePages.toFixed(1))],
          tooltips: [null, `已完成页数 = ${donePages.toFixed(1)} 页（已拍+增拍+删场）`],
          sources: [null, "「大计划」→ 每场状态列 × 「顺场表」对应行的页数"],
        },
      ],
    };

    // 图3：日均型 — 场/页 tab
    // 页数 tab：4 根柱子（计划日均页、实际日均页、按页数算未来需日均、按剪辑速率推算未来需日均）
    const planDailyScenes = cycleDays > 0 ? totalScenes / cycleDays : 0;
    const planDailyPages  = cycleDays > 0 ? totalPages  / cycleDays : 0;
    const actDailyScenes  = shotDays  > 0 ? doneScenes  / shotDays  : 0;
    const actDailyPages   = shotDays  > 0 ? donePages   / shotDays  : 0;
    const remDailyScenes  = remainDays > 0 ? (totalScenes - doneScenes) / remainDays : 0;
    const remDailyPages   = remainDays > 0 ? (totalPages  - donePages)  / remainDays : 0;

    // 按剪辑速率推算未来需日均页数
    // 逻辑：每天需拍多少分钟素材 × 页/分钟换算系数
    const hasEditDim = shootTotalMinutes > 0 && cycleDays > 0 && pagesPerMinute != null && pagesPerMinute > 0;
    const targetRawMinutes   = hasEditDim ? shootTotalMinutes / lossFactor : 0;
    const remEditMinutes     = hasEditDim ? Math.max(0, targetRawMinutes - rawEditedMinutes) : 0;
    const remDailyEditMin    = hasEditDim && remainDays > 0 ? remEditMinutes / remainDays : 0;
    // 换算成页数：每天需拍多少分钟 × 页/分钟
    const remDailyPagesByEdit = hasEditDim ? remDailyEditMin * pagesPerMinute : null;

    const fmt = (n) => parseFloat(n.toFixed(2));

    const chart3 = {
      dimTabs: [{ key: "scene", label: "场" }, { key: "page", label: "页" }],
      groups: ["计划日均", "实际日均", "未来需日均"],
      dimGroups: {
        scene: ["计划日均", "实际日均", "未来需日均"],
        page: remDailyPagesByEdit != null
          ? ["计划日均", "实际日均", "按页数预测", "按剪辑推算"]
          : ["计划日均", "实际日均", "未来需日均"],
      },
      datasets: [
        {
          label: "日均数量",
          color: remDailyPagesByEdit != null
            ? ["#60a5fa", "#34d399", "#fb923c", "#a78bfa"]
            : ["#60a5fa", "#34d399", "#fb923c"],
          dimData: {
            scene: {
              data: [fmt(planDailyScenes), fmt(actDailyScenes), fmt(remDailyScenes)],
              tooltips: [
                `计划日均场数 = 总场数${totalScenes} ÷ 总天数${cycleDays} = ${fmt(planDailyScenes)} 场/天`,
                `实际日均场数 = 已完成${doneScenes}场 ÷ 已拍${shotDays}天 = ${fmt(actDailyScenes)} 场/天`,
                remainDays > 0 ? `未来需日均场数 = 剩余场(${totalScenes}-${doneScenes}) ÷ 剩余天数${remainDays} = ${fmt(remDailyScenes)} 场/天` : "剩余天数为 0，无法计算",
              ],
              sources: [
                "「顺场表」总场数 ÷ 「大计划」拍摄期配置的拍摄周期",
                "「大计划」→ 每场状态列（已拍/增拍/删场）÷「大计划」已排拍摄日数",
                "（「顺场表」剩余场数）÷（「大计划」剩余排期天数）",
              ],
            },
            page: remDailyPagesByEdit != null ? {
              data: [fmt(planDailyPages), fmt(actDailyPages), fmt(remDailyPages), fmt(remDailyPagesByEdit)],
              tooltips: [
                `计划日均页数 = 总页数${totalPages.toFixed(1)} ÷ 总天数${cycleDays} = ${fmt(planDailyPages)} 页/天`,
                `实际日均页数 = 已完成${donePages.toFixed(1)}页 ÷ 已拍${shotDays}天 = ${fmt(actDailyPages)} 页/天`,
                remainDays > 0 ? `按页数预测 = 剩余页(${totalPages.toFixed(1)}-${donePages.toFixed(1)}) ÷ 剩余天数${remainDays} = ${fmt(remDailyPages)} 页/天` : "剩余天数为 0，无法计算",
                `按剪辑推算 = 剩余素材${remEditMinutes.toFixed(1)}分钟 ÷ 剩余${remainDays}天 × ${pagesPerMinute.toFixed(3)}页/分钟 = ${fmt(remDailyPagesByEdit)} 页/天`,
              ],
              sources: [
                "「顺场表」总页数 ÷ 「大计划」拍摄期配置的拍摄周期",
                "「大计划」→ 每场状态列 × 「顺场表」对应行页数 ÷「大计划」已排拍摄日数",
                "（「顺场表」剩余页数）÷（「大计划」剩余排期天数）",
                `剩余原始素材(目标${targetRawMinutes.toFixed(1)}分钟 − 已拍${rawEditedMinutes.toFixed(1)}分钟) ÷ 剩余天数 × 页/分钟换算系数`,
              ],
            } : {
              data: [fmt(planDailyPages), fmt(actDailyPages), fmt(remDailyPages)],
              tooltips: [
                `计划日均页数 = 总页数${totalPages.toFixed(1)} ÷ 总天数${cycleDays} = ${fmt(planDailyPages)} 页/天`,
                `实际日均页数 = 已完成${donePages.toFixed(1)}页 ÷ 已拍${shotDays}天 = ${fmt(actDailyPages)} 页/天`,
                remainDays > 0 ? `未来需日均页数 = 剩余页(${totalPages.toFixed(1)}-${donePages.toFixed(1)}) ÷ 剩余天数${remainDays} = ${fmt(remDailyPages)} 页/天` : "剩余天数为 0，无法计算",
              ],
              sources: [
                "「顺场表」总页数 ÷ 「大计划」拍摄期配置的拍摄周期",
                "「大计划」→ 每场状态列 × 「顺场表」对应行页数 ÷「大计划」已排拍摄日数",
                "（「顺场表」剩余页数）÷（「大计划」剩余排期天数）",
              ],
            },
          },
        },
      ],
    };

    return { chart1, chart2, chart3, wrapPassed: remainDays <= 0 };
  }, [stats]);

  const [hoveredCard, setHoveredCard] = useState(null);
  const [pinnedCard,  setPinnedCard]  = useState(null);
  const [showFormula2, setShowFormula2] = useState(false);
  const activeCard = pinnedCard || hoveredCard;

  const handleCardClick  = (key) => setPinnedCard(prev => prev === key ? null : key);
  const handleCardEnter  = (key) => setHoveredCard(key);
  const handleCardLeave  = ()    => setHoveredCard(null);

  // ── 逾期卡片渲染 ──────────────────────────────────────────────────────────
  const renderOverdue = (val, label, hint, cardKey, maxVal) => {
    const cardColor = cardKey === "overdue1" ? "sp-card-amber" : "sp-card-rose";
    const signHint = (
      <span className="sp-card-sign-hint">正数超前 · 负数逾期</span>
    );
    if (val === null || val === undefined) {
      return (
        <div className={`sp-card ${cardColor}`}>
          <div className="sp-card-label-row">{label}{signHint}</div>
          <div className="sp-card-value sp-card-dim">需配置参数</div>
          <div className="sp-card-sub">{hint}</div>
        </div>
      );
    }
    const days = Math.round(Math.abs(val) * 10) / 10;
    const sign      = val < 0 ? "-" : val > 0 ? "+" : "";
    const numColor  = val < -0.05 ? "sp-card-val-neg" : val > 0.05 ? "sp-card-val-pos" : "sp-card-val-neutral";
    const statusLabel = val < -0.05 ? "落后 ✗" : val > 0.05 ? "超前 ✓" : "持平";
    const active = activeCard === cardKey;
    const pinned = pinnedCard === cardKey;
    let maxLine = null;
    if (maxVal != null && Math.abs(maxVal - val) > 0.05) {
      const maxDays = Math.round(Math.abs(maxVal) * 10) / 10;
      const maxSign = maxVal < 0 ? "-" : maxVal > 0 ? "+" : "";
      maxLine = <div className="sp-card-sub sp-card-sub-max">乐观 {maxSign}{maxDays} 天</div>;
    }
    return (
      <div
        className={`sp-card ${cardColor} sp-card-has-tip${active ? " sp-card-active" : ""}${pinned ? " sp-card-pinned" : ""}`}
        onClick={() => handleCardClick(cardKey)}
        onMouseEnter={() => handleCardEnter(cardKey)}
        onMouseLeave={() => handleCardLeave()}
      >
        <div className="sp-card-label-row">{label}{signHint}</div>
        <div className="sp-card-value">
          <span className={`sp-card-num ${numColor}`}>{sign}{days}</span>
          <span className="sp-card-unit">天</span>
          <span className={`sp-card-status-badge ${numColor}`}>{statusLabel}</span>
        </div>
        <div className="sp-card-sub">{maxVal != null ? `悲观 · ${hint}` : hint}</div>
        {maxLine}
        <div className="sp-card-tip-hint">{pinned ? "点击卡片关闭 · 点击其他地方关闭" : "悬停/点击查看计算过程"}</div>
      </div>
    );
  };

  const hasConfig = !!cfg.shootingStartDate;

  return (
    <div className="sp-root" onClick={(e) => {
        if (pinnedCard && !e.target.closest(".sp-card") && !e.target.closest(".sp-formula-panel")) {
          setPinnedCard(null);
        }
      }}>

      {!hasConfig ? (
        <div className="db-placeholder">
          <button className="sdp-set-btn" onClick={() => setShowConfig(true)}>
            <span className="sdp-set-icon">🎬</span>设置开机日期与拍摄周期
          </button>
        </div>
      ) : (
        <>
          {/* ── 四个统计卡片 ── */}
          <div className="sp-cards-row">
            <div className="sp-cards-main">
              <div className="sp-card sp-card-blue">
                <div className="sp-card-label">开机天数</div>
                {stats?.notStarted ? (
                  <div className="sp-card-value sp-card-dim">未开机</div>
                ) : (
                  <div className="sp-card-value">
                    <span className="sp-card-num">{stats?.shotDays ?? "—"}</span>
                    <span className="sp-card-unit">天</span>
                  </div>
                )}
                {stats && !stats.notStarted && stats.cycleDays > 0 && (
                  <div className="sp-card-sub">共 {stats.cycleDays} 天拍摄周期</div>
                )}
              </div>

              <div className="sp-card sp-card-purple">
                <div className="sp-card-label">剩余天数</div>
                {stats?.notStarted ? (
                  <div className="sp-card-value sp-card-dim">未开机</div>
                ) : (
                  <div className="sp-card-value">
                    <span className="sp-card-num">{stats?.remainDays ?? "—"}</span>
                    <span className="sp-card-unit">天</span>
                  </div>
                )}
                {stats && !stats.notStarted && (
                  <div className="sp-card-sub">
                    {stats.remainIsCalendar ? "至杀青日（日历天）" : stats.cycleDays > 0 ? `共 ${stats.cycleDays} 天拍摄周期` : ""}
                  </div>
                )}
              </div>

              {renderOverdue(
                stats?.notStarted ? null : stats?.overdue1_min,
                "逾期天数（公式一）",
                "进度比例法",
                "overdue1",
                stats?.notStarted ? null : stats?.overdue1_max
              )}

              {showFormula2 && renderOverdue(
                stats?.notStarted ? null : stats?.overdue2,
                "逾期天数（公式二）",
                "速率预测法",
                "overdue2"
              )}
            </div>

            <button
              className={`sp-f2-toggle ${showFormula2 ? "active" : ""}`}
              onClick={() => { setShowFormula2(v => !v); if (pinnedCard === "overdue2") setPinnedCard(null); }}
              title={showFormula2 ? "隐藏公式二" : "展开公式二（速率预测法）"}
            >
              <span>{showFormula2 ? "◀" : "▶"}</span>
              <span>公</span>
              <span>式</span>
              <span>二</span>
            </button>
          </div>

          {/* ── 公式说明面板（hover 卡片时展开，插在卡片和图表之间） ── */}
          {activeCard && stats && !stats.notStarted && (() => {
            const { shotDays, cycleDays, donePages, totalPages, doneScenes, totalScenes,
                    remainDays, remainIsCalendar, overdue1, overdue2,
                    rawEditedMinutes, editedMinutes, lossFactor, pagesPerMinute, ppmIsAuto } = stats;
            const pct = (v) => (v * 100).toFixed(1) + "%";

            if (activeCard === "overdue1" && overdue1 != null) {
              const { _o1_timeRatio: timeRatio, _o1_pageRatio: pageRatio, _o1_sceneRatio: sceneRatio,
                      overdue1_min, overdue1_max } = stats;
              const byPage  = cycleDays * (pageRatio  - timeRatio);
              const byScene = cycleDays * (sceneRatio - timeRatio);
              const pageWins = pageRatio <= sceneRatio;  // 页数更悲观
              return (
                <div className="sp-formula-panel">
                  <div className="sp-fp-head">
                    <span className="sp-fp-title">公式一：进度比例法</span>
                    <span className="sp-fp-desc">判断"实际完成进度，有没有跟上时间进度"</span>
                  </div>
                  <div className="sp-fp-cols">
                    <div className="sp-fp-steps">
                      <div className="sp-fp-row">
                        <span className="sp-fp-lbl">① 时间走了多少</span>
                        <span className="sp-fp-val">已拍 <b>{shotDays}</b> 天 ÷ 总共 <b>{cycleDays}</b> 天 = <b>{pct(timeRatio)}</b></span>
                      </div>
                      <div className="sp-fp-row">
                        <span className="sp-fp-lbl">② 两种进度估算</span>
                        <span className="sp-fp-val">总天数 × (内容进度 − 时间进度)，正数超前，负数落后</span>
                      </div>
                      <div className="sp-fp-row sp-fp-indent">
                        <span className="sp-fp-lbl">按页数</span>
                        <span className="sp-fp-val">{cycleDays} × ({pct(pageRatio)} − {pct(timeRatio)}) = <b>{byPage.toFixed(1)} 天</b>{pageWins ? "  ← 悲观" : "  ← 乐观"}</span>
                      </div>
                      <div className="sp-fp-row sp-fp-indent">
                        <span className="sp-fp-lbl">按场次</span>
                        <span className="sp-fp-val">{cycleDays} × ({pct(sceneRatio)} − {pct(timeRatio)}) = <b>{byScene.toFixed(1)} 天</b>{!pageWins ? "  ← 悲观" : "  ← 乐观"}</span>
                      </div>
                      <div className="sp-fp-row sp-fp-result">
                        <span className="sp-fp-lbl">③ 悲观结果 min()</span>
                        <span><b>{overdue1_min.toFixed(1)} 天</b>　{overdue1_min > 0.05 ? "超前 ✓" : overdue1_min < -0.05 ? "落后 ✗" : "持平"}</span>
                      </div>
                      <div className="sp-fp-row sp-fp-result sp-fp-result-opt">
                        <span className="sp-fp-lbl">③ 乐观结果 max()</span>
                        <span><b>{overdue1_max.toFixed(1)} 天</b>　{overdue1_max > 0.05 ? "超前 ✓" : overdue1_max < -0.05 ? "落后 ✗" : "持平"}</span>
                      </div>
                      <div className="sp-fp-row sp-fp-note">
                        <span className="sp-fp-lbl">说明</span>
                        <span>卡片显示悲观值（最坏情况）；乐观值为最好情况。两者之间是真实区间。</span>
                      </div>
                    </div>
                    <div className="sp-fp-src">
                      <div className="sp-fp-src-title">数据来源</div>
                      <div className="sp-fp-src-row">已拍 {shotDays} 天<span>开机日期至今的日历天数</span></div>
                      <div className="sp-fp-src-row">总共 {cycleDays} 天<span>拍摄期配置 · 拍摄周期（公式乘数）</span></div>
                      <div className="sp-fp-src-row">时间进度 {pct(timeRatio)}<span>{shotDays} ÷ {cycleDays}</span></div>
                      <div className="sp-fp-src-row">页数进度 {pct(pageRatio)}<span>已完成 {donePages.toFixed(1)} 页 ÷ 总 {totalPages.toFixed(1)} 页</span></div>
                      <div className="sp-fp-src-row">场次进度 {pct(sceneRatio)}<span>已完成 {doneScenes} 场 ÷ 总 {totalScenes} 场</span></div>
                    </div>
                  </div>
                </div>
              );
            }

            if (activeCard === "overdue2" && overdue2 != null) {
              const dailyPages  = donePages / shotDays;
              const remainPages = totalPages - donePages;
              const daysNeeded  = remainPages / dailyPages;
              const remainSrc   = remainIsCalendar ? "杀青日期至今的日历天数" : "大计划今日后的排期天数";
              const { totalHolidays, elapsedHolidays, remainHolidays, overdue2_effectiveRemain } = stats;
              const hasHolidayConfig = totalHolidays > 0;
              // 剪辑维度：每天需拍页数（需要 pagesPerMinute）
              const remainEditMinutes = stats.shootTotalMinutes > 0 ? stats.shootTotalMinutes * lossFactor - editedMinutes : null;
              const effectiveRemain = overdue2_effectiveRemain ?? remainDays;
              const dailyNeedMinutes  = (remainEditMinutes != null && effectiveRemain > 0) ? remainEditMinutes / effectiveRemain : null;
              const dailyNeedPages    = (dailyNeedMinutes != null && pagesPerMinute != null) ? dailyNeedMinutes * pagesPerMinute : null;
              return (
                <div className="sp-formula-panel">
                  <div className="sp-fp-head">
                    <span className="sp-fp-title">公式二：速率预测法</span>
                    <span className="sp-fp-desc">按现在的拍摄速度，剩余有效拍摄天数够不够拍完剩余内容</span>
                  </div>
                  <div className="sp-fp-cols">
                    <div className="sp-fp-steps">
                      <div className="sp-fp-row">
                        <span className="sp-fp-lbl">① 现在的速度</span>
                        <span className="sp-fp-val">已完成 <b>{donePages.toFixed(1)}</b> 页 ÷ 已拍 <b>{shotDays}</b> 天 = <b>{dailyPages.toFixed(2)} 页/天</b></span>
                      </div>
                      <div className="sp-fp-row">
                        <span className="sp-fp-lbl">② 还剩多少内容</span>
                        <span className="sp-fp-val">{totalPages.toFixed(1)} − {donePages.toFixed(1)} = <b>{remainPages.toFixed(1)} 页</b></span>
                      </div>
                      <div className="sp-fp-row">
                        <span className="sp-fp-lbl">③ 按这个速度还需</span>
                        <span className="sp-fp-val">{remainPages.toFixed(1)} ÷ {dailyPages.toFixed(2)} = <b>{daysNeeded.toFixed(1)} 天</b></span>
                      </div>
                      {remainIsCalendar && hasHolidayConfig && (
                        <div className="sp-fp-row sp-fp-note">
                          <span className="sp-fp-lbl">④ 扣除剩余假期</span>
                          <span>
                            日历剩余 <b>{remainDays}</b> 天 − 剩余假期 <b>{remainHolidays}</b> 天
                            = 有效拍摄 <b>{effectiveRemain}</b> 天
                            <br/><span style={{fontSize:"0.85em",opacity:0.7}}>（假期不拍戏，需从剩余天数中扣除才能准确判断是否逾期）</span>
                          </span>
                        </div>
                      )}
                      {remainIsCalendar && !hasHolidayConfig && (
                        <div className="sp-fp-row sp-fp-note">
                          <span className="sp-fp-lbl">⚠ 假期未配置</span>
                          <span>当前使用日历天数（含假期）。若拍摄期有假期，请在配置中填写假期天数，公式会自动扣除剩余假期，结果更准确。</span>
                        </div>
                      )}
                      <div className="sp-fp-row sp-fp-result">
                        <span className="sp-fp-lbl">{remainIsCalendar && hasHolidayConfig ? "⑤" : "④"} 结果</span>
                        <span>有效剩余 <b>{effectiveRemain}</b> 天 − 需要 <b>{daysNeeded.toFixed(1)}</b> 天 = <b>{overdue2.toFixed(1)} 天</b>　{overdue2 > 0.05 ? "来得及 ✓" : overdue2 < -0.05 ? "来不及 ✗" : "刚好"}</span>
                      </div>
                      {dailyNeedPages != null && (
                        <div className="sp-fp-row sp-fp-note">
                          <span className="sp-fp-lbl">剪辑维度</span>
                          <span>每天需拍 <b>{dailyNeedMinutes.toFixed(1)}</b> 分钟素材 × {pagesPerMinute.toFixed(3)} 页/分钟 = <b>{dailyNeedPages.toFixed(1)} 页/天</b></span>
                        </div>
                      )}
                      {dailyNeedPages == null && pagesPerMinute == null && editedMinutes > 0 && (
                        <div className="sp-fp-row sp-fp-note">
                          <span className="sp-fp-lbl">剪辑维度</span>
                          <span>需在配置中填写「拍摄总分钟数」后自动推算每日需拍页数</span>
                        </div>
                      )}
                    </div>
                    <div className="sp-fp-src">
                      <div className="sp-fp-src-title">数据来源</div>
                      <div className="sp-fp-src-row">已完成 {donePages.toFixed(1)} 页<span>顺场表 · 已拍/增拍/删场</span></div>
                      <div className="sp-fp-src-row">已拍 {shotDays} 天<span>开机日期至今的日历天数</span></div>
                      <div className="sp-fp-src-row">剩余 {remainDays} 天<span>{remainSrc}</span></div>
                      {hasHolidayConfig && <div className="sp-fp-src-row">剩余假期 {remainHolidays} 天<span>配置 · 总假期{totalHolidays}天 − 已过{elapsedHolidays}天</span></div>}
                      {lossFactor < 1 && <div className="sp-fp-src-row">损耗系数 {lossFactor}<span>配置 · 剪辑损耗系数</span></div>}
                      {pagesPerMinute != null && <div className="sp-fp-src-row">{pagesPerMinute.toFixed(3)} 页/分钟<span>目标总分钟数 {stats.shootTotalMinutes} ÷ 总页数 {totalPages.toFixed(1)}</span></div>}
                    </div>
                  </div>
                </div>
              );
            }
            return null;
          })()}

          {/* ── 三个柱状图 ── */}
          {chartData ? (
            <div className="sp-charts-grid">
              <BarChart
                title="占比进度"
                subtitle="各维度完成百分比"
                groups={chartData.chart1.labels}
                datasets={chartData.chart1.datasets}
                yLabel="%"
                yMax={100}
              />
              <BarChart
                title="数值对比"
                subtitle="计划 vs 实际完成"
                groups={chartData.chart2.groups}
                datasets={chartData.chart2.datasets}
                yLabels={{ left: "场", right: "页" }}
                dualScale
              />
              <BarChart
                title="日均对比"
                subtitle="计划 / 实际 / 未来需完成"
                groups={chartData.chart3.groups}
                dimGroups={chartData.chart3.dimGroups}
                datasets={chartData.chart3.datasets}
                dimTabs={chartData.chart3.dimTabs}
                yLabel="日均数量"
                yLabels={{ scene: "场/天", page: "页/天" }}
                wrapPassed={chartData.wrapPassed}
              />
            </div>
          ) : (
            <div className="db-placeholder" style={{ marginTop: 24 }}>
              <span>暂无数据，请先配置开机日期并在大计划中安排拍摄日</span>
            </div>
          )}

          {/* ── 角色签约 & 场景落实 ── */}
          <div className="sp-pie-row">
            <div className="sp-pie-card">
              {spCastData.data.length > 0 ? (
                <PieChart
                  title="角色签约状态"
                  subtitle={`共 ${spCastData.total} 个角色`}
                  data={spCastData.data}
                  labels={spCastData.labels}
                  colors={spCastData.colors}
                  textColors={CAST_STATUS_TEXT}
                  rolesBySlice={spCastData.rolesBySlice}
                  onSliceClick={handleSpCastSliceClick}
                />
              ) : (
                <div className="db-chart-empty"><div className="db-chart-title">角色签约状态</div><div className="db-empty-msg">暂无角色数据</div></div>
              )}
            </div>
            <div className="sp-pie-card">
              {spLocationData.data.length > 0 ? (
                <PieChart
                  title="场景落实状态"
                  subtitle={spLocationData.naScenes > 0
                    ? `共 ${spLocationData.totalScenes} 个主场景（含 ${spLocationData.naScenes} 个无效）`
                    : `共 ${spLocationData.totalScenes} 个主场景`}
                  data={spLocationData.data}
                  labels={spLocationData.labels}
                  colors={spLocationData.colors}
                  textColors={LOCATION_STATUS_TEXT}
                  rolesBySlice={spLocationData.scenesBySlice}
                  onSliceClick={handleSpLocationSliceClick}
                  hideCenterLabel={true}
                  hideCount={true}
                  sceneMode={true}
                />
              ) : (
                <div className="db-chart-empty"><div className="db-chart-title">场景落实状态</div><div className="db-empty-msg">暂无场景数据</div></div>
              )}
            </div>
          </div>
        </>
      )}

      {showConfig && (
        <ShootingConfigModal
          cfg={cfg}
          schedule={schedule}
          autoPpm={stats && !stats.notStarted && stats.ppmAuto != null
            ? { value: stats.ppmAuto, srcMinutes: stats.ppmSrcMinutes, srcPages: stats.ppmSrcPages }
            : null}
          onSave={handleSaveConfig}
          onClose={() => setShowConfig(false)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// DashboardView — main export
// ---------------------------------------------------------------------------
function DashboardView({ roleSchedule, master, schedule, profile, locationStatus, productionReports, viewStyles, dispatch, setTab, zoom, onZoom }) {
  const [subTab, setSubTab] = useState("preproduction");
  const [showDateModal,   setShowDateModal]   = useState(false);
  const [showShootConfig, setShowShootConfig] = useState(false);

  const shootStartDate = viewStyles?.shootingStartDate || "";

  const handleSaveDate = (date) => {
    dispatch({ type: "PATCH_VIEW_STYLES", patch: { shootingStartDate: date } });
  };

  return (
    <div className="dashboard-view">
      <div className="db-topbar">
        <div className="db-subtabs">
          <button
            className={`db-subtab${subTab === "preproduction" ? " active" : ""}`}
            onClick={() => setSubTab("preproduction")}
          >筹备期</button>
          <button
            className={`db-subtab${subTab === "shooting" ? " active" : ""}`}
            onClick={() => setSubTab("shooting")}
          >拍摄期</button>
        </div>
        {subTab === "preproduction" && (
          <button className="db-config-btn" onClick={() => setShowDateModal(true)}>
            <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" width="14" height="14">
              <rect x="3" y="4" width="14" height="13" rx="2" stroke="currentColor" strokeWidth="1.6"/>
              <path d="M3 8h14M7 2v3M13 2v3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
            </svg>
            筹备期设置
          </button>
        )}
        {subTab === "shooting" && (
          <button className="db-config-btn" onClick={() => setShowShootConfig(true)}>
            <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" width="14" height="14">
              <path d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
              <path d="M10 2v1.5M10 16.5V18M3.22 5.22l1.06 1.06M15.72 13.72l1.06 1.06M2 10h1.5M16.5 10H18M3.22 14.78l1.06-1.06M15.72 6.28l1.06-1.06" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
            </svg>
            拍摄期配置
          </button>
        )}
        {onZoom && (
          <div className="palette-zoom" style={{ marginLeft: "auto" }}>
            <button className="zoom-btn" onClick={() => onZoom((z) => Math.max(60, z - 10))} disabled={zoom <= 60} title="缩小">－</button>
            <span className="zoom-label" onClick={() => onZoom(100)} title="点击重置为 100%">{zoom}%</span>
            <button className="zoom-btn" onClick={() => onZoom((z) => Math.min(150, z + 10))} disabled={zoom >= 150} title="放大">＋</button>
          </div>
        )}
      </div>

      {subTab === "preproduction" && (
        <PreProductionTab
          roleSchedule={roleSchedule}
          master={master}
          profile={profile}
          locationStatus={locationStatus}
          setTab={setTab}
          shootStartDate={shootStartDate}
          onOpenDateModal={() => setShowDateModal(true)}
        />
      )}
      {subTab === "shooting" && (
        <ShootingPeriodTab
          master={master}
          schedule={schedule}
          productionReports={productionReports}
          viewStyles={viewStyles}
          dispatch={dispatch}
          showConfig={showShootConfig}
          setShowConfig={setShowShootConfig}
          roleSchedule={roleSchedule}
          profile={profile}
          locationStatus={locationStatus}
          setTab={setTab}
        />
      )}

      {showDateModal && (
        <ShootDateModal
          current={shootStartDate}
          onSave={handleSaveDate}
          onClose={() => setShowDateModal(false)}
        />
      )}
    </div>
  );
}
