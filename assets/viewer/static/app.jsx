function pickSplashBg() {
  const aPool = Array.from({length: 13}, (_, i) => ({ src: `/static/bg_A_A${String(i+1).padStart(3,"0")}.svg`, cls: "bg-landscape" }));
  const bPool = Array.from({length: 12}, (_, i) => ({ src: `/static/bg_B_B${String(i+1).padStart(3,"0")}.svg`, cls: "bg-portrait" }));
  const cPool = Array.from({length: 8},  (_, i) => ({ src: `/static/bg_C_C${String(i+1).padStart(3,"0")}.svg`, cls: "bg-landscape" }));
  const dPool = Array.from({length: 6},  (_, i) => ({ src: `/background/D4/D${String(i+1).padStart(3,"0")}.webp`, cls: "bg-landscape" }));
  const ePool = Array.from({length: 17}, (_, i) => ({ src: `/background/E5/E${String(i+1).padStart(3,"0")}.webp`, cls: "bg-landscape" }));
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
        body: JSON.stringify({ event: "tab-render-error", detail: { tab: this.props.tabId, message: err.message, stack: err.stack, componentStack: info?.componentStack } }),
      });
    } catch (_) {}
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: "40px 32px", color: "#dc2626", fontFamily: "monospace", fontSize: 13 }}>
          <b>渲染错误（{this.props.tabId}）：</b>
          <pre style={{ marginTop: 8, whiteSpace: "pre-wrap" }}>{this.state.error.message}</pre>
          <pre style={{ marginTop: 4, whiteSpace: "pre-wrap", color: "#6b7280", fontSize: 11 }}>{this.state.error.stack}</pre>
        </div>
      );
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

  // 项目内背景：从 D4 + E5 合并池随机选一张
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiGet("/api/background_list_multi?dirs=D4,E5");
        const imgs = data.images || [];
        if (!cancelled && imgs.length > 0) {
          setAppBgUrl(imgs[Math.floor(Math.random() * imgs.length)]);
        }
      } catch {}
    })();
    return () => { cancelled = true; };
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
    const tick = setInterval(() => setSplashSeconds(s => s - 1), 1000);
    const done = setTimeout(() => { setSplashTimerDone(true); clearInterval(tick); }, 5000);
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
  const [openDropdown, setOpenDropdown] = useState(null); // "tools" | "archive" | null
  const [dropdownPos, setDropdownPos] = useState({ top: 0, right: 0 });
  const toolsBtnRef = useRef(null);
  const archiveBtnRef = useRef(null);
  const [startMode, setStartMode] = useState(() => {
    try {
      if (sessionStorage.getItem("filmWorkspaceEnterAfterSwitch") === "1") {
        sessionStorage.removeItem("filmWorkspaceEnterAfterSwitch");
        return "workspace";
      }
    } catch (_) {}
    return "projects";
  });
  const [amapJs, setAmapJs] = useState({ key: "", secret: "" });
  const [firstRun, setFirstRun] = useState(false);

  const bootstrapWorkspace = useCallback(async () => {
    // 每次进入/切换项目都重新随机背景图并重置倒计时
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
        scheduleGroups: data.schedule && data.schedule.groups ? data.schedule.groups.length : null,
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
        viewStyles: { byScene: {}, byRole: {}, bigPlan: {}, production: {}, hideStatusSuffix: false, ...(data.viewStyles || {}) },
        locationStatus: data.locationStatus || {},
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

  // Auto-save
  useDebouncedSave(state, profile);

  // Force-save: bypass the debouncer and write everything immediately.
  const stateRef = useRef(state);
  const visitedTabsRef = useRef(new Set(["master"]));
  useEffect(() => { stateRef.current = state; }, [state]);
  useEffect(() => {
    if (!openDropdown) return;
    const close = (e) => { if (!e.target.closest(".toolbar-dropdown")) setOpenDropdown(null); };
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
        apiPost("/api/location_status", s.locationStatus || {}),
      ]);
      setToast({ message: "已保存 ✓", action: null });
    } catch (err) {
      setToast({ message: `保存失败: ${err.message || err}`, action: null });
    }
  };

  // Keyboard shortcuts (undo/redo)
  useKeyboardShortcuts(dispatch, setToast);

  // ----- Selection model per coloring-capable view ----------------------
  // Each view exposes its (orderedRows, orderedColumns) so Shift-range and
  // ⌘A know which cells to span. Derived views compute their order from
  // master.rows / schedule. We always build every selection so hook order
  // stays stable regardless of which tab is active.
  const masterOrder = useMemo(() => {
    if (!profile) return { rows: [], cols: [], groupOf: () => "" };
    // 顺场表 is one big group — no sub-groups, fill-down spans the whole table.
    return { rows: state.master.rows, cols: profile.columns, groupOf: () => "_all_" };
  }, [state.master.rows, profile]);

  const byScenePool = useMemo(() => {
    if (!profile) return { rows: [], cols: [], groupOf: () => "" };
    const groups = groupByScene(
      state.master.rows,
      state.master.sceneGroups || state.master.sceneOrder || [],
      state.master.sceneRowOrder || null,
    );
    const rows = [];
    const groupByRowId = new Map();
    for (const g of groups) {
      for (const r of g.rows) {
        rows.push(r);
        groupByRowId.set(r.id, `scene::${g.key}`);
      }
    }
    const cols = profile.columns.filter((c) => !HIDE_IN_DERIVED.has(c.id));
    return {
      rows, cols,
      groupOf: (rowId) => groupByRowId.get(rowId) || "",
    };
  }, [state.master.rows, state.master.sceneGroups, state.master.sceneOrder, state.master.sceneRowOrder, profile]);

  const byRolePool = useMemo(() => {
    if (!profile) return { rows: [], cols: [], groupOf: () => "" };
    const roleColumns = profile.columns.filter((c) => c.type === "role");
    const groups = groupByRole(state.master.rows, roleColumns);
    const rows = [];
    const groupByRowId = new Map();
    for (const g of groups) {
      for (const r of g.rows) {
        rows.push(r);
        // A row may appear under multiple role sections; map to the first
        // section we encounter so fill-down stays contained per section.
        if (!groupByRowId.has(r.id)) {
          groupByRowId.set(r.id, `role::${g.key}`);
        }
      }
    }
    const cols = profile.columns.filter((c) => !HIDE_IN_DERIVED.has(c.id));
    return {
      rows, cols,
      groupOf: (rowId) => groupByRowId.get(rowId) || "",
    };
  }, [state.master.rows, profile]);

  const bigPlanPool = useMemo(() => {
    if (!profile) return { rows: [], cols: [], groupOf: () => "" };
    const cols = profile.columns.filter((c) => c.id !== "shoot_notes");
    const rowsById = new Map();
    for (const r of state.master.rows) {
      if (!r.discarded) rowsById.set(r.id, r);
    }
    const rows = [];
    const seen = new Set();
    const groupByRowId = new Map();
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
      rows, cols,
      groupOf: (rowId) => groupByRowId.get(rowId) || "",
    };
  }, [state.master.rows, state.schedule.groups, profile]);

  const ppPool = useMemo(() => {
    const cols = PP_COLUMNS.map((c) => ({ id: c.id }));
    const rows = (state.schedule.groups || []).map((g) => ({ id: g.id }));
    return { rows, cols, groupOf: () => "_all_" };
  }, [state.schedule.groups]);

  const masterSel = useSelection({ orderedRows: masterOrder.rows, orderedColumns: masterOrder.cols, groupOf: masterOrder.groupOf });
  const byScSel   = useSelection({ orderedRows: byScenePool.rows, orderedColumns: byScenePool.cols, groupOf: byScenePool.groupOf });
  const byRoSel   = useSelection({ orderedRows: byRolePool.rows,  orderedColumns: byRolePool.cols,  groupOf: byRolePool.groupOf });
  const bpSel     = useSelection({ orderedRows: bigPlanPool.rows, orderedColumns: bigPlanPool.cols, groupOf: bigPlanPool.groupOf });
  const ppSel     = useSelection({ orderedRows: ppPool.rows,      orderedColumns: ppPool.cols,      groupOf: ppPool.groupOf });

  const [bpCollapseSignal, setBpCollapseSignal] = useState({ value: null, n: 0 });
  const [showBpExportModal, setShowBpExportModal] = useState(false);

  const currentViewMeta = useMemo(() => {
    if (tab === "master")     return { viewKey: "master",  selection: masterSel, label: "顺场表", groupOf: masterOrder.groupOf };
    if (tab === "byScene")    return { viewKey: "byScene", selection: byScSel,   label: "分场表", groupOf: byScenePool.groupOf };
    if (tab === "byRole")     return { viewKey: "byRole",  selection: byRoSel,   label: "角色戏份", groupOf: byRolePool.groupOf };
    if (tab === "bigPlan")    return { viewKey: "bigPlan", selection: bpSel,     label: "大计划", groupOf: bigPlanPool.groupOf };
    if (tab === "production") return { viewKey: "production", selection: ppSel,  label: "生产进度", groupOf: ppPool.groupOf };
    if (tab === "screenplay") return { viewKey: "master",  selection: masterSel, label: "销场",    groupOf: masterOrder.groupOf };
    return null;
  }, [tab, masterSel, byScSel, byRoSel, bpSel, ppSel]);

  // Keyboard navigation: Arrow keys move selection, Shift+Arrow extends it
  // + Cmd/Ctrl+Shift+↓ fill-down, Cmd/Ctrl+C copy, Cmd/Ctrl+V paste
  const clipboardRef = useRef(null); // { value, fieldId }
  const [rowClipboard, setRowClipboard] = useState(null); // { fields } — 整行复制

  const handleCopyRow = useCallback((row) => {
    const fields = { ...(row.fields || {}) };
    setRowClipboard({ fields });
    clipboardRef.current = null; // 清掉单值剪贴板，避免混用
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

      // Cmd/Ctrl+Shift+↓ — fill down from anchor to all selected cells in same column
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
        const patches = new Map();
        for (const k of sel.selection) {
          const [rid, fid] = k.split("::");
          if (rid === anchorRowId) continue;
          if (fid !== anchorFieldId) continue;
          patches.set(rid, { [fid]: srcVal });
        }
        if (patches.size > 0) dispatch({ type: "FILL_CELLS", patches });
        return;
      }

      // Cmd/Ctrl+C — copy anchor cell value, or whole row if no fieldId (row-handle selection)
      if (ev.key === "c" && mod && !ev.shiftKey) {
        if (!sel.selection || sel.selection.size === 0) return;
        const anc = sel.anchor;
        if (!anc || !anc.rowId) return;
        const row = state.master.rows.find((r) => r.id === anc.rowId);
        if (!row) return;
        if (!anc.fieldId) {
          // 整行复制（点行号选整行时 fieldId 为 null）
          if (tab === "master") {
            setRowClipboard({ fields: { ...(row.fields || {}) } });
            clipboardRef.current = null;
            ev.preventDefault();
          }
          return;
        }
        // 单值复制
        const val = row.fields[anc.fieldId] || "";
        clipboardRef.current = { value: val, fieldId: anc.fieldId };
        setRowClipboard(null);
        try { navigator.clipboard.writeText(val); } catch (e) {}
        ev.preventDefault();
        return;
      }

      // Cmd/Ctrl+V — paste whole row or cell value
      // 整行粘贴条件：有整行剪贴板 AND 当前选中的是整行（anchor.fieldId 为 null）
      // 单元格粘贴条件：有单元格剪贴板 AND 当前选中的是单元格（anchor.fieldId 有值）
      if (ev.key === "v" && mod && !ev.shiftKey) {
        if (!sel.selection || sel.selection.size === 0) return;
        ev.preventDefault();
        const anc = sel.anchor;
        if (!anc || !anc.rowId) return;
        if (rowClipboard && tab === "master" && !anc.fieldId) {
          // 整行粘贴：选中整行时，在 anchor 行上方插入新行
          dispatch({ type: "INSERT_ROW", afterId: anc.rowId, where: "above", inherit: rowClipboard.fields });
          return;
        }
        if (!clipboardRef.current) return;
        const { value } = clipboardRef.current;
        const patches = new Map();
        for (const k of sel.selection) {
          const [rid, fid] = k.split("::");
          patches.set(rid, { ...(patches.get(rid) || {}), [fid]: value });
        }
        if (patches.size > 0) dispatch({ type: "FILL_CELLS", patches });
        return;
      }

      // Delete / Backspace — clear selected cells (only in master tab, non-editing context)
      if ((ev.key === "Delete" || ev.key === "Backspace") && tab === "master") {
        if (!sel.selection || sel.selection.size === 0) return;
        const patches = new Map();
        for (const k of sel.selection) {
          const [rid, fid] = k.split("::");
          patches.set(rid, { ...(patches.get(rid) || {}), [fid]: "" });
        }
        if (patches.size > 0) {
          ev.preventDefault();
          dispatch({ type: "FILL_CELLS", patches });
        }
        return;
      }

      // Arrow key navigation (must come AFTER Cmd+Shift+↓ check)
      if (sel.handleKeyNav && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(ev.key)) {
        sel.handleKeyNav(ev);
        return;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [currentViewMeta, state.master.rows, dispatch, tab, rowClipboard, setRowClipboard]);

  // 给"派生视图(分场/角色)"用的右键填充 — 通过 pool.groupOf 锁定本组
  const fillFromCellInPool = (pool, srcRowId, fieldId) => {
    const gk = pool.groupOf(srcRowId);
    const groupRows = pool.rows.filter((r) => pool.groupOf(r.id) === gk);
    const src = groupRows.find((r) => r.id === srcRowId);
    if (!src) return;
    const srcVal = src.fields[fieldId];
    const patches = new Map();
    for (const r of groupRows) {
      if (r.id === srcRowId) continue;
      patches.set(r.id, { [fieldId]: srcVal });
    }
    if (patches.size > 0) dispatch({ type: "FILL_CELLS", patches });
  };
  // 派生视图右键菜单 helper — 填本组 + 插入新场 + 删除/删场
  const makeDerivedMenu = (pool) => (rowId, fieldId) => {
    const gk = pool.groupOf(rowId);
    const groupRows = pool.rows.filter((r) => pool.groupOf(r.id) === gk);
    const row = state.master.rows.find((r) => r.id === rowId);
    const isVirtual = !!(row && row.isVirtual);
    // 继承当前所在分组的 scene(分场表:scene=banner;角色戏份:依赖当前 role 列,不继承)
    const inherit = row ? {
      scene: row.fields?.scene || "",
      ji: row.fields?.ji || "",
    } : {};
    return [
      {
        label: `把此格的值填满本组 (${groupRows.length > 0 ? groupRows.length - 1 : 0} 行)`,
        onClick: () => fillFromCellInPool(pool, rowId, fieldId),
      },
      { separator: true },
      {
        label: "在本行上方加场",
        onClick: () => dispatch({ type: "INSERT_ROW", afterId: rowId, where: "above", inherit }),
      },
      {
        label: "在本行下方加场",
        onClick: () => dispatch({ type: "INSERT_ROW", afterId: rowId, where: "below", inherit }),
      },
      { separator: true },
      isVirtual
        ? {
            label: "真正删除此行",
            danger: true,
            onClick: () => {
              if (confirm("此行为手工新增,将从顺场表彻底删除。继续?")) {
                dispatch({ type: "DELETE_ROW", rowId });
              }
            },
          }
        : {
            label: row?.discarded ? "取消删场" : "标记为删场",
            onClick: () => dispatch({ type: "TOGGLE_DISCARDED", rowId, discarded: !row?.discarded }),
          },
    ];
  };
  const byScCellMenu = useCellMenu(makeDerivedMenu(byScenePool));
  const byRoCellMenu = useCellMenu(makeDerivedMenu(byRolePool));

  // Switching tabs clears stale selections of other views.
  useEffect(() => {
    if (tab !== "master")  masterSel.clear();
    if (tab !== "byScene") byScSel.clear();
    if (tab !== "byRole")  byRoSel.clear();
    if (tab !== "bigPlan") bpSel.clear();
    if (tab !== "production") ppSel.clear();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // ⌘A selects all visible cells; Esc clears — only on coloring tabs.
  // (fill-down/fill-right shortcuts removed — use cell right-click menu instead)
  useEffect(() => {
    if (!currentViewMeta) return;
    const onKey = (e) => {
      const active = document.activeElement;
      const isEditing = active && (
        active.tagName === "INPUT" ||
        active.tagName === "TEXTAREA" ||
        active.isContentEditable
      );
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

  // Fill-down / fill-right based on the current selection.
  //
  // Important: in views with sub-groups (分场表 by scene, 角色戏份 by role,
  // 大计划 by day), filling must NOT cross group boundaries. We honour
  // currentViewMeta.groupOf(rowId) so each (group × column) is its own
  // independent fill bucket: the topmost selected cell in that bucket is the
  // source, the rest are overwritten. 顺场表 / 销场 use a single global
  // bucket (groupOf returns "_all_") so they fill straight through.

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

  // Counts for tab badges
  const tabCounts = useMemo(() => {
    if (!profile) return {};
    const active = state.master.rows.filter((r) => !r.discarded);
    const sceneGroups = new Set(active.map((r) => r.fields.scene || "(未填写场景)"));
    const roleColumns = profile.columns.filter((c) => c.type === "role");
    const rolesWithScenes = roleColumns.filter((col) =>
      active.some((r) => !!r.fields[col.id])
    ).length;
    const rolesWithSchedule = roleColumns.filter((col) => {
      const entry = _rsFind(state.roleSchedule.roles, col.label);
      return entry && (entry.segments || []).length > 0;
    }).length;
    return {
      master:      state.master.rows.length,
      byScene:     sceneGroups.size,
      byRole:      rolesWithScenes,
      roleSched:   rolesWithSchedule,
      bigPlan:     state.schedule.groups.length,
      screenplay:  active.length,
      production:  state.schedule.groups.length,
    };
  }, [state.master, state.schedule, state.roleSchedule, profile]);

  const onExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      // make sure latest state is saved before exporting
      await apiPost("/api/master", state.master);
      await apiPost("/api/schedule", state.schedule);
      const result = await apiPost("/api/export", {});
      await triggerDownload(result.filename);
      setToast({
        message: `已导出 → ${result.filename}`,
        action: {
          label: "打开所在文件夹",
          onClick: () => apiPost("/api/open-folder", {}).catch(() => {}),
        },
      });
    } catch (err) {
      setToast({ message: `导出失败：${String(err)}`, action: null });
    } finally {
      setExporting(false);
    }
  };

  const statusCounts = useMemo(() => {
    const counts = {};
    STATUS_OPTIONS.forEach((o) => { counts[o.value] = 0; });
    const rows = (state.master && state.master.rows) || [];
    const ss = (state.schedule && state.schedule.sceneState) || {};
    rows.forEach((r) => {
      if (r.discarded) { counts["删场"]++; return; }
      const s = (ss[r.id] || {}).status || "未拍";
      if (counts[s] !== undefined) counts[s]++;
    });
    return counts;
  }, [state.master, state.schedule]);

  if (startMode === "projects" || firstRun || showProjectPicker) {
    return <ProjectPickerPage
      isFirstRun={firstRun}
      onEntered={bootstrapWorkspace}
      onClose={firstRun || startMode === "projects" ? null : () => setShowProjectPicker(false)}
      onImportCurrent={() => {
        setShowProjectPicker(false);
        setShowImport(true);
      }}
    />;
  }

  if (bootstrapError) {
    return (
      <div style={{ padding: 40, color: "var(--ink)", fontFamily: "var(--font-body)" }}>
        <h2 style={{ color: "#b91c1c" }}>启动失败</h2>
        <pre style={{
          background: "var(--bg-shade)", padding: 16, borderRadius: 6,
          fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--ink-2)",
        }}>{bootstrapError}</pre>
        <p style={{ color: "var(--ink-3)" }}>
          请确认 workspace/ 目录下有 master.json / schedule.json / profile.json。
          如缺失，请重跑导入脚本。
        </p>
      </div>
    );
  }

  if (!profile || !splashTimerDone) {
    const countdown = Math.max(0, splashSeconds);
    const posClass = "";
    return (
      <div className={`boot-loader ${posClass}`}>
        <img className={`boot-bg-img ${splash.cls}`} src={splash.src} alt="" />
        <div className="boot-vignette" />
        <div className="boot-stage">
          <div className="boot-mark">
            <span className="boot-char">影</span>
            <span className="boot-dot">·</span>
            <span className="boot-char">统</span>
            <span className="boot-shimmer" />
          </div>
          <div className="boot-stage-right">
            <div className="boot-tag-bottom">影视统筹工作台</div>
            <div className="boot-stage-row">
              <div className="boot-progress"><span /></div>
              <div className="boot-text">
                {!profile ? "加载中…" : `即将进入 ${countdown}`}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!visitedTabsRef.current.has(tab)) visitedTabsRef.current.add(tab);

  const renderTabContent = (tabId) => {
    switch (tabId) {
      case "master":
        return (
          <div className="view-root">
            <div className="status-highlight-bar">
              <span className="status-highlight-label">共 <b>{(state.master.rows || []).length}</b> 场</span>
              <button
                className={`status-hl-btn${highlightStatus.length === 0 ? " active" : ""}`}
                onClick={() => setHighlightStatus([])}
              >全部</button>
              {STATUS_OPTIONS.map((opt) => {
                const isOn = highlightStatus.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    className={`status-hl-btn hl-bg-${opt.className}${isOn ? " active" : ""}`}
                    onClick={() => setHighlightStatus(isOn
                      ? highlightStatus.filter((v) => v !== opt.value)
                      : [...highlightStatus, opt.value]
                    )}
                  >
                    {opt.label} <span className="hl-count">{statusCounts[opt.value] || 0}</span>
                  </button>
                );
              })}
              {highlightStatus.length > 1 && (
                <button className="status-hl-btn" onClick={() => setHighlightStatus([])} title="清除所有高亮">清除</button>
              )}
            </div>
            <MasterTable
              master={state.master}
              profile={profile}
              setProfile={setProfile}
              dispatch={dispatch}
              onShowConfirm={setConfirmModal}
              selection={masterSel}
              schedule={state.schedule}
              highlightStatus={highlightStatus}
              rowClipboard={rowClipboard}
              onCopyRow={handleCopyRow}
              onPasteRow={handlePasteRow}
            />
          </div>
        );
      case "byScene":
        return (
          <Fragment>
            {byScCellMenu.node}
            <GroupedReadonlyTable
              master={{ ...state.master, locationStatus: state.locationStatus }}
              profile={profile}
              mode="byScene"
              defaultExpanded={false}
              viewKey="byScene"
              viewStyles={state.viewStyles}
              dispatch={dispatch}
              selection={byScSel}
              onContextFill={byScCellMenu.onContextFill}
              addGroupRef={bySceneAddGroupRef}
            />
          </Fragment>
        );
      case "byRole":
        return (
          <Fragment>
            {byRoCellMenu.node}
            <GroupedReadonlyTable
              master={state.master}
              profile={profile}
              mode="byRole"
              defaultExpanded={false}
              viewKey="byRole"
              viewStyles={state.viewStyles}
              dispatch={dispatch}
              selection={byRoSel}
              onContextFill={byRoCellMenu.onContextFill}
            />
          </Fragment>
        );
      case "roles":
        return (
          <RolesView
            profile={profile}
            master={state.master}
            schedule={state.schedule}
            roleSchedule={state.roleSchedule}
            dispatch={dispatch}
            parserStatus={parserStatus}
            zoom={tableZoom}
            onZoom={setTableZoom}
          />
        );
      case "bigPlan":
        return (
          <BigPlanView
            master={state.master}
            schedule={state.schedule}
            roleSchedule={state.roleSchedule}
            profile={profile}
            dispatch={dispatch}
            onShowConfirm={setConfirmModal}
            viewStyles={state.viewStyles}
            bpSelection={bpSel}
            onToast={setToast}
            bpCollapseSignal={bpCollapseSignal}
            showExportModal={showBpExportModal}
            onCloseExportModal={() => setShowBpExportModal(false)}
          />
        );
      case "screenplay":
        return (
          <ScreenplayView
            master={state.master}
            schedule={state.schedule}
            profile={profile}
            dispatch={dispatch}
            onShowConfirm={setConfirmModal}
            selection={masterSel}
          />
        );
      case "synopsis":
        return (
          <SynopsisView
            master={state.master}
            profile={profile}
            roleSchedule={state.roleSchedule}
            schedule={state.schedule}
            projectName={profile?.projectName || "项目"}
          />
        );
      case "production":
        return (
          <ProductionProgressView
            master={state.master}
            schedule={state.schedule}
            profile={profile}
            productionReports={state.productionReports}
            viewStyles={state.viewStyles}
            ppSelection={ppSel}
            dispatch={dispatch}
            onShowConfirm={setConfirmModal}
          />
        );
      case "timeTunnel":
        return (
          <TimeTunnelView
            master={state.master}
            profile={profile}
            roleSchedule={state.roleSchedule}
            productionReports={state.productionReports}
            currentSchedule={state.schedule}
          />
        );
      case "callSheet":
        return (
          <CallSheetView
            master={state.master}
            schedule={state.schedule}
            profile={profile}
            roleSchedule={state.roleSchedule}
            productionReports={state.productionReports}
            dispatch={dispatch}
            setProfile={setProfile}
            onToast={setToast}
          />
        );
      case "help":
        return <HelpView />;
      case "dashboard":
        return (
          <DashboardView
            roleSchedule={state.roleSchedule}
            master={state.master}
            schedule={state.schedule}
            profile={profile}
            locationStatus={state.locationStatus}
            productionReports={state.productionReports}
            viewStyles={state.viewStyles}
            dispatch={dispatch}
            setTab={setTab}
            zoom={tableZoom}
            onZoom={setTableZoom}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div
      className={`app ${currentViewMeta && currentViewMeta.selection.isDragging ? "is-selecting" : ""}`}
      style={appBgUrl ? { "--app-bg": `url("${appBgUrl}")` } : undefined}
    >
      <div className="toolbar">
        <div className="brand">
          <span className="brand-mark">影 · 统</span>
          <span className="brand-sub">{profile.projectName}</span>
        </div>
        <div className="tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`tab ${tab === t.id ? "active" : ""}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              <span className="tab-meta">{tabCounts[t.id] ?? ""}</span>
            </button>
          ))}
        </div>
        <div className="toolbar-actions">
          {/* 工具 下拉 */}
          <div className="toolbar-dropdown">
            <button
              ref={toolsBtnRef}
              className={`toolbar-dropdown-btn${openDropdown === "tools" ? " open" : ""}`}
              onClick={() => {
                if (openDropdown === "tools") { setOpenDropdown(null); return; }
                const r = toolsBtnRef.current.getBoundingClientRect();
                setDropdownPos({ top: r.bottom + 6, right: window.innerWidth - r.right });
                setOpenDropdown("tools");
              }}
            >
              工具 <span className="toolbar-dropdown-chevron">▾</span>
            </button>
          </div>
          {/* 档案 下拉 */}
          <div className="toolbar-dropdown">
            <button
              ref={archiveBtnRef}
              className={`toolbar-dropdown-btn${openDropdown === "archive" ? " open" : ""}`}
              onClick={() => {
                if (openDropdown === "archive") { setOpenDropdown(null); return; }
                const r = archiveBtnRef.current.getBoundingClientRect();
                setDropdownPos({ top: r.bottom + 6, right: window.innerWidth - r.right });
                setOpenDropdown("archive");
              }}
            >
              档案 <span className="toolbar-dropdown-chevron">▾</span>
            </button>
          </div>
          <button
            className="icon-btn primary"
            onClick={onExport}
            disabled={exporting}
            title="导出当前状态为新 xlsx"
          >
            {exporting ? "导出中…" : "导出套表"}
          </button>
          <button
            className={`icon-btn${tab === "help" ? " active" : ""}`}
            onClick={() => setTab("help")}
            title="帮助"
          >❓ 帮助</button>
        </div>
      </div>

      {/* 工具/档案 下拉面板 — fixed 定位，脱离所有 stacking context */}
      {openDropdown === "tools" && (
        <div className="toolbar-dropdown-panel open" style={{ position: "fixed", top: dropdownPos.top, right: dropdownPos.right }}>
          <button className="toolbar-sub-btn" onClick={() => { setShowMap(true); setOpenDropdown(null); }}>
            <span className="sub-icon">🗺️</span><span className="sub-label">地图</span>
          </button>
          <button className="toolbar-sub-btn" onClick={() => { setShowStoryline(true); setOpenDropdown(null); }}>
            <span className="sub-icon">📖</span><span className="sub-label">故事线</span>
          </button>
          <button className="toolbar-sub-btn" onClick={() => { setShowAlmanac(true); setOpenDropdown(null); }}>
            <span className="sub-icon">📅</span><span className="sub-label">黄历</span>
          </button>
        </div>
      )}
      {openDropdown === "archive" && (
        <div className="toolbar-dropdown-panel open" style={{ position: "fixed", top: dropdownPos.top, right: dropdownPos.right }}>
          <button className="toolbar-sub-btn" onClick={() => { setTab("timeTunnel"); setOpenDropdown(null); }}>
            <span className="sub-icon">🎞</span><span className="sub-label">时空隧道</span>
          </button>
          <div className="toolbar-dropdown-divider" />
          <button className="toolbar-sub-btn" onClick={() => { setShowVersions(true); setOpenDropdown(null); }}>
            <span className="sub-icon">🗂</span><span className="sub-label">版本</span>
          </button>
          <button className="toolbar-sub-btn" onClick={() => { setShowProjectPicker(true); setOpenDropdown(null); }}>
            <span className="sub-icon">📂</span><span className="sub-label">项目</span>
          </button>
        </div>
      )}

      <PaletteBar
        viewLabel={currentViewMeta?.label}
        count={currentViewMeta?.selection.count ?? 0}
        onApplyBg={currentViewMeta ? (value) => applyColor("bg", value) : null}
        onApplyFg={currentViewMeta ? (value) => applyColor("fg", value) : null}
        onClearStyle={currentViewMeta ? clearColor : null}
        onClearSelection={currentViewMeta ? () => currentViewMeta.selection.clear() : null}
        onSelectAll={currentViewMeta ? () => currentViewMeta.selection.selectAll() : null}
        zoom={(tab === "dashboard" || tab === "roles") ? null : tableZoom}
        onZoom={(tab === "dashboard" || tab === "roles") ? null : setTableZoom}
        extraActions={tab === "byScene" ? (
          <button className="icon-btn primary" onClick={() => bySceneAddGroupRef.current?.()}>+ 新增分组</button>
        ) : tab === "bigPlan" ? <>
          <button
            className={`icon-btn${state.viewStyles?.hideStatusSuffix ? " active" : ""}`}
            onClick={() => dispatch({ type: "PATCH_VIEW_STYLES", patch: { hideStatusSuffix: !state.viewStyles?.hideStatusSuffix } })}
            title={state.viewStyles?.hideStatusSuffix ? "显示场号状态标注（甩/补/重/增）" : "隐藏场号状态标注（甩/补/重/增）"}
          >{state.viewStyles?.hideStatusSuffix ? "显示状态标注" : "隐藏状态标注"}</button>
          <button className="icon-btn primary" onClick={() => setShowBpExportModal(true)} title="导出大计划为 Excel">↓ 导出大计划</button>
        </> : tab === "production" ? <>
          <button
            className={`icon-btn${state.viewStyles?.hideStatusSuffix ? " active" : ""}`}
            onClick={() => dispatch({ type: "PATCH_VIEW_STYLES", patch: { hideStatusSuffix: !state.viewStyles?.hideStatusSuffix } })}
            title={state.viewStyles?.hideStatusSuffix ? "显示销场场号补/重标注" : "隐藏销场场号补/重标注"}
          >{state.viewStyles?.hideStatusSuffix ? "显示补/重标注" : "隐藏补/重标注"}</button>
        </> : null}
      />

      <div className="main" style={tableZoom !== 100 ? { zoom: tableZoom / 100 } : undefined}>
        {Array.from(visitedTabsRef.current).map(t => (
          <div key={t} className="tab-panel" style={{ display: t === tab ? undefined : "none" }}>
            <TabErrorBoundary tabId={t}>
              {renderTabContent(t)}
            </TabErrorBoundary>
          </div>
        ))}
      </div>

      {confirmModal && (
        <ConfirmModal
          {...confirmModal}
          onClose={() => setConfirmModal(null)}
        />
      )}

      {toast && (
        <Toast
          {...toast}
          onClose={() => setToast(null)}
        />
      )}


      {showImport && (
        <ImportSourceModal
          onClose={() => setShowImport(false)}
          onDone={(summary) => {
            setShowImport(false);
            setToast({
              message: `已导入《${summary.projectName}》 · ${summary.rowCount} 场 · ${summary.roleColumnCount} 角色。页面将刷新以加载新数据。`,
              action: { label: "立即刷新", onClick: () => window.location.reload() },
            });
            // auto-reload after a short moment so the user sees the toast
            setTimeout(() => window.location.reload(), 1500);
          }}
        />
      )}
      {showVersions && (
        <VersionsDrawer
          onClose={() => setShowVersions(false)}
          onSwitched={() => {
            setShowVersions(false);
            setToast({
              message: "已切换版本，页面将刷新以加载对应的数据。",
              action: { label: "立即刷新", onClick: () => window.location.reload() },
            });
            setTimeout(() => window.location.reload(), 1200);
          }}
        />
      )}
      {showMap && (
        <MapModal
          master={state.master}
          profile={profile}
          amapJsKey={amapJs.key}
          amapJsSecret={amapJs.secret}
          carRatio={profile?.carRatio || 1.4}
          onClose={() => setShowMap(false)}
          onToast={setToast}
        />
      )}
      {showStoryline && (
        <StorylineModal onClose={() => setShowStoryline(false)} />
      )}
      {showAlmanac && (
        <AlmanacModal
          schedule={state.schedule}
          master={state.master}
          profile={profile}
          roleSchedule={state.roleSchedule}
          onClose={() => setShowAlmanac(false)}
        />
      )}

      <SceneSearchWidget rows={state.master.rows || []} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// RouteCalculatorModal — 路线计算器弹窗
// ---------------------------------------------------------------------------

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
    if (!q.trim()) { setSearchResults([]); return; }
    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await fetch(`/api/place_search?q=${encodeURIComponent(q)}&city=厦门市`);
        const data = await r.json();
        if (data.ok) setSearchResults((data.results || []).slice(0, 8));
      } catch {}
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
          subtitle: loc,
        });
      }
    }
    return entries;
  }, [sceneLocationMap]);

  return (
    <div className="candidate-panel" ref={panelRef}>
      <div className="candidate-panel-search">
        <input
          type="text"
          placeholder="搜索地址（高德POI联想）..."
          value={searchText}
          onChange={(e) => { setSearchText(e.target.value); doSearch(e.target.value); }}
          autoFocus
        />
      </div>

      {searchText.trim() && (
        <div className="candidate-section">
          <div className="candidate-section-title">搜索结果</div>
          {searching && <div className="candidate-item"><span style={{color:"var(--ink-3)"}}>搜索中...</span></div>}
          {!searching && searchResults.length === 0 && <div className="candidate-item"><span style={{color:"var(--ink-3)"}}>无结果</span></div>}
          {searchResults.map((r) => {
            const item = { id: `manual::${r.location || r.name}`, type: "manual", name: r.name, address: r.address || r.name, location: r.location };
            return (
              <div key={item.id} className={`candidate-item${isSelected(item) ? " selected" : ""}`} onClick={() => handleClick(item)}>
                {mode === "origin" ? <span className="check">{isSelected(item) ? "✓" : ""}</span> : <span className="radio" />}
                <div className="candidate-item-info">
                  <div className="candidate-item-name">{r.name}</div>
                  <div className="candidate-item-sub">{r.address || ""}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!searchText.trim() && (
        <>
          {lodgings.length > 0 && (
            <div className="candidate-section">
              <div className="candidate-section-title">驻地</div>
              {lodgings.map((ldg, i) => {
                const item = { id: `lodging::${i}`, type: "lodging", name: ldg.alias || ldg.name || `驻地${i+1}`, address: ldg.address || "" };
                return (
                  <div key={item.id} className={`candidate-item${isSelected(item) ? " selected" : ""}`} onClick={() => handleClick(item)}>
                    {mode === "origin" ? <span className="check">{isSelected(item) ? "✓" : ""}</span> : <span className="radio" />}
                    <div className="candidate-item-info">
                      <div className="candidate-item-name">{item.name}</div>
                      <div className="candidate-item-sub">{item.address}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {dayLocations && dayLocations.length > 0 && (
            <div className="candidate-section">
              <div className="candidate-section-title">📍 当天拍摄地</div>
              {dayLocations.map((loc, i) => {
                const addr = loc.actualAddress || loc.mainName || "";
                const names = loc.sceneNames || (loc.sceneName ? [loc.sceneName] : []);
                const label = names.length > 0 ? `${names.join(" / ")}（${addr}）` : addr;
                const item = { id: `dayloc::${i}`, type: "location", name: label, address: addr, sceneNames: names };
                return (
                  <div key={item.id} className={`candidate-item candidate-item-day${isSelected(item) ? " selected" : ""}`} onClick={() => handleClick(item)}>
                    {mode === "origin" ? <span className="check">{isSelected(item) ? "✓" : ""}</span> : <span className="radio" />}
                    <div className="candidate-item-info">
                      <div className="candidate-item-name">{label}</div>
                      <div className="candidate-item-sub">{addr}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="candidate-section">
            <div className="candidate-section-title">全部拍摄地</div>
            {locationEntries.map((item) => (
              <div key={item.id} className={`candidate-item${isSelected(item) ? " selected" : ""}`} onClick={() => handleClick(item)}>
                {mode === "origin" ? <span className="check">{isSelected(item) ? "✓" : ""}</span> : <span className="radio" />}
                <div className="candidate-item-info">
                  <div className="candidate-item-name">{item.name}</div>
                  <div className="candidate-item-sub">{item.subtitle || item.address || ""}</div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function RouteCalculatorModal({ locationIndex, lodgings, sceneLocationMap, dayLocations, carRatio, initialOrigins, initialDest, onSave, onClose }) {
  const [origins, setOrigins] = useState(initialOrigins || []);
  const [destination, setDestination] = useState(initialDest || null);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showPanel, setShowPanel] = useState(null);
  const [generatedText, setGeneratedText] = useState("");
  const [copied, setCopied] = useState(false);

  const zhOrd = (n) => "一二三四五六七八九十".charAt(n) || String(n + 1);

  const generateText = (pairs) => {
    if (!destination || !pairs || pairs.length === 0) { setGeneratedText(""); return; }
    const distParts = pairs
      .filter((p) => !p.error)
      .map((p) => `${p.originName}（${p.originAlias || ""}）距离拍摄现场${p.distance_km}km，车程${p.duration_minutes}分钟`);
    const text = `第${zhOrd(locationIndex)}拍摄现场：${destination.name}（${distParts.join("；")}）`;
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
          body: JSON.stringify({ originVenue: originAddr, destVenue: destAddr, carRatio: carRatio || 1.4 }),
        });
        const text = await r.text();
        let data;
        try { data = JSON.parse(text); } catch { pairs.push({ originName: origin.name, originAlias: origin.name, originType: origin.type, error: `服务器返回非JSON (HTTP ${r.status})` }); continue; }
        if (r.ok && data.ok) {
          pairs.push({ originName: origin.name, originAlias: origin.name, originType: origin.type, distance_km: data.distance_km, duration_minutes: data.adjusted_minutes, raw_minutes: data.duration_minutes, car_ratio: data.car_ratio });
        } else {
          pairs.push({ originName: origin.name, originAlias: origin.name, originType: origin.type, error: data.reason || "计算失败" });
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
      sceneName: (destination.sceneNames && destination.sceneNames[0]) || "",
      sceneIds: [],
      lodgingDistances: (results || [])
        .filter((p) => p.originType === "lodging" && !p.error)
        .map((p) => ({ distance_km: p.distance_km, duration_minutes: p.duration_minutes })),
      transitionFromPrev: (() => {
        const t = (results || []).find((p) => p.originType === "location" && !p.error);
        return t ? { fromName: t.originName, distance_km: t.distance_km, duration_minutes: t.duration_minutes } : null;
      })(),
      _allDistances: results || [],
    };
    onSave(loc);
  };

  const handleCopy = () => {
    if (!generatedText) return;
    navigator.clipboard.writeText(generatedText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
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

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal route-calc-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
          <h3 style={{margin:0,fontSize:15}}>路线计算 — 第{zhOrd(locationIndex)}拍摄现场</h3>
          <button className="icon-btn" onClick={onClose} style={{fontSize:16,padding:"2px 6px"}}>✕</button>
        </div>

        {/* 起点 */}
        <div className="route-calc-section">
          <div className="route-calc-label"><span className="badge origin">起</span> 起点（可多选）</div>
          <div className="route-calc-input-area" onClick={() => setShowPanel(showPanel === "origin" ? null : "origin")}>
            {origins.length === 0 && <span className="placeholder">点击选择起点...</span>}
            {origins.map((o) => (
              <span key={o.id} className={`route-calc-tag ${o.type}`}>
                {o.name}
                <span className="tag-remove" onClick={(e) => { e.stopPropagation(); setOrigins(origins.filter((x) => x.id !== o.id)); setResults(null); }}>×</span>
              </span>
            ))}
            <span className="route-calc-add-btn">+</span>
          </div>
          {showPanel === "origin" && (
            <RouteCandidatePanel
              mode="origin"
              lodgings={lodgings}
              sceneLocationMap={sceneLocationMap}
              dayLocations={dayLocations}
              selected={origins}
              onSelect={(item) => { setOrigins([...origins, item]); setResults(null); }}
              onDeselect={(item) => { setOrigins(origins.filter((x) => x.id !== item.id)); setResults(null); }}
              onClose={() => setShowPanel(null)}
            />
          )}
        </div>

        {/* 终点 */}
        <div className="route-calc-section">
          <div className="route-calc-label"><span className="badge dest">终</span> 终点（单选）</div>
          <div className="route-calc-input-area" onClick={() => setShowPanel(showPanel === "dest" ? null : "dest")}>
            {!destination && <span className="placeholder">点击选择终点...</span>}
            {destination && (
              <span className={`route-calc-tag ${destination.type}`}>
                {destination.name}
                <span className="tag-remove" onClick={(e) => { e.stopPropagation(); setDestination(null); setResults(null); }}>×</span>
              </span>
            )}
          </div>
          {showPanel === "dest" && (
            <RouteCandidatePanel
              mode="dest"
              lodgings={lodgings}
              sceneLocationMap={sceneLocationMap}
              dayLocations={dayLocations}
              selected={destination}
              onSelect={(item) => { setDestination(item); setResults(null); setGeneratedText(""); }}
              onDeselect={() => { setDestination(null); setResults(null); }}
              onClose={() => setShowPanel(null)}
            />
          )}
        </div>

        {/* 操作按钮 */}
        <div className="route-calc-actions-row">
          <button className="icon-btn primary" onClick={calculateDistances} disabled={loading || !destination || origins.length === 0}>
            {loading ? "计算中..." : "计算距离"}
          </button>
          <button className="icon-btn" onClick={handleClear}>清空选择</button>
          <button className="icon-btn" onClick={handleSwap}>↔ 互换</button>
        </div>

        {/* 计算结果 */}
        {results && results.length > 0 && (
          <div className="route-results">
            {results.map((p, i) => (
              <div key={i} className={`route-result-item${p.error ? " error" : ""}`}>
                <span>{p.originName} → {destination?.name || ""}</span>
                <span className="spacer" />
                {p.error
                  ? <span>{p.error}</span>
                  : <span className="dist-val">
                      {p.distance_km}km / 车程{p.duration_minutes}分钟
                      {p.raw_minutes != null && p.car_ratio != null && p.raw_minutes !== p.duration_minutes && (
                        <span className="dist-formula">（{p.raw_minutes}min × {p.car_ratio} = {p.duration_minutes}min）</span>
                      )}
                    </span>
                }
              </div>
            ))}
          </div>
        )}

        {/* 生成文案 */}
        {generatedText && (
          <div className="generated-text-box">{generatedText}</div>
        )}

        {/* 底部操作 */}
        <div className="route-calc-footer">
          <button className="icon-btn primary" onClick={handleConfirm} disabled={!destination || !results}>
            ✓ 确认添加
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// CallSheetView — 拍摄通告
// ---------------------------------------------------------------------------
// Strategy: pick a shooting day, fill in 出发/化妆 + auto-compute distances
// from each profile.lodgings entry to that day's primary location, then
// export to a templated xlsx via /api/callsheet/export.

// Translate a raw API error string into a short user-facing hint.
function _distErrHint(err) {
  if (!err) return "";
  if (err.includes("未配置 amap_api_key")) return "（未配置高德 API Key）";
  if (err.includes("起点定位失败") || err.includes("终点定位失败")) {
    // Extract the inner reason if present
    const m = err.match(/定位失败[:：]\s*(.+)/);
    const inner = m ? m[1] : "";
    if (inner.includes("未找到") || inner.includes("no result") || inner.includes("0 result"))
      return "（地址无法定位，建议填写更精确的地址）";
    return `（${inner || "地址无法识别"}）`;
  }
  if (err.includes("起点或终点为空")) return "（地址为空）";
  return `（${err.slice(0, 30)}）`;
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
  const mdFileRef  = useRef(null);
  const containerRef = useRef(null);
  const scriptBodyRef = useRef(null);

  // Load persisted files on mount
  useEffect(() => {
    fetch("/api/storyline/files")
      .then((r) => r.json())
      .then((d) => {
        if (d.image) { setImgSrc(d.image + "?t=" + Date.now()); setImgName(d.imageName || ""); }
        if (d.script) { setMdText(d.script); setMdName(d.scriptName || "script.md"); }
      })
      .catch(() => {});
  }, []);

  const uploadImage = async (file) => {
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await fetch("/api/storyline/upload_image", { method: "POST", body: fd });
      const d = await r.json();
      if (d.ok) { setImgSrc(d.url + "?t=" + Date.now()); setImgName(d.name); setScale(1); }
    } catch {}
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
    } catch {}
    setUploading(false);
  };

  const onWheel = (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setScale((s) => Math.min(8, Math.max(0.2, s - e.deltaY * 0.002)));
  };
  const zoomIn    = () => setScale((s) => Math.min(8, +(s * 1.25).toFixed(2)));
  const zoomOut   = () => setScale((s) => Math.max(0.2, +(s / 1.25).toFixed(2)));
  const zoomReset = () => setScale(1);

  // Parse MD into structured sections for sidebar + rendering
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
        curSection = { type: "h2", title: line.slice(3).trim(), anchor: `h-${i}`, lines: [], parent: sections.filter(s => s.type === "h1").slice(-1)[0] };
        sections.push(curSection);
      } else {
        if (curSection) curSection.lines.push({ i, text: line });
        else sections.push({ type: "text", lines: [{ i, text: line }], anchor: `h-${i}` });
      }
    }
    return sections;
  }, [mdText]);

  // Sidebar items: h1 + h2 only
  const sidebarItems = useMemo(() =>
    mdSections.filter(s => s.type === "h1" || s.type === "h2"),
  [mdSections]);

  // Search: filter sections whose content matches
  const searchLower = searchQuery.toLowerCase().trim();
  const matchedAnchors = useMemo(() => {
    if (!searchLower) return new Set();
    const set = new Set();
    mdSections.forEach(s => {
      const haystack = (s.title || "") + " " + (s.lines || []).map(l => l.text).join(" ");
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
      return <>{text.slice(0, idx)}<mark className="sl-highlight">{text.slice(idx, idx + searchLower.length)}</mark>{text.slice(idx + searchLower.length)}</>;
    };

    if (s.type === "h1") return (
      <div key={s.anchor} data-anchor={s.anchor} className={`sl-h1-block ${isMatch ? "sl-match" : ""}`}>
        <h1 className="sl-h1">{highlight(s.title)}</h1>
      </div>
    );
    if (s.type === "h2") return (
      <div key={s.anchor} data-anchor={s.anchor} className={`sl-h2-block ${isMatch ? "sl-match" : ""}`}>
        <h2 className="sl-h2">{highlight(s.title)}</h2>
        {s.lines.map((l) => renderLine(l.i, l.text, highlight))}
      </div>
    );
    return (
      <div key={s.anchor} data-anchor={s.anchor}>
        {s.lines.map((l) => renderLine(l.i, l.text, highlight))}
      </div>
    );
  };

  const renderLine = (i, line, highlight) => {
    if (line.startsWith("### "))   return <h3 key={i} className="sl-h3">{highlight(line.slice(4))}</h3>;
    if (line.startsWith("> **") && line.includes("**：")) {
      // scene header: > **场景头**：xxx
      const inner = line.slice(2);
      return <div key={i} className="sl-scene-head">{highlight(inner.replace(/\*\*/g, ""))}</div>;
    }
    if (line.startsWith("> ")) {
      const inner = line.slice(2);
      // bold speaker: **Name**："..."
      const speakerMatch = inner.match(/^\*\*(.+?)\*\*[（(：:]/);
      if (speakerMatch) {
        return <div key={i} className="sl-dialogue">
          <span className="sl-speaker">{speakerMatch[1]}</span>
          <span className="sl-speech">{highlight(inner.replace(/\*\*(.+?)\*\*/g, "$1"))}</span>
        </div>;
      }
      return <blockquote key={i} className="sl-blockquote">{highlight(inner.replace(/\*\*(.+?)\*\*/g, "$1"))}</blockquote>;
    }
    if (line.startsWith("---"))    return <hr key={i} className="sl-hr" />;
    if (line.trim() === "")        return <div key={i} className="sl-spacer" />;
    if (line.startsWith("<a "))    return null;
    return <p key={i} className="sl-p">{highlight(line)}</p>;
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal storyline-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="storyline-head">
          <div className="storyline-tabs">
            <button className={`storyline-tab ${tab === "image" ? "active" : ""}`} onClick={() => setTab("image")}>🖼 故事线图</button>
            <button className={`storyline-tab ${tab === "script" ? "active" : ""}`} onClick={() => setTab("script")}>📄 剧本</button>
          </div>
          <div className="storyline-head-actions">
            {tab === "image" && (<>
              <button className="icon-btn" onClick={zoomOut}>－</button>
              <span className="storyline-zoom-label">{Math.round(scale * 100)}%</span>
              <button className="icon-btn" onClick={zoomIn}>＋</button>
              <button className="icon-btn" onClick={zoomReset}>1:1</button>
              <button className="icon-btn" disabled={uploading} onClick={() => imgFileRef.current?.click()}>
                {uploading ? "上传中…" : "📁 上传图片"}
              </button>
              <input ref={imgFileRef} type="file" accept="image/*" style={{ display: "none" }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadImage(f); e.target.value = ""; }} />
            </>)}
            {tab === "script" && (<>
              <input
                className="sl-search-input"
                placeholder="搜索…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && <span className="sl-search-count">{matchedAnchors.size} 处</span>}
              <button className="icon-btn" disabled={uploading} onClick={() => mdFileRef.current?.click()}>
                {uploading ? "上传中…" : "📁 上传剧本 (.md)"}
              </button>
              <input ref={mdFileRef} type="file" accept=".md,text/markdown,text/plain" style={{ display: "none" }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadScript(f); e.target.value = ""; }} />
            </>)}
            <button className="icon-btn" onClick={onClose}>✕</button>
          </div>
        </div>

        {/* Body */}
        <div className="storyline-body">
          {tab === "image" && (
            <div className="storyline-img-wrap" ref={containerRef} onWheel={onWheel}>
              {imgSrc ? (
                <div className="storyline-img-scaler" style={{ transform: `scale(${scale})`, transformOrigin: "top left" }}>
                  <img src={imgSrc} alt={imgName} className="storyline-img" draggable={false} />
                </div>
              ) : (
                <div className="storyline-empty" onClick={() => imgFileRef.current?.click()}>
                  <div className="storyline-empty-icon">🖼</div>
                  <div>点击上传故事线图（PNG / JPG）</div>
                  <div className="storyline-empty-hint">支持 Ctrl/⌘ + 滚轮缩放，或使用上方 ＋ / － 按钮</div>
                </div>
              )}
            </div>
          )}

          {tab === "script" && (
            <div className="storyline-script-layout">
              {/* Sidebar */}
              <div className="sl-sidebar">
                {mdName && <div className="sl-sidebar-filename">{mdName}</div>}
                {sidebarItems.length === 0 && <div className="sl-sidebar-empty">上传剧本后显示目录</div>}
                {sidebarItems.map((s) => (
                  <button
                    key={s.anchor}
                    className={`sl-sidebar-item sl-sidebar-${s.type} ${activeAnchor === s.anchor ? "active" : ""} ${searchLower && matchedAnchors.has(s.anchor) ? "sl-sidebar-match" : ""}`}
                    onClick={() => scrollToAnchor(s.anchor)}
                    title={s.title}
                  >
                    {s.title}
                  </button>
                ))}
              </div>
              {/* Content */}
              <div className="sl-script-body" ref={scriptBodyRef}>
                {mdText ? (
                  <div className="sl-script-content">
                    {mdSections.map(renderSection)}
                  </div>
                ) : (
                  <div className="storyline-empty" onClick={() => mdFileRef.current?.click()}>
                    <div className="storyline-empty-icon">📄</div>
                    <div>点击上传剧本文件（.md）</div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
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
  const markerByKeyRef = useRef(new Map());

  const venuePairs = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const r of master.rows || []) {
      if (r.discarded) continue;
      const f = r.fields || {};
      const main = (f.scene || "").trim();
      const actual = (f.location || "").trim();
      if (!actual) continue;
      const key = `${main}\u0001${actual}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind: "scene", mainName: main || actual, actualAddress: actual });
    }
    return out;
  }, [master.rows]);

  const lodgingPairs = useMemo(() => {
    const seen = new Set();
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
    const seen = new Set();
    for (const r of resolvedByCoord) {
      if (r.kind !== "scene") continue;
      const address = r.address || r.poiName || "";
      for (const label of r.aliases || []) {
        const clean = (label || "").trim();
        if (!clean) continue;
        const key = `${clean}\u0001${address}\u0001${r.key}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          key,
          groupKey: r.key,
          label: clean,
          address,
          aliases: r.aliases || [],
          lng: r.lng,
          lat: r.lat,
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
    const top = (belowTop + 360 > window.innerHeight) ? Math.max(12, aboveTop) : belowTop;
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
    } catch {}
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    // Resolve keys: prefer props; if empty, fall back to
    // /api/amap_js_keys. This handles the case where the browser booted
    // against an old viewer that didn't expose amapJs yet.
    const resolveKeys = async () => {
      if (amapJsKey) return { key: amapJsKey, secret: amapJsSecret || "" };
      try {
        const r = await fetch("/api/amap_js_keys");
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        if (data?.key) return { key: data.key, secret: data.secret || "" };
        throw new Error("服务端未配置 amap_js_key — 请在 workspace/api_config.json 里加入 amap_js_key / amap_js_secret 后重启");
      } catch (err) {
        throw new Error(`无法获取高德 JS Key: ${err.message || err}`);
      }
    };

    resolveKeys()
      .then(({ key, secret }) => loadAmapJs(key, secret))
      .then(async (AMap) => {
      if (cancelled || !mapDivRef.current) return;
      const map = new AMap.Map(mapDivRef.current, {
        zoom: 11, viewMode: "2D", center: [116.397, 39.907],
      });
      mapRef.current = map;

      const queries = [...new Set(allPairs.map((v) => v.actualAddress).filter(Boolean))];
      let resolved = {};
      if (queries.length > 0) {
        try {
          const r = await fetch("/api/geocode/bulk", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ queries }),
          });
          const data = await r.json();
          if (r.ok && data.ok) resolved = data.results || {};
        } catch {}
      }

      // Group by RESOLVED coord (4dp). Scene- and lodging-kind points are kept
      // separate: if a lodging happens to share a POI with a scene, they still
      // get distinct markers (different visuals, different side-panel lists).
      const byCoord = new Map();
      const unresolved = [];
      for (const v of allPairs) {
        const hit = resolved[v.actualAddress];
        if (!hit || !hit.ok || !hit.location) {
          unresolved.push(v);
          continue;
        }
        const [lng, lat] = hit.location.split(",").map(Number);
        if (!isFinite(lng) || !isFinite(lat)) { unresolved.push(v); continue; }
        const key = `${v.kind}|${lng.toFixed(4)},${lat.toFixed(4)}`;
        if (!byCoord.has(key)) {
          byCoord.set(key, { key, kind: v.kind, lng, lat, hit, aliases: [], addresses: new Set() });
        }
        const b = byCoord.get(key);
        if (v.mainName && !b.aliases.includes(v.mainName)) b.aliases.push(v.mainName);
        if (v.actualAddress) b.addresses.add(v.actualAddress);
      }

      const newMarkers = [];
      const markerIndex = new Map();
      const coordRows = [];
      for (const [, b] of byCoord) {
        const primaryLabel = b.aliases[0] || b.hit?.name || "";
        const moreCount = Math.max(0, b.aliases.length - 1);
        const isLodging = b.kind === "lodging";
        const pillBg = isLodging ? "#6366f1" : "#f97316";
        const labelHtml = `<div class="map-marker-pill ${isLodging ? "lodging" : "scene"}" data-key="${escapeHtml(b.key)}">`
          + `<span class="map-marker-kind">${isLodging ? "驻" : "景"}</span>`
          + `<span class="map-marker-main">${escapeHtml(primaryLabel)}</span>`
          + (moreCount ? `<span class="map-marker-more">+${moreCount}</span>` : "")
          + `</div>`;
        const m = new AMap.Marker({
          position: [b.lng, b.lat],
          content: labelHtml,
          anchor: "bottom-center",
          offset: new AMap.Pixel(0, 0),
          title: b.aliases.join(" / ") + (b.hit?.address ? ` — ${b.hit.address}` : ""),
          extData: { key: b.key },
        });
        m.setMap(map);
        m.on("mouseover", () => setHoverKey(b.key));
        m.on("mouseout", () => setHoverKey(null));
        m.on("click", () => {
          map.clearInfoWindow();
          const addrText = b.hit?.address || [...b.addresses].join(" / ") || "";
          const aliasRow = b.aliases.length > 1
            ? `<div style="margin-top:4px;color:#555;font-size:11.5px;line-height:1.5">${escapeHtml(b.aliases.slice(1).join(" / "))}</div>`
            : "";
          const kindBadge = isLodging
            ? `<span style="display:inline-block;padding:1px 6px;background:#eef2ff;color:#4338ca;font-size:10.5px;border-radius:3px;margin-right:6px">驻地</span>`
            : `<span style="display:inline-block;padding:1px 6px;background:#fff7ed;color:#c2410c;font-size:10.5px;border-radius:3px;margin-right:6px">拍摄地</span>`;
          const html = `<div style="min-width:220px;max-width:300px">`
            + `<div style="display:flex;align-items:center">${kindBadge}<b style="font-size:13px">${escapeHtml(primaryLabel)}</b></div>`
            + aliasRow
            + `<div style="margin-top:6px;color:#111;font-size:12px;line-height:1.45"><b>实拍地：</b>${escapeHtml(addrText)}</div>`
            + `<div style="margin-top:8px;display:flex;gap:6px">`
            + `<button class="__map-pick" data-role="origin" data-lng="${b.lng}" data-lat="${b.lat}" data-label="${escapeHtml(primaryLabel)}" style="font:12px sans-serif;padding:3px 10px;background:#f97316;color:white;border:none;border-radius:4px;cursor:pointer">设为起点</button>`
            + `<button class="__map-pick" data-role="dest" data-lng="${b.lng}" data-lat="${b.lat}" data-label="${escapeHtml(primaryLabel)}" style="font:12px sans-serif;padding:3px 10px;background:#0ea5e9;color:white;border:none;border-radius:4px;cursor:pointer">设为终点</button>`
            + `</div></div>`;
          const info = new AMap.InfoWindow({ content: html, offset: new AMap.Pixel(0, -36) });
          info.open(map, [b.lng, b.lat]);
        });
        newMarkers.push(m);
        markerIndex.set(b.key, m);
        coordRows.push({
          key: b.key, kind: b.kind, lng: b.lng, lat: b.lat,
          aliases: [...b.aliases], addresses: [...b.addresses],
          address: b.hit?.address || "",
          poiName: b.hit?.name || "",
        });
      }
      markersRef.current = newMarkers;
      markerByKeyRef.current = markerIndex;
      setMarkerCount(newMarkers.length);
      setResolvedByCoord(coordRows);
      setUnresolvedPairs(unresolved);
      if (newMarkers.length > 0) {
        try { map.setFitView(newMarkers, false, [60, 60, 60, 60]); } catch {}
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
      try { mapRef.current?.destroy(); } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const AMap = window.AMap, map = mapRef.current;
    if (!AMap || !map) return;
    if (startMarkerRef.current) { try { startMarkerRef.current.setMap(null); } catch {} }
    if (origin) {
      startMarkerRef.current = new AMap.Marker({
        position: [origin.lng, origin.lat],
        content: '<div style="background:#f97316;color:white;padding:3px 8px;border-radius:14px;font-size:11px;font-weight:bold;white-space:nowrap;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.3)">起</div>',
        offset: new AMap.Pixel(-12, -12),
      });
      startMarkerRef.current.setMap(map);
    }
  }, [origin]);

  useEffect(() => {
    const AMap = window.AMap, map = mapRef.current;
    if (!AMap || !map) return;
    if (endMarkerRef.current) { try { endMarkerRef.current.setMap(null); } catch {} }
    if (dest) {
      endMarkerRef.current = new AMap.Marker({
        position: [dest.lng, dest.lat],
        content: '<div style="background:#0ea5e9;color:white;padding:3px 8px;border-radius:14px;font-size:11px;font-weight:bold;white-space:nowrap;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.3)">终</div>',
        offset: new AMap.Pixel(-12, -12),
      });
      endMarkerRef.current.setMap(map);
    }
  }, [dest]);

  useEffect(() => {
    if (!origin || !dest || !driverRef.current) {
      setRouteInfo(null);
      if (polylineRef.current) { try { polylineRef.current.setMap(null); } catch {} polylineRef.current = null; }
      return;
    }
    setRouteBusy(true); setRouteInfo(null);
    driverRef.current.search(
      [origin.lng, origin.lat],
      [dest.lng, dest.lat],
      (status, result) => {
        setRouteBusy(false);
        if (status !== "complete" || !result?.routes?.length) {
          onToast({ message: "路径规划失败 — 试试更近的两个点", action: null });
          return;
        }
        const r0 = result.routes[0];
        const distKm = +(r0.distance / 1000).toFixed(1);
        const durMin = Math.round(r0.time / 60);
        const adj = Math.round(durMin * (carRatio || 1.4));
        setRouteInfo({ distance_km: distKm, duration_minutes: durMin, adjusted_minutes: adj });

        const AMap = window.AMap, map = mapRef.current;
        if (polylineRef.current) { try { polylineRef.current.setMap(null); } catch {} }
        const path = [];
        for (const step of (r0.steps || [])) {
          for (const p of (step.path || [])) path.push([p.lng, p.lat]);
        }
        if (path.length > 0 && AMap && map) {
          polylineRef.current = new AMap.Polyline({
            path, strokeColor: "#0ea5e9", strokeWeight: 5,
            strokeOpacity: 0.85, showDir: true,
          });
          polylineRef.current.setMap(map);
          map.setFitView([startMarkerRef.current, endMarkerRef.current, polylineRef.current], false, [80, 80, 80, 80]);
        }
      },
    );
  }, [origin, dest, carRatio]);

  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;
    markerByKeyRef.current.forEach((marker, key) => {
      try {
        const el = marker.getContent && marker.getContent();
        if (!el) return;
        const pill = (el.classList && el.classList.contains("map-marker-pill"))
          ? el
          : (el.querySelector && el.querySelector(".map-marker-pill"));
        if (!pill) return;
        pill.classList.toggle("is-hover", key === hoverKey);
      } catch {}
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
      const inTarget = (originPickRef.current && originPickRef.current.contains(e.target))
        || (destPickRef.current && destPickRef.current.contains(e.target));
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
    } catch {}
  };

  // InfoWindow content is injected by AMap into a DOM subtree we don't own,
  // so per-button onclick bound via getElementById races the render.
  // Instead delegate clicks from the whole map div.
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
      try { mapRef.current?.clearInfoWindow(); } catch {}
    };
    el.addEventListener("click", handler, true);
    return () => el.removeEventListener("click", handler, true);
  }, []);

  const doSearch = () => {
    const q = searchQuery.trim();
    if (!q || !window.AMap || !mapRef.current) return;
    setSearchBusy(true); setSearchResults([]);
    window.AMap.plugin("AMap.PlaceSearch", () => {
      const ps = new window.AMap.PlaceSearch({ pageSize: 10, pageIndex: 1 });
      ps.search(q, (status, result) => {
        setSearchBusy(false);
        if (status === "complete" && result?.poiList?.pois?.length) {
          setSearchResults(result.poiList.pois.map((p) => ({
            name: p.name, address: p.address,
            location: { lng: p.location.lng, lat: p.location.lat },
            adname: p.adname, cityname: p.cityname,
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

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal map-modal" onClick={(e) => e.stopPropagation()}>
        <div className="map-modal-head">
          <h3>🗺️ 拍摄地点地图</h3>
          <span className="map-modal-hint">
            点击 marker 选起/终点 · 或在搜索框输入地点 · 也可点起点/终点框选主场景
          </span>
          <button className="icon-btn" onClick={onClose} style={{marginLeft:"auto"}}>关闭</button>
        </div>
        <div className="map-modal-body">
          <div className="map-modal-mapwrap">
            {loading && <div className="map-modal-loading">地图加载中…</div>}
            {loadError && <div className="map-modal-error">⚠ 地图加载失败: {loadError}</div>}
            <div ref={mapDivRef} className="map-modal-map" />
          </div>
          <div className="map-modal-side">
            <div className="map-side-section">
              <div className="map-side-title">搜索地点</div>
              <div className="map-search-row">
                <input
                  type="text"
                  placeholder="如：万丽酒店 / 三里屯"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") doSearch(); }}
                />
                <button className="icon-btn" onClick={doSearch} disabled={searchBusy || !searchQuery.trim()}>
                  {searchBusy ? "搜索…" : "搜索"}
                </button>
              </div>
              {searchResults.map((p, i) => (
                <div key={i} className="map-search-item">
                  <div className="map-search-item-head">
                    <b>{p.name}</b>
                    <span className="map-search-region">{[p.cityname, p.adname].filter(Boolean).join(" · ")}</span>
                  </div>
                  <div className="map-search-addr">{p.address}</div>
                  <div className="map-search-actions">
                    <button onClick={() => pickSearchResult(p, "origin")}>设为起点</button>
                    <button onClick={() => pickSearchResult(p, "dest")}>设为终点</button>
                  </div>
                </div>
              ))}
            </div>
            <div className="map-side-section">
              <div className="map-side-title">
                当前选择
                <span className="map-pick-hint">
                  点击框选择主场景
                </span>
              </div>
              <div
                ref={originPickRef}
                className={`map-pick-row clickable ${origin ? "filled" : ""} ${scenePick?.target === "origin" ? "is-active" : ""}`}
                onClick={() => { if (scenePick?.target === "origin") closeScenePick(); else openScenePick("origin"); }}
              >
                <span className="map-pick-tag map-pick-origin">起</span>
                <span className="map-pick-label">{origin ? origin.label : "(未选)"}</span>
                {origin && <button className="map-pick-clear" onClick={(e) => { e.stopPropagation(); closeScenePick(); setOrigin(null); }}>×</button>}
              </div>
              <div
                ref={destPickRef}
                className={`map-pick-row clickable ${dest ? "filled" : ""} ${scenePick?.target === "dest" ? "is-active" : ""}`}
                onClick={() => { if (scenePick?.target === "dest") closeScenePick(); else openScenePick("dest"); }}
              >
                <span className="map-pick-tag map-pick-dest">终</span>
                <span className="map-pick-label">{dest ? dest.label : "(未选)"}</span>
                {dest && <button className="map-pick-clear" onClick={(e) => { e.stopPropagation(); closeScenePick(); setDest(null); }}>×</button>}
              </div>
              <div className="map-pick-actions">
                <button className="icon-btn" onClick={() => { closeScenePick(); setOrigin(null); setDest(null); setRouteInfo(null); }}>
                  清空选择
                </button>
                <button className="icon-btn" onClick={() => { closeScenePick(); const t = origin; setOrigin(dest); setDest(t); }}
                  disabled={!origin && !dest}>↔ 互换</button>
              </div>
            </div>
            <div className="map-side-section">
              <div className="map-side-title">路径</div>
              {routeBusy && <div className="map-route-busy">规划中…</div>}
              {!routeBusy && routeInfo && (
                <div className="map-route-info">
                  <div><b>{routeInfo.distance_km}</b> km</div>
                  <div>原车程: <b>{routeInfo.duration_minutes}</b> 分钟</div>
                  <div>×{(carRatio || 1.4)} 系数 → <b className="map-route-adj">{routeInfo.adjusted_minutes}</b> 分钟</div>
                </div>
              )}
              {!routeBusy && !routeInfo && (
                <div className="map-route-empty">选好起终点自动规划</div>
              )}
            </div>
            <div className="map-side-section">
              <div className="map-side-title">
                场景 → 实拍地 映射
                <span className="map-side-count">{resolvedByCoord.filter(r => r.kind === "scene").length}</span>
              </div>
              <div className="map-side-hint">点击一行 → 地图飞到该地标</div>
              <div className="map-mapping-list">
                {resolvedByCoord.filter(r => r.kind === "scene").map((r) => (
                  <div
                    key={r.key}
                    className={`map-mapping-row${hoverKey === r.key ? " is-hover" : ""}`}
                    onMouseEnter={() => setHoverKey(r.key)}
                    onMouseLeave={() => setHoverKey(null)}
                    onClick={() => flyToKey(r.key)}
                  >
                    <div className="map-mapping-main">
                      {r.aliases.map((a, i) => (
                        <span key={i} className="map-mapping-alias">{a}</span>
                      ))}
                    </div>
                    <div className="map-mapping-arrow">→</div>
                    <div className="map-mapping-addr" title={r.address}>{r.address || r.poiName || "(无地址)"}</div>
                  </div>
                ))}
                {resolvedByCoord.filter(r => r.kind === "scene").length === 0 && (
                  <div className="map-mapping-empty">（暂无场景被成功解析）</div>
                )}
              </div>
            </div>
            <div className="map-side-section">
              <div className="map-side-title">
                驻地 → 实际地址
                <span className="map-side-count">{resolvedByCoord.filter(r => r.kind === "lodging").length}</span>
              </div>
              <div className="map-mapping-list">
                {resolvedByCoord.filter(r => r.kind === "lodging").map((r) => (
                  <div
                    key={r.key}
                    className={`map-mapping-row is-lodging${hoverKey === r.key ? " is-hover" : ""}`}
                    onMouseEnter={() => setHoverKey(r.key)}
                    onMouseLeave={() => setHoverKey(null)}
                    onClick={() => flyToKey(r.key)}
                  >
                    <div className="map-mapping-main">
                      {r.aliases.map((a, i) => (
                        <span key={i} className="map-mapping-alias lodging">{a}</span>
                      ))}
                    </div>
                    <div className="map-mapping-arrow">→</div>
                    <div className="map-mapping-addr" title={r.address}>{r.address || r.poiName || "(无地址)"}</div>
                  </div>
                ))}
                {resolvedByCoord.filter(r => r.kind === "lodging").length === 0 && (
                  <div className="map-mapping-empty">（在「通告设置」中维护驻地别名 + 地址）</div>
                )}
              </div>
            </div>
            {unresolvedPairs.length > 0 && (
              <div className="map-side-section">
                <div className="map-side-title">
                  未能解析 <span className="map-side-count warn">{unresolvedPairs.length}</span>
                </div>
                <div className="map-side-hint">高德没查到对应坐标，建议修正地址</div>
                <div className="map-mapping-list">
                  {unresolvedPairs.map((p, i) => (
                    <div key={i} className="map-mapping-row is-unresolved">
                      <div className="map-mapping-main">
                        <span className={`map-mapping-alias${p.kind === "lodging" ? " lodging" : ""}`}>{p.mainName}</span>
                      </div>
                      <div className="map-mapping-arrow">→</div>
                      <div className="map-mapping-addr">{p.actualAddress}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="map-side-section map-side-footnote">
              共 <b>{markerCount}</b> 个地标（去重后），{allPairs.length} 对原始映射
            </div>
          </div>
        </div>
      </div>
      {scenePick && ReactDOM.createPortal((
        <div
          className="loc-pop"
          ref={scenePickPopRef}
          style={{ left: scenePick.left, top: scenePick.top, width: scenePick.width }}
        >
          <div className="loc-pop-header">
            <span className="loc-pop-title">主场景候选</span>
            <span className="loc-pop-hint">
              {scenePick.target === "origin" ? "起点" : "终点"}
            </span>
          </div>
          {sceneCandidates.length === 0 ? (
            <div className="loc-pop-empty">（暂无可选主场景）</div>
          ) : (
            sceneCandidates.map((cand) => (
              <div
                key={cand.key}
                className="loc-pop-item"
                onMouseDown={(e) => { e.preventDefault(); pickSceneCandidate(cand); }}
                title={cand.address}
              >
                <div className="loc-pop-row">
                  <span className="loc-pop-name">{cand.label}</span>
                  <span className="loc-pop-region">{cand.aliases.length > 1 ? `${cand.aliases.length} 个名称` : "主场景"}</span>
                </div>
                {cand.address && <div className="loc-pop-addr">{cand.address}</div>}
              </div>
            ))
          )}
        </div>
      ), document.body)}
    </div>
  );
}

function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// ---------------------------------------------------------------------------
// ImportSourceModal — upload a new 顺场表 xlsx, show diagnostic, then commit
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// ProjectPickerPage — project hub shown at first run or when switching projects
// ---------------------------------------------------------------------------

const GIRL_AVATARS = Array.from({length: 8}, (_, i) => `/static/girl${String(i).padStart(3, "0")}.svg`);
function randomAvatar() { return GIRL_AVATARS[Math.floor(Math.random() * GIRL_AVATARS.length)]; }

function ProjectPickerPage({ isFirstRun, onEntered, onClose, onImportCurrent }) {
  const [avatar] = useState(randomAvatar);
  const [bgUrl, setBgUrl] = useState(null);
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState(null);
  const [switching, setSwitching] = useState(null);  // folderName being switched to
  const [showNewProject, setShowNewProject] = useState(false);
  const [showReplaceImport, setShowReplaceImport] = useState(false);
  const [switchResult, setSwitchResult] = useState(null);  // { message, workspacePath }
  const [confirmDelete, setConfirmDelete] = useState(null);  // proj to delete
  const [deleting, setDeleting] = useState(null);  // folderName being deleted

  // 随机选一张 E5 背景
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiGet("/api/background_list_multi?dirs=D4,E5");
        const imgs = data.images || [];
        if (!cancelled && imgs.length > 0) {
          setBgUrl(imgs[Math.floor(Math.random() * imgs.length)]);
        }
      } catch {}
    })();
    return () => { cancelled = true; };
  }, []);

  const load = async () => {
    try {
      const data = await apiGet("/api/projects");
      setProjects(data.projects || []);
    } catch (err) {
      setError(String(err));
    }
  };
  useEffect(() => { load(); }, []);

  const onSwitch = async (proj) => {
    setSwitching(proj.folderName);
    setError(null);
    try {
      if (!proj.isActive) {
        const r = await fetch("/api/projects/set-active", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspacePath: proj.workspacePath }),
        });
        const data = await r.json();
        if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
        try { sessionStorage.setItem("filmWorkspaceEnterAfterSwitch", "1"); } catch (_) {}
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
        body: JSON.stringify({ workspacePath: proj.workspacePath }),
      });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
      await load();  // refresh list
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setDeleting(null);
    }
  };

  const fmtDate = (iso) => {
    if (!iso) return "—";
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    return m ? `${m[2]}/${m[3]} ${m[4]}:${m[5]}` : iso;
  };

  if (showNewProject) {
    return <FirstRunPage
      isNewProject
      onBack={() => setShowNewProject(false)}
      onDone={(isNew) => {
        if (isNew) {
          try { sessionStorage.setItem("filmWorkspaceEnterAfterSwitch", "1"); } catch (_) {}
          window.location.reload();
        } else {
          onEntered();
        }
      }}
    />;
  }

  if (showReplaceImport) {
    return <ImportSourceModal
      onClose={() => setShowReplaceImport(false)}
      onDone={() => {
        try { sessionStorage.setItem("filmWorkspaceEnterAfterSwitch", "1"); } catch (_) {}
        window.location.reload();
      }}
    />;
  }

  return (
    <div
      className="first-run-page project-picker-page"
      style={bgUrl ? { "--pp-bg": `url("${bgUrl}")` } : undefined}
    >
      <div className="first-run-card project-picker-card">
        <div className="first-run-logo">
          <img src={avatar} alt="影统" className="first-run-avatar" />
        </div>
        <div className="first-run-title">选择项目</div>

        {switchResult ? (
          <div className="project-switch-result">
            <div className="project-switch-msg">✅ {switchResult.message}</div>
            <div className="project-switch-hint">项目已就绪，可以进入工作台。</div>
            {!isFirstRun && (
              <button className="icon-btn primary" style={{ marginTop: 16 }} onClick={onEntered}>进入工作台</button>
            )}
          </div>
        ) : (
          <>
            {error && <div className="rs-err" style={{ marginBottom: 12 }}>{error}</div>}

            {confirmDelete && (
              <div className="project-delete-confirm">
                <div className="project-delete-msg">
                  确认删除「{confirmDelete.projectName || confirmDelete.folderName}」？<br/>
                  <span className="project-delete-warn">此操作不可恢复，项目文件夹将被永久删除。</span>
                </div>
                <div className="project-delete-btns">
                  <button className="icon-btn danger" onClick={onDeleteConfirmed}>确认删除</button>
                  <button className="icon-btn" onClick={() => setConfirmDelete(null)}>取消</button>
                </div>
              </div>
            )}

            <div className="project-list">
              {projects === null ? (
                <div className="versions-loading">载入中…</div>
              ) : projects.length === 0 ? (
                <div className="versions-empty">暂无项目，请先新建一个。</div>
              ) : projects.map((proj) => (
                <div key={proj.folderName} className={`project-card${proj.isActive ? " project-card-active" : ""}`}>
                  <div className="project-card-info">
                    <div className="project-card-name">
                      {proj.projectName || proj.folderName}
                      {proj.isActive && <span className="project-tag-active">当前</span>}
                    </div>
                    <div className="project-card-meta">
                      <span>{proj.sceneCount} 场</span>
                      <span>最后修改 {fmtDate(proj.lastModified)}</span>
                    </div>
                  </div>
                  <div className="project-card-actions">
                    <button
                      className={`icon-btn${proj.isActive ? " primary" : ""}`}
                      disabled={switching !== null || deleting !== null}
                      onClick={() => onSwitch(proj)}
                    >
                      {switching === proj.folderName ? "切换中…" : proj.isActive ? "进入 →" : "切换"}
                    </button>
                    {!proj.isActive && (
                      <button
                        className="icon-btn danger-ghost"
                        disabled={switching !== null || deleting !== null}
                        title="删除项目"
                        onClick={() => setConfirmDelete(proj)}
                      >
                        {deleting === proj.folderName ? "删除中…" : "删除"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="project-picker-actions">
              <button className="icon-btn primary" onClick={() => setShowNewProject(true)}>
                + 导入新项目
              </button>
              {!isFirstRun && (
                <button className="icon-btn" onClick={() => setShowReplaceImport(true)}>
                  替换当前顺场表
                </button>
              )}
              {onClose && (
                <button className="icon-btn" onClick={onClose}>取消</button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// FirstRunPage — shown when no workspace data exists yet
// ---------------------------------------------------------------------------

function FirstRunPage({ onDone, isNewProject, onBack }) {
  const [avatar] = useState(randomAvatar);
  const [bgUrl, setBgUrl] = useState(null);
  const [stage, setStage] = useState("pick");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [hiddenIds, setHiddenIds] = useState(new Set());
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
      } catch (_) {}
    })();
    return () => { cancelled = true; };
  }, []);

  const reset = () => { setFile(null); setPreview(null); setError(null); setStage("pick"); setHiddenIds(new Set()); setProjectName(""); };

  // When preview loads, pre-fill project name from xlsx stem
  const onPreviewLoaded = (data) => {
    setPreview(data);
    if (isNewProject && !projectName) setProjectName(data.projectName || "");
    setStage("preview");
  };

  const toggleCol = (id) => setHiddenIds(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const onPick = async (f) => {
    if (!f) return;
    if (!/\.(xlsx|xlsm)$/i.test(f.name)) { setError("只支持 .xlsx / .xlsm 文件"); return; }
    setFile(f); setError(null); setStage("previewing");
    const fd = new FormData();
    fd.append("file", f);
    try {
      const r = await fetch("/api/import/preview", { method: "POST", body: fd });
      const data = await r.json();
      if (!r.ok || !data.ok) { setError(data.reason || `解析失败 HTTP ${r.status}`); setStage("pick"); return; }
      onPreviewLoaded(data);
    } catch (err) { setError(String(err)); setStage("pick"); }
  };

  const onCommit = async () => {
    if (!preview?._tmpId) return;
    setStage("committing"); setError(null);
    try {
      const body = {
        tmpId: preview._tmpId,
        filename: preview.workbook,
        hiddenColumnIds: [...hiddenIds],
      };
      if (isNewProject) body.newProjectName = projectName.trim() || preview.projectName;
      const r = await fetch("/api/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      if (!r.ok || !data.ok) { setError(data.reason || `导入失败 HTTP ${r.status}`); setStage("preview"); return; }
      onDone(!!data.isNewProject);
    } catch (err) { setError(String(err)); setStage("preview"); }
  };

  return (
    <div className="first-run-page" style={bgUrl ? { "--pp-bg": `url("${bgUrl}")` } : undefined}>
      <div className="first-run-card" style={{position:"relative"}}>
        {onBack && (
          <button className="icon-btn first-run-back-btn" onClick={onBack} style={{position:"absolute",top:12,left:12}}>← 返回</button>
        )}
        <div className="first-run-logo">
          <img src={avatar} alt="影统" className="first-run-avatar" />
        </div>
        <div className="first-run-title">{isNewProject ? "新建项目" : "影视统筹工作台"}</div>
        <div className="first-run-subtitle">
          {isNewProject ? "上传顺场表 xlsx 创建一个独立项目" : "上传你的顺场表 xlsx 开始使用"}
        </div>

        {stage === "pick" && (
          <Fragment>
            <div
              className="import-dropzone first-run-dropzone"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add("drag"); }}
              onDragLeave={(e) => e.currentTarget.classList.remove("drag")}
              onDrop={(e) => {
                e.preventDefault();
                e.currentTarget.classList.remove("drag");
                const f = e.dataTransfer.files?.[0];
                if (f) onPick(f);
              }}
            >
              <div className="import-dropzone-icon">📥</div>
              <div className="import-dropzone-msg">
                {isNewProject ? "把新项目的顺场表 xlsx 拖到这里，或" : "把顺场表 xlsx 拖到这里，或"}<u>点击选择文件</u>
              </div>
              <input ref={fileInputRef} type="file" accept=".xlsx,.xlsm" style={{ display: "none" }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />
            </div>
            {error && <div className="rs-err" style={{ marginTop: 10 }}>{error}</div>}
          </Fragment>
        )}

        {stage === "previewing" && (
          <div className="import-loading">
            <div className="import-loading-spinner" />
            <div>正在解析 <code>{file?.name}</code>…</div>
          </div>
        )}

        {(stage === "preview" || stage === "committing") && preview && (
          <Fragment>
            <div className="import-preview first-run-preview">
              <div className="import-section">
                <div className="import-section-title">基本信息</div>
                <div className="import-fields">
                  {isNewProject ? (
                    <div className="import-field">
                      <span className="lbl">项目名</span>
                      <input
                        className="versions-save-input"
                        style={{ flex: 1, minWidth: 0 }}
                        value={projectName}
                        onChange={e => setProjectName(e.target.value)}
                        placeholder={preview.projectName}
                        disabled={stage === "committing"}
                      />
                    </div>
                  ) : (
                    <div className="import-field"><span className="lbl">项目名</span><span className="val">{preview.projectName}</span></div>
                  )}
                  <div className="import-field"><span className="lbl">使用 sheet</span><span className="val">{preview.sheetName}</span></div>
                  <div className="import-field"><span className="lbl">行数</span><span className="val"><b>{preview.rowCount}</b> 场{preview.discardedCount > 0 && <span className="muted"> · 含 {preview.discardedCount} 个废场</span>}</span></div>
                  <div className="import-field"><span className="lbl">文件</span><span className="val">{preview.workbook}</span></div>
                </div>
              </div>
              <div className="import-section">
                <div className="import-section-title">✓ 已识别核心列 <span className="badge-ok">{preview.core.matched.length}</span><span className="import-section-hint" style={{marginLeft:8}}>点击可隐藏</span></div>
                <div className="import-tags">
                  {preview.core.matched.map((m) => (
                    <span key={m.id}
                      className={`import-tag tag-ok col-toggle${hiddenIds.has(m.id) ? " tag-hidden" : ""}`}
                      title={`Excel 列 ${m.excelColumnLetter}${hiddenIds.has(m.id) ? " · 已隐藏，点击恢复" : " · 点击隐藏"}`}
                      onClick={() => toggleCol(m.id)}>
                      {m.label}{m.matchedHeader !== m.label && <span className="tag-alias">←{m.matchedHeader}</span>}
                    </span>
                  ))}
                </div>
              </div>
              <div className="import-section">
                <div className="import-section-title">👤 识别到的角色 <span className="badge-ok">{preview.roles.length}</span><span className="import-section-hint" style={{marginLeft:8}}>点击可隐藏</span></div>
                {preview.roles.length === 0 ? (
                  <div className="import-section-hint muted">没有识别到角色列。"角色列"会从 <code>场次梗概</code> 之后、<code>特约</code> 之前的列里抽取。</div>
                ) : (
                  <div className="import-tags">
                    {preview.roles.map((r) => {
                      const id = `role_${r.label}`;
                      return (
                        <span key={r.label}
                          className={`import-tag tag-role col-toggle${hiddenIds.has(id) ? " tag-hidden" : ""}`}
                          title={hiddenIds.has(id) ? "已隐藏，点击恢复" : "点击隐藏"}
                          onClick={() => toggleCol(id)}>
                          {r.label}{r.abbrev && <span className="tag-alias">({r.abbrev})</span>}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
              {(preview.extras || []).length > 0 && (
                <div className="import-section">
                  <div className="import-section-title">＋ 其他列（原样保留）<span className="badge-muted">{preview.extras.length}</span><span className="import-section-hint" style={{marginLeft:8}}>点击可隐藏</span></div>
                  <div className="import-tags">
                    {preview.extras.map((s) => (
                      <span key={s.excelColumn}
                        className={`import-tag tag-muted col-toggle${hiddenIds.has(s.id) ? " tag-hidden" : ""}`}
                        title={`Excel 列 ${s.excelColumnLetter}${hiddenIds.has(s.id) ? " · 已隐藏，点击恢复" : " · 点击隐藏"}`}
                        onClick={() => toggleCol(s.id)}>
                        {s.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {(preview.skipped || []).length > 0 && (
                <div className="import-section">
                  <div className="import-section-title">↷ 未使用的表头 <span className="badge-muted">{preview.skipped.length}</span></div>
                  <div className="import-tags">
                    {preview.skipped.map((s) => (
                      <span key={s.excelColumn} className="import-tag tag-muted" title={`Excel 列 ${s.excelColumnLetter}`}>{s.label}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {error && <div className="rs-err" style={{ marginTop: 10 }}>{error}</div>}
            <div className="first-run-actions">
              {onBack && <button className="icon-btn" onClick={onBack} disabled={stage === "committing"}>← 返回</button>}
              <button className="icon-btn" onClick={reset} disabled={stage === "committing"}>重新选择</button>
              <button className="icon-btn primary" onClick={onCommit} disabled={stage === "committing"}>
                {stage === "committing" ? "导入中…" : isNewProject ? "创建项目并进入 →" : "确认导入 →"}
              </button>
            </div>
          </Fragment>
        )}
      </div>
    </div>
  );
}

function ImportSourceModal({ onClose, onDone }) {
  // Stages: "pick" → "previewing" → "preview" → "committing"
  const [stage, setStage] = useState("pick");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [hiddenIds, setHiddenIds] = useState(new Set());
  const fileInputRef = useRef(null);

  const reset = () => { setFile(null); setPreview(null); setError(null); setStage("pick"); setHiddenIds(new Set()); };

  const toggleCol = (id) => setHiddenIds(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const onPick = async (f) => {
    if (!f) return;
    if (!/\.(xlsx|xlsm)$/i.test(f.name)) {
      setError("只支持 .xlsx / .xlsm 文件");
      return;
    }
    setFile(f); setError(null); setStage("previewing");
    const fd = new FormData();
    fd.append("file", f);
    try {
      const r = await fetch("/api/import/preview", { method: "POST", body: fd });
      const data = await r.json();
      if (!r.ok || !data.ok) {
        setError(data.reason || `预览失败 HTTP ${r.status}`);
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
    setStage("committing"); setError(null);
    try {
      const r = await fetch("/api/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tmpId: preview._tmpId,
          filename: preview.workbook,
          hiddenColumnIds: [...hiddenIds],
        }),
      });
      const data = await r.json();
      if (!r.ok || !data.ok) {
        setError(data.reason || `导入失败 HTTP ${r.status}`);
        setStage("preview");
        return;
      }
      onDone(data);
    } catch (err) {
      setError(String(err));
      setStage("preview");
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <h3>📁 切换 / 导入顺场表</h3>

        {stage === "pick" && (
          <Fragment>
            <p>
              选择新的 <code>.xlsx</code> 顺场表。导入会
              <b>自动备份当前工作区为一个版本</b>，然后清空大计划 / 角色档期 / 颜色 / 生产进度，
              重新解析新文件。备份后随时可在「🗂 版本」里切换回去。
            </p>
            <div
              className="import-dropzone"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add("drag"); }}
              onDragLeave={(e) => e.currentTarget.classList.remove("drag")}
              onDrop={(e) => {
                e.preventDefault();
                e.currentTarget.classList.remove("drag");
                const f = e.dataTransfer.files?.[0];
                if (f) onPick(f);
              }}
            >
              <div className="import-dropzone-icon">📥</div>
              <div className="import-dropzone-msg">
                把 xlsx 拖到这里，或<u>点击选择文件</u>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xlsm"
                style={{ display: "none" }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }}
              />
            </div>
            {error && <div className="rs-err">{error}</div>}
          </Fragment>
        )}

        {stage === "previewing" && (
          <div className="import-loading">
            <div className="import-loading-spinner" />
            <div>正在解析 <code>{file?.name}</code>…</div>
          </div>
        )}

        {(stage === "preview" || stage === "committing") && preview && (
          <Fragment>
            <div className="import-preview">
              <div className="import-section">
                <div className="import-section-title">基本信息</div>
                <div className="import-fields">
                  <div className="import-field">
                    <span className="lbl">文件</span>
                    <span className="val">{preview.workbook}</span>
                  </div>
                  <div className="import-field">
                    <span className="lbl">项目名</span>
                    <span className="val">{preview.projectName}</span>
                  </div>
                  <div className="import-field">
                    <span className="lbl">使用 sheet</span>
                    <span className="val">{preview.sheetName}</span>
                  </div>
                  <div className="import-field">
                    <span className="lbl">表头行 / 数据起始</span>
                    <span className="val">第 {preview.headerRow} 行 → 第 {preview.dataStartRow} 行起</span>
                  </div>
                  <div className="import-field">
                    <span className="lbl">行数</span>
                    <span className="val">
                      <b>{preview.rowCount}</b> 场
                      {preview.discardedCount > 0 &&
                        <span className="muted"> · 含 {preview.discardedCount} 个废场</span>}
                    </span>
                  </div>
                </div>
              </div>

              <div className="import-section">
                <div className="import-section-title">
                  ✓ 已识别核心列
                  <span className="badge-ok">{preview.core.matched.length}</span>
                  <span className="import-section-hint" style={{marginLeft:8}}>点击可隐藏</span>
                </div>
                <div className="import-tags">
                  {preview.core.matched.map((m) => (
                    <span key={m.id}
                      className={`import-tag tag-ok col-toggle${hiddenIds.has(m.id) ? " tag-hidden" : ""}`}
                      title={`Excel 列 ${m.excelColumnLetter}${hiddenIds.has(m.id) ? " · 已隐藏，点击恢复" : " · 点击隐藏"}`}
                      onClick={() => toggleCol(m.id)}>
                      {m.label}
                      {m.matchedHeader !== m.label && (
                        <span className="tag-alias">←{m.matchedHeader}</span>
                      )}
                    </span>
                  ))}
                </div>
              </div>

              <div className="import-section">
                <div className="import-section-title">
                  👤 识别到的角色
                  <span className="badge-ok">{preview.roles.length}</span>
                  <span className="import-section-hint" style={{marginLeft:8}}>点击可隐藏</span>
                </div>
                {preview.roles.length === 0 ? (
                  <div className="import-section-hint muted">
                    没有识别到角色列。"角色列"会从 <code>场次梗概</code> 之后、<code>特约</code> 之前的列里抽取。
                  </div>
                ) : (
                  <div className="import-tags">
                    {preview.roles.map((r) => {
                      const id = `role_${r.label}`;
                      return (
                        <span key={r.label}
                          className={`import-tag tag-role col-toggle${hiddenIds.has(id) ? " tag-hidden" : ""}`}
                          title={hiddenIds.has(id) ? "已隐藏，点击恢复" : "点击隐藏"}
                          onClick={() => toggleCol(id)}>
                          {r.label}{r.abbrev && <span className="tag-alias">({r.abbrev})</span>}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {(preview.extras || []).length > 0 && (
                <div className="import-section">
                  <div className="import-section-title">
                    ＋ 其他列（原样保留）
                    <span className="badge-muted">{preview.extras.length}</span>
                    <span className="import-section-hint" style={{marginLeft:8}}>点击可隐藏</span>
                  </div>
                  <div className="import-tags">
                    {preview.extras.map((s) => (
                      <span key={s.excelColumn}
                        className={`import-tag tag-muted col-toggle${hiddenIds.has(s.id) ? " tag-hidden" : ""}`}
                        title={`Excel 列 ${s.excelColumnLetter}${hiddenIds.has(s.id) ? " · 已隐藏，点击恢复" : " · 点击隐藏"}`}
                        onClick={() => toggleCol(s.id)}>
                        {s.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {(preview.skipped || []).length > 0 && (
                <div className="import-section">
                  <div className="import-section-title">
                    ↷ 未使用的表头
                    <span className="badge-muted">{preview.skipped.length}</span>
                  </div>
                  <div className="import-tags">
                    {preview.skipped.map((s) => (
                      <span key={s.excelColumn} className="import-tag tag-muted"
                        title={`Excel 列 ${s.excelColumnLetter}`}>
                        {s.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {preview.warnings.length > 0 && (
                <div className="import-section">
                  <div className="import-section-title">提示</div>
                  <ul className="import-warnings">
                    {preview.warnings.map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                </div>
              )}
            </div>

            {error && <div className="rs-err" style={{marginTop: 10}}>{error}</div>}
          </Fragment>
        )}

        <div className="modal-actions">
          {stage === "pick" && (
            <button className="icon-btn" onClick={onClose}>取消</button>
          )}
          {(stage === "preview" || stage === "committing") && (
            <Fragment>
              <button className="icon-btn" onClick={reset} disabled={stage === "committing"}>
                重新选择
              </button>
              <button className="icon-btn" onClick={onClose} disabled={stage === "committing"}>
                取消
              </button>
              <button
                className="icon-btn primary"
                onClick={onCommit}
                disabled={stage === "committing"}
                title="覆盖当前工作区（自动备份后再覆盖）"
              >
                {stage === "committing" ? "导入中…" : "确认导入并备份当前"}
              </button>
            </Fragment>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// VersionsDrawer — list / save / switch / delete versions
// ---------------------------------------------------------------------------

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
  useEffect(() => { reload(); }, []);

  const onSave = async () => {
    setError(null);
    setBusy("__save__");
    try {
      const r = await fetch("/api/versions/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: saveLabel.trim() || "手动保存" }),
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
    if (!label) { setError("请输入稿次名称，例如「V2修改版」"); return; }
    setError(null);
    setBusy("__draft__");
    try {
      const r = await fetch("/api/versions/save-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label }),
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

  const startEdit = (v) => { setEditingId(v.id); setEditingLabel(v.label || ""); };

  const commitEdit = async (v) => {
    const newLabel = editingLabel.trim();
    setEditingId(null);
    if (newLabel === (v.label || "")) return;
    setBusy(v.id);
    try {
      const r = await fetch(`/api/versions/${encodeURIComponent(v.id)}/rename`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: newLabel }),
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
    if (!iso) return "—";
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    return m ? `${m[1]}/${m[2]}/${m[3]} ${m[4]}:${m[5]}` : iso;
  };

  const drafts = (versions || []).filter(v => v.isDraft);
  const checkpoints = (versions || []).filter(v => !v.isDraft);

  const renderVersionRow = (v, i, isNewest) => (
    <div key={v.id} className={`versions-row${isNewest ? " is-newest" : ""}${v.isDraft ? " is-draft" : ""}`}>
      <div className="versions-meta">
        <div className="versions-row-title">
          {editingId === v.id ? (
            <input
              className="versions-rename-input"
              value={editingLabel}
              autoFocus
              onChange={e => setEditingLabel(e.target.value)}
              onBlur={() => commitEdit(v)}
              onKeyDown={e => {
                if (e.key === "Enter") { e.preventDefault(); commitEdit(v); }
                if (e.key === "Escape") { setEditingId(null); }
              }}
            />
          ) : (
            <>
              {v.isDraft && <span className="versions-tag-draft">稿次</span>}
              <span className="versions-label-text">{v.label || "（无备注）"}</span>
              <button className="versions-rename-btn" title="重命名" disabled={busy !== null} onClick={() => startEdit(v)}>✎</button>
            </>
          )}
          {isNewest && <span className="versions-tag-newest">最新</span>}
        </div>
        <div className="versions-row-sub">
          <span className="versions-time">{fmtTime(v.createdAt)}</span>
          <span className="versions-stats">
            {v.stats?.projectName && <span>📄 {v.stats.projectName}</span>}
            <span>{v.stats?.rowCount ?? 0} 场</span>
            <span>{v.stats?.groupCount ?? 0} 天计划</span>
            <span>{v.stats?.roleCount ?? 0} 角色档期</span>
          </span>
          {v.note && <div className="versions-note">{v.note}</div>}
        </div>
      </div>
      <div className="versions-actions">
        <button className="icon-btn" onClick={() => setConfirmSwitch(v)} disabled={busy !== null} title="切换到此版本（先自动备份当前）">→ 切换</button>
        <button className="icon-btn" onClick={() => setConfirmDelete(v)} disabled={busy !== null} title="永久删除此版本" style={{color: "#b91c1c"}}>× 删除</button>
      </div>
    </div>
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-wide versions-modal" onClick={(e) => e.stopPropagation()}>
        <h3>🗂 版本管理</h3>

        {/* 稿次区 */}
        <div className="versions-section">
          <div className="versions-section-head">
            <span className="versions-section-title">📌 稿次</span>
            <span className="versions-section-desc">手动命名的里程碑版本，如「V1初稿」「V2修改版」</span>
          </div>
          <div className="versions-save-row">
            <input
              className="versions-save-input"
              type="text"
              placeholder="稿次名称，如「V2修改版」"
              value={draftLabel}
              onChange={(e) => setDraftLabel(e.target.value)}
              disabled={busy === "__draft__"}
              onKeyDown={(e) => { if (e.key === "Enter") onSaveDraft(); }}
            />
            <button className="icon-btn primary" onClick={onSaveDraft} disabled={busy === "__draft__"}>
              {busy === "__draft__" ? "保存中…" : "+ 保存为稿次"}
            </button>
          </div>
          <div className="versions-list">
            {versions === null ? (
              <div className="versions-loading">载入中…</div>
            ) : drafts.length === 0 ? (
              <div className="versions-empty">暂无稿次。输入名称后点「保存为稿次」创建第一个。</div>
            ) : drafts.map((v, i) => renderVersionRow(v, i, i === 0))}
          </div>
        </div>

        {/* 存档点区 */}
        <div className="versions-section versions-section-checkpoints">
          <div className="versions-section-head versions-section-head-toggle" onClick={() => setCheckpointsCollapsed(c => !c)}>
            <span className="versions-section-title">🔒 存档点</span>
            <span className="versions-section-desc">系统自动备份（导入前、切换前）</span>
            <span className="versions-collapse-btn">{checkpointsCollapsed ? "▶ 展开" : "▼ 收起"}</span>
          </div>
          {!checkpointsCollapsed && (
            <>
              <div className="versions-save-row">
                <input
                  className="versions-save-input"
                  type="text"
                  placeholder="备注（可选）"
                  value={saveLabel}
                  onChange={(e) => setSaveLabel(e.target.value)}
                  disabled={busy === "__save__"}
                  onKeyDown={(e) => { if (e.key === "Enter") onSave(); }}
                />
                <button className="icon-btn" onClick={onSave} disabled={busy === "__save__"}>
                  {busy === "__save__" ? "保存中…" : "+ 手动存档"}
                </button>
              </div>
              <div className="versions-list">
                {versions === null ? (
                  <div className="versions-loading">载入中…</div>
                ) : checkpoints.length === 0 ? (
                  <div className="versions-empty">暂无存档点。切换顺场表或稿次时会自动创建。</div>
                ) : checkpoints.map((v, i) => renderVersionRow(v, i, false))}
              </div>
            </>
          )}
        </div>

        {error && <div className="rs-err" style={{marginTop: 10}}>{error}</div>}

        <div className="modal-actions">
          <button className="icon-btn" onClick={onClose}>关闭</button>
        </div>

        {confirmSwitch && (
          <div className="modal-backdrop" onClick={() => setConfirmSwitch(null)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <h3>切换到此版本？</h3>
              <p>
                即将切换到 <b>{confirmSwitch.label || confirmSwitch.id}</b>
                （{fmtTime(confirmSwitch.createdAt)}）。
                <br /><br />
                当前的工作区会先<b>自动保存为一个新存档点</b>，所以这步操作可以撤销。
              </p>
              <div className="modal-actions">
                <button className="icon-btn" onClick={() => setConfirmSwitch(null)}>取消</button>
                <button className="icon-btn primary" onClick={() => { const v = confirmSwitch; setConfirmSwitch(null); doSwitch(v); }}>确定切换</button>
              </div>
            </div>
          </div>
        )}

        {confirmDelete && (
          <div className="modal-backdrop" onClick={() => setConfirmDelete(null)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <h3>删除版本？</h3>
              <p>即将<b>永久删除</b>版本 <b>{confirmDelete.label || confirmDelete.id}</b>。这一步不可撤销。</p>
              <div className="modal-actions">
                <button className="icon-btn" onClick={() => setConfirmDelete(null)}>取消</button>
                <button className="icon-btn primary" style={{background:"#b91c1c", borderColor:"#b91c1c"}}
                  onClick={() => { const v = confirmDelete; setConfirmDelete(null); doDelete(v); }}>
                  确定删除
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mount
// ---------------------------------------------------------------------------

clientLog("react-mount-start");
(window.__bootReady || Promise.resolve()).then(() => {
  const root = ReactDOM.createRoot(document.getElementById("root"));
  root.render(<App />);
  clientLog("react-mount-called");
});
