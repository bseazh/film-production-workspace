function pickSplashBg() {
  const aPool = Array.from({ length: 13 }, (_, i) => ({ src: `/static/bg_A_A${String(i + 1).padStart(3, "0")}.svg`, cls: "bg-landscape" }));
  const bPool = Array.from({ length: 12 }, (_, i) => ({ src: `/static/bg_B_B${String(i + 1).padStart(3, "0")}.svg`, cls: "bg-portrait" }));
  const cPool = Array.from({ length: 8 }, (_, i) => ({ src: `/static/bg_C_C${String(i + 1).padStart(3, "0")}.svg`, cls: "bg-landscape" }));
  const dPool = Array.from({ length: 6 }, (_, i) => ({ src: `/background/D4/D${String(i + 1).padStart(3, "0")}.webp`, cls: "bg-landscape" }));
  const ePool = Array.from({ length: 17 }, (_, i) => ({ src: `/background/E5/E${String(i + 1).padStart(3, "0")}.webp`, cls: "bg-landscape" }));
  const all = [...aPool, ...bPool, ...cPool, ...dPool, ...ePool];
  return all[Math.floor(Math.random() * all.length)];
}
class TabErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(err) {
    return { error: err };
  }
  componentDidCatch(err, info) {
    try {
      fetch("/api/client_log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: "tab-render-error", detail: { tab: this.props.tabId, message: err.message, stack: err.stack, componentStack: info?.componentStack } })
      });
    } catch (_) {
    }
  }
  render() {
    if (this.state.error) {
      return /* @__PURE__ */ React.createElement("div", { style: { padding: "40px 32px", color: "#dc2626", fontFamily: "monospace", fontSize: 13 } }, /* @__PURE__ */ React.createElement("b", null, "\u6E32\u67D3\u9519\u8BEF\uFF08", this.props.tabId, "\uFF09\uFF1A"), /* @__PURE__ */ React.createElement("pre", { style: { marginTop: 8, whiteSpace: "pre-wrap" } }, this.state.error.message), /* @__PURE__ */ React.createElement("pre", { style: { marginTop: 4, whiteSpace: "pre-wrap", color: "#6b7280", fontSize: 11 } }, this.state.error.stack));
    }
    return this.props.children;
  }
}
function App() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [profile, setProfile] = useState(null);
  const [tab, setTab] = useState("master");
  const [appBgUrl, setAppBgUrl] = useState(null);
  const [highlightStatus, setHighlightStatus] = useState([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiGet("/api/background_list_multi?dirs=D4,E5");
        const imgs = data.images || [];
        if (!cancelled && imgs.length > 0) {
          setAppBgUrl(imgs[Math.floor(Math.random() * imgs.length)]);
        }
      } catch {
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const [tableZoom, setTableZoom] = useState(100);
  const bySceneAddGroupRef = useRef(null);
  const [bootstrapError, setBootstrapError] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);
  const [splash, setSplash] = useState(pickSplashBg);
  const [splashTimerDone, setSplashTimerDone] = useState(false);
  const [splashSeconds, setSplashSeconds] = useState(5);
  const splashTimerRef = useRef(null);
  function startSplashTimer() {
    if (splashTimerRef.current) {
      clearTimeout(splashTimerRef.current.done);
      clearInterval(splashTimerRef.current.tick);
    }
    setSplashTimerDone(false);
    setSplashSeconds(5);
    const tick = setInterval(() => setSplashSeconds((s) => s - 1), 1e3);
    const done = setTimeout(() => {
      setSplashTimerDone(true);
      clearInterval(tick);
    }, 5e3);
    splashTimerRef.current = { tick, done };
  }
  useEffect(() => {
    startSplashTimer();
    return () => {
      if (splashTimerRef.current) {
        clearTimeout(splashTimerRef.current.done);
        clearInterval(splashTimerRef.current.tick);
      }
    };
  }, []);
  const [toast, setToast] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [parserStatus, setParserStatus] = useState({ sdkInstalled: false, apiKeySet: false, ready: false });
  const [showImport, setShowImport] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [showAlmanac, setShowAlmanac] = useState(false);
  const [showStoryline, setShowStoryline] = useState(false);
  const [showProjectPicker, setShowProjectPicker] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(null);
  const [dropdownPos, setDropdownPos] = useState({ top: 0, right: 0 });
  const toolsBtnRef = useRef(null);
  const archiveBtnRef = useRef(null);
  const [startMode, setStartMode] = useState(() => {
    try {
      if (sessionStorage.getItem("filmWorkspaceEnterAfterSwitch") === "1") {
        sessionStorage.removeItem("filmWorkspaceEnterAfterSwitch");
        return "workspace";
      }
    } catch (_) {
    }
    return "projects";
  });
  const [amapJs, setAmapJs] = useState({ key: "", secret: "" });
  const [firstRun, setFirstRun] = useState(false);
  const bootstrapWorkspace = useCallback(async () => {
    setSplash(pickSplashBg());
    setProfile(null);
    startSplashTimer();
    try {
      clientLog("bootstrap-start");
      const status = await apiGet("/api/workspace/status");
      clientLog("workspace-status-ok", status);
      if (!status.hasWorkspace) {
        clientLog("workspace-missing");
        setFirstRun(true);
        setStartMode("projects");
        return false;
      }
      const data = await apiGet("/api/workspace");
      clientLog("workspace-data-ok", {
        hasProfile: !!data.profile,
        masterRows: data.master && data.master.rows ? data.master.rows.length : null,
        scheduleGroups: data.schedule && data.schedule.groups ? data.schedule.groups.length : null
      });
      setProfile(data.profile);
      setParserStatus(data.parserAvailable || { sdkInstalled: false, apiKeySet: false, ready: false });
      setAmapJs(data.amapJs || { key: "", secret: "" });
      dispatch({
        type: "BOOTSTRAP",
        master: data.master,
        schedule: data.schedule,
        roleSchedule: data.roleSchedule || { roles: [] },
        productionReports: data.productionReports || {},
        viewStyles: { byScene: {}, byRole: {}, bigPlan: {}, production: {}, hideStatusSuffix: false, ...data.viewStyles || {} },
        locationStatus: data.locationStatus || {}
      });
      clientLog("bootstrap-dispatched");
      setFirstRun(false);
      setShowProjectPicker(false);
      setStartMode("workspace");
      return true;
    } catch (err) {
      clientLog("bootstrap-error", { message: err.message || String(err), stack: err.stack });
      setBootstrapError(String(err));
      return false;
    }
  }, []);
  useEffect(() => {
    if (startMode === "workspace" && !profile && !bootstrapError) {
      bootstrapWorkspace();
    }
  }, [startMode, profile, bootstrapError, bootstrapWorkspace]);
  useDebouncedSave(state, profile);
  const stateRef = useRef(state);
  const visitedTabsRef = useRef(/* @__PURE__ */ new Set(["master"]));
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    if (!openDropdown) return;
    const close = (e) => {
      if (!e.target.closest(".toolbar-dropdown")) setOpenDropdown(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [openDropdown]);
  const forceSave = async () => {
    const s = stateRef.current;
    try {
      await Promise.all([
        apiPost("/api/master", s.master),
        apiPost("/api/schedule", s.schedule),
        apiPost("/api/role_schedule", s.roleSchedule),
        apiPost("/api/production_reports", s.productionReports || {}),
        apiPost("/api/location_status", s.locationStatus || {})
      ]);
      setToast({ message: "\u5DF2\u4FDD\u5B58 \u2713", action: null });
    } catch (err) {
      setToast({ message: `\u4FDD\u5B58\u5931\u8D25: ${err.message || err}`, action: null });
    }
  };
  useKeyboardShortcuts(dispatch, setToast);
  const masterOrder = useMemo(() => {
    if (!profile) return { rows: [], cols: [], groupOf: () => "" };
    return { rows: state.master.rows, cols: profile.columns, groupOf: () => "_all_" };
  }, [state.master.rows, profile]);
  const byScenePool = useMemo(() => {
    if (!profile) return { rows: [], cols: [], groupOf: () => "" };
    const groups = groupByScene(
      state.master.rows,
      state.master.sceneGroups || state.master.sceneOrder || [],
      state.master.sceneRowOrder || null
    );
    const rows = [];
    const groupByRowId = /* @__PURE__ */ new Map();
    for (const g of groups) {
      for (const r of g.rows) {
        rows.push(r);
        groupByRowId.set(r.id, `scene::${g.key}`);
      }
    }
    const cols = profile.columns.filter((c) => !HIDE_IN_DERIVED.has(c.id));
    return {
      rows,
      cols,
      groupOf: (rowId) => groupByRowId.get(rowId) || ""
    };
  }, [state.master.rows, state.master.sceneGroups, state.master.sceneOrder, state.master.sceneRowOrder, profile]);
  const byRolePool = useMemo(() => {
    if (!profile) return { rows: [], cols: [], groupOf: () => "" };
    const roleColumns = profile.columns.filter((c) => c.type === "role");
    const groups = groupByRole(state.master.rows, roleColumns);
    const rows = [];
    const groupByRowId = /* @__PURE__ */ new Map();
    for (const g of groups) {
      for (const r of g.rows) {
        rows.push(r);
        if (!groupByRowId.has(r.id)) {
          groupByRowId.set(r.id, `role::${g.key}`);
        }
      }
    }
    const cols = profile.columns.filter((c) => !HIDE_IN_DERIVED.has(c.id));
    return {
      rows,
      cols,
      groupOf: (rowId) => groupByRowId.get(rowId) || ""
    };
  }, [state.master.rows, profile]);
  const bigPlanPool = useMemo(() => {
    if (!profile) return { rows: [], cols: [], groupOf: () => "" };
    const cols = profile.columns.filter((c) => c.id !== "shoot_notes");
    const rowsById = /* @__PURE__ */ new Map();
    for (const r of state.master.rows) {
      if (!r.discarded) rowsById.set(r.id, r);
    }
    const rows = [];
    const seen = /* @__PURE__ */ new Set();
    const groupByRowId = /* @__PURE__ */ new Map();
    for (const g of state.schedule.groups) {
      for (const sid of g.sceneIds) {
        const r = rowsById.get(sid);
        if (r) {
          rows.push(r);
          seen.add(r.id);
          groupByRowId.set(r.id, `bp::${g.id}`);
        }
      }
    }
    for (const r of state.master.rows) {
      if (r.discarded) continue;
      if (seen.has(r.id)) continue;
      rows.push(r);
      groupByRowId.set(r.id, "bp::__unscheduled__");
    }
    return {
      rows,
      cols,
      groupOf: (rowId) => groupByRowId.get(rowId) || ""
    };
  }, [state.master.rows, state.schedule.groups, profile]);
  const ppPool = useMemo(() => {
    const cols = PP_COLUMNS.map((c) => ({ id: c.id }));
    const rows = (state.schedule.groups || []).map((g) => ({ id: g.id }));
    return { rows, cols, groupOf: () => "_all_" };
  }, [state.schedule.groups]);
  const masterSel = useSelection({ orderedRows: masterOrder.rows, orderedColumns: masterOrder.cols, groupOf: masterOrder.groupOf });
  const byScSel = useSelection({ orderedRows: byScenePool.rows, orderedColumns: byScenePool.cols, groupOf: byScenePool.groupOf });
  const byRoSel = useSelection({ orderedRows: byRolePool.rows, orderedColumns: byRolePool.cols, groupOf: byRolePool.groupOf });
  const bpSel = useSelection({ orderedRows: bigPlanPool.rows, orderedColumns: bigPlanPool.cols, groupOf: bigPlanPool.groupOf });
  const ppSel = useSelection({ orderedRows: ppPool.rows, orderedColumns: ppPool.cols, groupOf: ppPool.groupOf });
  const [bpCollapseSignal, setBpCollapseSignal] = useState({ value: null, n: 0 });
  const [showBpExportModal, setShowBpExportModal] = useState(false);
  const currentViewMeta = useMemo(() => {
    if (tab === "master") return { viewKey: "master", selection: masterSel, label: "\u987A\u573A\u8868", groupOf: masterOrder.groupOf };
    if (tab === "byScene") return { viewKey: "byScene", selection: byScSel, label: "\u5206\u573A\u8868", groupOf: byScenePool.groupOf };
    if (tab === "byRole") return { viewKey: "byRole", selection: byRoSel, label: "\u89D2\u8272\u620F\u4EFD", groupOf: byRolePool.groupOf };
    if (tab === "bigPlan") return { viewKey: "bigPlan", selection: bpSel, label: "\u5927\u8BA1\u5212", groupOf: bigPlanPool.groupOf };
    if (tab === "production") return { viewKey: "production", selection: ppSel, label: "\u751F\u4EA7\u8FDB\u5EA6", groupOf: ppPool.groupOf };
    if (tab === "screenplay") return { viewKey: "master", selection: masterSel, label: "\u9500\u573A", groupOf: masterOrder.groupOf };
    return null;
  }, [tab, masterSel, byScSel, byRoSel, bpSel, ppSel]);
  const clipboardRef = useRef(null);
  const [rowClipboard, setRowClipboard] = useState(null);
  const handleCopyRow = useCallback((row) => {
    const fields = { ...row.fields || {} };
    setRowClipboard({ fields });
    clipboardRef.current = null;
  }, []);
  const handlePasteRow = useCallback((afterId) => {
    if (!rowClipboard) return;
    dispatch({ type: "INSERT_ROW", afterId, where: "above", inherit: rowClipboard.fields });
  }, [rowClipboard, dispatch]);
  useEffect(() => {
    if (!currentViewMeta || !currentViewMeta.selection) return;
    const sel = currentViewMeta.selection;
    const handler = (ev) => {
      if (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA" || ev.target.isContentEditable) return;
      const mod = ev.ctrlKey || ev.metaKey;
      if (ev.key === "ArrowDown" && mod && ev.shiftKey) {
        ev.preventDefault();
        if (!sel.selection || sel.selection.size < 2) return;
        const anc = sel.anchor;
        if (!anc || !anc.rowId || !anc.fieldId) return;
        const anchorRowId = anc.rowId;
        const anchorFieldId = anc.fieldId;
        const anchorRow = state.master.rows.find((r) => r.id === anchorRowId);
        if (!anchorRow) return;
        const srcVal = anchorRow.fields[anchorFieldId];
        const patches = /* @__PURE__ */ new Map();
        for (const k of sel.selection) {
          const [rid, fid] = k.split("::");
          if (rid === anchorRowId) continue;
          if (fid !== anchorFieldId) continue;
          patches.set(rid, { [fid]: srcVal });
        }
        if (patches.size > 0) dispatch({ type: "FILL_CELLS", patches });
        return;
      }
      if (ev.key === "c" && mod && !ev.shiftKey) {
        if (!sel.selection || sel.selection.size === 0) return;
        const anc = sel.anchor;
        if (!anc || !anc.rowId) return;
        const row = state.master.rows.find((r) => r.id === anc.rowId);
        if (!row) return;
        if (!anc.fieldId) {
          if (tab === "master") {
            setRowClipboard({ fields: { ...row.fields || {} } });
            clipboardRef.current = null;
            ev.preventDefault();
          }
          return;
        }
        const val = row.fields[anc.fieldId] || "";
        clipboardRef.current = { value: val, fieldId: anc.fieldId };
        setRowClipboard(null);
        try {
          navigator.clipboard.writeText(val);
        } catch (e) {
        }
        ev.preventDefault();
        return;
      }
      if (ev.key === "v" && mod && !ev.shiftKey) {
        if (!sel.selection || sel.selection.size === 0) return;
        ev.preventDefault();
        const anc = sel.anchor;
        if (!anc || !anc.rowId) return;
        if (rowClipboard && tab === "master" && !anc.fieldId) {
          dispatch({ type: "INSERT_ROW", afterId: anc.rowId, where: "above", inherit: rowClipboard.fields });
          return;
        }
        if (!clipboardRef.current) return;
        const { value } = clipboardRef.current;
        const patches = /* @__PURE__ */ new Map();
        for (const k of sel.selection) {
          const [rid, fid] = k.split("::");
          patches.set(rid, { ...patches.get(rid) || {}, [fid]: value });
        }
        if (patches.size > 0) dispatch({ type: "FILL_CELLS", patches });
        return;
      }
      if ((ev.key === "Delete" || ev.key === "Backspace") && tab === "master") {
        if (!sel.selection || sel.selection.size === 0) return;
        const patches = /* @__PURE__ */ new Map();
        for (const k of sel.selection) {
          const [rid, fid] = k.split("::");
          patches.set(rid, { ...patches.get(rid) || {}, [fid]: "" });
        }
        if (patches.size > 0) {
          ev.preventDefault();
          dispatch({ type: "FILL_CELLS", patches });
        }
        return;
      }
      if (sel.handleKeyNav && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(ev.key)) {
        sel.handleKeyNav(ev);
        return;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [currentViewMeta, state.master.rows, dispatch, tab, rowClipboard, setRowClipboard]);
  const fillFromCellInPool = (pool, srcRowId, fieldId) => {
    const gk = pool.groupOf(srcRowId);
    const groupRows = pool.rows.filter((r) => pool.groupOf(r.id) === gk);
    const src = groupRows.find((r) => r.id === srcRowId);
    if (!src) return;
    const srcVal = src.fields[fieldId];
    const patches = /* @__PURE__ */ new Map();
    for (const r of groupRows) {
      if (r.id === srcRowId) continue;
      patches.set(r.id, { [fieldId]: srcVal });
    }
    if (patches.size > 0) dispatch({ type: "FILL_CELLS", patches });
  };
  const makeDerivedMenu = (pool) => (rowId, fieldId) => {
    const gk = pool.groupOf(rowId);
    const groupRows = pool.rows.filter((r) => pool.groupOf(r.id) === gk);
    const row = state.master.rows.find((r) => r.id === rowId);
    const isVirtual = !!(row && row.isVirtual);
    const inherit = row ? {
      scene: row.fields?.scene || "",
      ji: row.fields?.ji || ""
    } : {};
    return [
      {
        label: `\u628A\u6B64\u683C\u7684\u503C\u586B\u6EE1\u672C\u7EC4 (${groupRows.length > 0 ? groupRows.length - 1 : 0} \u884C)`,
        onClick: () => fillFromCellInPool(pool, rowId, fieldId)
      },
      { separator: true },
      {
        label: "\u5728\u672C\u884C\u4E0A\u65B9\u52A0\u573A",
        onClick: () => dispatch({ type: "INSERT_ROW", afterId: rowId, where: "above", inherit })
      },
      {
        label: "\u5728\u672C\u884C\u4E0B\u65B9\u52A0\u573A",
        onClick: () => dispatch({ type: "INSERT_ROW", afterId: rowId, where: "below", inherit })
      },
      { separator: true },
      isVirtual ? {
        label: "\u771F\u6B63\u5220\u9664\u6B64\u884C",
        danger: true,
        onClick: () => {
          if (confirm("\u6B64\u884C\u4E3A\u624B\u5DE5\u65B0\u589E,\u5C06\u4ECE\u987A\u573A\u8868\u5F7B\u5E95\u5220\u9664\u3002\u7EE7\u7EED?")) {
            dispatch({ type: "DELETE_ROW", rowId });
          }
        }
      } : {
        label: row?.discarded ? "\u53D6\u6D88\u5220\u573A" : "\u6807\u8BB0\u4E3A\u5220\u573A",
        onClick: () => dispatch({ type: "TOGGLE_DISCARDED", rowId, discarded: !row?.discarded })
      }
    ];
  };
  const byScCellMenu = useCellMenu(makeDerivedMenu(byScenePool));
  const byRoCellMenu = useCellMenu(makeDerivedMenu(byRolePool));
  useEffect(() => {
    if (tab !== "master") masterSel.clear();
    if (tab !== "byScene") byScSel.clear();
    if (tab !== "byRole") byRoSel.clear();
    if (tab !== "bigPlan") bpSel.clear();
    if (tab !== "production") ppSel.clear();
  }, [tab]);
  useEffect(() => {
    if (!currentViewMeta) return;
    const onKey = (e) => {
      const active = document.activeElement;
      const isEditing = active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable);
      const meta = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (meta && key === "a" && !e.shiftKey) {
        if (isEditing) return;
        e.preventDefault();
        currentViewMeta.selection.selectAll();
      } else if (meta && key === "s" && !e.shiftKey) {
        e.preventDefault();
        forceSave();
      } else if (e.key === "Escape") {
        if (currentViewMeta.selection.count > 0) {
          currentViewMeta.selection.clear();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [currentViewMeta]);
  const applyColor = (kind, value) => {
    if (!currentViewMeta) return;
    const targets = currentViewMeta.selection.targets;
    if (targets.length === 0) return;
    const patch = kind === "bg" ? { bg: value } : { fg: value };
    dispatch({ type: "STYLE_APPLY", view: currentViewMeta.viewKey, targets, patch });
  };
  const clearColor = () => {
    if (!currentViewMeta) return;
    const targets = currentViewMeta.selection.targets;
    if (targets.length === 0) return;
    dispatch({ type: "STYLE_CLEAR", view: currentViewMeta.viewKey, targets });
  };
  const tabCounts = useMemo(() => {
    if (!profile) return {};
    const active = state.master.rows.filter((r) => !r.discarded);
    const sceneGroups = new Set(active.map((r) => r.fields.scene || "(\u672A\u586B\u5199\u573A\u666F)"));
    const roleColumns = profile.columns.filter((c) => c.type === "role");
    const rolesWithScenes = roleColumns.filter(
      (col) => active.some((r) => !!r.fields[col.id])
    ).length;
    const rolesWithSchedule = roleColumns.filter((col) => {
      const entry = _rsFind(state.roleSchedule.roles, col.label);
      return entry && (entry.segments || []).length > 0;
    }).length;
    return {
      master: state.master.rows.length,
      byScene: sceneGroups.size,
      byRole: rolesWithScenes,
      roleSched: rolesWithSchedule,
      bigPlan: state.schedule.groups.length,
      screenplay: active.length,
      production: state.schedule.groups.length
    };
  }, [state.master, state.schedule, state.roleSchedule, profile]);
  const onExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await apiPost("/api/master", state.master);
      await apiPost("/api/schedule", state.schedule);
      const result = await apiPost("/api/export", {});
      await triggerDownload(result.filename);
      setToast({
        message: `\u5DF2\u5BFC\u51FA \u2192 ${result.filename}`,
        action: {
          label: "\u6253\u5F00\u6240\u5728\u6587\u4EF6\u5939",
          onClick: () => apiPost("/api/open-folder", {}).catch(() => {
          })
        }
      });
    } catch (err) {
      setToast({ message: `\u5BFC\u51FA\u5931\u8D25\uFF1A${String(err)}`, action: null });
    } finally {
      setExporting(false);
    }
  };
  const statusCounts = useMemo(() => {
    const counts = {};
    STATUS_OPTIONS.forEach((o) => {
      counts[o.value] = 0;
    });
    const rows = state.master && state.master.rows || [];
    const ss = state.schedule && state.schedule.sceneState || {};
    rows.forEach((r) => {
      if (r.discarded) {
        counts["\u5220\u573A"]++;
        return;
      }
      const s = (ss[r.id] || {}).status || "\u672A\u62CD";
      if (counts[s] !== void 0) counts[s]++;
    });
    return counts;
  }, [state.master, state.schedule]);
  if (startMode === "projects" || firstRun || showProjectPicker) {
    return /* @__PURE__ */ React.createElement(
      ProjectPickerPage,
      {
        isFirstRun: firstRun,
        onEntered: bootstrapWorkspace,
        onClose: firstRun || startMode === "projects" ? null : () => setShowProjectPicker(false),
        onImportCurrent: () => {
          setShowProjectPicker(false);
          setShowImport(true);
        }
      }
    );
  }
  if (bootstrapError) {
    return /* @__PURE__ */ React.createElement("div", { style: { padding: 40, color: "var(--ink)", fontFamily: "var(--font-body)" } }, /* @__PURE__ */ React.createElement("h2", { style: { color: "#b91c1c" } }, "\u542F\u52A8\u5931\u8D25"), /* @__PURE__ */ React.createElement("pre", { style: {
      background: "var(--bg-shade)",
      padding: 16,
      borderRadius: 6,
      fontFamily: "var(--font-mono)",
      fontSize: 12,
      color: "var(--ink-2)"
    } }, bootstrapError), /* @__PURE__ */ React.createElement("p", { style: { color: "var(--ink-3)" } }, "\u8BF7\u786E\u8BA4 workspace/ \u76EE\u5F55\u4E0B\u6709 master.json / schedule.json / profile.json\u3002 \u5982\u7F3A\u5931\uFF0C\u8BF7\u91CD\u8DD1\u5BFC\u5165\u811A\u672C\u3002"));
  }
  if (!profile || !splashTimerDone) {
    const countdown = Math.max(0, splashSeconds);
    const posClass = "";
    return /* @__PURE__ */ React.createElement("div", { className: `boot-loader ${posClass}` }, /* @__PURE__ */ React.createElement("img", { className: `boot-bg-img ${splash.cls}`, src: splash.src, alt: "" }), /* @__PURE__ */ React.createElement("div", { className: "boot-vignette" }), /* @__PURE__ */ React.createElement("div", { className: "boot-stage" }, /* @__PURE__ */ React.createElement("div", { className: "boot-mark" }, /* @__PURE__ */ React.createElement("span", { className: "boot-char" }, "\u5F71"), /* @__PURE__ */ React.createElement("span", { className: "boot-dot" }, "\xB7"), /* @__PURE__ */ React.createElement("span", { className: "boot-char" }, "\u7EDF"), /* @__PURE__ */ React.createElement("span", { className: "boot-shimmer" })), /* @__PURE__ */ React.createElement("div", { className: "boot-stage-right" }, /* @__PURE__ */ React.createElement("div", { className: "boot-tag-bottom" }, "\u5F71\u89C6\u7EDF\u7B79\u5DE5\u4F5C\u53F0"), /* @__PURE__ */ React.createElement("div", { className: "boot-stage-row" }, /* @__PURE__ */ React.createElement("div", { className: "boot-progress" }, /* @__PURE__ */ React.createElement("span", null)), /* @__PURE__ */ React.createElement("div", { className: "boot-text" }, !profile ? "\u52A0\u8F7D\u4E2D\u2026" : `\u5373\u5C06\u8FDB\u5165 ${countdown}`)))));
  }
  if (!visitedTabsRef.current.has(tab)) visitedTabsRef.current.add(tab);
  const renderTabContent = (tabId) => {
    switch (tabId) {
      case "master":
        return /* @__PURE__ */ React.createElement("div", { className: "view-root" }, /* @__PURE__ */ React.createElement("div", { className: "status-highlight-bar" }, /* @__PURE__ */ React.createElement("span", { className: "status-highlight-label" }, "\u5171 ", /* @__PURE__ */ React.createElement("b", null, (state.master.rows || []).length), " \u573A"), /* @__PURE__ */ React.createElement(
          "button",
          {
            className: `status-hl-btn${highlightStatus.length === 0 ? " active" : ""}`,
            onClick: () => setHighlightStatus([])
          },
          "\u5168\u90E8"
        ), STATUS_OPTIONS.map((opt) => {
          const isOn = highlightStatus.includes(opt.value);
          return /* @__PURE__ */ React.createElement(
            "button",
            {
              key: opt.value,
              className: `status-hl-btn hl-bg-${opt.className}${isOn ? " active" : ""}`,
              onClick: () => setHighlightStatus(
                isOn ? highlightStatus.filter((v) => v !== opt.value) : [...highlightStatus, opt.value]
              )
            },
            opt.label,
            " ",
            /* @__PURE__ */ React.createElement("span", { className: "hl-count" }, statusCounts[opt.value] || 0)
          );
        }), highlightStatus.length > 1 && /* @__PURE__ */ React.createElement("button", { className: "status-hl-btn", onClick: () => setHighlightStatus([]), title: "\u6E05\u9664\u6240\u6709\u9AD8\u4EAE" }, "\u6E05\u9664")), /* @__PURE__ */ React.createElement(
          MasterTable,
          {
            master: state.master,
            profile,
            setProfile,
            dispatch,
            onShowConfirm: setConfirmModal,
            selection: masterSel,
            schedule: state.schedule,
            highlightStatus,
            rowClipboard,
            onCopyRow: handleCopyRow,
            onPasteRow: handlePasteRow
          }
        ));
      case "byScene":
        return /* @__PURE__ */ React.createElement(Fragment, null, byScCellMenu.node, /* @__PURE__ */ React.createElement(
          GroupedReadonlyTable,
          {
            master: { ...state.master, locationStatus: state.locationStatus },
            profile,
            mode: "byScene",
            defaultExpanded: false,
            viewKey: "byScene",
            viewStyles: state.viewStyles,
            dispatch,
            selection: byScSel,
            onContextFill: byScCellMenu.onContextFill,
            addGroupRef: bySceneAddGroupRef
          }
        ));
      case "byRole":
        return /* @__PURE__ */ React.createElement(Fragment, null, byRoCellMenu.node, /* @__PURE__ */ React.createElement(
          GroupedReadonlyTable,
          {
            master: state.master,
            profile,
            mode: "byRole",
            defaultExpanded: false,
            viewKey: "byRole",
            viewStyles: state.viewStyles,
            dispatch,
            selection: byRoSel,
            onContextFill: byRoCellMenu.onContextFill
          }
        ));
      case "roles":
        return /* @__PURE__ */ React.createElement(
          RolesView,
          {
            profile,
            master: state.master,
            schedule: state.schedule,
            roleSchedule: state.roleSchedule,
            dispatch,
            parserStatus,
            zoom: tableZoom,
            onZoom: setTableZoom
          }
        );
      case "bigPlan":
        return /* @__PURE__ */ React.createElement(
          BigPlanView,
          {
            master: state.master,
            schedule: state.schedule,
            roleSchedule: state.roleSchedule,
            profile,
            dispatch,
            onShowConfirm: setConfirmModal,
            viewStyles: state.viewStyles,
            bpSelection: bpSel,
            onToast: setToast,
            bpCollapseSignal,
            showExportModal: showBpExportModal,
            onCloseExportModal: () => setShowBpExportModal(false)
          }
        );
      case "screenplay":
        return /* @__PURE__ */ React.createElement(
          ScreenplayView,
          {
            master: state.master,
            schedule: state.schedule,
            profile,
            dispatch,
            onShowConfirm: setConfirmModal,
            selection: masterSel
          }
        );
      case "synopsis":
        return /* @__PURE__ */ React.createElement(
          SynopsisView,
          {
            master: state.master,
            profile,
            roleSchedule: state.roleSchedule,
            schedule: state.schedule,
            projectName: profile?.projectName || "\u9879\u76EE"
          }
        );
      case "production":
        return /* @__PURE__ */ React.createElement(
          ProductionProgressView,
          {
            master: state.master,
            schedule: state.schedule,
            profile,
            productionReports: state.productionReports,
            viewStyles: state.viewStyles,
            ppSelection: ppSel,
            dispatch,
            onShowConfirm: setConfirmModal
          }
        );
      case "timeTunnel":
        return /* @__PURE__ */ React.createElement(
          TimeTunnelView,
          {
            master: state.master,
            profile,
            roleSchedule: state.roleSchedule,
            productionReports: state.productionReports,
            currentSchedule: state.schedule
          }
        );
      case "callSheet":
        return /* @__PURE__ */ React.createElement(
          CallSheetView,
          {
            master: state.master,
            schedule: state.schedule,
            profile,
            roleSchedule: state.roleSchedule,
            productionReports: state.productionReports,
            dispatch,
            setProfile,
            onToast: setToast
          }
        );
      case "help":
        return /* @__PURE__ */ React.createElement(HelpView, null);
      case "dashboard":
        return /* @__PURE__ */ React.createElement(
          DashboardView,
          {
            roleSchedule: state.roleSchedule,
            master: state.master,
            schedule: state.schedule,
            profile,
            locationStatus: state.locationStatus,
            productionReports: state.productionReports,
            viewStyles: state.viewStyles,
            dispatch,
            setTab,
            zoom: tableZoom,
            onZoom: setTableZoom
          }
        );
      default:
        return null;
    }
  };
  return /* @__PURE__ */ React.createElement(
    "div",
    {
      className: `app ${currentViewMeta && currentViewMeta.selection.isDragging ? "is-selecting" : ""}`,
      style: appBgUrl ? { "--app-bg": `url("${appBgUrl}")` } : void 0
    },
    /* @__PURE__ */ React.createElement("div", { className: "toolbar" }, /* @__PURE__ */ React.createElement("div", { className: "brand" }, /* @__PURE__ */ React.createElement("span", { className: "brand-mark" }, "\u5F71 \xB7 \u7EDF"), /* @__PURE__ */ React.createElement("span", { className: "brand-sub" }, profile.projectName)), /* @__PURE__ */ React.createElement("div", { className: "tabs" }, TABS.map((t) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: t.id,
        className: `tab ${tab === t.id ? "active" : ""}`,
        onClick: () => setTab(t.id)
      },
      t.label,
      /* @__PURE__ */ React.createElement("span", { className: "tab-meta" }, tabCounts[t.id] ?? "")
    ))), /* @__PURE__ */ React.createElement("div", { className: "toolbar-actions" }, /* @__PURE__ */ React.createElement("div", { className: "toolbar-dropdown" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        ref: toolsBtnRef,
        className: `toolbar-dropdown-btn${openDropdown === "tools" ? " open" : ""}`,
        onClick: () => {
          if (openDropdown === "tools") {
            setOpenDropdown(null);
            return;
          }
          const r = toolsBtnRef.current.getBoundingClientRect();
          setDropdownPos({ top: r.bottom + 6, right: window.innerWidth - r.right });
          setOpenDropdown("tools");
        }
      },
      "\u5DE5\u5177 ",
      /* @__PURE__ */ React.createElement("span", { className: "toolbar-dropdown-chevron" }, "\u25BE")
    )), /* @__PURE__ */ React.createElement("div", { className: "toolbar-dropdown" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        ref: archiveBtnRef,
        className: `toolbar-dropdown-btn${openDropdown === "archive" ? " open" : ""}`,
        onClick: () => {
          if (openDropdown === "archive") {
            setOpenDropdown(null);
            return;
          }
          const r = archiveBtnRef.current.getBoundingClientRect();
          setDropdownPos({ top: r.bottom + 6, right: window.innerWidth - r.right });
          setOpenDropdown("archive");
        }
      },
      "\u6863\u6848 ",
      /* @__PURE__ */ React.createElement("span", { className: "toolbar-dropdown-chevron" }, "\u25BE")
    )), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "icon-btn primary",
        onClick: onExport,
        disabled: exporting,
        title: "\u5BFC\u51FA\u5F53\u524D\u72B6\u6001\u4E3A\u65B0 xlsx"
      },
      exporting ? "\u5BFC\u51FA\u4E2D\u2026" : "\u5BFC\u51FA\u5957\u8868"
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: `icon-btn${tab === "help" ? " active" : ""}`,
        onClick: () => setTab("help"),
        title: "\u5E2E\u52A9"
      },
      "\u2753 \u5E2E\u52A9"
    ))),
    openDropdown === "tools" && /* @__PURE__ */ React.createElement("div", { className: "toolbar-dropdown-panel open", style: { position: "fixed", top: dropdownPos.top, right: dropdownPos.right } }, /* @__PURE__ */ React.createElement("button", { className: "toolbar-sub-btn", onClick: () => {
      setShowMap(true);
      setOpenDropdown(null);
    } }, /* @__PURE__ */ React.createElement("span", { className: "sub-icon" }, "\u{1F5FA}\uFE0F"), /* @__PURE__ */ React.createElement("span", { className: "sub-label" }, "\u5730\u56FE")), /* @__PURE__ */ React.createElement("button", { className: "toolbar-sub-btn", onClick: () => {
      setShowStoryline(true);
      setOpenDropdown(null);
    } }, /* @__PURE__ */ React.createElement("span", { className: "sub-icon" }, "\u{1F4D6}"), /* @__PURE__ */ React.createElement("span", { className: "sub-label" }, "\u6545\u4E8B\u7EBF")), /* @__PURE__ */ React.createElement("button", { className: "toolbar-sub-btn", onClick: () => {
      setShowAlmanac(true);
      setOpenDropdown(null);
    } }, /* @__PURE__ */ React.createElement("span", { className: "sub-icon" }, "\u{1F4C5}"), /* @__PURE__ */ React.createElement("span", { className: "sub-label" }, "\u9EC4\u5386"))),
    openDropdown === "archive" && /* @__PURE__ */ React.createElement("div", { className: "toolbar-dropdown-panel open", style: { position: "fixed", top: dropdownPos.top, right: dropdownPos.right } }, /* @__PURE__ */ React.createElement("button", { className: "toolbar-sub-btn", onClick: () => {
      setTab("timeTunnel");
      setOpenDropdown(null);
    } }, /* @__PURE__ */ React.createElement("span", { className: "sub-icon" }, "\u{1F39E}"), /* @__PURE__ */ React.createElement("span", { className: "sub-label" }, "\u65F6\u7A7A\u96A7\u9053")), /* @__PURE__ */ React.createElement("div", { className: "toolbar-dropdown-divider" }), /* @__PURE__ */ React.createElement("button", { className: "toolbar-sub-btn", onClick: () => {
      setShowVersions(true);
      setOpenDropdown(null);
    } }, /* @__PURE__ */ React.createElement("span", { className: "sub-icon" }, "\u{1F5C2}"), /* @__PURE__ */ React.createElement("span", { className: "sub-label" }, "\u7248\u672C")), /* @__PURE__ */ React.createElement("button", { className: "toolbar-sub-btn", onClick: () => {
      setShowProjectPicker(true);
      setOpenDropdown(null);
    } }, /* @__PURE__ */ React.createElement("span", { className: "sub-icon" }, "\u{1F4C2}"), /* @__PURE__ */ React.createElement("span", { className: "sub-label" }, "\u9879\u76EE"))),
    /* @__PURE__ */ React.createElement(
      PaletteBar,
      {
        viewLabel: currentViewMeta?.label,
        count: currentViewMeta?.selection.count ?? 0,
        onApplyBg: currentViewMeta ? (value) => applyColor("bg", value) : null,
        onApplyFg: currentViewMeta ? (value) => applyColor("fg", value) : null,
        onClearStyle: currentViewMeta ? clearColor : null,
        onClearSelection: currentViewMeta ? () => currentViewMeta.selection.clear() : null,
        onSelectAll: currentViewMeta ? () => currentViewMeta.selection.selectAll() : null,
        zoom: tab === "dashboard" || tab === "roles" ? null : tableZoom,
        onZoom: tab === "dashboard" || tab === "roles" ? null : setTableZoom,
        extraActions: tab === "byScene" ? /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: () => bySceneAddGroupRef.current?.() }, "+ \u65B0\u589E\u5206\u7EC4") : tab === "bigPlan" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
          "button",
          {
            className: `icon-btn${state.viewStyles?.hideStatusSuffix ? " active" : ""}`,
            onClick: () => dispatch({ type: "PATCH_VIEW_STYLES", patch: { hideStatusSuffix: !state.viewStyles?.hideStatusSuffix } }),
            title: state.viewStyles?.hideStatusSuffix ? "\u663E\u793A\u573A\u53F7\u72B6\u6001\u6807\u6CE8\uFF08\u7529/\u8865/\u91CD/\u589E\uFF09" : "\u9690\u85CF\u573A\u53F7\u72B6\u6001\u6807\u6CE8\uFF08\u7529/\u8865/\u91CD/\u589E\uFF09"
          },
          state.viewStyles?.hideStatusSuffix ? "\u663E\u793A\u72B6\u6001\u6807\u6CE8" : "\u9690\u85CF\u72B6\u6001\u6807\u6CE8"
        ), /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: () => setShowBpExportModal(true), title: "\u5BFC\u51FA\u5927\u8BA1\u5212\u4E3A Excel" }, "\u2193 \u5BFC\u51FA\u5927\u8BA1\u5212")) : tab === "production" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
          "button",
          {
            className: `icon-btn${state.viewStyles?.hideStatusSuffix ? " active" : ""}`,
            onClick: () => dispatch({ type: "PATCH_VIEW_STYLES", patch: { hideStatusSuffix: !state.viewStyles?.hideStatusSuffix } }),
            title: state.viewStyles?.hideStatusSuffix ? "\u663E\u793A\u9500\u573A\u573A\u53F7\u8865/\u91CD\u6807\u6CE8" : "\u9690\u85CF\u9500\u573A\u573A\u53F7\u8865/\u91CD\u6807\u6CE8"
          },
          state.viewStyles?.hideStatusSuffix ? "\u663E\u793A\u8865/\u91CD\u6807\u6CE8" : "\u9690\u85CF\u8865/\u91CD\u6807\u6CE8"
        )) : null
      }
    ),
    /* @__PURE__ */ React.createElement("div", { className: "main", style: tableZoom !== 100 ? { zoom: tableZoom / 100 } : void 0 }, Array.from(visitedTabsRef.current).map((t) => /* @__PURE__ */ React.createElement("div", { key: t, className: "tab-panel", style: { display: t === tab ? void 0 : "none" } }, /* @__PURE__ */ React.createElement(TabErrorBoundary, { tabId: t }, renderTabContent(t))))),
    confirmModal && /* @__PURE__ */ React.createElement(
      ConfirmModal,
      {
        ...confirmModal,
        onClose: () => setConfirmModal(null)
      }
    ),
    toast && /* @__PURE__ */ React.createElement(
      Toast,
      {
        ...toast,
        onClose: () => setToast(null)
      }
    ),
    showImport && /* @__PURE__ */ React.createElement(
      ImportSourceModal,
      {
        onClose: () => setShowImport(false),
        onDone: (summary) => {
          setShowImport(false);
          setToast({
            message: `\u5DF2\u5BFC\u5165\u300A${summary.projectName}\u300B \xB7 ${summary.rowCount} \u573A \xB7 ${summary.roleColumnCount} \u89D2\u8272\u3002\u9875\u9762\u5C06\u5237\u65B0\u4EE5\u52A0\u8F7D\u65B0\u6570\u636E\u3002`,
            action: { label: "\u7ACB\u5373\u5237\u65B0", onClick: () => window.location.reload() }
          });
          setTimeout(() => window.location.reload(), 1500);
        }
      }
    ),
    showVersions && /* @__PURE__ */ React.createElement(
      VersionsDrawer,
      {
        onClose: () => setShowVersions(false),
        onSwitched: () => {
          setShowVersions(false);
          setToast({
            message: "\u5DF2\u5207\u6362\u7248\u672C\uFF0C\u9875\u9762\u5C06\u5237\u65B0\u4EE5\u52A0\u8F7D\u5BF9\u5E94\u7684\u6570\u636E\u3002",
            action: { label: "\u7ACB\u5373\u5237\u65B0", onClick: () => window.location.reload() }
          });
          setTimeout(() => window.location.reload(), 1200);
        }
      }
    ),
    showMap && /* @__PURE__ */ React.createElement(
      MapModal,
      {
        master: state.master,
        profile,
        amapJsKey: amapJs.key,
        amapJsSecret: amapJs.secret,
        carRatio: profile?.carRatio || 1.4,
        onClose: () => setShowMap(false),
        onToast: setToast
      }
    ),
    showStoryline && /* @__PURE__ */ React.createElement(StorylineModal, { onClose: () => setShowStoryline(false) }),
    showAlmanac && /* @__PURE__ */ React.createElement(
      AlmanacModal,
      {
        schedule: state.schedule,
        master: state.master,
        profile,
        roleSchedule: state.roleSchedule,
        onClose: () => setShowAlmanac(false)
      }
    ),
    /* @__PURE__ */ React.createElement(SceneSearchWidget, { rows: state.master.rows || [] })
  );
}
function RouteCandidatePanel({ mode, lodgings, sceneLocationMap, dayLocations, selected, onSelect, onDeselect, onClose }) {
  const panelRef = useRef(null);
  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const searchTimer = useRef(null);
  useEffect(() => {
    const handler = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) onClose();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);
  const doSearch = (q) => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!q.trim()) {
      setSearchResults([]);
      return;
    }
    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await fetch(`/api/place_search?q=${encodeURIComponent(q)}&city=\u53A6\u95E8\u5E02`);
        const data = await r.json();
        if (data.ok) setSearchResults((data.results || []).slice(0, 8));
      } catch {
      }
      setSearching(false);
    }, 350);
  };
  const isSelected = (item) => {
    if (mode === "origin") return selected.some((s) => s.id === item.id);
    return selected && selected.id === item.id;
  };
  const handleClick = (item) => {
    if (isSelected(item)) {
      onDeselect(item);
    } else {
      onSelect(item);
    }
    if (mode === "dest") onClose();
  };
  const locationEntries = useMemo(() => {
    const entries = [];
    for (const [loc, scenes] of sceneLocationMap.entries()) {
      for (const scene of scenes) {
        entries.push({
          id: `loc::${scene}::${loc}`,
          type: "location",
          name: scene,
          sceneNames: [scene],
          address: loc,
          subtitle: loc
        });
      }
    }
    return entries;
  }, [sceneLocationMap]);
  return /* @__PURE__ */ React.createElement("div", { className: "candidate-panel", ref: panelRef }, /* @__PURE__ */ React.createElement("div", { className: "candidate-panel-search" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "\u641C\u7D22\u5730\u5740\uFF08\u9AD8\u5FB7POI\u8054\u60F3\uFF09...",
      value: searchText,
      onChange: (e) => {
        setSearchText(e.target.value);
        doSearch(e.target.value);
      },
      autoFocus: true
    }
  )), searchText.trim() && /* @__PURE__ */ React.createElement("div", { className: "candidate-section" }, /* @__PURE__ */ React.createElement("div", { className: "candidate-section-title" }, "\u641C\u7D22\u7ED3\u679C"), searching && /* @__PURE__ */ React.createElement("div", { className: "candidate-item" }, /* @__PURE__ */ React.createElement("span", { style: { color: "var(--ink-3)" } }, "\u641C\u7D22\u4E2D...")), !searching && searchResults.length === 0 && /* @__PURE__ */ React.createElement("div", { className: "candidate-item" }, /* @__PURE__ */ React.createElement("span", { style: { color: "var(--ink-3)" } }, "\u65E0\u7ED3\u679C")), searchResults.map((r) => {
    const item = { id: `manual::${r.location || r.name}`, type: "manual", name: r.name, address: r.address || r.name, location: r.location };
    return /* @__PURE__ */ React.createElement("div", { key: item.id, className: `candidate-item${isSelected(item) ? " selected" : ""}`, onClick: () => handleClick(item) }, mode === "origin" ? /* @__PURE__ */ React.createElement("span", { className: "check" }, isSelected(item) ? "\u2713" : "") : /* @__PURE__ */ React.createElement("span", { className: "radio" }), /* @__PURE__ */ React.createElement("div", { className: "candidate-item-info" }, /* @__PURE__ */ React.createElement("div", { className: "candidate-item-name" }, r.name), /* @__PURE__ */ React.createElement("div", { className: "candidate-item-sub" }, r.address || "")));
  })), !searchText.trim() && /* @__PURE__ */ React.createElement(React.Fragment, null, lodgings.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "candidate-section" }, /* @__PURE__ */ React.createElement("div", { className: "candidate-section-title" }, "\u9A7B\u5730"), lodgings.map((ldg, i) => {
    const item = { id: `lodging::${i}`, type: "lodging", name: ldg.alias || ldg.name || `\u9A7B\u5730${i + 1}`, address: ldg.address || "" };
    return /* @__PURE__ */ React.createElement("div", { key: item.id, className: `candidate-item${isSelected(item) ? " selected" : ""}`, onClick: () => handleClick(item) }, mode === "origin" ? /* @__PURE__ */ React.createElement("span", { className: "check" }, isSelected(item) ? "\u2713" : "") : /* @__PURE__ */ React.createElement("span", { className: "radio" }), /* @__PURE__ */ React.createElement("div", { className: "candidate-item-info" }, /* @__PURE__ */ React.createElement("div", { className: "candidate-item-name" }, item.name), /* @__PURE__ */ React.createElement("div", { className: "candidate-item-sub" }, item.address)));
  })), dayLocations && dayLocations.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "candidate-section" }, /* @__PURE__ */ React.createElement("div", { className: "candidate-section-title" }, "\u{1F4CD} \u5F53\u5929\u62CD\u6444\u5730"), dayLocations.map((loc, i) => {
    const addr = loc.actualAddress || loc.mainName || "";
    const names = loc.sceneNames || (loc.sceneName ? [loc.sceneName] : []);
    const label = names.length > 0 ? `${names.join(" / ")}\uFF08${addr}\uFF09` : addr;
    const item = { id: `dayloc::${i}`, type: "location", name: label, address: addr, sceneNames: names };
    return /* @__PURE__ */ React.createElement("div", { key: item.id, className: `candidate-item candidate-item-day${isSelected(item) ? " selected" : ""}`, onClick: () => handleClick(item) }, mode === "origin" ? /* @__PURE__ */ React.createElement("span", { className: "check" }, isSelected(item) ? "\u2713" : "") : /* @__PURE__ */ React.createElement("span", { className: "radio" }), /* @__PURE__ */ React.createElement("div", { className: "candidate-item-info" }, /* @__PURE__ */ React.createElement("div", { className: "candidate-item-name" }, label), /* @__PURE__ */ React.createElement("div", { className: "candidate-item-sub" }, addr)));
  })), /* @__PURE__ */ React.createElement("div", { className: "candidate-section" }, /* @__PURE__ */ React.createElement("div", { className: "candidate-section-title" }, "\u5168\u90E8\u62CD\u6444\u5730"), locationEntries.map((item) => /* @__PURE__ */ React.createElement("div", { key: item.id, className: `candidate-item${isSelected(item) ? " selected" : ""}`, onClick: () => handleClick(item) }, mode === "origin" ? /* @__PURE__ */ React.createElement("span", { className: "check" }, isSelected(item) ? "\u2713" : "") : /* @__PURE__ */ React.createElement("span", { className: "radio" }), /* @__PURE__ */ React.createElement("div", { className: "candidate-item-info" }, /* @__PURE__ */ React.createElement("div", { className: "candidate-item-name" }, item.name), /* @__PURE__ */ React.createElement("div", { className: "candidate-item-sub" }, item.subtitle || item.address || "")))))));
}
function RouteCalculatorModal({ locationIndex, lodgings, sceneLocationMap, dayLocations, carRatio, initialOrigins, initialDest, onSave, onClose }) {
  const [origins, setOrigins] = useState(initialOrigins || []);
  const [destination, setDestination] = useState(initialDest || null);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showPanel, setShowPanel] = useState(null);
  const [generatedText, setGeneratedText] = useState("");
  const [copied, setCopied] = useState(false);
  const zhOrd = (n) => "\u4E00\u4E8C\u4E09\u56DB\u4E94\u516D\u4E03\u516B\u4E5D\u5341".charAt(n) || String(n + 1);
  const generateText = (pairs) => {
    if (!destination || !pairs || pairs.length === 0) {
      setGeneratedText("");
      return;
    }
    const distParts = pairs.filter((p) => !p.error).map((p) => `${p.originName}\uFF08${p.originAlias || ""}\uFF09\u8DDD\u79BB\u62CD\u6444\u73B0\u573A${p.distance_km}km\uFF0C\u8F66\u7A0B${p.duration_minutes}\u5206\u949F`);
    const text = `\u7B2C${zhOrd(locationIndex)}\u62CD\u6444\u73B0\u573A\uFF1A${destination.name}\uFF08${distParts.join("\uFF1B")}\uFF09`;
    setGeneratedText(text);
  };
  const calculateDistances = async () => {
    if (!destination || origins.length === 0) return;
    setLoading(true);
    const pairs = [];
    for (const origin of origins) {
      const originAddr = origin.address || origin.name;
      const destAddr = destination.address || destination.name;
      try {
        const r = await fetch("/api/directions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ originVenue: originAddr, destVenue: destAddr, carRatio: carRatio || 1.4 })
        });
        const text = await r.text();
        let data;
        try {
          data = JSON.parse(text);
        } catch {
          pairs.push({ originName: origin.name, originAlias: origin.name, originType: origin.type, error: `\u670D\u52A1\u5668\u8FD4\u56DE\u975EJSON (HTTP ${r.status})` });
          continue;
        }
        if (r.ok && data.ok) {
          pairs.push({ originName: origin.name, originAlias: origin.name, originType: origin.type, distance_km: data.distance_km, duration_minutes: data.adjusted_minutes, raw_minutes: data.duration_minutes, car_ratio: data.car_ratio });
        } else {
          pairs.push({ originName: origin.name, originAlias: origin.name, originType: origin.type, error: data.reason || "\u8BA1\u7B97\u5931\u8D25" });
        }
      } catch (err) {
        pairs.push({ originName: origin.name, originAlias: origin.name, originType: origin.type, error: String(err) });
      }
    }
    setResults(pairs);
    generateText(pairs);
    setLoading(false);
  };
  const handleConfirm = () => {
    if (!destination) return;
    const loc = {
      mainName: destination.name,
      actualAddress: destination.address || destination.name,
      sceneName: destination.sceneNames && destination.sceneNames[0] || "",
      sceneIds: [],
      lodgingDistances: (results || []).filter((p) => p.originType === "lodging" && !p.error).map((p) => ({ distance_km: p.distance_km, duration_minutes: p.duration_minutes })),
      transitionFromPrev: (() => {
        const t = (results || []).find((p) => p.originType === "location" && !p.error);
        return t ? { fromName: t.originName, distance_km: t.distance_km, duration_minutes: t.duration_minutes } : null;
      })(),
      _allDistances: results || []
    };
    onSave(loc);
  };
  const handleCopy = () => {
    if (!generatedText) return;
    navigator.clipboard.writeText(generatedText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2e3);
    });
  };
  const handleSwap = () => {
    if (!destination && origins.length === 0) return;
    const newOrigins = destination ? [destination] : [];
    const newDest = origins.length > 0 ? origins[0] : null;
    setOrigins(newOrigins);
    setDestination(newDest);
    setResults(null);
    setGeneratedText("");
  };
  const handleClear = () => {
    setOrigins([]);
    setDestination(null);
    setResults(null);
    setGeneratedText("");
  };
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement("div", { className: "modal route-calc-modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 } }, /* @__PURE__ */ React.createElement("h3", { style: { margin: 0, fontSize: 15 } }, "\u8DEF\u7EBF\u8BA1\u7B97 \u2014 \u7B2C", zhOrd(locationIndex), "\u62CD\u6444\u73B0\u573A"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose, style: { fontSize: 16, padding: "2px 6px" } }, "\u2715")), /* @__PURE__ */ React.createElement("div", { className: "route-calc-section" }, /* @__PURE__ */ React.createElement("div", { className: "route-calc-label" }, /* @__PURE__ */ React.createElement("span", { className: "badge origin" }, "\u8D77"), " \u8D77\u70B9\uFF08\u53EF\u591A\u9009\uFF09"), /* @__PURE__ */ React.createElement("div", { className: "route-calc-input-area", onClick: () => setShowPanel(showPanel === "origin" ? null : "origin") }, origins.length === 0 && /* @__PURE__ */ React.createElement("span", { className: "placeholder" }, "\u70B9\u51FB\u9009\u62E9\u8D77\u70B9..."), origins.map((o) => /* @__PURE__ */ React.createElement("span", { key: o.id, className: `route-calc-tag ${o.type}` }, o.name, /* @__PURE__ */ React.createElement("span", { className: "tag-remove", onClick: (e) => {
    e.stopPropagation();
    setOrigins(origins.filter((x) => x.id !== o.id));
    setResults(null);
  } }, "\xD7"))), /* @__PURE__ */ React.createElement("span", { className: "route-calc-add-btn" }, "+")), showPanel === "origin" && /* @__PURE__ */ React.createElement(
    RouteCandidatePanel,
    {
      mode: "origin",
      lodgings,
      sceneLocationMap,
      dayLocations,
      selected: origins,
      onSelect: (item) => {
        setOrigins([...origins, item]);
        setResults(null);
      },
      onDeselect: (item) => {
        setOrigins(origins.filter((x) => x.id !== item.id));
        setResults(null);
      },
      onClose: () => setShowPanel(null)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "route-calc-section" }, /* @__PURE__ */ React.createElement("div", { className: "route-calc-label" }, /* @__PURE__ */ React.createElement("span", { className: "badge dest" }, "\u7EC8"), " \u7EC8\u70B9\uFF08\u5355\u9009\uFF09"), /* @__PURE__ */ React.createElement("div", { className: "route-calc-input-area", onClick: () => setShowPanel(showPanel === "dest" ? null : "dest") }, !destination && /* @__PURE__ */ React.createElement("span", { className: "placeholder" }, "\u70B9\u51FB\u9009\u62E9\u7EC8\u70B9..."), destination && /* @__PURE__ */ React.createElement("span", { className: `route-calc-tag ${destination.type}` }, destination.name, /* @__PURE__ */ React.createElement("span", { className: "tag-remove", onClick: (e) => {
    e.stopPropagation();
    setDestination(null);
    setResults(null);
  } }, "\xD7"))), showPanel === "dest" && /* @__PURE__ */ React.createElement(
    RouteCandidatePanel,
    {
      mode: "dest",
      lodgings,
      sceneLocationMap,
      dayLocations,
      selected: destination,
      onSelect: (item) => {
        setDestination(item);
        setResults(null);
        setGeneratedText("");
      },
      onDeselect: () => {
        setDestination(null);
        setResults(null);
      },
      onClose: () => setShowPanel(null)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "route-calc-actions-row" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: calculateDistances, disabled: loading || !destination || origins.length === 0 }, loading ? "\u8BA1\u7B97\u4E2D..." : "\u8BA1\u7B97\u8DDD\u79BB"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: handleClear }, "\u6E05\u7A7A\u9009\u62E9"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: handleSwap }, "\u2194 \u4E92\u6362")), results && results.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "route-results" }, results.map((p, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: `route-result-item${p.error ? " error" : ""}` }, /* @__PURE__ */ React.createElement("span", null, p.originName, " \u2192 ", destination?.name || ""), /* @__PURE__ */ React.createElement("span", { className: "spacer" }), p.error ? /* @__PURE__ */ React.createElement("span", null, p.error) : /* @__PURE__ */ React.createElement("span", { className: "dist-val" }, p.distance_km, "km / \u8F66\u7A0B", p.duration_minutes, "\u5206\u949F", p.raw_minutes != null && p.car_ratio != null && p.raw_minutes !== p.duration_minutes && /* @__PURE__ */ React.createElement("span", { className: "dist-formula" }, "\uFF08", p.raw_minutes, "min \xD7 ", p.car_ratio, " = ", p.duration_minutes, "min\uFF09"))))), generatedText && /* @__PURE__ */ React.createElement("div", { className: "generated-text-box" }, generatedText), /* @__PURE__ */ React.createElement("div", { className: "route-calc-footer" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: handleConfirm, disabled: !destination || !results }, "\u2713 \u786E\u8BA4\u6DFB\u52A0"))));
}
function _distErrHint(err) {
  if (!err) return "";
  if (err.includes("\u672A\u914D\u7F6E amap_api_key")) return "\uFF08\u672A\u914D\u7F6E\u9AD8\u5FB7 API Key\uFF09";
  if (err.includes("\u8D77\u70B9\u5B9A\u4F4D\u5931\u8D25") || err.includes("\u7EC8\u70B9\u5B9A\u4F4D\u5931\u8D25")) {
    const m = err.match(/定位失败[:：]\s*(.+)/);
    const inner = m ? m[1] : "";
    if (inner.includes("\u672A\u627E\u5230") || inner.includes("no result") || inner.includes("0 result"))
      return "\uFF08\u5730\u5740\u65E0\u6CD5\u5B9A\u4F4D\uFF0C\u5EFA\u8BAE\u586B\u5199\u66F4\u7CBE\u786E\u7684\u5730\u5740\uFF09";
    return `\uFF08${inner || "\u5730\u5740\u65E0\u6CD5\u8BC6\u522B"}\uFF09`;
  }
  if (err.includes("\u8D77\u70B9\u6216\u7EC8\u70B9\u4E3A\u7A7A")) return "\uFF08\u5730\u5740\u4E3A\u7A7A\uFF09";
  return `\uFF08${err.slice(0, 30)}\uFF09`;
}
function StorylineModal({ onClose }) {
  const [tab, setTab] = useState("image");
  const [imgSrc, setImgSrc] = useState(null);
  const [imgName, setImgName] = useState("");
  const [mdText, setMdText] = useState("");
  const [mdName, setMdName] = useState("");
  const [scale, setScale] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeAnchor, setActiveAnchor] = useState(null);
  const [uploading, setUploading] = useState(false);
  const imgFileRef = useRef(null);
  const mdFileRef = useRef(null);
  const containerRef = useRef(null);
  const scriptBodyRef = useRef(null);
  useEffect(() => {
    fetch("/api/storyline/files").then((r) => r.json()).then((d) => {
      if (d.image) {
        setImgSrc(d.image + "?t=" + Date.now());
        setImgName(d.imageName || "");
      }
      if (d.script) {
        setMdText(d.script);
        setMdName(d.scriptName || "script.md");
      }
    }).catch(() => {
    });
  }, []);
  const uploadImage = async (file) => {
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await fetch("/api/storyline/upload_image", { method: "POST", body: fd });
      const d = await r.json();
      if (d.ok) {
        setImgSrc(d.url + "?t=" + Date.now());
        setImgName(d.name);
        setScale(1);
      }
    } catch {
    }
    setUploading(false);
  };
  const uploadScript = async (file) => {
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await fetch("/api/storyline/upload_script", { method: "POST", body: fd });
      const d = await r.json();
      if (d.ok) {
        setMdName(file.name);
        const text = await file.text();
        setMdText(text);
      }
    } catch {
    }
    setUploading(false);
  };
  const onWheel = (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setScale((s) => Math.min(8, Math.max(0.2, s - e.deltaY * 2e-3)));
  };
  const zoomIn = () => setScale((s) => Math.min(8, +(s * 1.25).toFixed(2)));
  const zoomOut = () => setScale((s) => Math.max(0.2, +(s / 1.25).toFixed(2)));
  const zoomReset = () => setScale(1);
  const mdSections = useMemo(() => {
    if (!mdText) return [];
    const lines = mdText.split("\n");
    const sections = [];
    let curSection = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.startsWith("# ")) {
        curSection = { type: "h1", title: line.slice(2).trim(), anchor: `h-${i}`, lines: [] };
        sections.push(curSection);
      } else if (line.startsWith("## ")) {
        curSection = { type: "h2", title: line.slice(3).trim(), anchor: `h-${i}`, lines: [], parent: sections.filter((s) => s.type === "h1").slice(-1)[0] };
        sections.push(curSection);
      } else {
        if (curSection) curSection.lines.push({ i, text: line });
        else sections.push({ type: "text", lines: [{ i, text: line }], anchor: `h-${i}` });
      }
    }
    return sections;
  }, [mdText]);
  const sidebarItems = useMemo(
    () => mdSections.filter((s) => s.type === "h1" || s.type === "h2"),
    [mdSections]
  );
  const searchLower = searchQuery.toLowerCase().trim();
  const matchedAnchors = useMemo(() => {
    if (!searchLower) return /* @__PURE__ */ new Set();
    const set = /* @__PURE__ */ new Set();
    mdSections.forEach((s) => {
      const haystack = (s.title || "") + " " + (s.lines || []).map((l) => l.text).join(" ");
      if (haystack.toLowerCase().includes(searchLower)) set.add(s.anchor);
    });
    return set;
  }, [searchLower, mdSections]);
  const scrollToAnchor = (anchor) => {
    setActiveAnchor(anchor);
    const el = scriptBodyRef.current?.querySelector(`[data-anchor="${anchor}"]`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const renderSection = (s) => {
    const isMatch = searchLower && matchedAnchors.has(s.anchor);
    const highlight = (text) => {
      if (!searchLower) return text;
      const idx = text.toLowerCase().indexOf(searchLower);
      if (idx < 0) return text;
      return /* @__PURE__ */ React.createElement(React.Fragment, null, text.slice(0, idx), /* @__PURE__ */ React.createElement("mark", { className: "sl-highlight" }, text.slice(idx, idx + searchLower.length)), text.slice(idx + searchLower.length));
    };
    if (s.type === "h1") return /* @__PURE__ */ React.createElement("div", { key: s.anchor, "data-anchor": s.anchor, className: `sl-h1-block ${isMatch ? "sl-match" : ""}` }, /* @__PURE__ */ React.createElement("h1", { className: "sl-h1" }, highlight(s.title)));
    if (s.type === "h2") return /* @__PURE__ */ React.createElement("div", { key: s.anchor, "data-anchor": s.anchor, className: `sl-h2-block ${isMatch ? "sl-match" : ""}` }, /* @__PURE__ */ React.createElement("h2", { className: "sl-h2" }, highlight(s.title)), s.lines.map((l) => renderLine(l.i, l.text, highlight)));
    return /* @__PURE__ */ React.createElement("div", { key: s.anchor, "data-anchor": s.anchor }, s.lines.map((l) => renderLine(l.i, l.text, highlight)));
  };
  const renderLine = (i, line, highlight) => {
    if (line.startsWith("### ")) return /* @__PURE__ */ React.createElement("h3", { key: i, className: "sl-h3" }, highlight(line.slice(4)));
    if (line.startsWith("> **") && line.includes("**\uFF1A")) {
      const inner = line.slice(2);
      return /* @__PURE__ */ React.createElement("div", { key: i, className: "sl-scene-head" }, highlight(inner.replace(/\*\*/g, "")));
    }
    if (line.startsWith("> ")) {
      const inner = line.slice(2);
      const speakerMatch = inner.match(/^\*\*(.+?)\*\*[（(：:]/);
      if (speakerMatch) {
        return /* @__PURE__ */ React.createElement("div", { key: i, className: "sl-dialogue" }, /* @__PURE__ */ React.createElement("span", { className: "sl-speaker" }, speakerMatch[1]), /* @__PURE__ */ React.createElement("span", { className: "sl-speech" }, highlight(inner.replace(/\*\*(.+?)\*\*/g, "$1"))));
      }
      return /* @__PURE__ */ React.createElement("blockquote", { key: i, className: "sl-blockquote" }, highlight(inner.replace(/\*\*(.+?)\*\*/g, "$1")));
    }
    if (line.startsWith("---")) return /* @__PURE__ */ React.createElement("hr", { key: i, className: "sl-hr" });
    if (line.trim() === "") return /* @__PURE__ */ React.createElement("div", { key: i, className: "sl-spacer" });
    if (line.startsWith("<a ")) return null;
    return /* @__PURE__ */ React.createElement("p", { key: i, className: "sl-p" }, highlight(line));
  };
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement("div", { className: "modal storyline-modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "storyline-head" }, /* @__PURE__ */ React.createElement("div", { className: "storyline-tabs" }, /* @__PURE__ */ React.createElement("button", { className: `storyline-tab ${tab === "image" ? "active" : ""}`, onClick: () => setTab("image") }, "\u{1F5BC} \u6545\u4E8B\u7EBF\u56FE"), /* @__PURE__ */ React.createElement("button", { className: `storyline-tab ${tab === "script" ? "active" : ""}`, onClick: () => setTab("script") }, "\u{1F4C4} \u5267\u672C")), /* @__PURE__ */ React.createElement("div", { className: "storyline-head-actions" }, tab === "image" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: zoomOut }, "\uFF0D"), /* @__PURE__ */ React.createElement("span", { className: "storyline-zoom-label" }, Math.round(scale * 100), "%"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: zoomIn }, "\uFF0B"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: zoomReset }, "1:1"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", disabled: uploading, onClick: () => imgFileRef.current?.click() }, uploading ? "\u4E0A\u4F20\u4E2D\u2026" : "\u{1F4C1} \u4E0A\u4F20\u56FE\u7247"), /* @__PURE__ */ React.createElement(
    "input",
    {
      ref: imgFileRef,
      type: "file",
      accept: "image/*",
      style: { display: "none" },
      onChange: (e) => {
        const f = e.target.files?.[0];
        if (f) uploadImage(f);
        e.target.value = "";
      }
    }
  )), tab === "script" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
    "input",
    {
      className: "sl-search-input",
      placeholder: "\u641C\u7D22\u2026",
      value: searchQuery,
      onChange: (e) => setSearchQuery(e.target.value)
    }
  ), searchQuery && /* @__PURE__ */ React.createElement("span", { className: "sl-search-count" }, matchedAnchors.size, " \u5904"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", disabled: uploading, onClick: () => mdFileRef.current?.click() }, uploading ? "\u4E0A\u4F20\u4E2D\u2026" : "\u{1F4C1} \u4E0A\u4F20\u5267\u672C (.md)"), /* @__PURE__ */ React.createElement(
    "input",
    {
      ref: mdFileRef,
      type: "file",
      accept: ".md,text/markdown,text/plain",
      style: { display: "none" },
      onChange: (e) => {
        const f = e.target.files?.[0];
        if (f) uploadScript(f);
        e.target.value = "";
      }
    }
  )), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose }, "\u2715"))), /* @__PURE__ */ React.createElement("div", { className: "storyline-body" }, tab === "image" && /* @__PURE__ */ React.createElement("div", { className: "storyline-img-wrap", ref: containerRef, onWheel }, imgSrc ? /* @__PURE__ */ React.createElement("div", { className: "storyline-img-scaler", style: { transform: `scale(${scale})`, transformOrigin: "top left" } }, /* @__PURE__ */ React.createElement("img", { src: imgSrc, alt: imgName, className: "storyline-img", draggable: false })) : /* @__PURE__ */ React.createElement("div", { className: "storyline-empty", onClick: () => imgFileRef.current?.click() }, /* @__PURE__ */ React.createElement("div", { className: "storyline-empty-icon" }, "\u{1F5BC}"), /* @__PURE__ */ React.createElement("div", null, "\u70B9\u51FB\u4E0A\u4F20\u6545\u4E8B\u7EBF\u56FE\uFF08PNG / JPG\uFF09"), /* @__PURE__ */ React.createElement("div", { className: "storyline-empty-hint" }, "\u652F\u6301 Ctrl/\u2318 + \u6EDA\u8F6E\u7F29\u653E\uFF0C\u6216\u4F7F\u7528\u4E0A\u65B9 \uFF0B / \uFF0D \u6309\u94AE"))), tab === "script" && /* @__PURE__ */ React.createElement("div", { className: "storyline-script-layout" }, /* @__PURE__ */ React.createElement("div", { className: "sl-sidebar" }, mdName && /* @__PURE__ */ React.createElement("div", { className: "sl-sidebar-filename" }, mdName), sidebarItems.length === 0 && /* @__PURE__ */ React.createElement("div", { className: "sl-sidebar-empty" }, "\u4E0A\u4F20\u5267\u672C\u540E\u663E\u793A\u76EE\u5F55"), sidebarItems.map((s) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: s.anchor,
      className: `sl-sidebar-item sl-sidebar-${s.type} ${activeAnchor === s.anchor ? "active" : ""} ${searchLower && matchedAnchors.has(s.anchor) ? "sl-sidebar-match" : ""}`,
      onClick: () => scrollToAnchor(s.anchor),
      title: s.title
    },
    s.title
  ))), /* @__PURE__ */ React.createElement("div", { className: "sl-script-body", ref: scriptBodyRef }, mdText ? /* @__PURE__ */ React.createElement("div", { className: "sl-script-content" }, mdSections.map(renderSection)) : /* @__PURE__ */ React.createElement("div", { className: "storyline-empty", onClick: () => mdFileRef.current?.click() }, /* @__PURE__ */ React.createElement("div", { className: "storyline-empty-icon" }, "\u{1F4C4}"), /* @__PURE__ */ React.createElement("div", null, "\u70B9\u51FB\u4E0A\u4F20\u5267\u672C\u6587\u4EF6\uFF08.md\uFF09")))))));
}
function MapModal({ master, profile, amapJsKey, amapJsSecret, carRatio, onClose, onToast }) {
  const mapDivRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const driverRef = useRef(null);
  const polylineRef = useRef(null);
  const startMarkerRef = useRef(null);
  const endMarkerRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [origin, setOrigin] = useState(null);
  const [dest, setDest] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const [routeBusy, setRouteBusy] = useState(false);
  const [markerCount, setMarkerCount] = useState(0);
  const [resolvedByCoord, setResolvedByCoord] = useState([]);
  const [unresolvedPairs, setUnresolvedPairs] = useState([]);
  const [hoverKey, setHoverKey] = useState(null);
  const [scenePick, setScenePick] = useState(null);
  const originPickRef = useRef(null);
  const destPickRef = useRef(null);
  const scenePickPopRef = useRef(null);
  const markerByKeyRef = useRef(/* @__PURE__ */ new Map());
  const venuePairs = useMemo(() => {
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    for (const r of master.rows || []) {
      if (r.discarded) continue;
      const f = r.fields || {};
      const main = (f.scene || "").trim();
      const actual = (f.location || "").trim();
      if (!actual) continue;
      const key = `${main}${actual}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind: "scene", mainName: main || actual, actualAddress: actual });
    }
    return out;
  }, [master.rows]);
  const lodgingPairs = useMemo(() => {
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    for (const l of profile?.lodgings || []) {
      const alias = (l.alias || l.name || "").trim();
      const address = (l.address || "").trim();
      if (!address && !alias) continue;
      const key = `${alias}${address}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind: "lodging", mainName: alias || address, actualAddress: address || alias });
    }
    return out;
  }, [profile?.lodgings]);
  const allPairs = useMemo(() => [...venuePairs, ...lodgingPairs], [venuePairs, lodgingPairs]);
  const sceneCandidates = useMemo(() => {
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    for (const r of resolvedByCoord) {
      if (r.kind !== "scene") continue;
      const address = r.address || r.poiName || "";
      for (const label of r.aliases || []) {
        const clean = (label || "").trim();
        if (!clean) continue;
        const key = `${clean}${address}${r.key}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          key,
          groupKey: r.key,
          label: clean,
          address,
          aliases: r.aliases || [],
          lng: r.lng,
          lat: r.lat
        });
      }
    }
    return out;
  }, [resolvedByCoord]);
  const computeScenePickBox = (target) => {
    const el = target === "origin" ? originPickRef.current : destPickRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, 360), Math.max(360, window.innerWidth - 24), 480);
    const left = Math.min(Math.max(12, r.left), Math.max(12, window.innerWidth - width - 12));
    const belowTop = r.bottom + 4;
    const aboveTop = r.top - 4 - 360;
    const top = belowTop + 360 > window.innerHeight ? Math.max(12, aboveTop) : belowTop;
    return { target, left, top, width };
  };
  const openScenePick = (target) => {
    const box = computeScenePickBox(target);
    if (!box) return;
    setScenePick(box);
  };
  const closeScenePick = () => setScenePick(null);
  const centerOnMarker = (key, zoom = 15) => {
    const map = mapRef.current;
    const marker = markerByKeyRef.current.get(key);
    if (!map || !marker) return;
    try {
      const pos = marker.getPosition();
      map.setZoomAndCenter(zoom, [pos.getLng(), pos.getLat()]);
    } catch {
    }
  };
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const resolveKeys = async () => {
      if (amapJsKey) return { key: amapJsKey, secret: amapJsSecret || "" };
      try {
        const r = await fetch("/api/amap_js_keys");
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        if (data?.key) return { key: data.key, secret: data.secret || "" };
        throw new Error("\u670D\u52A1\u7AEF\u672A\u914D\u7F6E amap_js_key \u2014 \u8BF7\u5728 workspace/api_config.json \u91CC\u52A0\u5165 amap_js_key / amap_js_secret \u540E\u91CD\u542F");
      } catch (err) {
        throw new Error(`\u65E0\u6CD5\u83B7\u53D6\u9AD8\u5FB7 JS Key: ${err.message || err}`);
      }
    };
    resolveKeys().then(({ key, secret }) => loadAmapJs(key, secret)).then(async (AMap) => {
      if (cancelled || !mapDivRef.current) return;
      const map = new AMap.Map(mapDivRef.current, {
        zoom: 11,
        viewMode: "2D",
        center: [116.397, 39.907]
      });
      mapRef.current = map;
      const queries = [...new Set(allPairs.map((v) => v.actualAddress).filter(Boolean))];
      let resolved = {};
      if (queries.length > 0) {
        try {
          const r = await fetch("/api/geocode/bulk", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ queries })
          });
          const data = await r.json();
          if (r.ok && data.ok) resolved = data.results || {};
        } catch {
        }
      }
      const byCoord = /* @__PURE__ */ new Map();
      const unresolved = [];
      for (const v of allPairs) {
        const hit = resolved[v.actualAddress];
        if (!hit || !hit.ok || !hit.location) {
          unresolved.push(v);
          continue;
        }
        const [lng, lat] = hit.location.split(",").map(Number);
        if (!isFinite(lng) || !isFinite(lat)) {
          unresolved.push(v);
          continue;
        }
        const key = `${v.kind}|${lng.toFixed(4)},${lat.toFixed(4)}`;
        if (!byCoord.has(key)) {
          byCoord.set(key, { key, kind: v.kind, lng, lat, hit, aliases: [], addresses: /* @__PURE__ */ new Set() });
        }
        const b = byCoord.get(key);
        if (v.mainName && !b.aliases.includes(v.mainName)) b.aliases.push(v.mainName);
        if (v.actualAddress) b.addresses.add(v.actualAddress);
      }
      const newMarkers = [];
      const markerIndex = /* @__PURE__ */ new Map();
      const coordRows = [];
      for (const [, b] of byCoord) {
        const primaryLabel = b.aliases[0] || b.hit?.name || "";
        const moreCount = Math.max(0, b.aliases.length - 1);
        const isLodging = b.kind === "lodging";
        const pillBg = isLodging ? "#6366f1" : "#f97316";
        const labelHtml = `<div class="map-marker-pill ${isLodging ? "lodging" : "scene"}" data-key="${escapeHtml(b.key)}"><span class="map-marker-kind">${isLodging ? "\u9A7B" : "\u666F"}</span><span class="map-marker-main">${escapeHtml(primaryLabel)}</span>` + (moreCount ? `<span class="map-marker-more">+${moreCount}</span>` : "") + `</div>`;
        const m = new AMap.Marker({
          position: [b.lng, b.lat],
          content: labelHtml,
          anchor: "bottom-center",
          offset: new AMap.Pixel(0, 0),
          title: b.aliases.join(" / ") + (b.hit?.address ? ` \u2014 ${b.hit.address}` : ""),
          extData: { key: b.key }
        });
        m.setMap(map);
        m.on("mouseover", () => setHoverKey(b.key));
        m.on("mouseout", () => setHoverKey(null));
        m.on("click", () => {
          map.clearInfoWindow();
          const addrText = b.hit?.address || [...b.addresses].join(" / ") || "";
          const aliasRow = b.aliases.length > 1 ? `<div style="margin-top:4px;color:#555;font-size:11.5px;line-height:1.5">${escapeHtml(b.aliases.slice(1).join(" / "))}</div>` : "";
          const kindBadge = isLodging ? `<span style="display:inline-block;padding:1px 6px;background:#eef2ff;color:#4338ca;font-size:10.5px;border-radius:3px;margin-right:6px">\u9A7B\u5730</span>` : `<span style="display:inline-block;padding:1px 6px;background:#fff7ed;color:#c2410c;font-size:10.5px;border-radius:3px;margin-right:6px">\u62CD\u6444\u5730</span>`;
          const html = `<div style="min-width:220px;max-width:300px"><div style="display:flex;align-items:center">${kindBadge}<b style="font-size:13px">${escapeHtml(primaryLabel)}</b></div>` + aliasRow + `<div style="margin-top:6px;color:#111;font-size:12px;line-height:1.45"><b>\u5B9E\u62CD\u5730\uFF1A</b>${escapeHtml(addrText)}</div><div style="margin-top:8px;display:flex;gap:6px"><button class="__map-pick" data-role="origin" data-lng="${b.lng}" data-lat="${b.lat}" data-label="${escapeHtml(primaryLabel)}" style="font:12px sans-serif;padding:3px 10px;background:#f97316;color:white;border:none;border-radius:4px;cursor:pointer">\u8BBE\u4E3A\u8D77\u70B9</button><button class="__map-pick" data-role="dest" data-lng="${b.lng}" data-lat="${b.lat}" data-label="${escapeHtml(primaryLabel)}" style="font:12px sans-serif;padding:3px 10px;background:#0ea5e9;color:white;border:none;border-radius:4px;cursor:pointer">\u8BBE\u4E3A\u7EC8\u70B9</button></div></div>`;
          const info = new AMap.InfoWindow({ content: html, offset: new AMap.Pixel(0, -36) });
          info.open(map, [b.lng, b.lat]);
        });
        newMarkers.push(m);
        markerIndex.set(b.key, m);
        coordRows.push({
          key: b.key,
          kind: b.kind,
          lng: b.lng,
          lat: b.lat,
          aliases: [...b.aliases],
          addresses: [...b.addresses],
          address: b.hit?.address || "",
          poiName: b.hit?.name || ""
        });
      }
      markersRef.current = newMarkers;
      markerByKeyRef.current = markerIndex;
      setMarkerCount(newMarkers.length);
      setResolvedByCoord(coordRows);
      setUnresolvedPairs(unresolved);
      if (newMarkers.length > 0) {
        try {
          map.setFitView(newMarkers, false, [60, 60, 60, 60]);
        } catch {
        }
      }
      driverRef.current = new AMap.Driving({ map: null, hideMarkers: true });
      setLoading(false);
    }).catch((err) => {
      if (cancelled) return;
      setLoadError(String(err.message || err));
      setLoading(false);
    });
    return () => {
      cancelled = true;
      try {
        mapRef.current?.destroy();
      } catch {
      }
    };
  }, []);
  useEffect(() => {
    const AMap = window.AMap, map = mapRef.current;
    if (!AMap || !map) return;
    if (startMarkerRef.current) {
      try {
        startMarkerRef.current.setMap(null);
      } catch {
      }
    }
    if (origin) {
      startMarkerRef.current = new AMap.Marker({
        position: [origin.lng, origin.lat],
        content: '<div style="background:#f97316;color:white;padding:3px 8px;border-radius:14px;font-size:11px;font-weight:bold;white-space:nowrap;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.3)">\u8D77</div>',
        offset: new AMap.Pixel(-12, -12)
      });
      startMarkerRef.current.setMap(map);
    }
  }, [origin]);
  useEffect(() => {
    const AMap = window.AMap, map = mapRef.current;
    if (!AMap || !map) return;
    if (endMarkerRef.current) {
      try {
        endMarkerRef.current.setMap(null);
      } catch {
      }
    }
    if (dest) {
      endMarkerRef.current = new AMap.Marker({
        position: [dest.lng, dest.lat],
        content: '<div style="background:#0ea5e9;color:white;padding:3px 8px;border-radius:14px;font-size:11px;font-weight:bold;white-space:nowrap;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.3)">\u7EC8</div>',
        offset: new AMap.Pixel(-12, -12)
      });
      endMarkerRef.current.setMap(map);
    }
  }, [dest]);
  useEffect(() => {
    if (!origin || !dest || !driverRef.current) {
      setRouteInfo(null);
      if (polylineRef.current) {
        try {
          polylineRef.current.setMap(null);
        } catch {
        }
        polylineRef.current = null;
      }
      return;
    }
    setRouteBusy(true);
    setRouteInfo(null);
    driverRef.current.search(
      [origin.lng, origin.lat],
      [dest.lng, dest.lat],
      (status, result) => {
        setRouteBusy(false);
        if (status !== "complete" || !result?.routes?.length) {
          onToast({ message: "\u8DEF\u5F84\u89C4\u5212\u5931\u8D25 \u2014 \u8BD5\u8BD5\u66F4\u8FD1\u7684\u4E24\u4E2A\u70B9", action: null });
          return;
        }
        const r0 = result.routes[0];
        const distKm = +(r0.distance / 1e3).toFixed(1);
        const durMin = Math.round(r0.time / 60);
        const adj = Math.round(durMin * (carRatio || 1.4));
        setRouteInfo({ distance_km: distKm, duration_minutes: durMin, adjusted_minutes: adj });
        const AMap = window.AMap, map = mapRef.current;
        if (polylineRef.current) {
          try {
            polylineRef.current.setMap(null);
          } catch {
          }
        }
        const path = [];
        for (const step of r0.steps || []) {
          for (const p of step.path || []) path.push([p.lng, p.lat]);
        }
        if (path.length > 0 && AMap && map) {
          polylineRef.current = new AMap.Polyline({
            path,
            strokeColor: "#0ea5e9",
            strokeWeight: 5,
            strokeOpacity: 0.85,
            showDir: true
          });
          polylineRef.current.setMap(map);
          map.setFitView([startMarkerRef.current, endMarkerRef.current, polylineRef.current], false, [80, 80, 80, 80]);
        }
      }
    );
  }, [origin, dest, carRatio]);
  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;
    markerByKeyRef.current.forEach((marker, key) => {
      try {
        const el = marker.getContent && marker.getContent();
        if (!el) return;
        const pill = el.classList && el.classList.contains("map-marker-pill") ? el : el.querySelector && el.querySelector(".map-marker-pill");
        if (!pill) return;
        pill.classList.toggle("is-hover", key === hoverKey);
      } catch {
      }
    });
  }, [hoverKey]);
  useEffect(() => {
    if (!scenePick) return;
    const update = () => {
      const box = computeScenePickBox(scenePick.target);
      if (!box) return;
      setScenePick((prev) => prev ? { ...prev, ...box } : prev);
    };
    const onDocMouseDown = (e) => {
      const inTarget = originPickRef.current && originPickRef.current.contains(e.target) || destPickRef.current && destPickRef.current.contains(e.target);
      const inPop = scenePickPopRef.current && scenePickPopRef.current.contains(e.target);
      if (!inTarget && !inPop) closeScenePick();
    };
    document.addEventListener("mousedown", onDocMouseDown);
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [scenePick?.target]);
  const flyToKey = (key) => {
    const m = mapRef.current;
    const marker = markerByKeyRef.current.get(key);
    if (!m || !marker) return;
    try {
      const pos = marker.getPosition();
      m.setZoomAndCenter(15, [pos.getLng(), pos.getLat()]);
      if (typeof marker.emit === "function") marker.emit("click");
    } catch {
    }
  };
  useEffect(() => {
    const el = mapDivRef.current;
    if (!el) return;
    const handler = (e) => {
      const btn = e.target.closest && e.target.closest(".__map-pick");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const role = btn.getAttribute("data-role");
      const lng = parseFloat(btn.getAttribute("data-lng"));
      const lat = parseFloat(btn.getAttribute("data-lat"));
      const label = btn.getAttribute("data-label") || "";
      if (!isFinite(lng) || !isFinite(lat)) return;
      const point = { lng, lat, label };
      if (role === "origin") setOrigin(point);
      else if (role === "dest") setDest(point);
      try {
        mapRef.current?.clearInfoWindow();
      } catch {
      }
    };
    el.addEventListener("click", handler, true);
    return () => el.removeEventListener("click", handler, true);
  }, []);
  const doSearch = () => {
    const q = searchQuery.trim();
    if (!q || !window.AMap || !mapRef.current) return;
    setSearchBusy(true);
    setSearchResults([]);
    window.AMap.plugin("AMap.PlaceSearch", () => {
      const ps = new window.AMap.PlaceSearch({ pageSize: 10, pageIndex: 1 });
      ps.search(q, (status, result) => {
        setSearchBusy(false);
        if (status === "complete" && result?.poiList?.pois?.length) {
          setSearchResults(result.poiList.pois.map((p) => ({
            name: p.name,
            address: p.address,
            location: { lng: p.location.lng, lat: p.location.lat },
            adname: p.adname,
            cityname: p.cityname
          })));
        } else {
          setSearchResults([]);
        }
      });
    });
  };
  const pickSearchResult = (poi, kind) => {
    const point = { lng: poi.location.lng, lat: poi.location.lat, label: poi.name };
    closeScenePick();
    if (kind === "origin") setOrigin(point);
    else setDest(point);
    mapRef.current?.setZoomAndCenter(14, [poi.location.lng, poi.location.lat]);
  };
  const pickSceneCandidate = (candidate) => {
    if (!scenePick) return;
    const point = { lng: candidate.lng, lat: candidate.lat, label: candidate.label };
    if (scenePick.target === "origin") setOrigin(point);
    else setDest(point);
    centerOnMarker(candidate.groupKey, 15);
    closeScenePick();
  };
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement("div", { className: "modal map-modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "map-modal-head" }, /* @__PURE__ */ React.createElement("h3", null, "\u{1F5FA}\uFE0F \u62CD\u6444\u5730\u70B9\u5730\u56FE"), /* @__PURE__ */ React.createElement("span", { className: "map-modal-hint" }, "\u70B9\u51FB marker \u9009\u8D77/\u7EC8\u70B9 \xB7 \u6216\u5728\u641C\u7D22\u6846\u8F93\u5165\u5730\u70B9 \xB7 \u4E5F\u53EF\u70B9\u8D77\u70B9/\u7EC8\u70B9\u6846\u9009\u4E3B\u573A\u666F"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose, style: { marginLeft: "auto" } }, "\u5173\u95ED")), /* @__PURE__ */ React.createElement("div", { className: "map-modal-body" }, /* @__PURE__ */ React.createElement("div", { className: "map-modal-mapwrap" }, loading && /* @__PURE__ */ React.createElement("div", { className: "map-modal-loading" }, "\u5730\u56FE\u52A0\u8F7D\u4E2D\u2026"), loadError && /* @__PURE__ */ React.createElement("div", { className: "map-modal-error" }, "\u26A0 \u5730\u56FE\u52A0\u8F7D\u5931\u8D25: ", loadError), /* @__PURE__ */ React.createElement("div", { ref: mapDivRef, className: "map-modal-map" })), /* @__PURE__ */ React.createElement("div", { className: "map-modal-side" }, /* @__PURE__ */ React.createElement("div", { className: "map-side-section" }, /* @__PURE__ */ React.createElement("div", { className: "map-side-title" }, "\u641C\u7D22\u5730\u70B9"), /* @__PURE__ */ React.createElement("div", { className: "map-search-row" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "\u5982\uFF1A\u4E07\u4E3D\u9152\u5E97 / \u4E09\u91CC\u5C6F",
      value: searchQuery,
      onChange: (e) => setSearchQuery(e.target.value),
      onKeyDown: (e) => {
        if (e.key === "Enter") doSearch();
      }
    }
  ), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: doSearch, disabled: searchBusy || !searchQuery.trim() }, searchBusy ? "\u641C\u7D22\u2026" : "\u641C\u7D22")), searchResults.map((p, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: "map-search-item" }, /* @__PURE__ */ React.createElement("div", { className: "map-search-item-head" }, /* @__PURE__ */ React.createElement("b", null, p.name), /* @__PURE__ */ React.createElement("span", { className: "map-search-region" }, [p.cityname, p.adname].filter(Boolean).join(" \xB7 "))), /* @__PURE__ */ React.createElement("div", { className: "map-search-addr" }, p.address), /* @__PURE__ */ React.createElement("div", { className: "map-search-actions" }, /* @__PURE__ */ React.createElement("button", { onClick: () => pickSearchResult(p, "origin") }, "\u8BBE\u4E3A\u8D77\u70B9"), /* @__PURE__ */ React.createElement("button", { onClick: () => pickSearchResult(p, "dest") }, "\u8BBE\u4E3A\u7EC8\u70B9"))))), /* @__PURE__ */ React.createElement("div", { className: "map-side-section" }, /* @__PURE__ */ React.createElement("div", { className: "map-side-title" }, "\u5F53\u524D\u9009\u62E9", /* @__PURE__ */ React.createElement("span", { className: "map-pick-hint" }, "\u70B9\u51FB\u6846\u9009\u62E9\u4E3B\u573A\u666F")), /* @__PURE__ */ React.createElement(
    "div",
    {
      ref: originPickRef,
      className: `map-pick-row clickable ${origin ? "filled" : ""} ${scenePick?.target === "origin" ? "is-active" : ""}`,
      onClick: () => {
        if (scenePick?.target === "origin") closeScenePick();
        else openScenePick("origin");
      }
    },
    /* @__PURE__ */ React.createElement("span", { className: "map-pick-tag map-pick-origin" }, "\u8D77"),
    /* @__PURE__ */ React.createElement("span", { className: "map-pick-label" }, origin ? origin.label : "(\u672A\u9009)"),
    origin && /* @__PURE__ */ React.createElement("button", { className: "map-pick-clear", onClick: (e) => {
      e.stopPropagation();
      closeScenePick();
      setOrigin(null);
    } }, "\xD7")
  ), /* @__PURE__ */ React.createElement(
    "div",
    {
      ref: destPickRef,
      className: `map-pick-row clickable ${dest ? "filled" : ""} ${scenePick?.target === "dest" ? "is-active" : ""}`,
      onClick: () => {
        if (scenePick?.target === "dest") closeScenePick();
        else openScenePick("dest");
      }
    },
    /* @__PURE__ */ React.createElement("span", { className: "map-pick-tag map-pick-dest" }, "\u7EC8"),
    /* @__PURE__ */ React.createElement("span", { className: "map-pick-label" }, dest ? dest.label : "(\u672A\u9009)"),
    dest && /* @__PURE__ */ React.createElement("button", { className: "map-pick-clear", onClick: (e) => {
      e.stopPropagation();
      closeScenePick();
      setDest(null);
    } }, "\xD7")
  ), /* @__PURE__ */ React.createElement("div", { className: "map-pick-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => {
    closeScenePick();
    setOrigin(null);
    setDest(null);
    setRouteInfo(null);
  } }, "\u6E05\u7A7A\u9009\u62E9"), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn",
      onClick: () => {
        closeScenePick();
        const t = origin;
        setOrigin(dest);
        setDest(t);
      },
      disabled: !origin && !dest
    },
    "\u2194 \u4E92\u6362"
  ))), /* @__PURE__ */ React.createElement("div", { className: "map-side-section" }, /* @__PURE__ */ React.createElement("div", { className: "map-side-title" }, "\u8DEF\u5F84"), routeBusy && /* @__PURE__ */ React.createElement("div", { className: "map-route-busy" }, "\u89C4\u5212\u4E2D\u2026"), !routeBusy && routeInfo && /* @__PURE__ */ React.createElement("div", { className: "map-route-info" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, routeInfo.distance_km), " km"), /* @__PURE__ */ React.createElement("div", null, "\u539F\u8F66\u7A0B: ", /* @__PURE__ */ React.createElement("b", null, routeInfo.duration_minutes), " \u5206\u949F"), /* @__PURE__ */ React.createElement("div", null, "\xD7", carRatio || 1.4, " \u7CFB\u6570 \u2192 ", /* @__PURE__ */ React.createElement("b", { className: "map-route-adj" }, routeInfo.adjusted_minutes), " \u5206\u949F")), !routeBusy && !routeInfo && /* @__PURE__ */ React.createElement("div", { className: "map-route-empty" }, "\u9009\u597D\u8D77\u7EC8\u70B9\u81EA\u52A8\u89C4\u5212")), /* @__PURE__ */ React.createElement("div", { className: "map-side-section" }, /* @__PURE__ */ React.createElement("div", { className: "map-side-title" }, "\u573A\u666F \u2192 \u5B9E\u62CD\u5730 \u6620\u5C04", /* @__PURE__ */ React.createElement("span", { className: "map-side-count" }, resolvedByCoord.filter((r) => r.kind === "scene").length)), /* @__PURE__ */ React.createElement("div", { className: "map-side-hint" }, "\u70B9\u51FB\u4E00\u884C \u2192 \u5730\u56FE\u98DE\u5230\u8BE5\u5730\u6807"), /* @__PURE__ */ React.createElement("div", { className: "map-mapping-list" }, resolvedByCoord.filter((r) => r.kind === "scene").map((r) => /* @__PURE__ */ React.createElement(
    "div",
    {
      key: r.key,
      className: `map-mapping-row${hoverKey === r.key ? " is-hover" : ""}`,
      onMouseEnter: () => setHoverKey(r.key),
      onMouseLeave: () => setHoverKey(null),
      onClick: () => flyToKey(r.key)
    },
    /* @__PURE__ */ React.createElement("div", { className: "map-mapping-main" }, r.aliases.map((a, i) => /* @__PURE__ */ React.createElement("span", { key: i, className: "map-mapping-alias" }, a))),
    /* @__PURE__ */ React.createElement("div", { className: "map-mapping-arrow" }, "\u2192"),
    /* @__PURE__ */ React.createElement("div", { className: "map-mapping-addr", title: r.address }, r.address || r.poiName || "(\u65E0\u5730\u5740)")
  )), resolvedByCoord.filter((r) => r.kind === "scene").length === 0 && /* @__PURE__ */ React.createElement("div", { className: "map-mapping-empty" }, "\uFF08\u6682\u65E0\u573A\u666F\u88AB\u6210\u529F\u89E3\u6790\uFF09"))), /* @__PURE__ */ React.createElement("div", { className: "map-side-section" }, /* @__PURE__ */ React.createElement("div", { className: "map-side-title" }, "\u9A7B\u5730 \u2192 \u5B9E\u9645\u5730\u5740", /* @__PURE__ */ React.createElement("span", { className: "map-side-count" }, resolvedByCoord.filter((r) => r.kind === "lodging").length)), /* @__PURE__ */ React.createElement("div", { className: "map-mapping-list" }, resolvedByCoord.filter((r) => r.kind === "lodging").map((r) => /* @__PURE__ */ React.createElement(
    "div",
    {
      key: r.key,
      className: `map-mapping-row is-lodging${hoverKey === r.key ? " is-hover" : ""}`,
      onMouseEnter: () => setHoverKey(r.key),
      onMouseLeave: () => setHoverKey(null),
      onClick: () => flyToKey(r.key)
    },
    /* @__PURE__ */ React.createElement("div", { className: "map-mapping-main" }, r.aliases.map((a, i) => /* @__PURE__ */ React.createElement("span", { key: i, className: "map-mapping-alias lodging" }, a))),
    /* @__PURE__ */ React.createElement("div", { className: "map-mapping-arrow" }, "\u2192"),
    /* @__PURE__ */ React.createElement("div", { className: "map-mapping-addr", title: r.address }, r.address || r.poiName || "(\u65E0\u5730\u5740)")
  )), resolvedByCoord.filter((r) => r.kind === "lodging").length === 0 && /* @__PURE__ */ React.createElement("div", { className: "map-mapping-empty" }, "\uFF08\u5728\u300C\u901A\u544A\u8BBE\u7F6E\u300D\u4E2D\u7EF4\u62A4\u9A7B\u5730\u522B\u540D + \u5730\u5740\uFF09"))), unresolvedPairs.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "map-side-section" }, /* @__PURE__ */ React.createElement("div", { className: "map-side-title" }, "\u672A\u80FD\u89E3\u6790 ", /* @__PURE__ */ React.createElement("span", { className: "map-side-count warn" }, unresolvedPairs.length)), /* @__PURE__ */ React.createElement("div", { className: "map-side-hint" }, "\u9AD8\u5FB7\u6CA1\u67E5\u5230\u5BF9\u5E94\u5750\u6807\uFF0C\u5EFA\u8BAE\u4FEE\u6B63\u5730\u5740"), /* @__PURE__ */ React.createElement("div", { className: "map-mapping-list" }, unresolvedPairs.map((p, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: "map-mapping-row is-unresolved" }, /* @__PURE__ */ React.createElement("div", { className: "map-mapping-main" }, /* @__PURE__ */ React.createElement("span", { className: `map-mapping-alias${p.kind === "lodging" ? " lodging" : ""}` }, p.mainName)), /* @__PURE__ */ React.createElement("div", { className: "map-mapping-arrow" }, "\u2192"), /* @__PURE__ */ React.createElement("div", { className: "map-mapping-addr" }, p.actualAddress))))), /* @__PURE__ */ React.createElement("div", { className: "map-side-section map-side-footnote" }, "\u5171 ", /* @__PURE__ */ React.createElement("b", null, markerCount), " \u4E2A\u5730\u6807\uFF08\u53BB\u91CD\u540E\uFF09\uFF0C", allPairs.length, " \u5BF9\u539F\u59CB\u6620\u5C04")))), scenePick && ReactDOM.createPortal(/* @__PURE__ */ React.createElement(
    "div",
    {
      className: "loc-pop",
      ref: scenePickPopRef,
      style: { left: scenePick.left, top: scenePick.top, width: scenePick.width }
    },
    /* @__PURE__ */ React.createElement("div", { className: "loc-pop-header" }, /* @__PURE__ */ React.createElement("span", { className: "loc-pop-title" }, "\u4E3B\u573A\u666F\u5019\u9009"), /* @__PURE__ */ React.createElement("span", { className: "loc-pop-hint" }, scenePick.target === "origin" ? "\u8D77\u70B9" : "\u7EC8\u70B9")),
    sceneCandidates.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "loc-pop-empty" }, "\uFF08\u6682\u65E0\u53EF\u9009\u4E3B\u573A\u666F\uFF09") : sceneCandidates.map((cand) => /* @__PURE__ */ React.createElement(
      "div",
      {
        key: cand.key,
        className: "loc-pop-item",
        onMouseDown: (e) => {
          e.preventDefault();
          pickSceneCandidate(cand);
        },
        title: cand.address
      },
      /* @__PURE__ */ React.createElement("div", { className: "loc-pop-row" }, /* @__PURE__ */ React.createElement("span", { className: "loc-pop-name" }, cand.label), /* @__PURE__ */ React.createElement("span", { className: "loc-pop-region" }, cand.aliases.length > 1 ? `${cand.aliases.length} \u4E2A\u540D\u79F0` : "\u4E3B\u573A\u666F")),
      cand.address && /* @__PURE__ */ React.createElement("div", { className: "loc-pop-addr" }, cand.address)
    ))
  ), document.body));
}
function escapeHtml(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
const GIRL_AVATARS = Array.from({ length: 8 }, (_, i) => `/static/girl${String(i).padStart(3, "0")}.svg`);
function randomAvatar() {
  return GIRL_AVATARS[Math.floor(Math.random() * GIRL_AVATARS.length)];
}
function ProjectPickerPage({ isFirstRun, onEntered, onClose, onImportCurrent }) {
  const [avatar] = useState(randomAvatar);
  const [bgUrl, setBgUrl] = useState(null);
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState(null);
  const [switching, setSwitching] = useState(null);
  const [showNewProject, setShowNewProject] = useState(false);
  const [showReplaceImport, setShowReplaceImport] = useState(false);
  const [switchResult, setSwitchResult] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiGet("/api/background_list_multi?dirs=D4,E5");
        const imgs = data.images || [];
        if (!cancelled && imgs.length > 0) {
          setBgUrl(imgs[Math.floor(Math.random() * imgs.length)]);
        }
      } catch {
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const load = async () => {
    try {
      const data = await apiGet("/api/projects");
      setProjects(data.projects || []);
    } catch (err) {
      setError(String(err));
    }
  };
  useEffect(() => {
    load();
  }, []);
  const onSwitch = async (proj) => {
    setSwitching(proj.folderName);
    setError(null);
    try {
      if (!proj.isActive) {
        const r = await fetch("/api/projects/set-active", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspacePath: proj.workspacePath })
        });
        const data = await r.json();
        if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
        try {
          sessionStorage.setItem("filmWorkspaceEnterAfterSwitch", "1");
        } catch (_) {
        }
        window.location.reload();
        return;
      }
      await onEntered();
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setSwitching(null);
    }
  };
  const onDeleteConfirmed = async () => {
    const proj = confirmDelete;
    setConfirmDelete(null);
    setDeleting(proj.folderName);
    setError(null);
    try {
      const r = await fetch("/api/projects/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspacePath: proj.workspacePath })
      });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
      await load();
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setDeleting(null);
    }
  };
  const fmtDate = (iso) => {
    if (!iso) return "\u2014";
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    return m ? `${m[2]}/${m[3]} ${m[4]}:${m[5]}` : iso;
  };
  if (showNewProject) {
    return /* @__PURE__ */ React.createElement(
      FirstRunPage,
      {
        isNewProject: true,
        onBack: () => setShowNewProject(false),
        onDone: (isNew) => {
          if (isNew) {
            try {
              sessionStorage.setItem("filmWorkspaceEnterAfterSwitch", "1");
            } catch (_) {
            }
            window.location.reload();
          } else {
            onEntered();
          }
        }
      }
    );
  }
  if (showReplaceImport) {
    return /* @__PURE__ */ React.createElement(
      ImportSourceModal,
      {
        onClose: () => setShowReplaceImport(false),
        onDone: () => {
          try {
            sessionStorage.setItem("filmWorkspaceEnterAfterSwitch", "1");
          } catch (_) {
          }
          window.location.reload();
        }
      }
    );
  }
  return /* @__PURE__ */ React.createElement(
    "div",
    {
      className: "first-run-page project-picker-page",
      style: bgUrl ? { "--pp-bg": `url("${bgUrl}")` } : void 0
    },
    /* @__PURE__ */ React.createElement("div", { className: "first-run-card project-picker-card" }, /* @__PURE__ */ React.createElement("div", { className: "first-run-logo" }, /* @__PURE__ */ React.createElement("img", { src: avatar, alt: "\u5F71\u7EDF", className: "first-run-avatar" })), /* @__PURE__ */ React.createElement("div", { className: "first-run-title" }, "\u9009\u62E9\u9879\u76EE"), switchResult ? /* @__PURE__ */ React.createElement("div", { className: "project-switch-result" }, /* @__PURE__ */ React.createElement("div", { className: "project-switch-msg" }, "\u2705 ", switchResult.message), /* @__PURE__ */ React.createElement("div", { className: "project-switch-hint" }, "\u9879\u76EE\u5DF2\u5C31\u7EEA\uFF0C\u53EF\u4EE5\u8FDB\u5165\u5DE5\u4F5C\u53F0\u3002"), !isFirstRun && /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", style: { marginTop: 16 }, onClick: onEntered }, "\u8FDB\u5165\u5DE5\u4F5C\u53F0")) : /* @__PURE__ */ React.createElement(React.Fragment, null, error && /* @__PURE__ */ React.createElement("div", { className: "rs-err", style: { marginBottom: 12 } }, error), confirmDelete && /* @__PURE__ */ React.createElement("div", { className: "project-delete-confirm" }, /* @__PURE__ */ React.createElement("div", { className: "project-delete-msg" }, "\u786E\u8BA4\u5220\u9664\u300C", confirmDelete.projectName || confirmDelete.folderName, "\u300D\uFF1F", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("span", { className: "project-delete-warn" }, "\u6B64\u64CD\u4F5C\u4E0D\u53EF\u6062\u590D\uFF0C\u9879\u76EE\u6587\u4EF6\u5939\u5C06\u88AB\u6C38\u4E45\u5220\u9664\u3002")), /* @__PURE__ */ React.createElement("div", { className: "project-delete-btns" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn danger", onClick: onDeleteConfirmed }, "\u786E\u8BA4\u5220\u9664"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => setConfirmDelete(null) }, "\u53D6\u6D88"))), /* @__PURE__ */ React.createElement("div", { className: "project-list" }, projects === null ? /* @__PURE__ */ React.createElement("div", { className: "versions-loading" }, "\u8F7D\u5165\u4E2D\u2026") : projects.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "versions-empty" }, "\u6682\u65E0\u9879\u76EE\uFF0C\u8BF7\u5148\u65B0\u5EFA\u4E00\u4E2A\u3002") : projects.map((proj) => /* @__PURE__ */ React.createElement("div", { key: proj.folderName, className: `project-card${proj.isActive ? " project-card-active" : ""}` }, /* @__PURE__ */ React.createElement("div", { className: "project-card-info" }, /* @__PURE__ */ React.createElement("div", { className: "project-card-name" }, proj.projectName || proj.folderName, proj.isActive && /* @__PURE__ */ React.createElement("span", { className: "project-tag-active" }, "\u5F53\u524D")), /* @__PURE__ */ React.createElement("div", { className: "project-card-meta" }, /* @__PURE__ */ React.createElement("span", null, proj.sceneCount, " \u573A"), /* @__PURE__ */ React.createElement("span", null, "\u6700\u540E\u4FEE\u6539 ", fmtDate(proj.lastModified)))), /* @__PURE__ */ React.createElement("div", { className: "project-card-actions" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        className: `icon-btn${proj.isActive ? " primary" : ""}`,
        disabled: switching !== null || deleting !== null,
        onClick: () => onSwitch(proj)
      },
      switching === proj.folderName ? "\u5207\u6362\u4E2D\u2026" : proj.isActive ? "\u8FDB\u5165 \u2192" : "\u5207\u6362"
    ), !proj.isActive && /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "icon-btn danger-ghost",
        disabled: switching !== null || deleting !== null,
        title: "\u5220\u9664\u9879\u76EE",
        onClick: () => setConfirmDelete(proj)
      },
      deleting === proj.folderName ? "\u5220\u9664\u4E2D\u2026" : "\u5220\u9664"
    ))))), /* @__PURE__ */ React.createElement("div", { className: "project-picker-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: () => setShowNewProject(true) }, "+ \u5BFC\u5165\u65B0\u9879\u76EE"), !isFirstRun && /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => setShowReplaceImport(true) }, "\u66FF\u6362\u5F53\u524D\u987A\u573A\u8868"), onClose && /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose }, "\u53D6\u6D88"))))
  );
}
function FirstRunPage({ onDone, isNewProject, onBack }) {
  const [avatar] = useState(randomAvatar);
  const [bgUrl, setBgUrl] = useState(null);
  const [stage, setStage] = useState("pick");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [hiddenIds, setHiddenIds] = useState(/* @__PURE__ */ new Set());
  const [projectName, setProjectName] = useState("");
  const fileInputRef = useRef(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiGet("/api/background_list_multi?dirs=D4,E5");
        const imgs = data.images || [];
        if (!cancelled && imgs.length > 0) {
          setBgUrl(imgs[Math.floor(Math.random() * imgs.length)]);
        }
      } catch (_) {
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const reset = () => {
    setFile(null);
    setPreview(null);
    setError(null);
    setStage("pick");
    setHiddenIds(/* @__PURE__ */ new Set());
    setProjectName("");
  };
  const onPreviewLoaded = (data) => {
    setPreview(data);
    if (isNewProject && !projectName) setProjectName(data.projectName || "");
    setStage("preview");
  };
  const toggleCol = (id) => setHiddenIds((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const onPick = async (f) => {
    if (!f) return;
    if (!/\.(xlsx|xlsm)$/i.test(f.name)) {
      setError("\u53EA\u652F\u6301 .xlsx / .xlsm \u6587\u4EF6");
      return;
    }
    setFile(f);
    setError(null);
    setStage("previewing");
    const fd = new FormData();
    fd.append("file", f);
    try {
      const r = await fetch("/api/import/preview", { method: "POST", body: fd });
      const data = await r.json();
      if (!r.ok || !data.ok) {
        setError(data.reason || `\u89E3\u6790\u5931\u8D25 HTTP ${r.status}`);
        setStage("pick");
        return;
      }
      onPreviewLoaded(data);
    } catch (err) {
      setError(String(err));
      setStage("pick");
    }
  };
  const onCommit = async () => {
    if (!preview?._tmpId) return;
    setStage("committing");
    setError(null);
    try {
      const body = {
        tmpId: preview._tmpId,
        filename: preview.workbook,
        hiddenColumnIds: [...hiddenIds]
      };
      if (isNewProject) body.newProjectName = projectName.trim() || preview.projectName;
      const r = await fetch("/api/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const data = await r.json();
      if (!r.ok || !data.ok) {
        setError(data.reason || `\u5BFC\u5165\u5931\u8D25 HTTP ${r.status}`);
        setStage("preview");
        return;
      }
      onDone(!!data.isNewProject);
    } catch (err) {
      setError(String(err));
      setStage("preview");
    }
  };
  return /* @__PURE__ */ React.createElement("div", { className: "first-run-page", style: bgUrl ? { "--pp-bg": `url("${bgUrl}")` } : void 0 }, /* @__PURE__ */ React.createElement("div", { className: "first-run-card", style: { position: "relative" } }, onBack && /* @__PURE__ */ React.createElement("button", { className: "icon-btn first-run-back-btn", onClick: onBack, style: { position: "absolute", top: 12, left: 12 } }, "\u2190 \u8FD4\u56DE"), /* @__PURE__ */ React.createElement("div", { className: "first-run-logo" }, /* @__PURE__ */ React.createElement("img", { src: avatar, alt: "\u5F71\u7EDF", className: "first-run-avatar" })), /* @__PURE__ */ React.createElement("div", { className: "first-run-title" }, isNewProject ? "\u65B0\u5EFA\u9879\u76EE" : "\u5F71\u89C6\u7EDF\u7B79\u5DE5\u4F5C\u53F0"), /* @__PURE__ */ React.createElement("div", { className: "first-run-subtitle" }, isNewProject ? "\u4E0A\u4F20\u987A\u573A\u8868 xlsx \u521B\u5EFA\u4E00\u4E2A\u72EC\u7ACB\u9879\u76EE" : "\u4E0A\u4F20\u4F60\u7684\u987A\u573A\u8868 xlsx \u5F00\u59CB\u4F7F\u7528"), stage === "pick" && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement(
    "div",
    {
      className: "import-dropzone first-run-dropzone",
      onClick: () => fileInputRef.current?.click(),
      onDragOver: (e) => {
        e.preventDefault();
        e.currentTarget.classList.add("drag");
      },
      onDragLeave: (e) => e.currentTarget.classList.remove("drag"),
      onDrop: (e) => {
        e.preventDefault();
        e.currentTarget.classList.remove("drag");
        const f = e.dataTransfer.files?.[0];
        if (f) onPick(f);
      }
    },
    /* @__PURE__ */ React.createElement("div", { className: "import-dropzone-icon" }, "\u{1F4E5}"),
    /* @__PURE__ */ React.createElement("div", { className: "import-dropzone-msg" }, isNewProject ? "\u628A\u65B0\u9879\u76EE\u7684\u987A\u573A\u8868 xlsx \u62D6\u5230\u8FD9\u91CC\uFF0C\u6216" : "\u628A\u987A\u573A\u8868 xlsx \u62D6\u5230\u8FD9\u91CC\uFF0C\u6216", /* @__PURE__ */ React.createElement("u", null, "\u70B9\u51FB\u9009\u62E9\u6587\u4EF6")),
    /* @__PURE__ */ React.createElement(
      "input",
      {
        ref: fileInputRef,
        type: "file",
        accept: ".xlsx,.xlsm",
        style: { display: "none" },
        onChange: (e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
          e.target.value = "";
        }
      }
    )
  ), error && /* @__PURE__ */ React.createElement("div", { className: "rs-err", style: { marginTop: 10 } }, error)), stage === "previewing" && /* @__PURE__ */ React.createElement("div", { className: "import-loading" }, /* @__PURE__ */ React.createElement("div", { className: "import-loading-spinner" }), /* @__PURE__ */ React.createElement("div", null, "\u6B63\u5728\u89E3\u6790 ", /* @__PURE__ */ React.createElement("code", null, file?.name), "\u2026")), (stage === "preview" || stage === "committing") && preview && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "import-preview first-run-preview" }, /* @__PURE__ */ React.createElement("div", { className: "import-section" }, /* @__PURE__ */ React.createElement("div", { className: "import-section-title" }, "\u57FA\u672C\u4FE1\u606F"), /* @__PURE__ */ React.createElement("div", { className: "import-fields" }, isNewProject ? /* @__PURE__ */ React.createElement("div", { className: "import-field" }, /* @__PURE__ */ React.createElement("span", { className: "lbl" }, "\u9879\u76EE\u540D"), /* @__PURE__ */ React.createElement(
    "input",
    {
      className: "versions-save-input",
      style: { flex: 1, minWidth: 0 },
      value: projectName,
      onChange: (e) => setProjectName(e.target.value),
      placeholder: preview.projectName,
      disabled: stage === "committing"
    }
  )) : /* @__PURE__ */ React.createElement("div", { className: "import-field" }, /* @__PURE__ */ React.createElement("span", { className: "lbl" }, "\u9879\u76EE\u540D"), /* @__PURE__ */ React.createElement("span", { className: "val" }, preview.projectName)), /* @__PURE__ */ React.createElement("div", { className: "import-field" }, /* @__PURE__ */ React.createElement("span", { className: "lbl" }, "\u4F7F\u7528 sheet"), /* @__PURE__ */ React.createElement("span", { className: "val" }, preview.sheetName)), /* @__PURE__ */ React.createElement("div", { className: "import-field" }, /* @__PURE__ */ React.createElement("span", { className: "lbl" }, "\u884C\u6570"), /* @__PURE__ */ React.createElement("span", { className: "val" }, /* @__PURE__ */ React.createElement("b", null, preview.rowCount), " \u573A", preview.discardedCount > 0 && /* @__PURE__ */ React.createElement("span", { className: "muted" }, " \xB7 \u542B ", preview.discardedCount, " \u4E2A\u5E9F\u573A"))), /* @__PURE__ */ React.createElement("div", { className: "import-field" }, /* @__PURE__ */ React.createElement("span", { className: "lbl" }, "\u6587\u4EF6"), /* @__PURE__ */ React.createElement("span", { className: "val" }, preview.workbook)))), /* @__PURE__ */ React.createElement("div", { className: "import-section" }, /* @__PURE__ */ React.createElement("div", { className: "import-section-title" }, "\u2713 \u5DF2\u8BC6\u522B\u6838\u5FC3\u5217 ", /* @__PURE__ */ React.createElement("span", { className: "badge-ok" }, preview.core.matched.length), /* @__PURE__ */ React.createElement("span", { className: "import-section-hint", style: { marginLeft: 8 } }, "\u70B9\u51FB\u53EF\u9690\u85CF")), /* @__PURE__ */ React.createElement("div", { className: "import-tags" }, preview.core.matched.map((m) => /* @__PURE__ */ React.createElement(
    "span",
    {
      key: m.id,
      className: `import-tag tag-ok col-toggle${hiddenIds.has(m.id) ? " tag-hidden" : ""}`,
      title: `Excel \u5217 ${m.excelColumnLetter}${hiddenIds.has(m.id) ? " \xB7 \u5DF2\u9690\u85CF\uFF0C\u70B9\u51FB\u6062\u590D" : " \xB7 \u70B9\u51FB\u9690\u85CF"}`,
      onClick: () => toggleCol(m.id)
    },
    m.label,
    m.matchedHeader !== m.label && /* @__PURE__ */ React.createElement("span", { className: "tag-alias" }, "\u2190", m.matchedHeader)
  )))), /* @__PURE__ */ React.createElement("div", { className: "import-section" }, /* @__PURE__ */ React.createElement("div", { className: "import-section-title" }, "\u{1F464} \u8BC6\u522B\u5230\u7684\u89D2\u8272 ", /* @__PURE__ */ React.createElement("span", { className: "badge-ok" }, preview.roles.length), /* @__PURE__ */ React.createElement("span", { className: "import-section-hint", style: { marginLeft: 8 } }, "\u70B9\u51FB\u53EF\u9690\u85CF")), preview.roles.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "import-section-hint muted" }, '\u6CA1\u6709\u8BC6\u522B\u5230\u89D2\u8272\u5217\u3002"\u89D2\u8272\u5217"\u4F1A\u4ECE ', /* @__PURE__ */ React.createElement("code", null, "\u573A\u6B21\u6897\u6982"), " \u4E4B\u540E\u3001", /* @__PURE__ */ React.createElement("code", null, "\u7279\u7EA6"), " \u4E4B\u524D\u7684\u5217\u91CC\u62BD\u53D6\u3002") : /* @__PURE__ */ React.createElement("div", { className: "import-tags" }, preview.roles.map((r) => {
    const id = `role_${r.label}`;
    return /* @__PURE__ */ React.createElement(
      "span",
      {
        key: r.label,
        className: `import-tag tag-role col-toggle${hiddenIds.has(id) ? " tag-hidden" : ""}`,
        title: hiddenIds.has(id) ? "\u5DF2\u9690\u85CF\uFF0C\u70B9\u51FB\u6062\u590D" : "\u70B9\u51FB\u9690\u85CF",
        onClick: () => toggleCol(id)
      },
      r.label,
      r.abbrev && /* @__PURE__ */ React.createElement("span", { className: "tag-alias" }, "(", r.abbrev, ")")
    );
  }))), (preview.extras || []).length > 0 && /* @__PURE__ */ React.createElement("div", { className: "import-section" }, /* @__PURE__ */ React.createElement("div", { className: "import-section-title" }, "\uFF0B \u5176\u4ED6\u5217\uFF08\u539F\u6837\u4FDD\u7559\uFF09", /* @__PURE__ */ React.createElement("span", { className: "badge-muted" }, preview.extras.length), /* @__PURE__ */ React.createElement("span", { className: "import-section-hint", style: { marginLeft: 8 } }, "\u70B9\u51FB\u53EF\u9690\u85CF")), /* @__PURE__ */ React.createElement("div", { className: "import-tags" }, preview.extras.map((s) => /* @__PURE__ */ React.createElement(
    "span",
    {
      key: s.excelColumn,
      className: `import-tag tag-muted col-toggle${hiddenIds.has(s.id) ? " tag-hidden" : ""}`,
      title: `Excel \u5217 ${s.excelColumnLetter}${hiddenIds.has(s.id) ? " \xB7 \u5DF2\u9690\u85CF\uFF0C\u70B9\u51FB\u6062\u590D" : " \xB7 \u70B9\u51FB\u9690\u85CF"}`,
      onClick: () => toggleCol(s.id)
    },
    s.label
  )))), (preview.skipped || []).length > 0 && /* @__PURE__ */ React.createElement("div", { className: "import-section" }, /* @__PURE__ */ React.createElement("div", { className: "import-section-title" }, "\u21B7 \u672A\u4F7F\u7528\u7684\u8868\u5934 ", /* @__PURE__ */ React.createElement("span", { className: "badge-muted" }, preview.skipped.length)), /* @__PURE__ */ React.createElement("div", { className: "import-tags" }, preview.skipped.map((s) => /* @__PURE__ */ React.createElement("span", { key: s.excelColumn, className: "import-tag tag-muted", title: `Excel \u5217 ${s.excelColumnLetter}` }, s.label))))), error && /* @__PURE__ */ React.createElement("div", { className: "rs-err", style: { marginTop: 10 } }, error), /* @__PURE__ */ React.createElement("div", { className: "first-run-actions" }, onBack && /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onBack, disabled: stage === "committing" }, "\u2190 \u8FD4\u56DE"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: reset, disabled: stage === "committing" }, "\u91CD\u65B0\u9009\u62E9"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: onCommit, disabled: stage === "committing" }, stage === "committing" ? "\u5BFC\u5165\u4E2D\u2026" : isNewProject ? "\u521B\u5EFA\u9879\u76EE\u5E76\u8FDB\u5165 \u2192" : "\u786E\u8BA4\u5BFC\u5165 \u2192")))));
}
function ImportSourceModal({ onClose, onDone }) {
  const [stage, setStage] = useState("pick");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [hiddenIds, setHiddenIds] = useState(/* @__PURE__ */ new Set());
  const fileInputRef = useRef(null);
  const reset = () => {
    setFile(null);
    setPreview(null);
    setError(null);
    setStage("pick");
    setHiddenIds(/* @__PURE__ */ new Set());
  };
  const toggleCol = (id) => setHiddenIds((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const onPick = async (f) => {
    if (!f) return;
    if (!/\.(xlsx|xlsm)$/i.test(f.name)) {
      setError("\u53EA\u652F\u6301 .xlsx / .xlsm \u6587\u4EF6");
      return;
    }
    setFile(f);
    setError(null);
    setStage("previewing");
    const fd = new FormData();
    fd.append("file", f);
    try {
      const r = await fetch("/api/import/preview", { method: "POST", body: fd });
      const data = await r.json();
      if (!r.ok || !data.ok) {
        setError(data.reason || `\u9884\u89C8\u5931\u8D25 HTTP ${r.status}`);
        setStage("pick");
        return;
      }
      setPreview(data);
      setStage("preview");
    } catch (err) {
      setError(String(err));
      setStage("pick");
    }
  };
  const onCommit = async () => {
    if (!preview || !preview._tmpId) return;
    setStage("committing");
    setError(null);
    try {
      const r = await fetch("/api/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tmpId: preview._tmpId,
          filename: preview.workbook,
          hiddenColumnIds: [...hiddenIds]
        })
      });
      const data = await r.json();
      if (!r.ok || !data.ok) {
        setError(data.reason || `\u5BFC\u5165\u5931\u8D25 HTTP ${r.status}`);
        setStage("preview");
        return;
      }
      onDone(data);
    } catch (err) {
      setError(String(err));
      setStage("preview");
    }
  };
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement("div", { className: "modal modal-wide", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, "\u{1F4C1} \u5207\u6362 / \u5BFC\u5165\u987A\u573A\u8868"), stage === "pick" && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("p", null, "\u9009\u62E9\u65B0\u7684 ", /* @__PURE__ */ React.createElement("code", null, ".xlsx"), " \u987A\u573A\u8868\u3002\u5BFC\u5165\u4F1A", /* @__PURE__ */ React.createElement("b", null, "\u81EA\u52A8\u5907\u4EFD\u5F53\u524D\u5DE5\u4F5C\u533A\u4E3A\u4E00\u4E2A\u7248\u672C"), "\uFF0C\u7136\u540E\u6E05\u7A7A\u5927\u8BA1\u5212 / \u89D2\u8272\u6863\u671F / \u989C\u8272 / \u751F\u4EA7\u8FDB\u5EA6\uFF0C \u91CD\u65B0\u89E3\u6790\u65B0\u6587\u4EF6\u3002\u5907\u4EFD\u540E\u968F\u65F6\u53EF\u5728\u300C\u{1F5C2} \u7248\u672C\u300D\u91CC\u5207\u6362\u56DE\u53BB\u3002"), /* @__PURE__ */ React.createElement(
    "div",
    {
      className: "import-dropzone",
      onClick: () => fileInputRef.current?.click(),
      onDragOver: (e) => {
        e.preventDefault();
        e.currentTarget.classList.add("drag");
      },
      onDragLeave: (e) => e.currentTarget.classList.remove("drag"),
      onDrop: (e) => {
        e.preventDefault();
        e.currentTarget.classList.remove("drag");
        const f = e.dataTransfer.files?.[0];
        if (f) onPick(f);
      }
    },
    /* @__PURE__ */ React.createElement("div", { className: "import-dropzone-icon" }, "\u{1F4E5}"),
    /* @__PURE__ */ React.createElement("div", { className: "import-dropzone-msg" }, "\u628A xlsx \u62D6\u5230\u8FD9\u91CC\uFF0C\u6216", /* @__PURE__ */ React.createElement("u", null, "\u70B9\u51FB\u9009\u62E9\u6587\u4EF6")),
    /* @__PURE__ */ React.createElement(
      "input",
      {
        ref: fileInputRef,
        type: "file",
        accept: ".xlsx,.xlsm",
        style: { display: "none" },
        onChange: (e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
          e.target.value = "";
        }
      }
    )
  ), error && /* @__PURE__ */ React.createElement("div", { className: "rs-err" }, error)), stage === "previewing" && /* @__PURE__ */ React.createElement("div", { className: "import-loading" }, /* @__PURE__ */ React.createElement("div", { className: "import-loading-spinner" }), /* @__PURE__ */ React.createElement("div", null, "\u6B63\u5728\u89E3\u6790 ", /* @__PURE__ */ React.createElement("code", null, file?.name), "\u2026")), (stage === "preview" || stage === "committing") && preview && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "import-preview" }, /* @__PURE__ */ React.createElement("div", { className: "import-section" }, /* @__PURE__ */ React.createElement("div", { className: "import-section-title" }, "\u57FA\u672C\u4FE1\u606F"), /* @__PURE__ */ React.createElement("div", { className: "import-fields" }, /* @__PURE__ */ React.createElement("div", { className: "import-field" }, /* @__PURE__ */ React.createElement("span", { className: "lbl" }, "\u6587\u4EF6"), /* @__PURE__ */ React.createElement("span", { className: "val" }, preview.workbook)), /* @__PURE__ */ React.createElement("div", { className: "import-field" }, /* @__PURE__ */ React.createElement("span", { className: "lbl" }, "\u9879\u76EE\u540D"), /* @__PURE__ */ React.createElement("span", { className: "val" }, preview.projectName)), /* @__PURE__ */ React.createElement("div", { className: "import-field" }, /* @__PURE__ */ React.createElement("span", { className: "lbl" }, "\u4F7F\u7528 sheet"), /* @__PURE__ */ React.createElement("span", { className: "val" }, preview.sheetName)), /* @__PURE__ */ React.createElement("div", { className: "import-field" }, /* @__PURE__ */ React.createElement("span", { className: "lbl" }, "\u8868\u5934\u884C / \u6570\u636E\u8D77\u59CB"), /* @__PURE__ */ React.createElement("span", { className: "val" }, "\u7B2C ", preview.headerRow, " \u884C \u2192 \u7B2C ", preview.dataStartRow, " \u884C\u8D77")), /* @__PURE__ */ React.createElement("div", { className: "import-field" }, /* @__PURE__ */ React.createElement("span", { className: "lbl" }, "\u884C\u6570"), /* @__PURE__ */ React.createElement("span", { className: "val" }, /* @__PURE__ */ React.createElement("b", null, preview.rowCount), " \u573A", preview.discardedCount > 0 && /* @__PURE__ */ React.createElement("span", { className: "muted" }, " \xB7 \u542B ", preview.discardedCount, " \u4E2A\u5E9F\u573A"))))), /* @__PURE__ */ React.createElement("div", { className: "import-section" }, /* @__PURE__ */ React.createElement("div", { className: "import-section-title" }, "\u2713 \u5DF2\u8BC6\u522B\u6838\u5FC3\u5217", /* @__PURE__ */ React.createElement("span", { className: "badge-ok" }, preview.core.matched.length), /* @__PURE__ */ React.createElement("span", { className: "import-section-hint", style: { marginLeft: 8 } }, "\u70B9\u51FB\u53EF\u9690\u85CF")), /* @__PURE__ */ React.createElement("div", { className: "import-tags" }, preview.core.matched.map((m) => /* @__PURE__ */ React.createElement(
    "span",
    {
      key: m.id,
      className: `import-tag tag-ok col-toggle${hiddenIds.has(m.id) ? " tag-hidden" : ""}`,
      title: `Excel \u5217 ${m.excelColumnLetter}${hiddenIds.has(m.id) ? " \xB7 \u5DF2\u9690\u85CF\uFF0C\u70B9\u51FB\u6062\u590D" : " \xB7 \u70B9\u51FB\u9690\u85CF"}`,
      onClick: () => toggleCol(m.id)
    },
    m.label,
    m.matchedHeader !== m.label && /* @__PURE__ */ React.createElement("span", { className: "tag-alias" }, "\u2190", m.matchedHeader)
  )))), /* @__PURE__ */ React.createElement("div", { className: "import-section" }, /* @__PURE__ */ React.createElement("div", { className: "import-section-title" }, "\u{1F464} \u8BC6\u522B\u5230\u7684\u89D2\u8272", /* @__PURE__ */ React.createElement("span", { className: "badge-ok" }, preview.roles.length), /* @__PURE__ */ React.createElement("span", { className: "import-section-hint", style: { marginLeft: 8 } }, "\u70B9\u51FB\u53EF\u9690\u85CF")), preview.roles.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "import-section-hint muted" }, '\u6CA1\u6709\u8BC6\u522B\u5230\u89D2\u8272\u5217\u3002"\u89D2\u8272\u5217"\u4F1A\u4ECE ', /* @__PURE__ */ React.createElement("code", null, "\u573A\u6B21\u6897\u6982"), " \u4E4B\u540E\u3001", /* @__PURE__ */ React.createElement("code", null, "\u7279\u7EA6"), " \u4E4B\u524D\u7684\u5217\u91CC\u62BD\u53D6\u3002") : /* @__PURE__ */ React.createElement("div", { className: "import-tags" }, preview.roles.map((r) => {
    const id = `role_${r.label}`;
    return /* @__PURE__ */ React.createElement(
      "span",
      {
        key: r.label,
        className: `import-tag tag-role col-toggle${hiddenIds.has(id) ? " tag-hidden" : ""}`,
        title: hiddenIds.has(id) ? "\u5DF2\u9690\u85CF\uFF0C\u70B9\u51FB\u6062\u590D" : "\u70B9\u51FB\u9690\u85CF",
        onClick: () => toggleCol(id)
      },
      r.label,
      r.abbrev && /* @__PURE__ */ React.createElement("span", { className: "tag-alias" }, "(", r.abbrev, ")")
    );
  }))), (preview.extras || []).length > 0 && /* @__PURE__ */ React.createElement("div", { className: "import-section" }, /* @__PURE__ */ React.createElement("div", { className: "import-section-title" }, "\uFF0B \u5176\u4ED6\u5217\uFF08\u539F\u6837\u4FDD\u7559\uFF09", /* @__PURE__ */ React.createElement("span", { className: "badge-muted" }, preview.extras.length), /* @__PURE__ */ React.createElement("span", { className: "import-section-hint", style: { marginLeft: 8 } }, "\u70B9\u51FB\u53EF\u9690\u85CF")), /* @__PURE__ */ React.createElement("div", { className: "import-tags" }, preview.extras.map((s) => /* @__PURE__ */ React.createElement(
    "span",
    {
      key: s.excelColumn,
      className: `import-tag tag-muted col-toggle${hiddenIds.has(s.id) ? " tag-hidden" : ""}`,
      title: `Excel \u5217 ${s.excelColumnLetter}${hiddenIds.has(s.id) ? " \xB7 \u5DF2\u9690\u85CF\uFF0C\u70B9\u51FB\u6062\u590D" : " \xB7 \u70B9\u51FB\u9690\u85CF"}`,
      onClick: () => toggleCol(s.id)
    },
    s.label
  )))), (preview.skipped || []).length > 0 && /* @__PURE__ */ React.createElement("div", { className: "import-section" }, /* @__PURE__ */ React.createElement("div", { className: "import-section-title" }, "\u21B7 \u672A\u4F7F\u7528\u7684\u8868\u5934", /* @__PURE__ */ React.createElement("span", { className: "badge-muted" }, preview.skipped.length)), /* @__PURE__ */ React.createElement("div", { className: "import-tags" }, preview.skipped.map((s) => /* @__PURE__ */ React.createElement(
    "span",
    {
      key: s.excelColumn,
      className: "import-tag tag-muted",
      title: `Excel \u5217 ${s.excelColumnLetter}`
    },
    s.label
  )))), preview.warnings.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "import-section" }, /* @__PURE__ */ React.createElement("div", { className: "import-section-title" }, "\u63D0\u793A"), /* @__PURE__ */ React.createElement("ul", { className: "import-warnings" }, preview.warnings.map((w, i) => /* @__PURE__ */ React.createElement("li", { key: i }, w))))), error && /* @__PURE__ */ React.createElement("div", { className: "rs-err", style: { marginTop: 10 } }, error)), /* @__PURE__ */ React.createElement("div", { className: "modal-actions" }, stage === "pick" && /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose }, "\u53D6\u6D88"), (stage === "preview" || stage === "committing") && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: reset, disabled: stage === "committing" }, "\u91CD\u65B0\u9009\u62E9"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose, disabled: stage === "committing" }, "\u53D6\u6D88"), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn primary",
      onClick: onCommit,
      disabled: stage === "committing",
      title: "\u8986\u76D6\u5F53\u524D\u5DE5\u4F5C\u533A\uFF08\u81EA\u52A8\u5907\u4EFD\u540E\u518D\u8986\u76D6\uFF09"
    },
    stage === "committing" ? "\u5BFC\u5165\u4E2D\u2026" : "\u786E\u8BA4\u5BFC\u5165\u5E76\u5907\u4EFD\u5F53\u524D"
  )))));
}
function VersionsDrawer({ onClose, onSwitched }) {
  const [versions, setVersions] = useState(null);
  const [saveLabel, setSaveLabel] = useState("");
  const [draftLabel, setDraftLabel] = useState("");
  const [busy, setBusy] = useState(null);
  const [confirmSwitch, setConfirmSwitch] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [error, setError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editingLabel, setEditingLabel] = useState("");
  const [checkpointsCollapsed, setCheckpointsCollapsed] = useState(false);
  const reload = async () => {
    try {
      const r = await fetch("/api/versions");
      const data = await r.json();
      setVersions(data.versions || []);
    } catch (err) {
      setError(String(err));
    }
  };
  useEffect(() => {
    reload();
  }, []);
  const onSave = async () => {
    setError(null);
    setBusy("__save__");
    try {
      const r = await fetch("/api/versions/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: saveLabel.trim() || "\u624B\u52A8\u4FDD\u5B58" })
      });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
      setSaveLabel("");
      await reload();
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setBusy(null);
    }
  };
  const onSaveDraft = async () => {
    const label = draftLabel.trim();
    if (!label) {
      setError("\u8BF7\u8F93\u5165\u7A3F\u6B21\u540D\u79F0\uFF0C\u4F8B\u5982\u300CV2\u4FEE\u6539\u7248\u300D");
      return;
    }
    setError(null);
    setBusy("__draft__");
    try {
      const r = await fetch("/api/versions/save-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label })
      });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
      setDraftLabel("");
      await reload();
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setBusy(null);
    }
  };
  const doSwitch = async (v) => {
    setError(null);
    setBusy(v.id);
    try {
      const r = await fetch(`/api/versions/${encodeURIComponent(v.id)}/switch`, { method: "POST" });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
      onSwitched();
    } catch (err) {
      setError(String(err.message || err));
      setBusy(null);
    }
  };
  const doDelete = async (v) => {
    setError(null);
    setBusy(v.id);
    try {
      const r = await fetch(`/api/versions/${encodeURIComponent(v.id)}/delete`, { method: "POST" });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
      await reload();
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setBusy(null);
    }
  };
  const startEdit = (v) => {
    setEditingId(v.id);
    setEditingLabel(v.label || "");
  };
  const commitEdit = async (v) => {
    const newLabel = editingLabel.trim();
    setEditingId(null);
    if (newLabel === (v.label || "")) return;
    setBusy(v.id);
    try {
      const r = await fetch(`/api/versions/${encodeURIComponent(v.id)}/rename`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: newLabel })
      });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
      await reload();
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setBusy(null);
    }
  };
  const fmtTime = (iso) => {
    if (!iso) return "\u2014";
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    return m ? `${m[1]}/${m[2]}/${m[3]} ${m[4]}:${m[5]}` : iso;
  };
  const drafts = (versions || []).filter((v) => v.isDraft);
  const checkpoints = (versions || []).filter((v) => !v.isDraft);
  const renderVersionRow = (v, i, isNewest) => /* @__PURE__ */ React.createElement("div", { key: v.id, className: `versions-row${isNewest ? " is-newest" : ""}${v.isDraft ? " is-draft" : ""}` }, /* @__PURE__ */ React.createElement("div", { className: "versions-meta" }, /* @__PURE__ */ React.createElement("div", { className: "versions-row-title" }, editingId === v.id ? /* @__PURE__ */ React.createElement(
    "input",
    {
      className: "versions-rename-input",
      value: editingLabel,
      autoFocus: true,
      onChange: (e) => setEditingLabel(e.target.value),
      onBlur: () => commitEdit(v),
      onKeyDown: (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commitEdit(v);
        }
        if (e.key === "Escape") {
          setEditingId(null);
        }
      }
    }
  ) : /* @__PURE__ */ React.createElement(React.Fragment, null, v.isDraft && /* @__PURE__ */ React.createElement("span", { className: "versions-tag-draft" }, "\u7A3F\u6B21"), /* @__PURE__ */ React.createElement("span", { className: "versions-label-text" }, v.label || "\uFF08\u65E0\u5907\u6CE8\uFF09"), /* @__PURE__ */ React.createElement("button", { className: "versions-rename-btn", title: "\u91CD\u547D\u540D", disabled: busy !== null, onClick: () => startEdit(v) }, "\u270E")), isNewest && /* @__PURE__ */ React.createElement("span", { className: "versions-tag-newest" }, "\u6700\u65B0")), /* @__PURE__ */ React.createElement("div", { className: "versions-row-sub" }, /* @__PURE__ */ React.createElement("span", { className: "versions-time" }, fmtTime(v.createdAt)), /* @__PURE__ */ React.createElement("span", { className: "versions-stats" }, v.stats?.projectName && /* @__PURE__ */ React.createElement("span", null, "\u{1F4C4} ", v.stats.projectName), /* @__PURE__ */ React.createElement("span", null, v.stats?.rowCount ?? 0, " \u573A"), /* @__PURE__ */ React.createElement("span", null, v.stats?.groupCount ?? 0, " \u5929\u8BA1\u5212"), /* @__PURE__ */ React.createElement("span", null, v.stats?.roleCount ?? 0, " \u89D2\u8272\u6863\u671F")), v.note && /* @__PURE__ */ React.createElement("div", { className: "versions-note" }, v.note))), /* @__PURE__ */ React.createElement("div", { className: "versions-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => setConfirmSwitch(v), disabled: busy !== null, title: "\u5207\u6362\u5230\u6B64\u7248\u672C\uFF08\u5148\u81EA\u52A8\u5907\u4EFD\u5F53\u524D\uFF09" }, "\u2192 \u5207\u6362"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => setConfirmDelete(v), disabled: busy !== null, title: "\u6C38\u4E45\u5220\u9664\u6B64\u7248\u672C", style: { color: "#b91c1c" } }, "\xD7 \u5220\u9664")));
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement("div", { className: "modal modal-wide versions-modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, "\u{1F5C2} \u7248\u672C\u7BA1\u7406"), /* @__PURE__ */ React.createElement("div", { className: "versions-section" }, /* @__PURE__ */ React.createElement("div", { className: "versions-section-head" }, /* @__PURE__ */ React.createElement("span", { className: "versions-section-title" }, "\u{1F4CC} \u7A3F\u6B21"), /* @__PURE__ */ React.createElement("span", { className: "versions-section-desc" }, "\u624B\u52A8\u547D\u540D\u7684\u91CC\u7A0B\u7891\u7248\u672C\uFF0C\u5982\u300CV1\u521D\u7A3F\u300D\u300CV2\u4FEE\u6539\u7248\u300D")), /* @__PURE__ */ React.createElement("div", { className: "versions-save-row" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      className: "versions-save-input",
      type: "text",
      placeholder: "\u7A3F\u6B21\u540D\u79F0\uFF0C\u5982\u300CV2\u4FEE\u6539\u7248\u300D",
      value: draftLabel,
      onChange: (e) => setDraftLabel(e.target.value),
      disabled: busy === "__draft__",
      onKeyDown: (e) => {
        if (e.key === "Enter") onSaveDraft();
      }
    }
  ), /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: onSaveDraft, disabled: busy === "__draft__" }, busy === "__draft__" ? "\u4FDD\u5B58\u4E2D\u2026" : "+ \u4FDD\u5B58\u4E3A\u7A3F\u6B21")), /* @__PURE__ */ React.createElement("div", { className: "versions-list" }, versions === null ? /* @__PURE__ */ React.createElement("div", { className: "versions-loading" }, "\u8F7D\u5165\u4E2D\u2026") : drafts.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "versions-empty" }, "\u6682\u65E0\u7A3F\u6B21\u3002\u8F93\u5165\u540D\u79F0\u540E\u70B9\u300C\u4FDD\u5B58\u4E3A\u7A3F\u6B21\u300D\u521B\u5EFA\u7B2C\u4E00\u4E2A\u3002") : drafts.map((v, i) => renderVersionRow(v, i, i === 0)))), /* @__PURE__ */ React.createElement("div", { className: "versions-section versions-section-checkpoints" }, /* @__PURE__ */ React.createElement("div", { className: "versions-section-head versions-section-head-toggle", onClick: () => setCheckpointsCollapsed((c) => !c) }, /* @__PURE__ */ React.createElement("span", { className: "versions-section-title" }, "\u{1F512} \u5B58\u6863\u70B9"), /* @__PURE__ */ React.createElement("span", { className: "versions-section-desc" }, "\u7CFB\u7EDF\u81EA\u52A8\u5907\u4EFD\uFF08\u5BFC\u5165\u524D\u3001\u5207\u6362\u524D\uFF09"), /* @__PURE__ */ React.createElement("span", { className: "versions-collapse-btn" }, checkpointsCollapsed ? "\u25B6 \u5C55\u5F00" : "\u25BC \u6536\u8D77")), !checkpointsCollapsed && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "versions-save-row" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      className: "versions-save-input",
      type: "text",
      placeholder: "\u5907\u6CE8\uFF08\u53EF\u9009\uFF09",
      value: saveLabel,
      onChange: (e) => setSaveLabel(e.target.value),
      disabled: busy === "__save__",
      onKeyDown: (e) => {
        if (e.key === "Enter") onSave();
      }
    }
  ), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onSave, disabled: busy === "__save__" }, busy === "__save__" ? "\u4FDD\u5B58\u4E2D\u2026" : "+ \u624B\u52A8\u5B58\u6863")), /* @__PURE__ */ React.createElement("div", { className: "versions-list" }, versions === null ? /* @__PURE__ */ React.createElement("div", { className: "versions-loading" }, "\u8F7D\u5165\u4E2D\u2026") : checkpoints.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "versions-empty" }, "\u6682\u65E0\u5B58\u6863\u70B9\u3002\u5207\u6362\u987A\u573A\u8868\u6216\u7A3F\u6B21\u65F6\u4F1A\u81EA\u52A8\u521B\u5EFA\u3002") : checkpoints.map((v, i) => renderVersionRow(v, i, false))))), error && /* @__PURE__ */ React.createElement("div", { className: "rs-err", style: { marginTop: 10 } }, error), /* @__PURE__ */ React.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose }, "\u5173\u95ED")), confirmSwitch && /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: () => setConfirmSwitch(null) }, /* @__PURE__ */ React.createElement("div", { className: "modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, "\u5207\u6362\u5230\u6B64\u7248\u672C\uFF1F"), /* @__PURE__ */ React.createElement("p", null, "\u5373\u5C06\u5207\u6362\u5230 ", /* @__PURE__ */ React.createElement("b", null, confirmSwitch.label || confirmSwitch.id), "\uFF08", fmtTime(confirmSwitch.createdAt), "\uFF09\u3002", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("br", null), "\u5F53\u524D\u7684\u5DE5\u4F5C\u533A\u4F1A\u5148", /* @__PURE__ */ React.createElement("b", null, "\u81EA\u52A8\u4FDD\u5B58\u4E3A\u4E00\u4E2A\u65B0\u5B58\u6863\u70B9"), "\uFF0C\u6240\u4EE5\u8FD9\u6B65\u64CD\u4F5C\u53EF\u4EE5\u64A4\u9500\u3002"), /* @__PURE__ */ React.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => setConfirmSwitch(null) }, "\u53D6\u6D88"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: () => {
    const v = confirmSwitch;
    setConfirmSwitch(null);
    doSwitch(v);
  } }, "\u786E\u5B9A\u5207\u6362")))), confirmDelete && /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: () => setConfirmDelete(null) }, /* @__PURE__ */ React.createElement("div", { className: "modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, "\u5220\u9664\u7248\u672C\uFF1F"), /* @__PURE__ */ React.createElement("p", null, "\u5373\u5C06", /* @__PURE__ */ React.createElement("b", null, "\u6C38\u4E45\u5220\u9664"), "\u7248\u672C ", /* @__PURE__ */ React.createElement("b", null, confirmDelete.label || confirmDelete.id), "\u3002\u8FD9\u4E00\u6B65\u4E0D\u53EF\u64A4\u9500\u3002"), /* @__PURE__ */ React.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => setConfirmDelete(null) }, "\u53D6\u6D88"), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn primary",
      style: { background: "#b91c1c", borderColor: "#b91c1c" },
      onClick: () => {
        const v = confirmDelete;
        setConfirmDelete(null);
        doDelete(v);
      }
    },
    "\u786E\u5B9A\u5220\u9664"
  ))))));
}
clientLog("react-mount-start");
(window.__bootReady || Promise.resolve()).then(() => {
  const root = ReactDOM.createRoot(document.getElementById("root"));
  root.render(/* @__PURE__ */ React.createElement(App, null));
  clientLog("react-mount-called");
});
