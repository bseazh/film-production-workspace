function useRoleStats({ master, schedule, roleSchedule, profile }) {
  const roleColumns = useMemo(() => (profile?.columns || []).filter((c) => c.type === "role"), [profile]);
  return useMemo(() => {
    const rows = (master?.rows || []).filter((r) => !r.discarded);
    const rowsById = new Map(rows.map((r) => [r.id, r]));
    const sceneState = schedule?.sceneState || {};
    const groups = schedule?.groups || [];
    const allShotCount = rows.filter((r) => (sceneState[r.id] || {}).status === "\u5DF2\u62CD").length;
    const globalProgress = rows.length > 0 ? allShotCount / rows.length : 0;
    return roleColumns.map((col, idx) => {
      const roleEntry = _rsFind(roleSchedule.roles, col.label) || {};
      const totalRows = rows.filter((r) => !!r.fields[col.id]);
      const totalScenes = totalRows.length;
      const totalPages = sumPages(totalRows);
      const shotRows = totalRows.filter((r) => (sceneState[r.id] || {}).status === "\u5DF2\u62CD");
      const shotScenes = shotRows.length;
      const shotPages = sumPages(shotRows);
      const plannedDays = groups.filter(
        (g) => g.sceneIds.some((sid) => {
          const r = rowsById.get(sid);
          return r && !!r.fields[col.id];
        })
      );
      const totalPlannedDays = plannedDays.length;
      const shotDays = plannedDays.filter(
        (g) => g.sceneIds.some((sid) => {
          const r = rowsById.get(sid);
          return r && !!r.fields[col.id] && (sceneState[sid] || {}).status === "\u5DF2\u62CD";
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
        warnings.push({ type: "days", text: `\u8D85\u5408\u540C\u5929\u6570 (\u8BA1\u5212${totalPlannedDays} > \u5408\u540C${contractDays})` });
      }
      if (contractEnd && lastDate && lastDate > contractEnd) {
        warnings.push({ type: "period", text: `\u8D85\u5408\u540C\u5468\u671F (${lastDate} > ${contractEnd})` });
      }
      if (contractStart) {
        const firstDate = plannedDays.reduce((min, g) => g.date && (!min || g.date < min) ? g.date : min, null);
        if (firstDate && firstDate < contractStart) {
          warnings.push({ type: "period", text: `\u65E9\u4E8E\u5408\u540C\u5F00\u59CB (${firstDate} < ${contractStart})` });
        }
      }
      if (totalScenes > 0) {
        const roleProgress = shotScenes / totalScenes;
        if (globalProgress - roleProgress > 0.2) {
          const gp = (globalProgress * 100).toFixed(0);
          const rp = (roleProgress * 100).toFixed(0);
          warnings.push({ type: "progress", text: `\u8FDB\u5EA6\u843D\u540E (\u5168\u5C40\u5DF2\u62CD${gp}% vs \u89D2\u8272\u5DF2\u62CD${rp}%)` });
        }
      }
      if (totalPlannedDays > 0 && shotDays > 0 && shotDays < totalPlannedDays) {
        if (shotDays * 2 >= totalPlannedDays) {
          warnings.push({ type: "half-days", text: `\u5929\u6570\u8FC7\u534A` });
        }
      }
      if (totalScenes > 0 && shotScenes > 0 && shotScenes < totalScenes) {
        if (shotScenes * 2 >= totalScenes) {
          warnings.push({ type: "half-scenes", text: `\u573A\u6B21\u8FC7\u534A` });
        }
      }
      if (totalPages > 0 && shotPages > 0 && shotPages < totalPages) {
        if (shotPages * 2 >= totalPages) {
          warnings.push({ type: "half-pages", text: `\u9875\u6570\u8FC7\u534A` });
        }
      }
      if (totalPlannedDays > 0 && shotDays >= totalPlannedDays && totalScenes > 0 && shotScenes < totalScenes) {
        warnings.push({ type: "wrap", text: `\u5373\u5C06\u6740\u9752` });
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
        const dates = leaveConflicts.slice(0, 3).map((d) => d.slice(5)).join("\u3001");
        const suffix = leaveConflicts.length > 3 ? ` \u7B49${leaveConflicts.length}\u5929` : "";
        warnings.push({ type: "conflict", text: `\u6863\u671F\u51B2\u7A81\uFF1A${dates}${suffix} \u8BF7\u5047/\u4E0D\u5728\u7EC4\u4F46\u6709\u6392\u671F` });
      }
      let status = "normal";
      let statusLabel = "\u6B63\u5E38";
      const hasContractWarn = warnings.some((w) => ["days", "period", "progress", "conflict"].includes(w.type));
      const hasMilestone = warnings.some((w) => ["half-days", "half-scenes", "half-pages", "wrap"].includes(w.type));
      if (hasContractWarn) {
        status = "warn";
        statusLabel = "\u9884\u8B66 / \u63D0\u793A";
      } else if (hasMilestone) {
        const isWrap = warnings.some((w) => w.type === "wrap");
        status = isWrap ? "wrap" : "milestone";
        statusLabel = isWrap ? "\u5373\u5C06\u6740\u9752" : "\u91CC\u7A0B\u7891";
      } else if (segCount === 0 && !actor) {
        status = "empty";
        statusLabel = "\u672A\u767B\u8BB0";
      } else if (totalScenes > 0 && shotScenes === totalScenes) {
        status = "done";
        statusLabel = "\u5DF2\u6740\u9752";
      }
      return {
        idx: idx + 1,
        label: col.label,
        actor,
        gender,
        notes,
        col,
        // 原 column 对象,用于 dispatch
        roleEntry,
        // 原 entry,用于抽屉编辑
        contractDays,
        contractStart,
        contractEnd,
        workHours,
        restHours,
        shotDays,
        totalPlannedDays,
        shotScenes,
        totalScenes,
        shotPages,
        totalPages,
        segCount,
        warnings,
        status,
        statusLabel
      };
    });
  }, [master, schedule, roleSchedule, roleColumns]);
}
const ROLES_VIEW_MODES = [
  { id: "overview", label: "\u6982\u89C8", icon: "\u25A4" },
  { id: "progress", label: "\u8FDB\u5EA6\u6761", icon: "\u25B0" },
  { id: "text", label: "\u7EAF\u6587\u5B57", icon: "T" },
  { id: "calendar", label: "\u6863\u671F\u65E5\u5386", icon: "\u{1F4C5}" },
  { id: "edit", label: "\u6863\u671F\u7F16\u8F91", icon: "\u270E" },
  { id: "castSchedule", label: "\u4E3B\u6F14\u6863\u671F\u7EDF\u8BA1", icon: "\u229E" }
];
const ROLES_VIEW_LS_KEY = "fpw:rolesView:mode";
const RC_STATUS_LABEL = { approved: "\u5DF2\u6279\u8BF7\u5047", pending: "\u5F85\u6279\u8BF7\u5047", out: "\u65E0\u6863\u671F" };
const RC_MONTH_CN = ["\u4E00\u6708", "\u4E8C\u6708", "\u4E09\u6708", "\u56DB\u6708", "\u4E94\u6708", "\u516D\u6708", "\u4E03\u6708", "\u516B\u6708", "\u4E5D\u6708", "\u5341\u6708", "\u5341\u4E00\u6708", "\u5341\u4E8C\u6708"];
const RC_ROLE_PALETTES = [
  { bg: "#fce7f3", fg: "#9d174d", border: "#f9a8d4" },
  // pink
  { bg: "#ede9fe", fg: "#5b21b6", border: "#c4b5fd" },
  // violet
  { bg: "#dbeafe", fg: "#1e40af", border: "#93c5fd" },
  // blue
  { bg: "#d1fae5", fg: "#065f46", border: "#6ee7b7" },
  // emerald
  { bg: "#fef3c7", fg: "#92400e", border: "#fcd34d" },
  // amber
  { bg: "#fee2e2", fg: "#991b1b", border: "#fca5a5" },
  // red
  { bg: "#e0f2fe", fg: "#0c4a6e", border: "#7dd3fc" },
  // sky
  { bg: "#f0fdf4", fg: "#14532d", border: "#86efac" },
  // green
  { bg: "#fdf4ff", fg: "#701a75", border: "#e879f9" },
  // fuchsia
  { bg: "#fff7ed", fg: "#7c2d12", border: "#fdba74" },
  // orange
  { bg: "#f0f9ff", fg: "#164e63", border: "#67e8f9" },
  // cyan
  { bg: "#fafaf9", fg: "#292524", border: "#a8a29e" }
  // stone
];
function RolesCalendar({ stats, roleSchedule, schedule, profile }) {
  const shootMonths = React.useMemo(() => {
    const dates = (schedule?.groups || []).map((g) => g.date).filter(Boolean).sort();
    if (dates.length === 0) return [];
    const seen = /* @__PURE__ */ new Set();
    const months = [];
    dates.forEach((d) => {
      const ym2 = d.slice(0, 7);
      if (!seen.has(ym2)) {
        seen.add(ym2);
        months.push(ym2);
      }
    });
    return months;
  }, [schedule]);
  const [curIdx, setCurIdx] = React.useState(0);
  React.useEffect(() => {
    setCurIdx(0);
  }, [shootMonths.length]);
  const shootDateSet = React.useMemo(() => {
    const s = /* @__PURE__ */ new Set();
    (schedule?.groups || []).forEach((g) => {
      if (g.date) s.add(g.date);
    });
    return s;
  }, [schedule]);
  const abbrevMap = React.useMemo(() => profile?.roleAbbreviations || {}, [profile]);
  const entryMap = React.useMemo(() => {
    const m = {};
    (roleSchedule?.roles || []).forEach((r) => {
      m[r.label] = r;
    });
    return m;
  }, [roleSchedule]);
  const colorMap = React.useMemo(() => {
    const m = {};
    stats.forEach((s, i) => {
      m[s.label] = RC_ROLE_PALETTES[i % RC_ROLE_PALETTES.length];
    });
    return m;
  }, [stats]);
  if (shootMonths.length === 0) {
    return /* @__PURE__ */ React.createElement("div", { className: "rc4-empty" }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: 48, marginBottom: 12 } }, "\u{1F4C5}"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: 15, fontWeight: 600, color: "var(--ink-2)" } }, "\u6682\u65E0\u6392\u671F\u65E5\u671F"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: 12, color: "var(--ink-4)", marginTop: 4 } }, "\u8BF7\u5148\u5728\u5927\u8BA1\u5212\u4E2D\u4E3A\u5929\u7EC4\u8BBE\u7F6E\u65E5\u671F"));
  }
  const ym = shootMonths[curIdx];
  const [y, mo] = ym.split("-").map(Number);
  return /* @__PURE__ */ React.createElement("div", { className: "rc4-wrap" }, /* @__PURE__ */ React.createElement("div", { className: "rc4-topbar" }, /* @__PURE__ */ React.createElement("div", { className: "rc4-title-block" }, /* @__PURE__ */ React.createElement("div", { className: "rc4-hero-month" }, RC_MONTH_CN[mo - 1]), /* @__PURE__ */ React.createElement("div", { className: "rc4-hero-year" }, y, " \u5E74")), /* @__PURE__ */ React.createElement("div", { className: "rc4-nav-block" }, /* @__PURE__ */ React.createElement("div", { className: "rc4-pills" }, shootMonths.map((ym2, i) => {
    const [, mm] = ym2.split("-").map(Number);
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        key: ym2,
        className: "rc4-pill" + (i === curIdx ? " active" : ""),
        onClick: () => setCurIdx(i),
        title: ym2
      },
      mm,
      "\u6708"
    );
  })), /* @__PURE__ */ React.createElement("div", { className: "rc4-arrows" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "rc4-arrow",
      onClick: () => setCurIdx((i) => Math.max(0, i - 1)),
      disabled: curIdx === 0
    },
    "\u2039"
  ), /* @__PURE__ */ React.createElement("span", { className: "rc4-pager" }, curIdx + 1, " / ", shootMonths.length), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "rc4-arrow",
      onClick: () => setCurIdx((i) => Math.min(shootMonths.length - 1, i + 1)),
      disabled: curIdx === shootMonths.length - 1
    },
    "\u203A"
  )))), /* @__PURE__ */ React.createElement("div", { className: "rc4-legend" }, /* @__PURE__ */ React.createElement("span", { className: "rc4-legend-label" }, "\u56FE\u6CE8"), /* @__PURE__ */ React.createElement("span", { className: "rc4-legend-item" }, /* @__PURE__ */ React.createElement("span", { className: "rc4-legend-sym rc4-legend-sym-x" }, "\u2715"), "\u7F3A\u5E2D\uFF08\u5DF2\u6279\u8BF7\u5047 / \u65E0\u6863\u671F\uFF09"), /* @__PURE__ */ React.createElement("span", { className: "rc4-legend-item" }, /* @__PURE__ */ React.createElement("span", { className: "rc4-legend-sym rc4-legend-sym-q" }, "?"), "\u5F85\u786E\u8BA4\uFF08\u5F85\u6279\u8BF7\u5047\uFF09"), /* @__PURE__ */ React.createElement("span", { className: "rc4-legend-sep" }), /* @__PURE__ */ React.createElement("span", { className: "rc4-legend-item" }, /* @__PURE__ */ React.createElement("span", { className: "rc4-shoot-pill" }, "\u{1F4F7} \u62CD\u6444\u65E5")), /* @__PURE__ */ React.createElement("span", { className: "rc4-legend-item" }, /* @__PURE__ */ React.createElement("span", { className: "rc4-today-demo" }, "\u4ECA"), "\u4ECA\u5929"), /* @__PURE__ */ React.createElement("span", { className: "rc4-legend-item rc4-legend-hint" }, "\u8272\u5757\u989C\u8272 = \u89D2\u8272\uFF0C\u7B26\u53F7 = \u72B6\u6001 \xB7 \u70B9\u51FB\u683C\u5B50\u67E5\u770B\u8BE6\u60C5")), /* @__PURE__ */ React.createElement(
    RolesCalMonth,
    {
      key: ym,
      year: y,
      month: mo - 1,
      stats,
      entryMap,
      abbrevMap,
      colorMap,
      shootDateSet
    }
  ));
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
  const isoOf = (d) => `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const [popover, setPopover] = React.useState(null);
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
  return /* @__PURE__ */ React.createElement("div", { className: "rc4-cal", onClick: (e) => {
    if (e.target === e.currentTarget) setPopover(null);
  } }, /* @__PURE__ */ React.createElement("div", { className: "rc4-weekhead" }, ["\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D", "\u65E5"].map((w, i) => /* @__PURE__ */ React.createElement("div", { key: w, className: "rc4-wh" + (i >= 5 ? " rc4-wh-weekend" : "") }, w))), /* @__PURE__ */ React.createElement("div", { className: "rc4-grid", ref: gridRef }, cells.map((d, i) => {
    if (d === null) return /* @__PURE__ */ React.createElement("div", { key: i, className: "rc4-cell rc4-cell-empty" });
    const iso = isoOf(d);
    const isShoot = shootDateSet.has(iso);
    const isToday = iso === today;
    const isWeekend = i % 7 >= 5;
    const badges = [];
    stats.forEach((s) => {
      const entry = entryMap[s.label];
      const status = entry ? roleStatusOnDate(entry, iso) : STATUS_IN;
      if (status !== STATUS_IN) {
        badges.push({
          abbrev: abbrevMap[s.label] || s.label.charAt(0),
          status,
          label: s.label,
          color: colorMap[s.label] || RC_ROLE_PALETTES[0]
        });
      }
    });
    const isOpen = popover && popover.iso === iso;
    const cls = [
      "rc4-cell",
      isShoot ? "rc4-shoot" : "",
      isToday ? "rc4-today" : "",
      isWeekend ? "rc4-weekend" : "",
      badges.length > 0 ? "rc4-cell-clickable" : "",
      isOpen ? "rc4-cell-open" : ""
    ].filter(Boolean).join(" ");
    return /* @__PURE__ */ React.createElement(
      "div",
      {
        key: i,
        className: cls,
        onClick: (e) => {
          e.stopPropagation();
          handleCellClick(e, iso, badges, d);
        }
      },
      /* @__PURE__ */ React.createElement("div", { className: "rc4-cell-head" }, /* @__PURE__ */ React.createElement("span", { className: "rc4-daynum" }, d), isShoot && !isToday && /* @__PURE__ */ React.createElement("span", { className: "rc4-shoot-dot" })),
      badges.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "rc4-chips" }, badges.map((b) => {
        const statusIcon = b.status === "approved" ? "\u2715" : b.status === "pending" ? "?" : "\u2014";
        return /* @__PURE__ */ React.createElement(
          "span",
          {
            key: b.label,
            className: "rc4-chip-role",
            style: { background: b.color.bg, color: b.color.fg, borderColor: b.color.border },
            title: b.label + " \xB7 " + RC_STATUS_LABEL[b.status]
          },
          /* @__PURE__ */ React.createElement("span", { className: "rc4-chip-abbrev" }, b.label),
          /* @__PURE__ */ React.createElement("span", { className: "rc4-chip-status" }, statusIcon)
        );
      }))
    );
  })), popover && /* @__PURE__ */ React.createElement(
    RolesCalPopover,
    {
      iso: popover.iso,
      d: popover.d,
      badges: popover.badges,
      cellRect: popover.rect,
      gridRect: popover.gridRect,
      onClose: () => setPopover(null)
    }
  ));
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
  const title = `${Number(mo)}\u6708${Number(day)}\u65E5 \xB7 \u7F3A\u5E2D ${badges.length} \u4EBA`;
  return /* @__PURE__ */ React.createElement(
    "div",
    {
      ref,
      className: "rc4-popover",
      style: { top: pos.top, left: pos.left },
      onClick: (e) => e.stopPropagation()
    },
    /* @__PURE__ */ React.createElement("div", { className: "rc4-popover-head" }, /* @__PURE__ */ React.createElement("span", { className: "rc4-popover-title" }, title), /* @__PURE__ */ React.createElement("button", { className: "rc4-popover-close", onClick: onClose }, "\u2715")),
    /* @__PURE__ */ React.createElement("div", { className: "rc4-popover-list" }, badges.map((b) => {
      const statusIcon = b.status === "approved" ? "\u2715" : b.status === "pending" ? "?" : "\u2014";
      return /* @__PURE__ */ React.createElement("div", { key: b.label, className: "rc4-popover-row" }, /* @__PURE__ */ React.createElement(
        "span",
        {
          className: "rc4-chip-role rc4-chip-role-lg",
          style: { background: b.color.bg, color: b.color.fg, borderColor: b.color.border }
        },
        /* @__PURE__ */ React.createElement("span", { className: "rc4-chip-abbrev" }, b.abbrev),
        /* @__PURE__ */ React.createElement("span", { className: "rc4-chip-status" }, statusIcon)
      ), /* @__PURE__ */ React.createElement("span", { className: "rc4-popover-name" }, b.label), /* @__PURE__ */ React.createElement("span", { className: "rc4-popover-status rc4-popover-status-" + b.status }, RC_STATUS_LABEL[b.status]));
    }))
  );
}
function RolesView({ profile, master, schedule, roleSchedule, dispatch, parserStatus, zoom, onZoom }) {
  const stats = useRoleStats({ master, schedule, roleSchedule, profile });
  const roleColumns = useMemo(() => (profile?.columns || []).filter((c) => c.type === "role"), [profile]);
  const [mode, setMode] = useState(() => {
    try {
      const v = localStorage.getItem(ROLES_VIEW_LS_KEY);
      if (v && ROLES_VIEW_MODES.some((m) => m.id === v)) return v;
    } catch {
    }
    return "overview";
  });
  useEffect(() => {
    try {
      localStorage.setItem(ROLES_VIEW_LS_KEY, mode);
    } catch {
    }
  }, [mode]);
  const [drawerRoleLabel, setDrawerRoleLabel] = useState(null);
  const drawerRoleStat = drawerRoleLabel ? stats.find((s) => s.label === drawerRoleLabel) : null;
  const shootWindow = useMemo(() => {
    const dates = (schedule?.groups || []).map((g) => g.date).filter(Boolean).sort();
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    return { start: dates[0] || today, end: dates[dates.length - 1] || today };
  }, [schedule.groups]);
  return /* @__PURE__ */ React.createElement("div", { className: "view-root rv-view" }, /* @__PURE__ */ React.createElement("div", { className: "rv-top-bar" }, /* @__PURE__ */ React.createElement("span", { className: "rv-top-bar-title" }, "\u89D2\u8272 \xB7 ", stats.length, " \u4F4D"), /* @__PURE__ */ React.createElement("div", { className: "rv-mode-switch" }, ROLES_VIEW_MODES.map((m) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: m.id,
      className: `rv-mode-btn ${mode === m.id ? "active" : ""}`,
      onClick: () => setMode(m.id),
      title: m.label
    },
    /* @__PURE__ */ React.createElement("span", { className: "rv-mode-icon" }, m.icon),
    /* @__PURE__ */ React.createElement("span", { className: "rv-mode-label" }, m.label)
  ))), /* @__PURE__ */ React.createElement("span", { className: `rs-parser-status ${parserStatus.ready ? "ready" : "missing"}`, style: { marginLeft: "auto" } }, parserStatus.ready ? "DeepSeek \u89E3\u6790\u5DF2\u5C31\u7EEA" : "\u26A0 \u672A\u914D\u7F6E DeepSeek key"), onZoom && /* @__PURE__ */ React.createElement("div", { className: "palette-zoom" }, /* @__PURE__ */ React.createElement("button", { className: "zoom-btn", onClick: () => onZoom((z) => Math.max(60, z - 10)), disabled: zoom <= 60, title: "\u7F29\u5C0F" }, "\uFF0D"), /* @__PURE__ */ React.createElement("span", { className: "zoom-label", onClick: () => onZoom(100), title: "\u70B9\u51FB\u91CD\u7F6E\u4E3A 100%" }, zoom, "%"), /* @__PURE__ */ React.createElement("button", { className: "zoom-btn", onClick: () => onZoom((z) => Math.min(150, z + 10)), disabled: zoom >= 150, title: "\u653E\u5927" }, "\uFF0B"))), mode === "overview" && /* @__PURE__ */ React.createElement(RolesOverview, { stats, onPickRole: setDrawerRoleLabel }), mode === "progress" && /* @__PURE__ */ React.createElement(RolesProgress, { stats, onPickRole: setDrawerRoleLabel }), mode === "text" && /* @__PURE__ */ React.createElement(RolesText, { stats, onPickRole: setDrawerRoleLabel }), mode === "calendar" && /* @__PURE__ */ React.createElement(
    RolesCalendar,
    {
      stats,
      roleSchedule,
      schedule,
      profile
    }
  ), mode === "edit" && /* @__PURE__ */ React.createElement(
    RolesEditGrid,
    {
      profile,
      roleSchedule,
      schedule,
      dispatch,
      parserStatus
    }
  ), mode === "castSchedule" && /* @__PURE__ */ React.createElement(
    CastScheduleView,
    {
      stats,
      master,
      roleSchedule,
      schedule,
      dispatch
    }
  ), drawerRoleStat && /* @__PURE__ */ React.createElement(
    RoleDrawer,
    {
      stat: drawerRoleStat,
      parserReady: parserStatus.ready,
      shootStart: shootWindow.start,
      shootEnd: shootWindow.end,
      dispatch,
      onClose: () => setDrawerRoleLabel(null)
    }
  ));
}
function RolesOverview({ stats, onPickRole }) {
  return /* @__PURE__ */ React.createElement("div", { className: "rv-table-wrap" }, /* @__PURE__ */ React.createElement("table", { className: "table rv-table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", { style: { width: 40 } }, "#"), /* @__PURE__ */ React.createElement("th", null, "\u89D2\u8272"), /* @__PURE__ */ React.createElement("th", null, "\u6F14\u5458"), /* @__PURE__ */ React.createElement("th", null, "\u5408\u540C\u5468\u671F"), /* @__PURE__ */ React.createElement("th", { style: { width: 70 } }, "\u5408\u540C\u5929"), /* @__PURE__ */ React.createElement("th", { style: { width: 60 } }, "\u8FDB\u79BB\u7EC4\u6B21\u6570"), /* @__PURE__ */ React.createElement("th", null, "\u5907\u6CE8"), /* @__PURE__ */ React.createElement("th", { style: { width: 90 } }, "\u72B6\u6001"))), /* @__PURE__ */ React.createElement("tbody", null, stats.map((s) => /* @__PURE__ */ React.createElement("tr", { key: s.label, className: "rv-row", onClick: () => onPickRole(s.label) }, /* @__PURE__ */ React.createElement("td", { className: "rv-num" }, s.idx), /* @__PURE__ */ React.createElement("td", { className: "rv-role-name" }, s.label), /* @__PURE__ */ React.createElement("td", null, s.actor || /* @__PURE__ */ React.createElement("span", { className: "rv-dim" }, "\u2014")), /* @__PURE__ */ React.createElement("td", { className: "rv-mono" }, s.contractStart && s.contractEnd ? `${s.contractStart} ~ ${s.contractEnd}` : /* @__PURE__ */ React.createElement("span", { className: "rv-dim" }, "\u2014")), /* @__PURE__ */ React.createElement("td", { className: "rv-mono" }, s.contractDays ? `${s.contractDays} \u5929` : /* @__PURE__ */ React.createElement("span", { className: "rv-dim" }, "\u2014")), /* @__PURE__ */ React.createElement("td", { className: "rv-mono" }, s.segCount > 0 ? s.segCount : /* @__PURE__ */ React.createElement("span", { className: "rv-dim" }, "\u2014")), /* @__PURE__ */ React.createElement("td", { className: "rv-notes" }, s.notes ? /* @__PURE__ */ React.createElement("span", { title: s.notes }, String(s.notes).split(/[;\n]/)[0].trim()) : /* @__PURE__ */ React.createElement("span", { className: "rv-dim" }, "\u2014")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(RvStatusBadge, { stat: s })))))));
}
function RolesProgress({ stats, onPickRole }) {
  return /* @__PURE__ */ React.createElement("div", { className: "rv-table-wrap" }, /* @__PURE__ */ React.createElement("table", { className: "table rv-table rv-table-progress" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", { style: { width: 40 } }, "#"), /* @__PURE__ */ React.createElement("th", null, "\u89D2\u8272"), /* @__PURE__ */ React.createElement("th", null, "\u6F14\u5458"), /* @__PURE__ */ React.createElement("th", null, "\u5929\u6570 (\u5DF2\u62CD/\u8BA1\u5212/\u5408\u540C)"), /* @__PURE__ */ React.createElement("th", null, "\u573A\u6570 (\u5DF2\u62CD/\u603B)"), /* @__PURE__ */ React.createElement("th", null, "\u9875\u6570 (\u5DF2\u62CD/\u603B)"), /* @__PURE__ */ React.createElement("th", null, "\u72B6\u6001"))), /* @__PURE__ */ React.createElement("tbody", null, stats.map((s) => /* @__PURE__ */ React.createElement("tr", { key: s.label, className: "rv-row", onClick: () => onPickRole(s.label) }, /* @__PURE__ */ React.createElement("td", { className: "rv-num" }, s.idx), /* @__PURE__ */ React.createElement("td", { className: "rv-role-name" }, s.label), /* @__PURE__ */ React.createElement("td", null, s.actor || /* @__PURE__ */ React.createElement("span", { className: "rv-dim" }, "\u2014")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(
    ProgressBar,
    {
      shot: s.shotDays,
      planned: s.totalPlannedDays,
      total: s.contractDays,
      fmt: "days"
    }
  )), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(
    ProgressBar,
    {
      shot: s.shotScenes,
      total: s.totalScenes,
      fmt: "scenes"
    }
  )), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(
    ProgressBar,
    {
      shot: s.shotPages,
      total: s.totalPages,
      fmt: "pages"
    }
  )), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(RvStatusBadge, { stat: s })))))));
}
function ProgressBar({ shot, planned, total, fmt }) {
  const SEG = fmt === "days" ? Math.min(40, Math.max(total || 0, 1)) : Math.min(40, Math.max(total || 0, 1));
  const totalNum = total || 0;
  const shotNum = shot || 0;
  const plannedNum = planned !== void 0 ? Math.max(planned, shotNum) : shotNum;
  const shotSeg = totalNum > 0 ? Math.round(SEG * (shotNum / totalNum)) : 0;
  const plannedSeg = totalNum > 0 ? Math.round(SEG * (plannedNum / totalNum)) : 0;
  const cells = [];
  for (let i = 0; i < SEG; i++) {
    let cls = "pb-cell pb-empty";
    if (i < shotSeg) cls = "pb-cell pb-shot";
    else if (i < plannedSeg) cls = "pb-cell pb-planned";
    cells.push(/* @__PURE__ */ React.createElement("span", { key: i, className: cls }));
  }
  let label;
  if (fmt === "days") {
    label = `${shotNum} / ${planned !== void 0 ? planned : "\u2014"} / ${total ?? "\u2014"}`;
  } else if (fmt === "pages") {
    label = `${pageDisp(shotNum)} / ${pageDisp(totalNum)}`;
  } else {
    label = `${shotNum} / ${totalNum}`;
  }
  const pct = totalNum > 0 ? Math.round(shotNum / totalNum * 100) : 0;
  return /* @__PURE__ */ React.createElement("div", { className: "pb-wrap" }, /* @__PURE__ */ React.createElement("div", { className: "pb-bar" }, cells), /* @__PURE__ */ React.createElement("div", { className: "pb-meta" }, /* @__PURE__ */ React.createElement("span", { className: "pb-label" }, label), /* @__PURE__ */ React.createElement("span", { className: "pb-pct" }, pct, "%")));
}
function RolesText({ stats, onPickRole }) {
  return /* @__PURE__ */ React.createElement("div", { className: "rv-table-wrap" }, /* @__PURE__ */ React.createElement("table", { className: "table rv-table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", { style: { width: 40 } }, "#"), /* @__PURE__ */ React.createElement("th", null, "\u89D2\u8272\u540D"), /* @__PURE__ */ React.createElement("th", null, "\u6F14\u5458"), /* @__PURE__ */ React.createElement("th", null, "\u5DF2\u62CD\u5929/\u8BA1\u5212\u5929/\u5408\u540C\u5929"), /* @__PURE__ */ React.createElement("th", null, "\u5DF2\u62CD\u573A/\u603B\u573A"), /* @__PURE__ */ React.createElement("th", null, "\u5DF2\u62CD\u9875/\u603B\u9875"), /* @__PURE__ */ React.createElement("th", null, "\u9884\u8B66 / \u63D0\u793A"))), /* @__PURE__ */ React.createElement("tbody", null, stats.map((s) => /* @__PURE__ */ React.createElement(
    "tr",
    {
      key: s.label,
      className: `rv-row ${s.warnings.some((w) => ["days", "period", "progress", "conflict"].includes(w.type)) ? "rp-warn-row" : s.warnings.some((w) => ["half-days", "half-scenes", "half-pages", "wrap"].includes(w.type)) ? "rp-milestone-row" : ""}`,
      onClick: () => onPickRole(s.label)
    },
    /* @__PURE__ */ React.createElement("td", { className: "rv-num" }, s.idx),
    /* @__PURE__ */ React.createElement("td", { className: "rv-role-name" }, s.label),
    /* @__PURE__ */ React.createElement("td", null, s.actor || /* @__PURE__ */ React.createElement("span", { className: "rv-dim" }, "\u2014")),
    /* @__PURE__ */ React.createElement("td", { className: "rv-mono" }, s.shotDays, " / ", s.totalPlannedDays, " / ", s.contractDays ?? "\u2014"),
    /* @__PURE__ */ React.createElement("td", { className: "rv-mono" }, s.shotScenes, " / ", s.totalScenes),
    /* @__PURE__ */ React.createElement("td", { className: "rv-mono" }, pageDisp(s.shotPages), " / ", pageDisp(s.totalPages)),
    /* @__PURE__ */ React.createElement("td", { className: "rp-warn-cell" }, s.warnings.length === 0 ? /* @__PURE__ */ React.createElement("span", { className: "rv-dim" }, "\u2014") : /* @__PURE__ */ React.createElement("div", { className: "rp-tag-group" }, s.warnings.map((w, i) => {
      const icon = w.type === "wrap" ? "\u{1F3AC}" : ["half-days", "half-scenes", "half-pages"].includes(w.type) ? "\u{1F3C1}" : "\u26A0";
      return /* @__PURE__ */ React.createElement("span", { key: i, className: `rp-tag rp-tag-${w.type}` }, icon, " ", w.text);
    })))
  )))));
}
function RolesEditGrid({ profile, roleSchedule, schedule, dispatch, parserStatus }) {
  return /* @__PURE__ */ React.createElement(
    RoleScheduleView,
    {
      profile,
      roleSchedule,
      schedule,
      dispatch,
      parserStatus
    }
  );
}
function RvStatusBadge({ stat }) {
  const contractWarns = stat.warnings.filter((w) => ["days", "period", "progress", "conflict"].includes(w.type));
  const milestoneWarns = stat.warnings.filter((w) => ["half-days", "half-scenes", "half-pages", "wrap"].includes(w.type));
  if (contractWarns.length > 0) {
    const tip = stat.warnings.map((w) => w.text).join("\n");
    return /* @__PURE__ */ React.createElement("span", { className: "rv-badge warn", title: tip }, "\u26A0 ", contractWarns.length, "\u6761\u9884\u8B66");
  }
  if (milestoneWarns.length > 0) {
    const tip = milestoneWarns.map((w) => w.text).join("\n");
    const isWrap = milestoneWarns.some((w) => w.type === "wrap");
    return /* @__PURE__ */ React.createElement("span", { className: `rv-badge ${isWrap ? "wrap" : "milestone"}`, title: tip }, isWrap ? "\u{1F3AC} \u5373\u5C06\u6740\u9752" : `\u{1F3C1} ${milestoneWarns.length}\u4E2A\u91CC\u7A0B\u7891`);
  }
  if (stat.status === "done") return /* @__PURE__ */ React.createElement("span", { className: "rv-badge done" }, "\u2713 \u5DF2\u6740\u9752");
  if (stat.status === "empty") return /* @__PURE__ */ React.createElement("span", { className: "rv-badge empty" }, "\u672A\u767B\u8BB0");
  return /* @__PURE__ */ React.createElement("span", { className: "rv-badge normal" }, "\u6B63\u5E38");
}
function RoleDrawer({ stat, parserReady, shootStart, shootEnd, dispatch, onClose }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const collapseSignal = useMemo(() => ({ value: false, n: 1 }), [stat.label]);
  return /* @__PURE__ */ React.createElement("div", { className: "rv-drawer-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement("div", { className: "rv-drawer", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "rv-drawer-head" }, /* @__PURE__ */ React.createElement("span", { className: "rv-drawer-title" }, stat.label), stat.actor && /* @__PURE__ */ React.createElement("span", { className: "rv-drawer-actor" }, stat.actor), /* @__PURE__ */ React.createElement("button", { className: "icon-btn rv-drawer-close", onClick: onClose, title: "\u5173\u95ED (ESC)" }, "\xD7")), /* @__PURE__ */ React.createElement("div", { className: "rv-drawer-body" }, /* @__PURE__ */ React.createElement(
    RoleScheduleCard,
    {
      role: stat.label,
      entry: stat.roleEntry,
      parserReady,
      shootStart,
      shootEnd,
      dispatch,
      collapseSignal
    }
  ))));
}
function AutoGrowTextarea({ value, onChange, onBlur, placeholder, className, minRows = 6 }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return /* @__PURE__ */ React.createElement(
    "textarea",
    {
      ref,
      className,
      value,
      placeholder,
      onChange,
      onBlur,
      rows: minRows
    }
  );
}
function RoleScheduleView({ profile, roleSchedule, schedule, dispatch, parserStatus }) {
  const roleColumns = useMemo(
    () => profile.columns.filter((c) => c.type === "role"),
    [profile.columns]
  );
  const [collapseSignal, setCollapseSignal] = useState({ value: null, n: 0 });
  const shootWindow = useMemo(() => {
    const dates = schedule.groups.map((g) => g.date).filter(Boolean).sort();
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    return {
      start: dates[0] || today,
      end: dates[dates.length - 1] || today
    };
  }, [schedule.groups]);
  return /* @__PURE__ */ React.createElement("div", { className: "view-root rs-view" }, /* @__PURE__ */ React.createElement("div", { className: "rs-top-bar" }, /* @__PURE__ */ React.createElement("span", { className: "rs-top-bar-title" }, "\u89D2\u8272\u6863\u671F \xB7 \u81EA\u7136\u8BED\u8A00\u8F93\u5165"), /* @__PURE__ */ React.createElement("span", { className: "rs-top-bar-hint" }, '\u4E3E\u4F8B\uFF1A"4\u67081\u65E5\u8FDB\u7EC4\uFF0C7\u670815\u65E5\u79BB\u7EC4\uFF1B\u5468\u516D\u65E5\u4E0D\u6765\uFF1B5\u670820\u53F7\u670B\u53CB\u5A5A\u793C\u60F3\u8BF7\u5047\u4E00\u5929"'), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn",
      onClick: () => setCollapseSignal((s) => ({ value: false, n: s.n + 1 })),
      title: "\u5C55\u5F00\u6240\u6709\u89D2\u8272\u5361\u7247"
    },
    "\u5168\u90E8\u5C55\u5F00"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn",
      onClick: () => setCollapseSignal((s) => ({ value: true, n: s.n + 1 })),
      title: "\u6298\u53E0\u6240\u6709\u89D2\u8272\u5361\u7247"
    },
    "\u5168\u90E8\u6298\u53E0"
  ), /* @__PURE__ */ React.createElement("span", { className: `rs-parser-status ${parserStatus.ready ? "ready" : "missing"}`, style: { marginLeft: "auto" } }, parserStatus.ready ? "DeepSeek \u89E3\u6790\u5DF2\u5C31\u7EEA" : "\u26A0 \u672A\u914D\u7F6E DeepSeek key")), roleColumns.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "rs-empty" }, "\u6B64\u9879\u76EE\u672A\u8BC6\u522B\u5230\u4EFB\u4F55\u89D2\u8272\u5217\u3002") : /* @__PURE__ */ React.createElement("div", { className: "rs-list" }, roleColumns.map((col) => /* @__PURE__ */ React.createElement(
    RoleScheduleCard,
    {
      key: col.id,
      role: col.label,
      entry: _rsFind(roleSchedule.roles, col.label) || { rawInput: "", segments: [] },
      parserReady: parserStatus.ready,
      shootStart: shootWindow.start,
      shootEnd: shootWindow.end,
      dispatch,
      collapseSignal
    }
  ))));
}
function GenderToggle({ gender, onChange }) {
  const stop = (e) => {
    e.stopPropagation();
  };
  return /* @__PURE__ */ React.createElement("span", { className: "rs-gender-toggle", onClick: stop, onMouseDown: stop }, /* @__PURE__ */ React.createElement(
    "button",
    {
      className: `rs-gender-btn male ${gender === "\u7537" ? "active" : ""}`,
      onClick: () => onChange(gender === "\u7537" ? "" : "\u7537"),
      title: "\u7537"
    },
    "\u2642"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: `rs-gender-btn female ${gender === "\u5973" ? "active" : ""}`,
      onClick: () => onChange(gender === "\u5973" ? "" : "\u5973"),
      title: "\u5973"
    },
    "\u2640"
  ));
}
function RoleScheduleCard({ role, entry, parserReady, shootStart, shootEnd, dispatch, collapseSignal }) {
  const [draft, setDraft] = useState(entry.rawInput || "");
  const [parsing, setParsing] = useState(false);
  const [errMsg, setErrMsg] = useState(null);
  const [pendingResult, setPendingResult] = useState(null);
  const segCount = (entry.segments || []).length;
  const [collapsed, setCollapsed] = useState(segCount === 0);
  const [calCollapsed, setCalCollapsed] = useState(false);
  useEffect(() => {
    if (!collapseSignal || collapseSignal.value === null) return;
    setCollapsed(collapseSignal.value);
  }, [collapseSignal && collapseSignal.n]);
  useEffect(() => {
    setDraft(entry.rawInput || "");
  }, [entry.rawInput]);
  const doParse = async () => {
    if (!parserReady) {
      setErrMsg("LLM \u89E3\u6790\u672A\u5C31\u7EEA \u2014 \u8BF7\u68C0\u67E5 DeepSeek key \u914D\u7F6E\u3002");
      return;
    }
    setParsing(true);
    setErrMsg(null);
    try {
      const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const resp = await apiPost("/api/parse_availability", {
        rawText: draft,
        roleName: role,
        today,
        shootStart,
        shootEnd
      });
      if (!resp.ok) throw new Error(resp.error || "\u89E3\u6790\u5931\u8D25");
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
        notes: resp.notes || ""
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
      rawInput: pendingResult.rawInput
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
  return /* @__PURE__ */ React.createElement("div", { className: `rs-card ${collapsed ? "collapsed" : ""}` }, /* @__PURE__ */ React.createElement("div", { className: "rs-card-head", onClick: () => setCollapsed((v) => !v) }, /* @__PURE__ */ React.createElement("span", { className: `rs-card-toggle ${collapsed ? "collapsed" : ""}` }, "\u25BC"), /* @__PURE__ */ React.createElement("span", { className: "rs-card-role" }, role), /* @__PURE__ */ React.createElement(
    GenderToggle,
    {
      gender: entry.gender || "",
      onChange: (g) => dispatch({ type: "RS_UPDATE_META", roleLabel: role, patch: { gender: g } })
    }
  ), /* @__PURE__ */ React.createElement("span", { className: `rs-card-count ${segCount > 0 ? "has" : ""}` }, segCount > 0 ? `${segCount} \u6B21\u8FDB\u79BB\u7EC4` : "\u672A\u767B\u8BB0"), collapsed && /* @__PURE__ */ React.createElement("span", { className: "rs-card-head-summary" }, entry.actor && /* @__PURE__ */ React.createElement("span", { className: "actor" }, entry.actor), entry.actor && entry.contractStart && entry.contractEnd && /* @__PURE__ */ React.createElement("span", { className: "sep" }, "\xB7"), entry.contractStart && entry.contractEnd && /* @__PURE__ */ React.createElement("span", { className: "range" }, entry.contractStart, " ~ ", entry.contractEnd), (entry.actor || entry.contractStart && entry.contractEnd) && entry.notes && /* @__PURE__ */ React.createElement("span", { className: "sep" }, "\xB7"), entry.notes && /* @__PURE__ */ React.createElement("span", { className: "notes" }, String(entry.notes).split(/[;\n]/)[0].trim()))), !collapsed && /* @__PURE__ */ React.createElement("div", { className: "rs-card-body" }, /* @__PURE__ */ React.createElement(
    AutoGrowTextarea,
    {
      className: "rs-input",
      value: draft,
      placeholder: "\u7528\u81EA\u7136\u8BED\u8A00\u63CF\u8FF0\u6863\u671F:\u8FDB\u7EC4\u65E5\u671F\u3001\u79BB\u7EC4\u65E5\u671F\u3001\u56FA\u5B9A\u4F11\u606F\u65E5\u3001\u8BF7\u5047\u60C5\u51B5\u2026",
      onChange: (e) => setDraft(e.target.value),
      onBlur: onSaveRaw,
      minRows: 6
    }
  ), /* @__PURE__ */ React.createElement("div", { className: "rs-actions" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn primary",
      disabled: parsing || !draft.trim(),
      onClick: doParse
    },
    parsing ? "\u89E3\u6790\u4E2D\u2026" : pendingResult ? "\u91CD\u65B0\u89E3\u6790 \u21BB" : "\u89E3\u6790\u4E3A\u6863\u671F \u2192"
  ), entry.segments && entry.segments.length > 0 && !pendingResult && /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn",
      onClick: () => dispatch({
        type: "RS_REPLACE_SEGMENTS",
        roleLabel: role,
        segments: []
      })
    },
    "\u6E05\u7A7A"
  )), errMsg && /* @__PURE__ */ React.createElement("div", { className: "rs-err" }, errMsg), pendingResult && /* @__PURE__ */ React.createElement(
    ParsePreview,
    {
      pending: pendingResult,
      onApply: applyPending,
      onDiscard: discardPending
    }
  ), !pendingResult && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "rs-segments" }, (entry.segments || []).length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "rs-segments-empty" }, '\u5C1A\u65E0\u6863\u671F \u2014 \u5199\u597D\u4E0A\u9762\u7684\u63CF\u8FF0,\u70B9\u51FB"\u89E3\u6790"') : entry.segments.map((seg) => /* @__PURE__ */ React.createElement(
    SegmentChip,
    {
      key: seg.id,
      seg,
      onDelete: () => dispatch({ type: "RS_REMOVE_SEGMENT", roleLabel: role, segmentId: seg.id }),
      onCycleStatus: () => {
        const nextType = {
          "in": "leave_approved",
          "leave_approved": "leave_pending",
          "leave_pending": "in"
        }[seg.type] || "in";
        dispatch({
          type: "RS_UPDATE_SEGMENT",
          roleLabel: role,
          segmentId: seg.id,
          patch: { type: nextType }
        });
      },
      onUpdateDates: (patch) => dispatch({
        type: "RS_UPDATE_SEGMENT",
        roleLabel: role,
        segmentId: seg.id,
        patch
      })
    }
  ))), (entry.actor || entry.contractDays || entry.workHours || entry.restHours || entry.notes || entry.contractStart && entry.contractEnd) && /* @__PURE__ */ React.createElement("div", { className: "rs-meta" }, entry.actor && /* @__PURE__ */ React.createElement("span", { className: "rs-meta-item", "data-label": "\u6F14\u5458" }, entry.actor), entry.contractDays && /* @__PURE__ */ React.createElement("span", { className: "rs-meta-item", "data-label": "\u5408\u540C" }, entry.contractDays, " \u5929"), entry.contractStart && entry.contractEnd && /* @__PURE__ */ React.createElement("span", { className: "rs-meta-item", "data-label": "\u5468\u671F" }, entry.contractStart, " ~ ", entry.contractEnd), entry.workHours && /* @__PURE__ */ React.createElement("span", { className: "rs-meta-item", "data-label": "\u6BCF\u65E5\u5DE5\u65F6" }, entry.workHours, " \u5C0F\u65F6"), entry.restHours && /* @__PURE__ */ React.createElement("span", { className: "rs-meta-item", "data-label": "\u8FDE\u7EED\u4F11\u606F" }, entry.restHours, " \u5C0F\u65F6"), entry.notes && /* @__PURE__ */ React.createElement("span", { className: "rs-meta-item rs-meta-notes", "data-label": "\u5907\u6CE8" }, entry.notes)), (entry.segments || []).length > 0 && /* @__PURE__ */ React.createElement(
    SegmentCalendar,
    {
      segments: entry.segments,
      collapsed: calCollapsed,
      onToggle: () => setCalCollapsed((v) => !v)
    }
  ))));
}
function ParsePreview({ pending, onApply, onDiscard }) {
  const fields = [
    { key: "actor", label: "\u6F14\u5458\u59D3\u540D", val: pending.actor, wide: false },
    { key: "gender", label: "\u6027\u522B", val: pending.gender, wide: false },
    { key: "contractDays", label: "\u5408\u540C\u5929\u6570", val: pending.contractDays ? `${pending.contractDays} \u5929` : "", wide: false },
    { key: "contractRange", label: "\u5408\u540C\u5468\u671F", val: pending.contractStart && pending.contractEnd ? `${pending.contractStart} ~ ${pending.contractEnd}` : "", wide: false },
    { key: "workHours", label: "\u6BCF\u65E5\u5DE5\u65F6", val: pending.workHours ? `${pending.workHours} \u5C0F\u65F6` : "", wide: false },
    { key: "restHours", label: "\u8FDE\u7EED\u4F11\u606F\u65F6\u957F", val: pending.restHours ? `${pending.restHours} \u5C0F\u65F6` : "", wide: false },
    { key: "notes", label: "\u5907\u6CE8", val: pending.notes || "", wide: true }
  ];
  const hasAnyField = fields.some((f) => f.val);
  const segCount = (pending.segments || []).length;
  return /* @__PURE__ */ React.createElement("div", { className: "rs-preview" }, /* @__PURE__ */ React.createElement("div", { className: "rs-preview-head" }, /* @__PURE__ */ React.createElement("span", { className: "rs-preview-tag" }, "\u89E3\u6790\u7ED3\u679C\u9884\u89C8"), /* @__PURE__ */ React.createElement("span", { className: "rs-preview-hint" }, "\u8BF7\u6838\u5BF9\u4E0B\u5217\u63D0\u53D6\u7ED3\u679C,\u786E\u8BA4\u65E0\u8BEF\u540E\u70B9\u300C\u5E94\u7528\u300D\u843D\u5E93")), /* @__PURE__ */ React.createElement("div", { className: "rs-preview-section" }, /* @__PURE__ */ React.createElement("div", { className: "rs-preview-section-title" }, "\u539F\u6587"), /* @__PURE__ */ React.createElement("div", { className: "rs-preview-rawtext" }, pending.rawInput || "(\u7A7A)")), /* @__PURE__ */ React.createElement("div", { className: "rs-preview-section" }, /* @__PURE__ */ React.createElement("div", { className: "rs-preview-section-title" }, "\u63D0\u53D6\u5B57\u6BB5"), hasAnyField ? /* @__PURE__ */ React.createElement("div", { className: "rs-preview-fields" }, fields.map((f) => /* @__PURE__ */ React.createElement("div", { className: `rs-preview-field ${f.val ? "has" : "empty"} ${f.wide ? "wide" : ""}`, key: f.key }, /* @__PURE__ */ React.createElement("span", { className: "rs-preview-field-label" }, f.label), /* @__PURE__ */ React.createElement("span", { className: "rs-preview-field-value" }, f.val || "\u2014")))) : /* @__PURE__ */ React.createElement("div", { className: "rs-preview-empty" }, "\u672A\u4ECE\u539F\u6587\u4E2D\u8BC6\u522B\u51FA\u5408\u540C/\u5DE5\u65F6\u7C7B\u5B57\u6BB5")), /* @__PURE__ */ React.createElement("div", { className: "rs-preview-section" }, /* @__PURE__ */ React.createElement("div", { className: "rs-preview-section-title" }, "\u65F6\u6BB5 ", /* @__PURE__ */ React.createElement("span", { className: "rs-preview-section-count" }, segCount)), segCount === 0 ? /* @__PURE__ */ React.createElement("div", { className: "rs-preview-empty" }, "\u672A\u8BC6\u522B\u5230\u4EFB\u4F55\u6863\u671F") : /* @__PURE__ */ React.createElement("div", { className: "rs-segments" }, pending.segments.map((seg) => /* @__PURE__ */ React.createElement("span", { key: seg.id, className: `rs-chip ${SEGMENT_TYPE_CLASS[seg.type] || ""}` }, /* @__PURE__ */ React.createElement("span", { className: "rs-chip-type" }, SEGMENT_TYPE_LABEL[seg.type] || seg.type), /* @__PURE__ */ React.createElement("span", { className: "rs-chip-range" }, formatSegment(seg)), seg.note && /* @__PURE__ */ React.createElement("span", { className: "rs-chip-note" }, "\xB7 ", seg.note))))), /* @__PURE__ */ React.createElement("div", { className: "rs-preview-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: onApply }, "\u5E94\u7528 \u2713"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onDiscard }, "\u653E\u5F03")));
}
function SegmentChip({ seg, onDelete, onCycleStatus, onUpdateDates }) {
  const [editField, setEditField] = useState(null);
  return /* @__PURE__ */ React.createElement("span", { className: `rs-chip ${SEGMENT_TYPE_CLASS[seg.type] || ""}` }, /* @__PURE__ */ React.createElement(
    "span",
    {
      className: "rs-chip-type",
      onClick: onCycleStatus,
      title: "\u70B9\u51FB\u5207\u6362\u7C7B\u578B (\u5728\u7EC4 / \u5DF2\u6279 / \u5F85\u6279)"
    },
    SEGMENT_TYPE_LABEL[seg.type] || seg.type
  ), /* @__PURE__ */ React.createElement("span", { className: "rs-chip-range" }, editField === "start" ? /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      className: "rs-chip-date-input",
      defaultValue: seg.start,
      autoFocus: true,
      onBlur: (e) => {
        if (e.target.value && e.target.value !== seg.start) onUpdateDates({ start: e.target.value });
        setEditField(null);
      },
      onKeyDown: (e) => {
        if (e.key === "Enter") e.target.blur();
        if (e.key === "Escape") setEditField(null);
      }
    }
  ) : /* @__PURE__ */ React.createElement("span", { className: "rs-chip-date", onClick: () => setEditField("start"), title: "\u70B9\u51FB\u4FEE\u6539\u65E5\u671F" }, seg.start), seg.start !== seg.end && " \u2192 ", seg.start !== seg.end && (editField === "end" ? /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      className: "rs-chip-date-input",
      defaultValue: seg.end,
      autoFocus: true,
      onBlur: (e) => {
        if (e.target.value && e.target.value !== seg.end) onUpdateDates({ end: e.target.value });
        setEditField(null);
      },
      onKeyDown: (e) => {
        if (e.key === "Enter") e.target.blur();
        if (e.key === "Escape") setEditField(null);
      }
    }
  ) : /* @__PURE__ */ React.createElement("span", { className: "rs-chip-date", onClick: () => setEditField("end"), title: "\u70B9\u51FB\u4FEE\u6539\u65E5\u671F" }, seg.end))), seg.note && /* @__PURE__ */ React.createElement("span", { className: "rs-chip-note" }, "\xB7 ", seg.note), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "rs-chip-del",
      onClick: onDelete,
      title: "\u5220\u9664\u6B64\u6863\u671F"
    },
    "\xD7"
  ));
}
function SegmentCalendar({ segments, collapsed, onToggle }) {
  const inSegs = segments.filter((s) => s.type === "in");
  const [windowStart, windowEnd] = useMemo(() => {
    const allStarts = segments.map((s) => s.start).filter(Boolean).sort();
    const allEnds = segments.map((s) => s.end).filter(Boolean).sort();
    if (inSegs.length > 0) {
      const inStarts = inSegs.map((s) => s.start).sort();
      const inEnds = inSegs.map((s) => s.end).sort();
      return [inStarts[0], inEnds[inEnds.length - 1]];
    }
    if (allStarts.length > 0) {
      return [allStarts[0], allEnds[allEnds.length - 1]];
    }
    return [null, null];
  }, [segments]);
  const fakeEntry = { segments };
  const inStartDates = useMemo(() => new Set(inSegs.map((s) => s.start)), [segments]);
  const inEndDates = useMemo(() => new Set(inSegs.map((s) => s.end)), [segments]);
  const months = useMemo(() => {
    if (!windowStart || !windowEnd) return [];
    const start = /* @__PURE__ */ new Date(windowStart + "T00:00:00");
    const end = /* @__PURE__ */ new Date(windowEnd + "T00:00:00");
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return [];
    const out = [];
    const cur = new Date(start.getFullYear(), start.getMonth(), 1);
    const stop = new Date(end.getFullYear(), end.getMonth(), 1);
    let guard = 0;
    while (cur <= stop && guard < 24) {
      out.push({ year: cur.getFullYear(), month: cur.getMonth() });
      cur.setMonth(cur.getMonth() + 1);
      guard += 1;
    }
    return out;
  }, [windowStart, windowEnd]);
  if (months.length === 0) return null;
  return /* @__PURE__ */ React.createElement("div", { className: "rs-calendar" }, /* @__PURE__ */ React.createElement("div", { className: "rs-cal-legend" }, /* @__PURE__ */ React.createElement(
    "span",
    {
      className: `rs-cal-toggle ${collapsed ? "collapsed" : ""}`,
      onClick: onToggle,
      title: collapsed ? "\u5C55\u5F00\u65E5\u5386" : "\u6298\u53E0\u65E5\u5386"
    },
    "\u25BC"
  ), /* @__PURE__ */ React.createElement("span", { className: "rs-cal-title", onClick: onToggle }, collapsed ? "\u65E5\u5386\u9884\u89C8 (\u5DF2\u6298\u53E0)" : "\u65E5\u5386\u9884\u89C8", /* @__PURE__ */ React.createElement("span", { className: "rs-cal-range" }, windowStart, " \u2192 ", windowEnd, " \xB7 ", months.length, " \u4E2A\u6708")), !collapsed && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("span", { className: "rs-cal-legend-item rs-in" }, "\u5728\u7EC4"), /* @__PURE__ */ React.createElement("span", { className: "rs-cal-legend-item rs-approved" }, "\u5DF2\u6279\u8BF7\u5047"), /* @__PURE__ */ React.createElement("span", { className: "rs-cal-legend-item rs-pending" }, "\u5F85\u6279\u8BF7\u5047"), /* @__PURE__ */ React.createElement("span", { className: "rs-cal-legend-item rs-out" }, "\u65E0\u6863\u671F"), /* @__PURE__ */ React.createElement("span", { className: "rs-cal-legend-sep" }, "\xB7"), /* @__PURE__ */ React.createElement("span", { className: "rs-cal-legend-flag rs-flag-in" }, "\u8FDB"), "\u8FDB\u7EC4\u65E5", /* @__PURE__ */ React.createElement("span", { className: "rs-cal-legend-flag rs-flag-out" }, "\u79BB"), "\u79BB\u7EC4\u65E5")), !collapsed && /* @__PURE__ */ React.createElement("div", { className: "rs-cal-months" }, months.map(({ year, month }) => /* @__PURE__ */ React.createElement(
    MonthView,
    {
      key: `${year}-${month}`,
      year,
      month,
      entry: fakeEntry,
      isInStart: (iso) => inStartDates.has(iso),
      isInEnd: (iso) => inEndDates.has(iso)
    }
  ))));
}
const WEEKDAY_HEADERS_CN = ["\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D", "\u65E5"];
function MonthView({ year, month, entry, isInStart, isInEnd }) {
  const cells = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const isoFirstWd = (firstDay.getDay() + 6) % 7 + 1;
    const leading = isoFirstWd - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const out = [];
    for (let i = 0; i < leading; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) out.push(d);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [year, month]);
  const isoOf = (d) => `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return /* @__PURE__ */ React.createElement("div", { className: "rs-cal-month" }, /* @__PURE__ */ React.createElement("div", { className: "rs-cal-month-title" }, year, " \u5E74 ", month + 1, " \u6708"), /* @__PURE__ */ React.createElement("div", { className: "rs-cal-weekhead" }, WEEKDAY_HEADERS_CN.map((w) => /* @__PURE__ */ React.createElement("div", { key: w }, w))), /* @__PURE__ */ React.createElement("div", { className: "rs-cal-grid" }, cells.map((d, i) => {
    if (d === null) return /* @__PURE__ */ React.createElement("div", { key: i, className: "rs-cal-cell empty" });
    const iso = isoOf(d);
    const status = roleStatusOnDate(entry, iso);
    const hits = explainStatus(entry, iso);
    const startFlag = isInStart(iso);
    const endFlag = isInEnd(iso);
    const cls = STATUS_CLASS[status] || "";
    const tipParts = [
      `${iso} \xB7 ${STATUS_LABEL_CN[status]}`
    ];
    if (startFlag) tipParts.push("\u8FDB\u7EC4\u65E5");
    if (endFlag) tipParts.push("\u79BB\u7EC4\u65E5");
    if (hits.length > 0) {
      tipParts.push(hits.map(
        (s) => `${SEGMENT_TYPE_LABEL[s.type]}: ${formatSegment(s)}${s.note ? " \xB7 " + s.note : ""}`
      ).join(" / "));
    }
    return /* @__PURE__ */ React.createElement(
      "div",
      {
        key: i,
        className: `rs-cal-cell ${cls} ${startFlag ? "is-start" : ""} ${endFlag ? "is-end" : ""}`,
        title: tipParts.join("\n")
      },
      /* @__PURE__ */ React.createElement("span", { className: "rs-cal-day-num" }, d),
      startFlag && /* @__PURE__ */ React.createElement("span", { className: "rs-cal-flag rs-flag-in" }, "\u8FDB"),
      endFlag && !startFlag && /* @__PURE__ */ React.createElement("span", { className: "rs-cal-flag rs-flag-out" }, "\u79BB")
    );
  })));
}
const CAST_STATUS_OPTIONS = [
  { value: "\u672A\u5B9A", label: "\u672A\u5B9A", cls: "cs-undecided" },
  { value: "\u5DF2\u63D0\u62A5\xB7\u6C9F\u901A\u4E2D", label: "\u5DF2\u63D0\u62A5\xB7\u6C9F\u901A\u4E2D", cls: "cs-negotiating" },
  { value: "\u5DF2\u63D0\u62A5\xB7\u6709\u610F\u5411", label: "\u5DF2\u63D0\u62A5\xB7\u6709\u610F\u5411", cls: "cs-interested" },
  { value: "\u5DF2\u5B9A\u5DF2\u7B7E", label: "\u5DF2\u5B9A\u5DF2\u7B7E", cls: "cs-signed" },
  { value: "\u5DF2\u5B9A\u672A\u7B7E", label: "\u5DF2\u5B9A\u672A\u7B7E", cls: "cs-unsigned" },
  { value: "\u5DF2\u6740\u9752", label: "\u5DF2\u6740\u9752", cls: "cs-wrapped" }
];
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
    const curMs = new Date(cur).getTime();
    if (curMs - prevMs <= 864e5) {
      prev = cur;
    } else {
      ranges.push(start === prev ? fmt(start) : `${fmt(start)}~${fmt(prev)}`);
      start = cur;
      prev = cur;
    }
  }
  ranges.push(start === prev ? fmt(start) : `${fmt(start)}~${fmt(prev)}`);
  return ranges;
}
function CastScheduleView({ stats, master, roleSchedule, schedule, dispatch }) {
  const { periodsMap, periodsRawMap } = useMemo(() => {
    const rowsById = new Map((master?.rows || []).map((r) => [r.id, r]));
    const pMap = {}, rawMap = {};
    for (const s of stats) {
      const colId = s.col?.id;
      if (!colId) {
        pMap[s.label] = [];
        rawMap[s.label] = [];
        continue;
      }
      const dates = (schedule?.groups || []).filter((g) => g.date && g.sceneIds?.some((sid) => {
        const row = rowsById.get(sid);
        return row && !row.discarded && !!row.fields[colId];
      })).map((g) => g.date).sort();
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
  const [notesModal, setNotesModal] = useState(null);
  const openNotesModal = (roleLabel, value) => setNotesModal({ roleLabel, value: value || "" });
  const closeNotesModal = () => setNotesModal(null);
  const saveNotes = (text) => {
    handleNotesChange(notesModal.roleLabel, text);
    closeNotesModal();
  };
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState(null);
  const handleExport = async () => {
    setExporting(true);
    setExportMsg(null);
    try {
      const resp = await fetch("/api/export_cast_schedule", { method: "POST" });
      const data = await resp.json();
      if (data.ok) {
        setExportMsg({ ok: true, text: `\u5DF2\u5BFC\u51FA\uFF1A${data.filename}` });
      } else {
        setExportMsg({ ok: false, text: data.error || "\u5BFC\u51FA\u5931\u8D25" });
      }
    } catch (e) {
      setExportMsg({ ok: false, text: "\u7F51\u7EDC\u9519\u8BEF" });
    } finally {
      setExporting(false);
      setTimeout(() => setExportMsg(null), 4e3);
    }
  };
  const [segmentsModal, setSegmentsModal] = useState(null);
  const openSegmentsModal = (roleLabel, segs) => {
    const plannedDates = new Set(periodsRawMap[roleLabel] || []);
    setSegmentsModal({ roleLabel, segments: segs || [], plannedDates });
  };
  const closeSegmentsModal = () => setSegmentsModal(null);
  const saveSegments = (roleLabel, segs) => {
    dispatch({ type: "RS_UPDATE_META", roleLabel, patch: { requestedSegments: segs } });
    closeSegmentsModal();
  };
  return /* @__PURE__ */ React.createElement("div", { className: "rv-table-wrap" }, /* @__PURE__ */ React.createElement("div", { className: "cs-toolbar" }, /* @__PURE__ */ React.createElement("span", { className: "cs-toolbar-title" }, "\u4E3B\u6F14\u6863\u671F\u7EDF\u8BA1\u8BF4\u660E"), /* @__PURE__ */ React.createElement("span", { className: "cs-toolbar-hint" }, "\u7B7E\u7EA6\u72B6\u6001\u53EF\u76F4\u63A5\u7F16\u8F91\uFF1B\u70B9\u51FB\u5907\u6CE8\u683C\u7F16\u8F91\u5E76\u53EF AI \u6DA6\u8272"), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: `cs-export-btn ${exporting ? "loading" : ""}`,
      onClick: handleExport,
      disabled: exporting
    },
    exporting ? "\u5BFC\u51FA\u4E2D\u2026" : "\u2B07 \u5BFC\u51FA Excel"
  ), exportMsg && /* @__PURE__ */ React.createElement("span", { className: `cs-export-msg ${exportMsg.ok ? "ok" : "err"}` }, exportMsg.text)), /* @__PURE__ */ React.createElement("table", { className: "table rv-table cs-table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", { style: { width: 36 } }, "#"), /* @__PURE__ */ React.createElement("th", { style: { width: 80 } }, "\u89D2\u8272"), /* @__PURE__ */ React.createElement("th", { style: { width: 180 } }, "\u6F14\u5458 / \u7B7E\u7EA6\u72B6\u6001"), /* @__PURE__ */ React.createElement("th", { style: { width: 80 } }, "\u8BA1\u5212\u62CD\u6444\u5929\u6570"), /* @__PURE__ */ React.createElement("th", null, "\u8BA1\u5212\u62CD\u6444\u65E5\uFF08\u6BB5\uFF09"), /* @__PURE__ */ React.createElement("th", { style: { width: 180 } }, "\u7D22\u8981\u6863\u671F"), /* @__PURE__ */ React.createElement("th", { style: { width: 60 } }, "\u603B\u573A"), /* @__PURE__ */ React.createElement("th", { style: { width: 60 } }, "\u603B\u9875"), /* @__PURE__ */ React.createElement("th", { style: { width: 180 } }, "\u5907\u6CE8"))), /* @__PURE__ */ React.createElement("tbody", null, stats.map((s) => {
    const entry = roleSchedule?.roles?.find((r) => r.label === s.label) || {};
    const castStatus = entry.castStatus || "\u672A\u5B9A";
    const castScheduleNotes = entry.castScheduleNotes !== void 0 ? entry.castScheduleNotes : s.notes || "";
    const statusOpt = CAST_STATUS_OPTIONS.find((o) => o.value === castStatus) || CAST_STATUS_OPTIONS[0];
    const actorDisplay = castStatus !== "\u672A\u5B9A" ? s.actor || entry.actor || null : null;
    const periods = periodsMap[s.label] || [];
    const reqSegs = (entry.requestedSegments || []).slice().sort((a, b) => (a.start || "") < (b.start || "") ? -1 : 1);
    const segPreview = reqSegs.slice(0, 2).map((seg, i) => {
      const s_ = seg.start ? seg.start.replace(/^\d{4}-/, "").replace("-", "/") : "?";
      const e_ = seg.end ? seg.end.replace(/^\d{4}-/, "").replace("-", "/") : "?";
      return `\u7B2C${i + 1}\u6BB5 ${s_}\uFF5E${e_}`;
    }).join(" \xB7 ");
    return /* @__PURE__ */ React.createElement("tr", { key: s.label, className: "cs-row" }, /* @__PURE__ */ React.createElement("td", { className: "rv-num" }, s.idx), /* @__PURE__ */ React.createElement("td", { className: "rv-role-name" }, s.label), /* @__PURE__ */ React.createElement("td", { className: "cs-status-cell" }, /* @__PURE__ */ React.createElement("div", { className: "cs-status-wrap" }, /* @__PURE__ */ React.createElement(
      "select",
      {
        className: `cs-status-select ${statusOpt.cls}`,
        value: castStatus,
        onChange: (e) => handleStatusChange(s.label, e.target.value)
      },
      CAST_STATUS_OPTIONS.map((o) => /* @__PURE__ */ React.createElement("option", { key: o.value, value: o.value }, o.label))
    ), actorDisplay && /* @__PURE__ */ React.createElement("span", { className: "cs-actor-name" }, actorDisplay))), /* @__PURE__ */ React.createElement("td", { className: "rv-mono cs-days" }, s.totalPlannedDays > 0 ? `${s.totalPlannedDays} \u5929` : /* @__PURE__ */ React.createElement("span", { className: "rv-dim" }, "\u2014")), /* @__PURE__ */ React.createElement("td", { className: "cs-periods" }, periods.length > 0 ? periods.join("\u3001") : /* @__PURE__ */ React.createElement("span", { className: "rv-dim" }, "\u2014")), /* @__PURE__ */ React.createElement(
      "td",
      {
        className: "cs-seg-cell",
        onClick: () => openSegmentsModal(s.label, reqSegs),
        title: "\u70B9\u51FB\u8BBE\u5B9A\u7D22\u8981\u6863\u671F"
      },
      reqSegs.length > 0 ? /* @__PURE__ */ React.createElement("span", { className: "cs-seg-cell-text" }, segPreview, reqSegs.length > 2 ? ` \u2026+${reqSegs.length - 2}` : "") : /* @__PURE__ */ React.createElement("span", { className: "cs-seg-cell-empty" }, "\u70B9\u51FB\u8BBE\u5B9A\u2026")
    ), /* @__PURE__ */ React.createElement("td", { className: "rv-mono" }, s.totalScenes), /* @__PURE__ */ React.createElement("td", { className: "rv-mono" }, (s.totalPages / 100).toFixed(1)), /* @__PURE__ */ React.createElement(
      "td",
      {
        className: "cs-notes-cell",
        onClick: () => openNotesModal(s.label, castScheduleNotes),
        title: "\u70B9\u51FB\u7F16\u8F91\u5907\u6CE8"
      },
      castScheduleNotes ? /* @__PURE__ */ React.createElement("span", { className: "cs-notes-preview" }, castScheduleNotes) : /* @__PURE__ */ React.createElement("span", { className: "cs-notes-empty" }, "\u70B9\u51FB\u6DFB\u52A0\u5907\u6CE8\u2026")
    ));
  }))), notesModal && /* @__PURE__ */ React.createElement(
    CastNotesModal,
    {
      roleLabel: notesModal.roleLabel,
      value: notesModal.value,
      onChange: (v) => setNotesModal((m) => ({ ...m, value: v })),
      onSave: saveNotes,
      onClose: closeNotesModal
    }
  ), segmentsModal && /* @__PURE__ */ React.createElement(
    RequestedSegmentsModal,
    {
      roleLabel: segmentsModal.roleLabel,
      initialSegments: segmentsModal.segments,
      plannedDates: segmentsModal.plannedDates,
      onSave: (segs) => saveSegments(segmentsModal.roleLabel, segs),
      onClose: closeSegmentsModal
    }
  ));
}
const CAST_NOTES_SYSTEM_PROMPT = `\u4F60\u662F\u4E00\u4F4D\u8D44\u6DF1\u5F71\u89C6\u5236\u7247\u7EDF\u7B79\u7684\u6587\u5B57\u52A9\u624B\uFF0C\u4E13\u95E8\u534F\u52A9\u7EDF\u7B79\u4E0E casting \u90E8\u95E8\u6C9F\u901A\u6F14\u5458\u6863\u671F\u4E8B\u5B9C\u3002

\u4F60\u7684\u4EFB\u52A1\u662F\u5C06\u7EDF\u7B79\u7684\u539F\u59CB\u5907\u6CE8\u6DA6\u8272\u4E3A\u4E13\u4E1A\u3001\u89C4\u8303\u7684\u6863\u671F\u6C9F\u901A\u8BF4\u660E\uFF0C\u9002\u5408\u53D1\u7ED9 casting \u6216\u6F14\u5458\u7ECF\u7EAA\u4EBA\u3002

\u6DA6\u8272\u65F6\u8BF7\u9075\u5FAA\u4EE5\u4E0B\u5F71\u89C6\u884C\u4E1A\u89C4\u8303\uFF1A
- **\u8FDB\u7EC4/\u79BB\u7EC4**\uFF1A\u660E\u786E\u6CE8\u660E\u6F14\u5458\u8FDB\u7EC4\u65E5\u671F\uFF08\u542B\u63D0\u524D\u51C6\u5907\u5929\u6570\uFF09\u548C\u6740\u9752/\u79BB\u7EC4\u65E5\u671F
- **\u62CD\u6444\u5468\u671F**\uFF1A\u8BF4\u660E\u8FDE\u7EED\u62CD\u6444\u5929\u6570\u3001\u95F4\u9694\u4F11\u606F\u5B89\u6392\uFF08\u5982"\u8FDE\u62CD X \u5929\u4F11 Y \u5929"\uFF09
- **\u96C6\u4E2D\u62CD\u6444**\uFF1A\u5982\u6709\u591A\u6BB5\u6863\u671F\uFF0C\u6CE8\u660E\u6BCF\u6BB5\u7684\u573A\u6B21\u8303\u56F4\uFF08\u5982"\u7B2C X \u96C6\u81F3\u7B2C Y \u96C6"\u6216"A \u7EC4/B \u7EC4"\uFF09
- **\u6740\u9752\u540E\u95F4\u9694**\uFF1A\u6CE8\u660E\u6740\u9752\u540E\u662F\u5426\u9700\u8981\u8865\u62CD\u9884\u7559\u671F\uFF08\u901A\u5E38 1~2 \u5468\uFF09
- **\u5408\u540C\u5468\u671F**\uFF1A\u5EFA\u8BAE\u5408\u540C\u6863\u671F\u6BD4\u5B9E\u9645\u62CD\u6444\u591A\u9884\u7559 10%~15% \u7684\u7F13\u51B2\u5929\u6570
- **\u7279\u6B8A\u8981\u6C42**\uFF1A\u5982\u6709\u52A8\u4F5C\u620F\u3001\u7279\u6548\u620F\u3001\u5916\u666F\u7B49\u9700\u63D0\u524D\u544A\u77E5\u7684\u5185\u5BB9\uFF0C\u5355\u72EC\u5217\u51FA
- **\u8BED\u6C14**\uFF1A\u6B63\u5F0F\u4F46\u53CB\u597D\uFF0C\u4F53\u73B0\u5BF9\u6F14\u5458\u6863\u671F\u7684\u5C0A\u91CD\uFF0C\u907F\u514D\u5F3A\u786C\u63AA\u8F9E

\u76F4\u63A5\u8F93\u51FA\u6DA6\u8272\u540E\u7684\u6587\u5B57\uFF0C\u4E0D\u8981\u52A0\u4EFB\u4F55\u89E3\u91CA\u6216\u524D\u7F00\u3002`;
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
        body: JSON.stringify({ text, mode: "cast_schedule", systemPrompt: CAST_NOTES_SYSTEM_PROMPT })
      });
      const data = await resp.json();
      if (data.ok) {
        setAiResult(data.result);
      } else {
        setAiResult(`[\u9519\u8BEF] ${data.error || "\u6DA6\u8272\u5931\u8D25"}`);
      }
    } catch (e) {
      setAiResult("[\u9519\u8BEF] \u7F51\u7EDC\u8BF7\u6C42\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5 DeepSeek API \u914D\u7F6E");
    }
    setLoading(false);
  };
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement("div", { className: "modal note-modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, "\u6863\u671F\u5907\u6CE8 \xB7 ", roleLabel), /* @__PURE__ */ React.createElement(
    "textarea",
    {
      className: "note-textarea",
      value: text,
      onChange: (e) => setText(e.target.value),
      placeholder: "\u8F93\u5165\u6863\u671F\u5907\u6CE8\uFF0C\u4F8B\u5982\uFF1A\n\xB7 \u9700\u96C6\u4E2D\u62CD\u6444\u7B2C 3~8 \u96C6\uFF0C\u9884\u8BA1 12 \u5929\n\xB7 \u8FDB\u7EC4\u524D\u9700 2 \u5929\u9020\u578B\u51C6\u5907\n\xB7 \u6740\u9752\u540E\u9884\u7559 1 \u5468\u8865\u62CD\u7F13\u51B2",
      autoFocus: true
    }
  ), /* @__PURE__ */ React.createElement("div", { className: "ai-actions" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      className: `icon-btn ai-btn ${loading ? "active" : ""}`,
      disabled: loading || !text.trim(),
      onClick: doPolish
    },
    loading ? "\u6DA6\u8272\u4E2D\u2026" : "\u2726 DeepSeek \u6DA6\u8272"
  ), /* @__PURE__ */ React.createElement("span", { style: { fontSize: 11, color: "var(--ink-3)" } }, "\u4E13\u4E1A\u6863\u671F\u6C9F\u901A\u6587\u5B57\uFF0C\u9002\u5408\u53D1\u7ED9 casting / \u7ECF\u7EAA\u4EBA")), aiResult && /* @__PURE__ */ React.createElement("div", { className: "ai-result" }, /* @__PURE__ */ React.createElement("div", { className: "ai-result-text" }, aiResult), !aiResult.startsWith("[\u9519\u8BEF]") && /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary ai-adopt-btn", onClick: () => {
    setText(aiResult);
    setAiResult("");
  } }, "\u91C7\u7528")), /* @__PURE__ */ React.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose }, "\u53D6\u6D88"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: () => {
    onSave(text);
    onChange(text);
    onClose();
  } }, "\u4FDD\u5B58"))));
}
const CN_ORDINALS = ["\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D", "\u4E03", "\u516B", "\u4E5D", "\u5341"];
const cnOrdinal = (n) => n <= 10 ? CN_ORDINALS[n - 1] : String(n);
const _fmtDateCN = (iso) => {
  if (!iso) return "(\u672A\u5B9A)";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${parseInt(m[2])}\u6708${parseInt(m[3])}\u65E5`;
};
function _datesBetween(a, b) {
  const set = /* @__PURE__ */ new Set();
  if (!a || !b) return set;
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  const cur = /* @__PURE__ */ new Date(lo + "T00:00:00");
  const end = /* @__PURE__ */ new Date(hi + "T00:00:00");
  while (cur <= end) {
    set.add(cur.toISOString().slice(0, 10));
    cur.setDate(cur.getDate() + 1);
  }
  return set;
}
function RequestedSegmentsModal({ roleLabel, initialSegments, plannedDates, onSave, onClose }) {
  const [segs, setSegs] = useState(
    () => (initialSegments || []).map((s) => ({ ...s }))
  );
  const [picking, setPicking] = useState(null);
  const [hoverDate, setHoverDate] = useState(null);
  const [overlapWarn, setOverlapWarn] = useState(false);
  const initMonth = useMemo(() => {
    const sorted = plannedDates ? [...plannedDates].sort() : [];
    if (sorted.length > 0) {
      const [y, m] = sorted[0].split("-").map(Number);
      return { year: y, month: m - 1 };
    }
    const now = /* @__PURE__ */ new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [plannedDates]);
  const [calYear, setCalYear] = useState(initMonth.year);
  const [calMonth, setCalMonth] = useState(initMonth.month);
  const prevMonth = () => {
    setHoverDate(null);
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else setCalMonth((m) => m - 1);
  };
  const nextMonth = () => {
    setHoverDate(null);
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else setCalMonth((m) => m + 1);
  };
  const inSegSet = useMemo(() => {
    const set = /* @__PURE__ */ new Set();
    for (const seg of segs) {
      if (!seg.start || !seg.end) continue;
      _datesBetween(seg.start, seg.end).forEach((d) => set.add(d));
    }
    return set;
  }, [segs]);
  const hoverRange = useMemo(() => {
    if (!picking || !hoverDate) return /* @__PURE__ */ new Set();
    return _datesBetween(picking.start, hoverDate);
  }, [picking, hoverDate]);
  const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const handleDayClick = (ds) => {
    if (!picking) {
      if (inSegSet.has(ds)) return;
      setPicking({ start: ds });
    } else {
      if (ds === picking.start) {
        setPicking(null);
        setHoverDate(null);
        return;
      }
      const [lo, hi] = ds >= picking.start ? [picking.start, ds] : [ds, picking.start];
      const newRange = _datesBetween(lo, hi);
      const hasOverlap = [...newRange].some((d) => inSegSet.has(d));
      if (hasOverlap) {
        setPicking(null);
        setHoverDate(null);
        setOverlapWarn(true);
        setTimeout(() => setOverlapWarn(false), 2e3);
        return;
      }
      setSegs((prev) => [
        ...prev,
        { id: "rs_" + Math.random().toString(16).slice(2, 8), start: lo, end: hi }
      ]);
      setPicking(null);
      setHoverDate(null);
    }
  };
  const removeSeg = (id) => setSegs((prev) => prev.filter((s) => s.id !== id));
  const handleSave = () => {
    const sorted = segs.slice().sort((a, b) => (a.start || "") < (b.start || "") ? -1 : 1);
    onSave(sorted);
  };
  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      if (picking) {
        setPicking(null);
        setHoverDate(null);
      } else onClose();
    }
  };
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(calYear, calMonth, 1).getDay();
  const sortedSegs = segs.slice().sort((a, b) => (a.start || "") < (b.start || "") ? -1 : 1);
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: () => {
    if (!picking) onClose();
  }, onKeyDown: handleKeyDown }, /* @__PURE__ */ React.createElement("div", { className: "modal csd-modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", { className: "csd-title" }, "\u7D22\u8981\u6863\u671F \xB7 ", roleLabel), /* @__PURE__ */ React.createElement("div", { className: "csd-month-nav" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn csd-nav-btn", onClick: prevMonth }, "\u2039"), /* @__PURE__ */ React.createElement("div", { className: "csd-month-center" }, /* @__PURE__ */ React.createElement("span", { className: "csd-month-label" }, calYear, "\u5E74", calMonth + 1, "\u6708"), picking && /* @__PURE__ */ React.createElement("span", { className: "csd-cross-hint" }, "\u8D77\u70B9\uFF1A", _fmtDateCN(picking.start))), /* @__PURE__ */ React.createElement("button", { className: "icon-btn csd-nav-btn", onClick: nextMonth }, "\u203A")), /* @__PURE__ */ React.createElement("div", { className: "csd-weekdays" }, ["\u65E5", "\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D"].map((w) => /* @__PURE__ */ React.createElement("div", { key: w, className: "csd-weekday" }, w))), /* @__PURE__ */ React.createElement("div", { className: "csd-grid", onMouseLeave: () => setHoverDate(null) }, Array.from({ length: firstDayOfWeek }).map((_, i) => /* @__PURE__ */ React.createElement("div", { key: "e" + i, className: "csd-day csd-day--empty" })), Array.from({ length: daysInMonth }).map((_, i) => {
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
    return /* @__PURE__ */ React.createElement(
      "div",
      {
        key: ds,
        className: cls,
        onClick: () => handleDayClick(ds),
        onMouseEnter: () => picking && setHoverDate(ds),
        title: isPlanned ? "\u8BA1\u5212\u62CD\u6444\u65E5" : void 0
      },
      /* @__PURE__ */ React.createElement("span", { className: "csd-day-num" }, day),
      isPlanned && /* @__PURE__ */ React.createElement("span", { className: "csd-day-dot" })
    );
  })), /* @__PURE__ */ React.createElement("div", { className: "csd-legend" }, /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("span", { className: "csd-legend-dot", style: { background: "#f59e0b" } }), " \u8BA1\u5212\u62CD\u6444\u65E5"), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("span", { className: "csd-legend-dot", style: { background: "#3b82f6" } }), " \u5DF2\u9009\u6863\u671F"), picking && !overlapWarn && /* @__PURE__ */ React.createElement("span", { className: "csd-picking-hint" }, "\u70B9\u51FB\u7ED3\u675F\u65E5\u5B8C\u6210\u9009\u6BB5"), overlapWarn && /* @__PURE__ */ React.createElement("span", { className: "csd-overlap-warn" }, "\u26A0 \u4E0E\u5DF2\u6709\u6BB5\u91CD\u53E0\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9")), sortedSegs.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "csd-seg-list" }, sortedSegs.map((seg, i) => /* @__PURE__ */ React.createElement("div", { key: seg.id, className: "csd-seg-item" }, /* @__PURE__ */ React.createElement("span", { className: "csd-seg-label" }, "\u7B2C", cnOrdinal(i + 1), "\u6BB5"), /* @__PURE__ */ React.createElement("span", { className: "csd-seg-dates" }, _fmtDateCN(seg.start), " \uFF5E ", _fmtDateCN(seg.end)), /* @__PURE__ */ React.createElement("button", { className: "csd-seg-remove", onClick: () => removeSeg(seg.id), title: "\u5220\u9664\u6B64\u6BB5" }, "\xD7")))), sortedSegs.length === 0 && !picking && /* @__PURE__ */ React.createElement("div", { className: "csd-empty-hint" }, "\u70B9\u51FB\u65E5\u5386\u4E0A\u7684\u8D77\u59CB\u65E5\u5F00\u59CB\u9009\u6BB5"), /* @__PURE__ */ React.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose }, "\u53D6\u6D88"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: handleSave }, "\u4FDD\u5B58"))));
}
