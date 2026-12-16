function useRoleStats({ master, schedule, roleSchedule, profile }) {
  const roleColumns = useMemo(() =>
    (profile?.columns || []).filter((c) => c.type === "role"), [profile]);

  return useMemo(() => {
    const rows = (master?.rows || []).filter((r) => !r.discarded);
    const rowsById = new Map(rows.map((r) => [r.id, r]));
    const sceneState = schedule?.sceneState || {};
    const groups = schedule?.groups || [];

    // 全局拍摄进度（已拍场数 / 总场数）
    const allShotCount = rows.filter((r) => (sceneState[r.id] || {}).status === "已拍").length;
    const globalProgress = rows.length > 0 ? allShotCount / rows.length : 0;

    return roleColumns.map((col, idx) => {
      const roleEntry = _rsFind(roleSchedule.roles, col.label) || {};
      const totalRows = rows.filter((r) => !!r.fields[col.id]);
      const totalScenes = totalRows.length;
      const totalPages = sumPages(totalRows);
      const shotRows = totalRows.filter((r) => (sceneState[r.id] || {}).status === "已拍");
      const shotScenes = shotRows.length;
      const shotPages = sumPages(shotRows);

      const plannedDays = groups.filter((g) =>
        g.sceneIds.some((sid) => { const r = rowsById.get(sid); return r && !!r.fields[col.id]; })
      );
      const totalPlannedDays = plannedDays.length;
      const shotDays = plannedDays.filter((g) =>
        g.sceneIds.some((sid) => {
          const r = rowsById.get(sid);
          return r && !!r.fields[col.id] && (sceneState[sid] || {}).status === "已拍";
        })
      ).length;

      const contractDays = roleEntry.contractDays || null;
      const contractStart = roleEntry.contractStart || "";
      const contractEnd = roleEntry.contractEnd || "";
      const actor = roleEntry.actor || "";
      const gender = roleEntry.gender || "";
      const notes = roleEntry.notes || "";
      const segCount = countInGroupRuns(roleEntry.segments);
      const workHours = roleEntry.workHours || null;
      const restHours = roleEntry.restHours || null;

      const lastDate = plannedDays.reduce((max, g) => g.date && g.date > (max || "") ? g.date : max, null);

      const warnings = [];
      if (contractDays && totalPlannedDays > contractDays) {
        warnings.push({ type: "days", text: `超合同天数 (计划${totalPlannedDays} > 合同${contractDays})` });
      }
      if (contractEnd && lastDate && lastDate > contractEnd) {
        warnings.push({ type: "period", text: `超合同周期 (${lastDate} > ${contractEnd})` });
      }
      if (contractStart) {
        const firstDate = plannedDays.reduce((min, g) => g.date && (!min || g.date < min) ? g.date : min, null);
        if (firstDate && firstDate < contractStart) {
          warnings.push({ type: "period", text: `早于合同开始 (${firstDate} < ${contractStart})` });
        }
      }
      if (totalScenes > 0) {
        const roleProgress = shotScenes / totalScenes;
        if (globalProgress - roleProgress > 0.2) {
          const gp = (globalProgress * 100).toFixed(0);
          const rp = (roleProgress * 100).toFixed(0);
          warnings.push({ type: "progress", text: `进度落后 (全局已拍${gp}% vs 角色已拍${rp}%)` });
        }
      }

      // 里程碑提醒（天数/场次/页数过半、杀青）
      if (totalPlannedDays > 0 && shotDays > 0 && shotDays < totalPlannedDays) {
        if (shotDays * 2 >= totalPlannedDays) {
          warnings.push({ type: "half-days", text: `天数过半` });
        }
      }
      if (totalScenes > 0 && shotScenes > 0 && shotScenes < totalScenes) {
        if (shotScenes * 2 >= totalScenes) {
          warnings.push({ type: "half-scenes", text: `场次过半` });
        }
      }
      if (totalPages > 0 && shotPages > 0 && shotPages < totalPages) {
        if (shotPages * 2 >= totalPages) {
          warnings.push({ type: "half-pages", text: `页数过半` });
        }
      }
      if (totalPlannedDays > 0 && shotDays >= totalPlannedDays && totalScenes > 0 && shotScenes < totalScenes) {
        warnings.push({ type: "wrap", text: `即将杀青` });
      }
      const leaveConflicts = [];
      for (const g of plannedDays) {
        if (!g.date) continue;
        const dayStatus = roleStatusOnDate(roleEntry, g.date);
        if (dayStatus === STATUS_APPROVED || dayStatus === STATUS_PENDING || dayStatus === STATUS_OUT) {
          leaveConflicts.push(g.date);
        }
      }
      if (leaveConflicts.length > 0) {
        const dates = leaveConflicts.slice(0, 3).map((d) => d.slice(5)).join("、");
        const suffix = leaveConflicts.length > 3 ? ` 等${leaveConflicts.length}天` : "";
        warnings.push({ type: "conflict", text: `档期冲突：${dates}${suffix} 请假/不在组但有排期` });
      }

      let status = "normal";
      let statusLabel = "正常";
      const hasContractWarn = warnings.some((w) => ["days","period","progress","conflict"].includes(w.type));
      const hasMilestone = warnings.some((w) => ["half-days","half-scenes","half-pages","wrap"].includes(w.type));
      if (hasContractWarn) {
        status = "warn";
        statusLabel = "预警 / 提示";
      } else if (hasMilestone) {
        const isWrap = warnings.some((w) => w.type === "wrap");
        status = isWrap ? "wrap" : "milestone";
        statusLabel = isWrap ? "即将杀青" : "里程碑";
      } else if (segCount === 0 && !actor) {
        status = "empty";
        statusLabel = "未登记";
      } else if (totalScenes > 0 && shotScenes === totalScenes) {
        status = "done";
        statusLabel = "已杀青";
      }

      return {
        idx: idx + 1, label: col.label, actor, gender, notes,
        col,                       // 原 column 对象,用于 dispatch
        roleEntry,                 // 原 entry,用于抽屉编辑
        contractDays, contractStart, contractEnd,
        workHours, restHours,
        shotDays, totalPlannedDays,
        shotScenes, totalScenes,
        shotPages, totalPages,
        segCount,
        warnings, status, statusLabel,
      };
    });
  }, [master, schedule, roleSchedule, roleColumns]);
}

// 5 视图模式:概览 / 进度条 / 纯文字 / 档期编辑 / 主演档期统计
const ROLES_VIEW_MODES = [
  { id: "overview",      label: "概览",       icon: "▤" },
  { id: "progress",      label: "进度条",     icon: "▰" },
  { id: "text",          label: "纯文字",     icon: "T"  },
  { id: "calendar",      label: "档期日历",   icon: "📅" },
  { id: "edit",          label: "档期编辑",   icon: "✎" },
  { id: "castSchedule",  label: "主演档期统计", icon: "⊞" },
];

const ROLES_VIEW_LS_KEY = "fpw:rolesView:mode";

// ---------------------------------------------------------------------------
// 档期日历总览 — 翻页月历，每天格子显示请假/无档期演员简称圆圈
// ---------------------------------------------------------------------------

const RC_STATUS_LABEL = { approved: "已批请假", pending: "待批请假", out: "无档期" };
const RC_MONTH_CN = ["一月","二月","三月","四月","五月","六月","七月","八月","九月","十月","十一月","十二月"];

// 12 distinct hues for role color assignment
const RC_ROLE_PALETTES = [
  { bg: "#fce7f3", fg: "#9d174d", border: "#f9a8d4" }, // pink
  { bg: "#ede9fe", fg: "#5b21b6", border: "#c4b5fd" }, // violet
  { bg: "#dbeafe", fg: "#1e40af", border: "#93c5fd" }, // blue
  { bg: "#d1fae5", fg: "#065f46", border: "#6ee7b7" }, // emerald
  { bg: "#fef3c7", fg: "#92400e", border: "#fcd34d" }, // amber
  { bg: "#fee2e2", fg: "#991b1b", border: "#fca5a5" }, // red
  { bg: "#e0f2fe", fg: "#0c4a6e", border: "#7dd3fc" }, // sky
  { bg: "#f0fdf4", fg: "#14532d", border: "#86efac" }, // green
  { bg: "#fdf4ff", fg: "#701a75", border: "#e879f9" }, // fuchsia
  { bg: "#fff7ed", fg: "#7c2d12", border: "#fdba74" }, // orange
  { bg: "#f0f9ff", fg: "#164e63", border: "#67e8f9" }, // cyan
  { bg: "#fafaf9", fg: "#292524", border: "#a8a29e" }, // stone
];

function RolesCalendar({ stats, roleSchedule, schedule, profile }) {
  const shootMonths = React.useMemo(() => {
    const dates = (schedule?.groups || []).map((g) => g.date).filter(Boolean).sort();
    if (dates.length === 0) return [];
    const seen = new Set();
    const months = [];
    dates.forEach((d) => {
      const ym = d.slice(0, 7);
      if (!seen.has(ym)) { seen.add(ym); months.push(ym); }
    });
    return months;
  }, [schedule]);

  const [curIdx, setCurIdx] = React.useState(0);
  React.useEffect(() => { setCurIdx(0); }, [shootMonths.length]);

  const shootDateSet = React.useMemo(() => {
    const s = new Set();
    (schedule?.groups || []).forEach((g) => { if (g.date) s.add(g.date); });
    return s;
  }, [schedule]);

  const abbrevMap = React.useMemo(() => profile?.roleAbbreviations || {}, [profile]);
  const entryMap = React.useMemo(() => {
    const m = {};
    (roleSchedule?.roles || []).forEach((r) => { m[r.label] = r; });
    return m;
  }, [roleSchedule]);

  // Assign a stable color palette to each role by index
  const colorMap = React.useMemo(() => {
    const m = {};
    stats.forEach((s, i) => { m[s.label] = RC_ROLE_PALETTES[i % RC_ROLE_PALETTES.length]; });
    return m;
  }, [stats]);

  if (shootMonths.length === 0) {
    return (
      <div className="rc4-empty">
        <div style={{ fontSize: 48, marginBottom: 12 }}>📅</div>
        <div style={{ fontSize: 15, fontWeight: 600, color: "var(--ink-2)" }}>暂无排期日期</div>
        <div style={{ fontSize: 12, color: "var(--ink-4)", marginTop: 4 }}>请先在大计划中为天组设置日期</div>
      </div>
    );
  }

  const ym = shootMonths[curIdx];
  const [y, mo] = ym.split("-").map(Number);

  return (
    <div className="rc4-wrap">
      {/* Top bar */}
      <div className="rc4-topbar">
        <div className="rc4-title-block">
          <div className="rc4-hero-month">{RC_MONTH_CN[mo - 1]}</div>
          <div className="rc4-hero-year">{y} 年</div>
        </div>
        <div className="rc4-nav-block">
          <div className="rc4-pills">
            {shootMonths.map((ym2, i) => {
              const [, mm] = ym2.split("-").map(Number);
              return (
                <button key={ym2} className={"rc4-pill" + (i === curIdx ? " active" : "")}
                  onClick={() => setCurIdx(i)} title={ym2}>{mm}月</button>
              );
            })}
          </div>
          <div className="rc4-arrows">
            <button className="rc4-arrow" onClick={() => setCurIdx((i) => Math.max(0, i - 1))}
              disabled={curIdx === 0}>‹</button>
            <span className="rc4-pager">{curIdx + 1} / {shootMonths.length}</span>
            <button className="rc4-arrow" onClick={() => setCurIdx((i) => Math.min(shootMonths.length - 1, i + 1))}
              disabled={curIdx === shootMonths.length - 1}>›</button>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="rc4-legend">
        <span className="rc4-legend-label">图注</span>
        <span className="rc4-legend-item">
          <span className="rc4-legend-sym rc4-legend-sym-x">✕</span>缺席（已批请假 / 无档期）
        </span>
        <span className="rc4-legend-item">
          <span className="rc4-legend-sym rc4-legend-sym-q">?</span>待确认（待批请假）
        </span>
        <span className="rc4-legend-sep" />
        <span className="rc4-legend-item"><span className="rc4-shoot-pill">📷 拍摄日</span></span>
        <span className="rc4-legend-item"><span className="rc4-today-demo">今</span>今天</span>
        <span className="rc4-legend-item rc4-legend-hint">色块颜色 = 角色，符号 = 状态 · 点击格子查看详情</span>
      </div>

      {/* Calendar */}
      <RolesCalMonth key={ym} year={y} month={mo - 1}
        stats={stats} entryMap={entryMap} abbrevMap={abbrevMap} colorMap={colorMap} shootDateSet={shootDateSet} />
    </div>
  );
}

function RolesCalMonth({ year, month, stats, entryMap, abbrevMap, colorMap, shootDateSet }) {
  const cells = React.useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const leading = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const out = [];
    for (let i = 0; i < leading; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) out.push(d);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [year, month]);

  const isoOf = (d) =>
    `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const today = new Date().toISOString().slice(0, 10);

  const [popover, setPopover] = React.useState(null); // { iso, badges, rect }
  const gridRef = React.useRef(null);

  const handleCellClick = React.useCallback((e, iso, badges, d) => {
    if (badges.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const gridRect = gridRef.current ? gridRef.current.getBoundingClientRect() : rect;
    setPopover((prev) => prev && prev.iso === iso ? null : { iso, badges, d, rect, gridRect });
  }, []);

  React.useEffect(() => {
    if (!popover) return;
    const close = () => setPopover(null);
    document.addEventListener("click", close, true);
    return () => document.removeEventListener("click", close, true);
  }, [popover]);

  return (
    <div className="rc4-cal" onClick={(e) => { if (e.target === e.currentTarget) setPopover(null); }}>
      <div className="rc4-weekhead">
        {["一","二","三","四","五","六","日"].map((w, i) => (
          <div key={w} className={"rc4-wh" + (i >= 5 ? " rc4-wh-weekend" : "")}>{w}</div>
        ))}
      </div>
      <div className="rc4-grid" ref={gridRef}>
        {cells.map((d, i) => {
          if (d === null) return <div key={i} className="rc4-cell rc4-cell-empty" />;
          const iso = isoOf(d);
          const isShoot = shootDateSet.has(iso);
          const isToday = iso === today;
          const isWeekend = (i % 7) >= 5;
          const badges = [];
          stats.forEach((s) => {
            const entry = entryMap[s.label];
            const status = entry ? roleStatusOnDate(entry, iso) : STATUS_IN;
            if (status !== STATUS_IN) {
              badges.push({
                abbrev: abbrevMap[s.label] || s.label.charAt(0),
                status,
                label: s.label,
                color: colorMap[s.label] || RC_ROLE_PALETTES[0],
              });
            }
          });
          const isOpen = popover && popover.iso === iso;
          const cls = ["rc4-cell",
            isShoot ? "rc4-shoot" : "",
            isToday ? "rc4-today" : "",
            isWeekend ? "rc4-weekend" : "",
            badges.length > 0 ? "rc4-cell-clickable" : "",
            isOpen ? "rc4-cell-open" : "",
          ].filter(Boolean).join(" ");
          return (
            <div key={i} className={cls}
              onClick={(e) => { e.stopPropagation(); handleCellClick(e, iso, badges, d); }}>
              <div className="rc4-cell-head">
                <span className="rc4-daynum">{d}</span>
                {isShoot && !isToday && <span className="rc4-shoot-dot" />}
              </div>
              {badges.length > 0 && (
                <div className="rc4-chips">
                  {badges.map((b) => {
                    const statusIcon = b.status === "approved" ? "✕" : b.status === "pending" ? "?" : "—";
                    return (
                      <span key={b.label}
                        className="rc4-chip-role"
                        style={{ background: b.color.bg, color: b.color.fg, borderColor: b.color.border }}
                        title={b.label + " · " + RC_STATUS_LABEL[b.status]}>
                        <span className="rc4-chip-abbrev">{b.label}</span>
                        <span className="rc4-chip-status">{statusIcon}</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Popover */}
      {popover && (
        <RolesCalPopover
          iso={popover.iso}
          d={popover.d}
          badges={popover.badges}
          cellRect={popover.rect}
          gridRect={popover.gridRect}
          onClose={() => setPopover(null)}
        />
      )}
    </div>
  );
}

function RolesCalPopover({ iso, d, badges, cellRect, gridRect, onClose }) {
  const ref = React.useRef(null);
  const [pos, setPos] = React.useState({ top: 0, left: 0 });

  React.useEffect(() => {
    if (!ref.current) return;
    const ph = ref.current.offsetHeight || 160;
    const pw = ref.current.offsetWidth || 200;
    let top = cellRect.bottom - gridRect.top + 8;
    let left = cellRect.left - gridRect.left;
    if (left + pw > gridRect.width - 8) left = gridRect.width - pw - 8;
    if (left < 0) left = 0;
    if (top + ph > gridRect.height - 8) top = cellRect.top - gridRect.top - ph - 8;
    setPos({ top, left });
  }, [cellRect, gridRect]);

  const [, mo, day] = iso.split("-");
  const title = `${Number(mo)}月${Number(day)}日 · 缺席 ${badges.length} 人`;

  return (
    <div ref={ref} className="rc4-popover" style={{ top: pos.top, left: pos.left }}
      onClick={(e) => e.stopPropagation()}>
      <div className="rc4-popover-head">
        <span className="rc4-popover-title">{title}</span>
        <button className="rc4-popover-close" onClick={onClose}>✕</button>
      </div>
      <div className="rc4-popover-list">
        {badges.map((b) => {
          const statusIcon = b.status === "approved" ? "✕" : b.status === "pending" ? "?" : "—";
          return (
            <div key={b.label} className="rc4-popover-row">
              <span className="rc4-chip-role rc4-chip-role-lg"
                style={{ background: b.color.bg, color: b.color.fg, borderColor: b.color.border }}>
                <span className="rc4-chip-abbrev">{b.abbrev}</span>
                <span className="rc4-chip-status">{statusIcon}</span>
              </span>
              <span className="rc4-popover-name">{b.label}</span>
              <span className={"rc4-popover-status rc4-popover-status-" + b.status}>
                {RC_STATUS_LABEL[b.status]}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
function RolesView({ profile, master, schedule, roleSchedule, dispatch, parserStatus, zoom, onZoom }) {
  const stats = useRoleStats({ master, schedule, roleSchedule, profile });
  const roleColumns = useMemo(() =>
    (profile?.columns || []).filter((c) => c.type === "role"), [profile]);

  const [mode, setMode] = useState(() => {
    try {
      const v = localStorage.getItem(ROLES_VIEW_LS_KEY);
      if (v && ROLES_VIEW_MODES.some((m) => m.id === v)) return v;
    } catch {}
    return "overview";
  });
  useEffect(() => {
    try { localStorage.setItem(ROLES_VIEW_LS_KEY, mode); } catch {}
  }, [mode]);

  // drawer state — 从概览/进度条/纯文字点行打开
  const [drawerRoleLabel, setDrawerRoleLabel] = useState(null);
  const drawerRoleStat = drawerRoleLabel
    ? stats.find((s) => s.label === drawerRoleLabel)
    : null;

  // 拍摄窗口 (传给抽屉用于 LLM 解析)
  const shootWindow = useMemo(() => {
    const dates = (schedule?.groups || []).map((g) => g.date).filter(Boolean).sort();
    const today = new Date().toISOString().slice(0, 10);
    return { start: dates[0] || today, end: dates[dates.length - 1] || today };
  }, [schedule.groups]);

  return (
    <div className="view-root rv-view">
      <div className="rv-top-bar">
        <span className="rv-top-bar-title">角色 · {stats.length} 位</span>
        <div className="rv-mode-switch">
          {ROLES_VIEW_MODES.map((m) => (
            <button
              key={m.id}
              className={`rv-mode-btn ${mode === m.id ? "active" : ""}`}
              onClick={() => setMode(m.id)}
              title={m.label}
            >
              <span className="rv-mode-icon">{m.icon}</span>
              <span className="rv-mode-label">{m.label}</span>
            </button>
          ))}
        </div>
        <span className={`rs-parser-status ${parserStatus.ready ? "ready" : "missing"}`} style={{ marginLeft: "auto" }}>
          {parserStatus.ready ? "DeepSeek 解析已就绪" : "⚠ 未配置 DeepSeek key"}
        </span>
        {onZoom && (
          <div className="palette-zoom">
            <button className="zoom-btn" onClick={() => onZoom((z) => Math.max(60, z - 10))} disabled={zoom <= 60} title="缩小">－</button>
            <span className="zoom-label" onClick={() => onZoom(100)} title="点击重置为 100%">{zoom}%</span>
            <button className="zoom-btn" onClick={() => onZoom((z) => Math.min(150, z + 10))} disabled={zoom >= 150} title="放大">＋</button>
          </div>
        )}
      </div>

      {mode === "overview" && (
        <RolesOverview stats={stats} onPickRole={setDrawerRoleLabel} />
      )}
      {mode === "progress" && (
        <RolesProgress stats={stats} onPickRole={setDrawerRoleLabel} />
      )}
      {mode === "text" && (
        <RolesText stats={stats} onPickRole={setDrawerRoleLabel} />
      )}
      {mode === "calendar" && (
        <RolesCalendar
          stats={stats}
          roleSchedule={roleSchedule}
          schedule={schedule}
          profile={profile}
        />
      )}
      {mode === "edit" && (
        <RolesEditGrid
          profile={profile}
          roleSchedule={roleSchedule}
          schedule={schedule}
          dispatch={dispatch}
          parserStatus={parserStatus}
        />
      )}
      {mode === "castSchedule" && (
        <CastScheduleView
          stats={stats}
          master={master}
          roleSchedule={roleSchedule}
          schedule={schedule}
          dispatch={dispatch}
        />
      )}

      {drawerRoleStat && (
        <RoleDrawer
          stat={drawerRoleStat}
          parserReady={parserStatus.ready}
          shootStart={shootWindow.start}
          shootEnd={shootWindow.end}
          dispatch={dispatch}
          onClose={() => setDrawerRoleLabel(null)}
        />
      )}
    </div>
  );
}

// === 视图 1: 概览 (扁平表格) =================================================
function RolesOverview({ stats, onPickRole }) {
  return (
    <div className="rv-table-wrap">
      <table className="table rv-table">
        <thead>
          <tr>
            <th style={{width:40}}>#</th>
            <th>角色</th>
            <th>演员</th>
            <th>合同周期</th>
            <th style={{width:70}}>合同天</th>
            <th style={{width:60}}>进离组次数</th>
            <th>备注</th>
            <th style={{width:90}}>状态</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((s) => (
            <tr key={s.label} className="rv-row" onClick={() => onPickRole(s.label)}>
              <td className="rv-num">{s.idx}</td>
              <td className="rv-role-name">{s.label}</td>
              <td>{s.actor || <span className="rv-dim">—</span>}</td>
              <td className="rv-mono">
                {s.contractStart && s.contractEnd
                  ? `${s.contractStart} ~ ${s.contractEnd}`
                  : <span className="rv-dim">—</span>}
              </td>
              <td className="rv-mono">{s.contractDays ? `${s.contractDays} 天` : <span className="rv-dim">—</span>}</td>
              <td className="rv-mono">{s.segCount > 0 ? s.segCount : <span className="rv-dim">—</span>}</td>
              <td className="rv-notes">{s.notes
                ? <span title={s.notes}>{String(s.notes).split(/[;\n]/)[0].trim()}</span>
                : <span className="rv-dim">—</span>}</td>
              <td><RvStatusBadge stat={s} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// === 视图 2: 进度条 (Notion 细分段) ==========================================
function RolesProgress({ stats, onPickRole }) {
  return (
    <div className="rv-table-wrap">
      <table className="table rv-table rv-table-progress">
        <thead>
          <tr>
            <th style={{width:40}}>#</th>
            <th>角色</th>
            <th>演员</th>
            <th>天数 (已拍/计划/合同)</th>
            <th>场数 (已拍/总)</th>
            <th>页数 (已拍/总)</th>
            <th>状态</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((s) => (
            <tr key={s.label} className="rv-row" onClick={() => onPickRole(s.label)}>
              <td className="rv-num">{s.idx}</td>
              <td className="rv-role-name">{s.label}</td>
              <td>{s.actor || <span className="rv-dim">—</span>}</td>
              <td>
                <ProgressBar
                  shot={s.shotDays}
                  planned={s.totalPlannedDays}
                  total={s.contractDays}
                  fmt="days"
                />
              </td>
              <td>
                <ProgressBar
                  shot={s.shotScenes}
                  total={s.totalScenes}
                  fmt="scenes"
                />
              </td>
              <td>
                <ProgressBar
                  shot={s.shotPages}
                  total={s.totalPages}
                  fmt="pages"
                />
              </td>
              <td><RvStatusBadge stat={s} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Notion 风格的细分段进度条:深色 = 已拍,中色 = 已计划/总数中已规划,浅色 = 未规划
function ProgressBar({ shot, planned, total, fmt }) {
  // 用整数段数表达;天数最多 60 段,场/页用 total 自身
  const SEG = fmt === "days" ? Math.min(40, Math.max(total || 0, 1))
            : Math.min(40, Math.max(total || 0, 1));
  const totalNum = total || 0;
  const shotNum = shot || 0;
  const plannedNum = planned !== undefined ? Math.max(planned, shotNum) : shotNum;

  // 三段比例:已拍 / 已计划-已拍 / 未规划
  const shotSeg = totalNum > 0 ? Math.round(SEG * (shotNum / totalNum)) : 0;
  const plannedSeg = totalNum > 0 ? Math.round(SEG * (plannedNum / totalNum)) : 0;

  const cells = [];
  for (let i = 0; i < SEG; i++) {
    let cls = "pb-cell pb-empty";
    if (i < shotSeg) cls = "pb-cell pb-shot";
    else if (i < plannedSeg) cls = "pb-cell pb-planned";
    cells.push(<span key={i} className={cls} />);
  }

  let label;
  if (fmt === "days") {
    label = `${shotNum} / ${planned !== undefined ? planned : "—"} / ${total ?? "—"}`;
  } else if (fmt === "pages") {
    label = `${pageDisp(shotNum)} / ${pageDisp(totalNum)}`;
  } else {
    label = `${shotNum} / ${totalNum}`;
  }

  const pct = totalNum > 0 ? Math.round((shotNum / totalNum) * 100) : 0;

  return (
    <div className="pb-wrap">
      <div className="pb-bar">{cells}</div>
      <div className="pb-meta">
        <span className="pb-label">{label}</span>
        <span className="pb-pct">{pct}%</span>
      </div>
    </div>
  );
}

// === 视图 3: 纯文字 (现在的 RoleProgressView 风格) ===========================
function RolesText({ stats, onPickRole }) {
  return (
    <div className="rv-table-wrap">
      <table className="table rv-table">
        <thead>
          <tr>
            <th style={{width:40}}>#</th>
            <th>角色名</th>
            <th>演员</th>
            <th>已拍天/计划天/合同天</th>
            <th>已拍场/总场</th>
            <th>已拍页/总页</th>
            <th>预警 / 提示</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((s) => (
            <tr
              key={s.label}
              className={`rv-row ${s.warnings.some((w) => ["days","period","progress","conflict"].includes(w.type)) ? "rp-warn-row" : s.warnings.some((w) => ["half-days","half-scenes","half-pages","wrap"].includes(w.type)) ? "rp-milestone-row" : ""}`}
              onClick={() => onPickRole(s.label)}
            >
              <td className="rv-num">{s.idx}</td>
              <td className="rv-role-name">{s.label}</td>
              <td>{s.actor || <span className="rv-dim">—</span>}</td>
              <td className="rv-mono">{s.shotDays} / {s.totalPlannedDays} / {s.contractDays ?? "—"}</td>
              <td className="rv-mono">{s.shotScenes} / {s.totalScenes}</td>
              <td className="rv-mono">{pageDisp(s.shotPages)} / {pageDisp(s.totalPages)}</td>
              <td className="rp-warn-cell">
                {s.warnings.length === 0
                  ? <span className="rv-dim">—</span>
                  : <div className="rp-tag-group">
                      {s.warnings.map((w, i) => {
                        const icon = w.type === "wrap" ? "🎬" : ["half-days","half-scenes","half-pages"].includes(w.type) ? "🏁" : "⚠";
                        return <span key={i} className={`rp-tag rp-tag-${w.type}`}>{icon} {w.text}</span>;
                      })}
                    </div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// === 视图 4: 档期编辑 (复用原来的卡片栅格) ===================================
function RolesEditGrid({ profile, roleSchedule, schedule, dispatch, parserStatus }) {
  return (
    <RoleScheduleView
      profile={profile}
      roleSchedule={roleSchedule}
      schedule={schedule}
      dispatch={dispatch}
      parserStatus={parserStatus}
    />
  );
}

// === 状态徽章 ==============================================================
function RvStatusBadge({ stat }) {
  const contractWarns = stat.warnings.filter((w) => ["days","period","progress","conflict"].includes(w.type));
  const milestoneWarns = stat.warnings.filter((w) => ["half-days","half-scenes","half-pages","wrap"].includes(w.type));
  if (contractWarns.length > 0) {
    const tip = stat.warnings.map((w) => w.text).join("\n");
    return <span className="rv-badge warn" title={tip}>⚠ {contractWarns.length}条预警</span>;
  }
  if (milestoneWarns.length > 0) {
    const tip = milestoneWarns.map((w) => w.text).join("\n");
    const isWrap = milestoneWarns.some((w) => w.type === "wrap");
    return <span className={`rv-badge ${isWrap ? "wrap" : "milestone"}`} title={tip}>{isWrap ? "🎬 即将杀青" : `🏁 ${milestoneWarns.length}个里程碑`}</span>;
  }
  if (stat.status === "done") return <span className="rv-badge done">✓ 已杀青</span>;
  if (stat.status === "empty") return <span className="rv-badge empty">未登记</span>;
  return <span className="rv-badge normal">正常</span>;
}

// === 抽屉:复用 RoleScheduleCard 的所有交互 ==================================
function RoleDrawer({ stat, parserReady, shootStart, shootEnd, dispatch, onClose }) {
  // ESC 关闭
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // 用一个不随 collapseSignal 折叠的 wrapper:抽屉里就一张卡,不需要折叠
  const collapseSignal = useMemo(() => ({ value: false, n: 1 }), [stat.label]);

  return (
    <div className="rv-drawer-backdrop" onClick={onClose}>
      <div className="rv-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="rv-drawer-head">
          <span className="rv-drawer-title">{stat.label}</span>
          {stat.actor && <span className="rv-drawer-actor">{stat.actor}</span>}
          <button className="icon-btn rv-drawer-close" onClick={onClose} title="关闭 (ESC)">×</button>
        </div>
        <div className="rv-drawer-body">
          <RoleScheduleCard
            role={stat.label}
            entry={stat.roleEntry}
            parserReady={parserReady}
            shootStart={shootStart}
            shootEnd={shootEnd}
            dispatch={dispatch}
            collapseSignal={collapseSignal}
          />
        </div>
      </div>
    </div>
  );
}

// 自适应高度 textarea:输入多少行就长多高,内容完全可见
function AutoGrowTextarea({ value, onChange, onBlur, placeholder, className, minRows = 6 }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      className={className}
      value={value}
      placeholder={placeholder}
      onChange={onChange}
      onBlur={onBlur}
      rows={minRows}
    />
  );
}

// ---------------------------------------------------------------------------
// Role-schedule view — per-role natural-language availability editor
// ---------------------------------------------------------------------------

function RoleScheduleView({ profile, roleSchedule, schedule, dispatch, parserStatus }) {
  const roleColumns = useMemo(
    () => profile.columns.filter((c) => c.type === "role"),
    [profile.columns]
  );
  // master collapse signal — bumping this counter forces all RoleScheduleCards
  // to reset their collapsed state to the requested value
  const [collapseSignal, setCollapseSignal] = useState({ value: null, n: 0 });

  // Compute shoot window for LLM context (min / max of group dates if any)
  const shootWindow = useMemo(() => {
    const dates = schedule.groups.map((g) => g.date).filter(Boolean).sort();
    const today = new Date().toISOString().slice(0, 10);
    return {
      start: dates[0] || today,
      end: dates[dates.length - 1] || today,
    };
  }, [schedule.groups]);

  return (
    <div className="view-root rs-view">
      <div className="rs-top-bar">
        <span className="rs-top-bar-title">角色档期 · 自然语言输入</span>
        <span className="rs-top-bar-hint">
          举例："4月1日进组，7月15日离组；周六日不来；5月20号朋友婚礼想请假一天"
        </span>
        <button
          className="icon-btn"
          onClick={() => setCollapseSignal((s) => ({ value: false, n: s.n + 1 }))}
          title="展开所有角色卡片"
        >全部展开</button>
        <button
          className="icon-btn"
          onClick={() => setCollapseSignal((s) => ({ value: true, n: s.n + 1 }))}
          title="折叠所有角色卡片"
        >全部折叠</button>
        <span className={`rs-parser-status ${parserStatus.ready ? "ready" : "missing"}`} style={{ marginLeft: "auto" }}>
          {parserStatus.ready
            ? "DeepSeek 解析已就绪"
            : "⚠ 未配置 DeepSeek key"}
        </span>
      </div>
      {roleColumns.length === 0 ? (
        <div className="rs-empty">此项目未识别到任何角色列。</div>
      ) : (
        <div className="rs-list">
          {roleColumns.map((col) => (
            <RoleScheduleCard
              key={col.id}
              role={col.label}
              entry={_rsFind(roleSchedule.roles, col.label) || { rawInput: "", segments: [] }}
              parserReady={parserStatus.ready}
              shootStart={shootWindow.start}
              shootEnd={shootWindow.end}
              dispatch={dispatch}
              collapseSignal={collapseSignal}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// 性别切换 — 极简两态按钮组,放在角色卡头部
function GenderToggle({ gender, onChange }) {
  const stop = (e) => { e.stopPropagation(); };
  return (
    <span className="rs-gender-toggle" onClick={stop} onMouseDown={stop}>
      <button
        className={`rs-gender-btn male ${gender === "男" ? "active" : ""}`}
        onClick={() => onChange(gender === "男" ? "" : "男")}
        title="男"
      >♂</button>
      <button
        className={`rs-gender-btn female ${gender === "女" ? "active" : ""}`}
        onClick={() => onChange(gender === "女" ? "" : "女")}
        title="女"
      >♀</button>
    </span>
  );
}

function RoleScheduleCard({ role, entry, parserReady, shootStart, shootEnd, dispatch, collapseSignal }) {
  const [draft, setDraft] = useState(entry.rawInput || "");
  const [parsing, setParsing] = useState(false);
  const [errMsg, setErrMsg] = useState(null);
  // pendingResult: 解析返回但用户尚未确认应用的结果。{ segments, actor, contractDays, ... , rawInput }
  const [pendingResult, setPendingResult] = useState(null);
  const segCount = (entry.segments || []).length;
  // auto-collapse cards that have no segments yet (quieter first view),
  // expand the ones that already have segments parsed
  const [collapsed, setCollapsed] = useState(segCount === 0);
  const [calCollapsed, setCalCollapsed] = useState(false);

  // Respond to global expand/collapse signal from the top bar
  useEffect(() => {
    if (!collapseSignal || collapseSignal.value === null) return;
    setCollapsed(collapseSignal.value);
  }, [collapseSignal && collapseSignal.n]);

  useEffect(() => { setDraft(entry.rawInput || ""); }, [entry.rawInput]);

  const doParse = async () => {
    if (!parserReady) {
      setErrMsg("LLM 解析未就绪 — 请检查 DeepSeek key 配置。");
      return;
    }
    setParsing(true);
    setErrMsg(null);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const resp = await apiPost("/api/parse_availability", {
        rawText: draft,
        roleName: role,
        today,
        shootStart,
        shootEnd,
      });
      if (!resp.ok) throw new Error(resp.error || "解析失败");
      // 不直接落库,先把解析结果暂存到 pendingResult,等用户点「应用」
      setPendingResult({
        rawInput: draft,
        segments: resp.segments || [],
        actor: resp.actor || "",
        gender: resp.gender || "",
        contractDays: resp.contractDays || null,
        contractStart: resp.contractStart || "",
        contractEnd: resp.contractEnd || "",
        workHours: resp.workHours || null,
        restHours: resp.restHours || null,
        notes: resp.notes || "",
      });
    } catch (err) {
      setErrMsg(String(err.message || err));
    } finally {
      setParsing(false);
    }
  };

  const applyPending = () => {
    if (!pendingResult) return;
    dispatch({
      type: "RS_REPLACE_SEGMENTS",
      roleLabel: role,
      segments: pendingResult.segments,
      rawInput: pendingResult.rawInput,
    });
    const meta = {};
    if (pendingResult.actor) meta.actor = pendingResult.actor;
    if (pendingResult.gender) meta.gender = pendingResult.gender;
    if (pendingResult.contractDays) meta.contractDays = pendingResult.contractDays;
    if (pendingResult.contractStart) meta.contractStart = pendingResult.contractStart;
    if (pendingResult.contractEnd) meta.contractEnd = pendingResult.contractEnd;
    if (pendingResult.workHours) meta.workHours = pendingResult.workHours;
    if (pendingResult.restHours) meta.restHours = pendingResult.restHours;
    if (pendingResult.notes) meta.notes = pendingResult.notes;
    if (Object.keys(meta).length > 0) {
      dispatch({ type: "RS_UPDATE_META", roleLabel: role, patch: meta });
    }
    setPendingResult(null);
  };

  const discardPending = () => setPendingResult(null);

  const onSaveRaw = () => {
    if (draft !== entry.rawInput) {
      dispatch({ type: "RS_SET_RAW", roleLabel: role, rawInput: draft });
    }
  };

  return (
    <div className={`rs-card ${collapsed ? "collapsed" : ""}`}>
      <div className="rs-card-head" onClick={() => setCollapsed((v) => !v)}>
        <span className={`rs-card-toggle ${collapsed ? "collapsed" : ""}`}>▼</span>
        <span className="rs-card-role">{role}</span>
        <GenderToggle
          gender={entry.gender || ""}
          onChange={(g) => dispatch({ type: "RS_UPDATE_META", roleLabel: role, patch: { gender: g } })}
        />
        <span className={`rs-card-count ${segCount > 0 ? "has" : ""}`}>
          {segCount > 0 ? `${segCount} 次进离组` : "未登记"}
        </span>
        {collapsed && (
          <span className="rs-card-head-summary">
            {entry.actor && <span className="actor">{entry.actor}</span>}
            {entry.actor && entry.contractStart && entry.contractEnd && <span className="sep">·</span>}
            {entry.contractStart && entry.contractEnd && (
              <span className="range">{entry.contractStart} ~ {entry.contractEnd}</span>
            )}
            {(entry.actor || (entry.contractStart && entry.contractEnd)) && entry.notes && <span className="sep">·</span>}
            {entry.notes && (
              <span className="notes">{String(entry.notes).split(/[;\n]/)[0].trim()}</span>
            )}
          </span>
        )}
      </div>

      {!collapsed && (
      <div className="rs-card-body">
        <AutoGrowTextarea
          className="rs-input"
          value={draft}
          placeholder="用自然语言描述档期:进组日期、离组日期、固定休息日、请假情况…"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={onSaveRaw}
          minRows={6}
        />
        <div className="rs-actions">
          <button
            className="icon-btn primary"
            disabled={parsing || !draft.trim()}
            onClick={doParse}
          >
            {parsing ? "解析中…" : pendingResult ? "重新解析 ↻" : "解析为档期 →"}
          </button>
          {entry.segments && entry.segments.length > 0 && !pendingResult && (
            <button
              className="icon-btn"
              onClick={() =>
                dispatch({
                  type: "RS_REPLACE_SEGMENTS",
                  roleLabel: role,
                  segments: [],
                })
              }
            >清空</button>
          )}
        </div>
        {errMsg && <div className="rs-err">{errMsg}</div>}

        {pendingResult && (
          <ParsePreview
            pending={pendingResult}
            onApply={applyPending}
            onDiscard={discardPending}
          />
        )}

        {!pendingResult && (
          <Fragment>
            <div className="rs-segments">
              {(entry.segments || []).length === 0 ? (
                <div className="rs-segments-empty">尚无档期 — 写好上面的描述,点击"解析"</div>
              ) : (
                entry.segments.map((seg) => (
                  <SegmentChip
                    key={seg.id}
                    seg={seg}
                    onDelete={() =>
                      dispatch({ type: "RS_REMOVE_SEGMENT", roleLabel: role, segmentId: seg.id })
                    }
                    onCycleStatus={() => {
                      const nextType = {
                        "in": "leave_approved",
                        "leave_approved": "leave_pending",
                        "leave_pending": "in",
                      }[seg.type] || "in";
                      dispatch({
                        type: "RS_UPDATE_SEGMENT",
                        roleLabel: role,
                        segmentId: seg.id,
                        patch: { type: nextType },
                      });
                    }}
                    onUpdateDates={(patch) => dispatch({
                      type: "RS_UPDATE_SEGMENT",
                      roleLabel: role,
                      segmentId: seg.id,
                      patch,
                    })}
                  />
                ))
              )}
            </div>

            {(entry.actor || entry.contractDays || entry.workHours || entry.restHours
              || entry.notes
              || (entry.contractStart && entry.contractEnd)) && (
              <div className="rs-meta">
                {entry.actor && <span className="rs-meta-item" data-label="演员">{entry.actor}</span>}
                {entry.contractDays && <span className="rs-meta-item" data-label="合同">{entry.contractDays} 天</span>}
                {entry.contractStart && entry.contractEnd && (
                  <span className="rs-meta-item" data-label="周期">{entry.contractStart} ~ {entry.contractEnd}</span>
                )}
                {entry.workHours && <span className="rs-meta-item" data-label="每日工时">{entry.workHours} 小时</span>}
                {entry.restHours && <span className="rs-meta-item" data-label="连续休息">{entry.restHours} 小时</span>}
                {entry.notes && <span className="rs-meta-item rs-meta-notes" data-label="备注">{entry.notes}</span>}
              </div>
            )}

            {(entry.segments || []).length > 0 && (
              <SegmentCalendar
                segments={entry.segments}
                collapsed={calCollapsed}
                onToggle={() => setCalCollapsed((v) => !v)}
              />
            )}
          </Fragment>
        )}
      </div>
      )}
    </div>
  );
}

// 解析预览面板:展示 LLM 提取的字段 + 时段,等待用户确认应用。只读。
function ParsePreview({ pending, onApply, onDiscard }) {
  const fields = [
    { key: "actor",         label: "演员姓名",     val: pending.actor, wide: false },
    { key: "gender",        label: "性别",         val: pending.gender, wide: false },
    { key: "contractDays",  label: "合同天数",     val: pending.contractDays ? `${pending.contractDays} 天` : "", wide: false },
    { key: "contractRange", label: "合同周期",     val: (pending.contractStart && pending.contractEnd)
                                                      ? `${pending.contractStart} ~ ${pending.contractEnd}` : "", wide: false },
    { key: "workHours",     label: "每日工时",     val: pending.workHours ? `${pending.workHours} 小时` : "", wide: false },
    { key: "restHours",     label: "连续休息时长", val: pending.restHours ? `${pending.restHours} 小时` : "", wide: false },
    { key: "notes",         label: "备注",         val: pending.notes || "", wide: true },
  ];
  const hasAnyField = fields.some((f) => f.val);
  const segCount = (pending.segments || []).length;

  return (
    <div className="rs-preview">
      <div className="rs-preview-head">
        <span className="rs-preview-tag">解析结果预览</span>
        <span className="rs-preview-hint">请核对下列提取结果,确认无误后点「应用」落库</span>
      </div>

      <div className="rs-preview-section">
        <div className="rs-preview-section-title">原文</div>
        <div className="rs-preview-rawtext">{pending.rawInput || "(空)"}</div>
      </div>

      <div className="rs-preview-section">
        <div className="rs-preview-section-title">提取字段</div>
        {hasAnyField ? (
          <div className="rs-preview-fields">
            {fields.map((f) => (
              <div className={`rs-preview-field ${f.val ? "has" : "empty"} ${f.wide ? "wide" : ""}`} key={f.key}>
                <span className="rs-preview-field-label">{f.label}</span>
                <span className="rs-preview-field-value">{f.val || "—"}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="rs-preview-empty">未从原文中识别出合同/工时类字段</div>
        )}
      </div>

      <div className="rs-preview-section">
        <div className="rs-preview-section-title">
          时段 <span className="rs-preview-section-count">{segCount}</span>
        </div>
        {segCount === 0 ? (
          <div className="rs-preview-empty">未识别到任何档期</div>
        ) : (
          <div className="rs-segments">
            {pending.segments.map((seg) => (
              <span key={seg.id} className={`rs-chip ${SEGMENT_TYPE_CLASS[seg.type] || ""}`}>
                <span className="rs-chip-type">{SEGMENT_TYPE_LABEL[seg.type] || seg.type}</span>
                <span className="rs-chip-range">{formatSegment(seg)}</span>
                {seg.note && <span className="rs-chip-note">· {seg.note}</span>}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="rs-preview-actions">
        <button className="icon-btn primary" onClick={onApply}>应用 ✓</button>
        <button className="icon-btn" onClick={onDiscard}>放弃</button>
      </div>
    </div>
  );
}

function SegmentChip({ seg, onDelete, onCycleStatus, onUpdateDates }) {
  const [editField, setEditField] = useState(null);
  return (
    <span className={`rs-chip ${SEGMENT_TYPE_CLASS[seg.type] || ""}`}>
      <span
        className="rs-chip-type"
        onClick={onCycleStatus}
        title="点击切换类型 (在组 / 已批 / 待批)"
      >{SEGMENT_TYPE_LABEL[seg.type] || seg.type}</span>
      <span className="rs-chip-range">
        {editField === "start" ? (
          <input
            type="date"
            className="rs-chip-date-input"
            defaultValue={seg.start}
            autoFocus
            onBlur={(e) => { if (e.target.value && e.target.value !== seg.start) onUpdateDates({ start: e.target.value }); setEditField(null); }}
            onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); if (e.key === "Escape") setEditField(null); }}
          />
        ) : (
          <span className="rs-chip-date" onClick={() => setEditField("start")} title="点击修改日期">{seg.start}</span>
        )}
        {seg.start !== seg.end && " → "}
        {seg.start !== seg.end && (editField === "end" ? (
          <input
            type="date"
            className="rs-chip-date-input"
            defaultValue={seg.end}
            autoFocus
            onBlur={(e) => { if (e.target.value && e.target.value !== seg.end) onUpdateDates({ end: e.target.value }); setEditField(null); }}
            onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); if (e.key === "Escape") setEditField(null); }}
          />
        ) : (
          <span className="rs-chip-date" onClick={() => setEditField("end")} title="点击修改日期">{seg.end}</span>
        ))}
      </span>
      {seg.note && <span className="rs-chip-note">· {seg.note}</span>}
      <button
        className="rs-chip-del"
        onClick={onDelete}
        title="删除此档期"
      >×</button>
    </span>
  );
}

// Calendar preview — renders a month-by-month grid covering the role's
// availability window, each day colored by its derived status. Small
// corner badges mark the first/last day of each `in` segment so the
// producer can double-check the 进组 / 离组 dates at a glance.
function SegmentCalendar({ segments, collapsed, onToggle }) {
  const inSegs = segments.filter((s) => s.type === "in");

  // Window to render: span the in-segment(s), else the full segment span.
  const [windowStart, windowEnd] = useMemo(() => {
    const allStarts = segments.map((s) => s.start).filter(Boolean).sort();
    const allEnds   = segments.map((s) => s.end).filter(Boolean).sort();
    if (inSegs.length > 0) {
      const inStarts = inSegs.map((s) => s.start).sort();
      const inEnds   = inSegs.map((s) => s.end).sort();
      return [inStarts[0], inEnds[inEnds.length - 1]];
    }
    if (allStarts.length > 0) {
      return [allStarts[0], allEnds[allEnds.length - 1]];
    }
    return [null, null];
  }, [segments]);

  const fakeEntry = { segments };

  const inStartDates = useMemo(() => new Set(inSegs.map((s) => s.start)), [segments]);
  const inEndDates   = useMemo(() => new Set(inSegs.map((s) => s.end)),   [segments]);

  const months = useMemo(() => {
    if (!windowStart || !windowEnd) return [];
    const start = new Date(windowStart + "T00:00:00");
    const end   = new Date(windowEnd + "T00:00:00");
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return [];
    const out = [];
    const cur = new Date(start.getFullYear(), start.getMonth(), 1);
    const stop = new Date(end.getFullYear(), end.getMonth(), 1);
    // safety cap — never render more than 24 months even if segments are weird
    let guard = 0;
    while (cur <= stop && guard < 24) {
      out.push({ year: cur.getFullYear(), month: cur.getMonth() });
      cur.setMonth(cur.getMonth() + 1);
      guard += 1;
    }
    return out;
  }, [windowStart, windowEnd]);

  if (months.length === 0) return null;

  return (
    <div className="rs-calendar">
      <div className="rs-cal-legend">
        <span
          className={`rs-cal-toggle ${collapsed ? "collapsed" : ""}`}
          onClick={onToggle}
          title={collapsed ? "展开日历" : "折叠日历"}
        >▼</span>
        <span className="rs-cal-title" onClick={onToggle}>
          {collapsed ? "日历预览 (已折叠)" : "日历预览"}
          <span className="rs-cal-range">
            {windowStart} → {windowEnd} · {months.length} 个月
          </span>
        </span>
        {!collapsed && (
          <Fragment>
            <span className="rs-cal-legend-item rs-in">在组</span>
            <span className="rs-cal-legend-item rs-approved">已批请假</span>
            <span className="rs-cal-legend-item rs-pending">待批请假</span>
            <span className="rs-cal-legend-item rs-out">无档期</span>
            <span className="rs-cal-legend-sep">·</span>
            <span className="rs-cal-legend-flag rs-flag-in">进</span>进组日
            <span className="rs-cal-legend-flag rs-flag-out">离</span>离组日
          </Fragment>
        )}
      </div>
      {!collapsed && (
        <div className="rs-cal-months">
          {months.map(({ year, month }) => (
            <MonthView
              key={`${year}-${month}`}
              year={year}
              month={month}
              entry={fakeEntry}
              isInStart={(iso) => inStartDates.has(iso)}
              isInEnd={(iso) => inEndDates.has(iso)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

const WEEKDAY_HEADERS_CN = ["一", "二", "三", "四", "五", "六", "日"];

function MonthView({ year, month, entry, isInStart, isInEnd }) {
  // Build cells: Mon-first grid, blanks for leading days of that month.
  const cells = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const isoFirstWd = ((firstDay.getDay() + 6) % 7) + 1;  // 1=Mon..7=Sun
    const leading = isoFirstWd - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const out = [];
    for (let i = 0; i < leading; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) out.push(d);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [year, month]);

  const isoOf = (d) =>
    `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  return (
    <div className="rs-cal-month">
      <div className="rs-cal-month-title">{year} 年 {month + 1} 月</div>
      <div className="rs-cal-weekhead">
        {WEEKDAY_HEADERS_CN.map((w) => <div key={w}>{w}</div>)}
      </div>
      <div className="rs-cal-grid">
        {cells.map((d, i) => {
          if (d === null) return <div key={i} className="rs-cal-cell empty" />;
          const iso = isoOf(d);
          const status = roleStatusOnDate(entry, iso);
          const hits = explainStatus(entry, iso);
          const startFlag = isInStart(iso);
          const endFlag = isInEnd(iso);
          const cls = STATUS_CLASS[status] || "";
          const tipParts = [
            `${iso} · ${STATUS_LABEL_CN[status]}`,
          ];
          if (startFlag) tipParts.push("进组日");
          if (endFlag) tipParts.push("离组日");
          if (hits.length > 0) {
            tipParts.push(hits.map((s) =>
              `${SEGMENT_TYPE_LABEL[s.type]}: ${formatSegment(s)}${s.note ? " · " + s.note : ""}`
            ).join(" / "));
          }
          return (
            <div
              key={i}
              className={`rs-cal-cell ${cls} ${startFlag ? "is-start" : ""} ${endFlag ? "is-end" : ""}`}
              title={tipParts.join("\n")}
            >
              <span className="rs-cal-day-num">{d}</span>
              {startFlag && <span className="rs-cal-flag rs-flag-in">进</span>}
              {endFlag && !startFlag && <span className="rs-cal-flag rs-flag-out">离</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 主演档期统计 (CastScheduleView)
// ---------------------------------------------------------------------------

const CAST_STATUS_OPTIONS = [
  { value: "未定",           label: "未定",           cls: "cs-undecided" },
  { value: "已提报·沟通中",  label: "已提报·沟通中",  cls: "cs-negotiating" },
  { value: "已提报·有意向",  label: "已提报·有意向",  cls: "cs-interested" },
  { value: "已定已签",       label: "已定已签",       cls: "cs-signed" },
  { value: "已定未签",       label: "已定未签",       cls: "cs-unsigned" },
  { value: "已杀青",         label: "已杀青",         cls: "cs-wrapped" },
];

// 把有序日期数组合并成连续段，返回 "M/D~M/D" 字符串数组
function mergeDateRanges(sortedDates) {
  if (!sortedDates.length) return [];
  const fmt = (iso) => {
    const [, m, d] = iso.split("-");
    return `${parseInt(m)}/${parseInt(d)}`;
  };
  const ranges = [];
  let start = sortedDates[0], prev = sortedDates[0];
  for (let i = 1; i < sortedDates.length; i++) {
    const cur = sortedDates[i];
    const prevMs = new Date(prev).getTime();
    const curMs  = new Date(cur).getTime();
    if (curMs - prevMs <= 86400000) {
      prev = cur;
    } else {
      ranges.push(start === prev ? fmt(start) : `${fmt(start)}~${fmt(prev)}`);
      start = cur; prev = cur;
    }
  }
  ranges.push(start === prev ? fmt(start) : `${fmt(start)}~${fmt(prev)}`);
  return ranges;
}

function CastScheduleView({ stats, master, roleSchedule, schedule, dispatch }) {
  // 为每个角色计算计划拍摄日期段
  const { periodsMap, periodsRawMap } = useMemo(() => {
    const rowsById = new Map((master?.rows || []).map((r) => [r.id, r]));
    const pMap = {}, rawMap = {};
    for (const s of stats) {
      const colId = s.col?.id;
      if (!colId) { pMap[s.label] = []; rawMap[s.label] = []; continue; }
      const dates = (schedule?.groups || [])
        .filter((g) => g.date && g.sceneIds?.some((sid) => {
          const row = rowsById.get(sid);
          return row && !row.discarded && !!row.fields[colId];
        }))
        .map((g) => g.date)
        .sort();
      rawMap[s.label] = dates;
      pMap[s.label] = mergeDateRanges(dates);
    }
    return { periodsMap: pMap, periodsRawMap: rawMap };
  }, [stats, master, schedule]);

  const handleStatusChange = (roleLabel, value) => {
    dispatch({ type: "RS_UPDATE_META", roleLabel, patch: { castStatus: value } });
  };

  const handleNotesChange = (roleLabel, value) => {
    dispatch({ type: "RS_UPDATE_META", roleLabel, patch: { castScheduleNotes: value } });
  };

  // 备注弹窗状态
  const [notesModal, setNotesModal] = useState(null); // { roleLabel, value }
  const openNotesModal = (roleLabel, value) => setNotesModal({ roleLabel, value: value || "" });
  const closeNotesModal = () => setNotesModal(null);
  const saveNotes = (text) => {
    handleNotesChange(notesModal.roleLabel, text);
    closeNotesModal();
  };

  // 独立导出
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState(null);
  const handleExport = async () => {
    setExporting(true);
    setExportMsg(null);
    try {
      const resp = await fetch("/api/export_cast_schedule", { method: "POST" });
      const data = await resp.json();
      if (data.ok) {
        setExportMsg({ ok: true, text: `已导出：${data.filename}` });
      } else {
        setExportMsg({ ok: false, text: data.error || "导出失败" });
      }
    } catch (e) {
      setExportMsg({ ok: false, text: "网络错误" });
    } finally {
      setExporting(false);
      setTimeout(() => setExportMsg(null), 4000);
    }
  };

  // 索要档期弹窗状态
  const [segmentsModal, setSegmentsModal] = useState(null); // { roleLabel, segments, plannedDates }
  const openSegmentsModal = (roleLabel, segs) => {
    const plannedDates = new Set(periodsRawMap[roleLabel] || []);
    setSegmentsModal({ roleLabel, segments: segs || [], plannedDates });
  };
  const closeSegmentsModal = () => setSegmentsModal(null);
  const saveSegments = (roleLabel, segs) => {
    dispatch({ type: "RS_UPDATE_META", roleLabel, patch: { requestedSegments: segs } });
    closeSegmentsModal();
  };

  return (
    <div className="rv-table-wrap">
      <div className="cs-toolbar">
        <span className="cs-toolbar-title">主演档期统计说明</span>
        <span className="cs-toolbar-hint">签约状态可直接编辑；点击备注格编辑并可 AI 润色</span>
        <button
          className={`cs-export-btn ${exporting ? "loading" : ""}`}
          onClick={handleExport}
          disabled={exporting}
        >
          {exporting ? "导出中…" : "⬇ 导出 Excel"}
        </button>
        {exportMsg && (
          <span className={`cs-export-msg ${exportMsg.ok ? "ok" : "err"}`}>
            {exportMsg.text}
          </span>
        )}
      </div>
      <table className="table rv-table cs-table">
        <thead>
          <tr>
            <th style={{width:36}}>#</th>
            <th style={{width:80}}>角色</th>
            <th style={{width:180}}>演员 / 签约状态</th>
            <th style={{width:80}}>计划拍摄天数</th>
            <th>计划拍摄日（段）</th>
            <th style={{width:180}}>索要档期</th>
            <th style={{width:60}}>总场</th>
            <th style={{width:60}}>总页</th>
            <th style={{width:180}}>备注</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((s) => {
            const entry = roleSchedule?.roles?.find((r) => r.label === s.label) || {};
            const castStatus = entry.castStatus || "未定";
            const castScheduleNotes = entry.castScheduleNotes !== undefined
              ? entry.castScheduleNotes
              : (s.notes || "");
            const statusOpt = CAST_STATUS_OPTIONS.find((o) => o.value === castStatus) || CAST_STATUS_OPTIONS[0];
            const actorDisplay = castStatus !== "未定" ? (s.actor || entry.actor || null) : null;
            const periods = periodsMap[s.label] || [];
            const reqSegs = (entry.requestedSegments || []).slice().sort((a, b) => (a.start || "") < (b.start || "") ? -1 : 1);

            // 格子里显示前 2 段缩略
            const segPreview = reqSegs.slice(0, 2).map((seg, i) => {
              const s_ = seg.start ? seg.start.replace(/^\d{4}-/, "").replace("-", "/") : "?";
              const e_ = seg.end   ? seg.end.replace(/^\d{4}-/, "").replace("-", "/")   : "?";
              return `第${i + 1}段 ${s_}～${e_}`;
            }).join(" · ");

            return (
              <tr key={s.label} className="cs-row">
                <td className="rv-num">{s.idx}</td>
                <td className="rv-role-name">{s.label}</td>
                <td className="cs-status-cell">
                  <div className="cs-status-wrap">
                    <select
                      className={`cs-status-select ${statusOpt.cls}`}
                      value={castStatus}
                      onChange={(e) => handleStatusChange(s.label, e.target.value)}
                    >
                      {CAST_STATUS_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    {actorDisplay && <span className="cs-actor-name">{actorDisplay}</span>}
                  </div>
                </td>
                <td className="rv-mono cs-days">
                  {s.totalPlannedDays > 0
                    ? `${s.totalPlannedDays} 天`
                    : <span className="rv-dim">—</span>}
                </td>
                <td className="cs-periods">
                  {periods.length > 0
                    ? periods.join("、")
                    : <span className="rv-dim">—</span>}
                </td>
                <td
                  className="cs-seg-cell"
                  onClick={() => openSegmentsModal(s.label, reqSegs)}
                  title="点击设定索要档期"
                >
                  {reqSegs.length > 0
                    ? <span className="cs-seg-cell-text">
                        {segPreview}{reqSegs.length > 2 ? ` …+${reqSegs.length - 2}` : ""}
                      </span>
                    : <span className="cs-seg-cell-empty">点击设定…</span>}
                </td>
                <td className="rv-mono">{s.totalScenes}</td>
                <td className="rv-mono">{(s.totalPages / 100).toFixed(1)}</td>
                <td
                  className="cs-notes-cell"
                  onClick={() => openNotesModal(s.label, castScheduleNotes)}
                  title="点击编辑备注"
                >
                  {castScheduleNotes
                    ? <span className="cs-notes-preview">{castScheduleNotes}</span>
                    : <span className="cs-notes-empty">点击添加备注…</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {notesModal && (
        <CastNotesModal
          roleLabel={notesModal.roleLabel}
          value={notesModal.value}
          onChange={(v) => setNotesModal((m) => ({ ...m, value: v }))}
          onSave={saveNotes}
          onClose={closeNotesModal}
        />
      )}

      {segmentsModal && (
        <RequestedSegmentsModal
          roleLabel={segmentsModal.roleLabel}
          initialSegments={segmentsModal.segments}
          plannedDates={segmentsModal.plannedDates}
          onSave={(segs) => saveSegments(segmentsModal.roleLabel, segs)}
          onClose={closeSegmentsModal}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 主演档期备注弹窗 (CastNotesModal)
// ---------------------------------------------------------------------------

// 统筹向 casting 要档期的专业提示词
const CAST_NOTES_SYSTEM_PROMPT = `你是一位资深影视制片统筹的文字助手，专门协助统筹与 casting 部门沟通演员档期事宜。

你的任务是将统筹的原始备注润色为专业、规范的档期沟通说明，适合发给 casting 或演员经纪人。

润色时请遵循以下影视行业规范：
- **进组/离组**：明确注明演员进组日期（含提前准备天数）和杀青/离组日期
- **拍摄周期**：说明连续拍摄天数、间隔休息安排（如"连拍 X 天休 Y 天"）
- **集中拍摄**：如有多段档期，注明每段的场次范围（如"第 X 集至第 Y 集"或"A 组/B 组"）
- **杀青后间隔**：注明杀青后是否需要补拍预留期（通常 1~2 周）
- **合同周期**：建议合同档期比实际拍摄多预留 10%~15% 的缓冲天数
- **特殊要求**：如有动作戏、特效戏、外景等需提前告知的内容，单独列出
- **语气**：正式但友好，体现对演员档期的尊重，避免强硬措辞

直接输出润色后的文字，不要加任何解释或前缀。`;

function CastNotesModal({ roleLabel, value, onChange, onSave, onClose }) {
  const [text, setText] = useState(value || "");
  const [aiResult, setAiResult] = useState("");
  const [loading, setLoading] = useState(false);
  const [polishErr, setPolishErr] = useState("");

  const doPolish = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setAiResult("");
    setPolishErr("");
    try {
      const resp = await fetch("/api/ai_polish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, mode: "cast_schedule", systemPrompt: CAST_NOTES_SYSTEM_PROMPT }),
      });
      const data = await resp.json();
      if (data.ok) {
        setAiResult(data.result);
      } else {
        setAiResult(`[错误] ${data.error || "润色失败"}`);
      }
    } catch (e) {
      setAiResult("[错误] 网络请求失败，请检查 DeepSeek API 配置");
    }
    setLoading(false);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal note-modal" onClick={(e) => e.stopPropagation()}>
        <h3>档期备注 · {roleLabel}</h3>
        <textarea
          className="note-textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"输入档期备注，例如：\n· 需集中拍摄第 3~8 集，预计 12 天\n· 进组前需 2 天造型准备\n· 杀青后预留 1 周补拍缓冲"}
          autoFocus
        />
        <div className="ai-actions">
          <button
            className={`icon-btn ai-btn ${loading ? "active" : ""}`}
            disabled={loading || !text.trim()}
            onClick={doPolish}
          >
            {loading ? "润色中…" : "✦ DeepSeek 润色"}
          </button>
          <span style={{ fontSize: 11, color: "var(--ink-3)" }}>
            专业档期沟通文字，适合发给 casting / 经纪人
          </span>
        </div>
        {aiResult && (
          <div className="ai-result">
            <div className="ai-result-text">{aiResult}</div>
            {!aiResult.startsWith("[错误]") && (
              <button className="icon-btn primary ai-adopt-btn" onClick={() => { setText(aiResult); setAiResult(""); }}>
                采用
              </button>
            )}
          </div>
        )}
        <div className="modal-actions">
          <button className="icon-btn" onClick={onClose}>取消</button>
          <button className="icon-btn primary" onClick={() => { onSave(text); onChange(text); onClose(); }}>保存</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 索要档期弹窗 (RequestedSegmentsModal) — 可视化日历选择器
// ---------------------------------------------------------------------------

// 中文序数
const CN_ORDINALS = ["一","二","三","四","五","六","七","八","九","十"];
const cnOrdinal = (n) => n <= 10 ? CN_ORDINALS[n - 1] : String(n);

// 本地 formatDateCN
const _fmtDateCN = (iso) => {
  if (!iso) return "(未定)";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${parseInt(m[2])}月${parseInt(m[3])}日`;
};

// 枚举两个 ISO 日期之间的所有日期（含首尾）
function _datesBetween(a, b) {
  const set = new Set();
  if (!a || !b) return set;
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  const cur = new Date(lo + "T00:00:00");
  const end = new Date(hi + "T00:00:00");
  while (cur <= end) {
    set.add(cur.toISOString().slice(0, 10));
    cur.setDate(cur.getDate() + 1);
  }
  return set;
}

function RequestedSegmentsModal({ roleLabel, initialSegments, plannedDates, onSave, onClose }) {
  const [segs, setSegs] = useState(() =>
    (initialSegments || []).map((s) => ({ ...s }))
  );

  // 两步点击状态机：null | { start: "YYYY-MM-DD" }
  const [picking, setPicking] = useState(null);
  // 鼠标悬停日期
  const [hoverDate, setHoverDate] = useState(null);
  // 交叉段警告
  const [overlapWarn, setOverlapWarn] = useState(false);

  // 初始月份：plannedDates 最早日期所在月，否则当前月
  const initMonth = useMemo(() => {
    const sorted = plannedDates ? [...plannedDates].sort() : [];
    if (sorted.length > 0) {
      const [y, m] = sorted[0].split("-").map(Number);
      return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [plannedDates]);

  const [calYear, setCalYear] = useState(initMonth.year);
  const [calMonth, setCalMonth] = useState(initMonth.month); // 0-based

  const prevMonth = () => {
    setHoverDate(null);
    if (calMonth === 0) { setCalYear(y => y - 1); setCalMonth(11); }
    else setCalMonth(m => m - 1);
  };
  const nextMonth = () => {
    setHoverDate(null);
    if (calMonth === 11) { setCalYear(y => y + 1); setCalMonth(0); }
    else setCalMonth(m => m + 1);
  };

  // 已选段覆盖的日期集合
  const inSegSet = useMemo(() => {
    const set = new Set();
    for (const seg of segs) {
      if (!seg.start || !seg.end) continue;
      _datesBetween(seg.start, seg.end).forEach(d => set.add(d));
    }
    return set;
  }, [segs]);

  // 预选范围（起点到悬停日）
  const hoverRange = useMemo(() => {
    if (!picking || !hoverDate) return new Set();
    return _datesBetween(picking.start, hoverDate);
  }, [picking, hoverDate]);

  const todayStr = new Date().toISOString().slice(0, 10);

  const handleDayClick = (ds) => {
    if (!picking) {
      // 第一步：设置起点（不能点已有段内的日期作为起点）
      if (inSegSet.has(ds)) return;
      setPicking({ start: ds });
    } else {
      if (ds === picking.start) {
        // 再次点击起点 → 取消选段
        setPicking(null);
        setHoverDate(null);
        return;
      }
      const [lo, hi] = ds >= picking.start ? [picking.start, ds] : [ds, picking.start];
      // 检测与已有段是否有重叠
      const newRange = _datesBetween(lo, hi);
      const hasOverlap = [...newRange].some(d => inSegSet.has(d));
      if (hasOverlap) {
        // 有重叠：取消当前选段，给视觉提示
        setPicking(null);
        setHoverDate(null);
        setOverlapWarn(true);
        setTimeout(() => setOverlapWarn(false), 2000);
        return;
      }
      setSegs(prev => [
        ...prev,
        { id: "rs_" + Math.random().toString(16).slice(2, 8), start: lo, end: hi },
      ]);
      setPicking(null);
      setHoverDate(null);
    }
  };

  const removeSeg = (id) => setSegs(prev => prev.filter(s => s.id !== id));

  const handleSave = () => {
    const sorted = segs.slice().sort((a, b) => (a.start || "") < (b.start || "") ? -1 : 1);
    onSave(sorted);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      if (picking) { setPicking(null); setHoverDate(null); }
      else onClose();
    }
  };

  // 月历网格
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(calYear, calMonth, 1).getDay(); // 0=Sun

  const sortedSegs = segs.slice().sort((a, b) => (a.start || "") < (b.start || "") ? -1 : 1);

  return (
    <div className="modal-backdrop" onClick={() => { if (!picking) onClose(); }} onKeyDown={handleKeyDown}>
      <div className="modal csd-modal" onClick={(e) => e.stopPropagation()}>
        <h3 className="csd-title">索要档期 · {roleLabel}</h3>

        {/* 月份导航 */}
        <div className="csd-month-nav">
          <button className="icon-btn csd-nav-btn" onClick={prevMonth}>‹</button>
          <div className="csd-month-center">
            <span className="csd-month-label">{calYear}年{calMonth + 1}月</span>
            {picking && (
              <span className="csd-cross-hint">起点：{_fmtDateCN(picking.start)}</span>
            )}
          </div>
          <button className="icon-btn csd-nav-btn" onClick={nextMonth}>›</button>
        </div>

        {/* 星期头 */}
        <div className="csd-weekdays">
          {["日","一","二","三","四","五","六"].map(w => (
            <div key={w} className="csd-weekday">{w}</div>
          ))}
        </div>

        {/* 日历格子 */}
        <div className="csd-grid" onMouseLeave={() => setHoverDate(null)}>
          {Array.from({ length: firstDayOfWeek }).map((_, i) => (
            <div key={"e" + i} className="csd-day csd-day--empty" />
          ))}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            const ds = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
            const isPlanned = plannedDates?.has(ds);
            const isInSeg = inSegSet.has(ds);
            const isPickStart = picking?.start === ds;
            const isHover = hoverRange.has(ds);
            const isToday = ds === todayStr;

            let cls = "csd-day";
            if (isPickStart) cls += " csd-day--picking-start";
            else if (isInSeg) cls += " csd-day--in-seg";
            else if (isHover) cls += " csd-day--hover-range";
            if (isPlanned) cls += " csd-day--planned";
            if (isToday) cls += " csd-day--today";

            return (
              <div
                key={ds}
                className={cls}
                onClick={() => handleDayClick(ds)}
                onMouseEnter={() => picking && setHoverDate(ds)}
                title={isPlanned ? "计划拍摄日" : undefined}
              >
                <span className="csd-day-num">{day}</span>
                {isPlanned && <span className="csd-day-dot" />}
              </div>
            );
          })}
        </div>

        {/* 图例 + 状态提示 */}
        <div className="csd-legend">
          <span><span className="csd-legend-dot" style={{background:"#f59e0b"}} /> 计划拍摄日</span>
          <span><span className="csd-legend-dot" style={{background:"#3b82f6"}} /> 已选档期</span>
          {picking && !overlapWarn && <span className="csd-picking-hint">点击结束日完成选段</span>}
          {overlapWarn && <span className="csd-overlap-warn">⚠ 与已有段重叠，请重新选择</span>}
        </div>

        {/* 已选段列表 */}
        {sortedSegs.length > 0 && (
          <div className="csd-seg-list">
            {sortedSegs.map((seg, i) => (
              <div key={seg.id} className="csd-seg-item">
                <span className="csd-seg-label">第{cnOrdinal(i + 1)}段</span>
                <span className="csd-seg-dates">{_fmtDateCN(seg.start)} ～ {_fmtDateCN(seg.end)}</span>
                <button className="csd-seg-remove" onClick={() => removeSeg(seg.id)} title="删除此段">×</button>
              </div>
            ))}
          </div>
        )}

        {sortedSegs.length === 0 && !picking && (
          <div className="csd-empty-hint">点击日历上的起始日开始选段</div>
        )}

        <div className="modal-actions">
          <button className="icon-btn" onClick={onClose}>取消</button>
          <button className="icon-btn primary" onClick={handleSave}>保存</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 剧本概述 (SynopsisView) — 总数据 / 主场景 / 演员 三个表 + 单独导出
// ---------------------------------------------------------------------------

// 是否为"动作戏": special_dept 字段含"动作"二字 (动作组 / 动作戏 / 动作辅助...)
