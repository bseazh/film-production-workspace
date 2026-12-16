
function makeBlankRow(inheritFields = {}) {
  const id = `_new_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    excelRow: null,
    sourceOrder: -1,
    discarded: false,
    isVirtual: true,  // 标记手工新增,用于视觉区分
    fields: { ...inheritFields },
  };
}

// ---------------------------------------------------------------------------
// Cell styling — palette + selection model
// ---------------------------------------------------------------------------

// Color palette: 8 background tints + 8 font colors + clear option.
// Picked to match the Excel "fill color" style strip + remain readable
// against the site's warm neutrals.
// Background tints — muted earthy tones that read like annotated paper
// (Notion-style but warmer to match the clipboard aesthetic). Values tuned
// so body text stays legible over each swatch without tweaking font color.
const PALETTE_BG = [
  { name: "无",     value: null,       swatch: "transparent" },
  { name: "沙黄",   value: "#F4E4BC",  swatch: "#F4E4BC" },  // vintage paper
  { name: "薄荷",   value: "#C8E6D0",  swatch: "#C8E6D0" },  // map mint
  { name: "天青",   value: "#C7D9E8",  swatch: "#C7D9E8" },  // blueprint
  { name: "桃粉",   value: "#F5CEC7",  swatch: "#F5CEC7" },  // warm rose
  { name: "丁香",   value: "#D9D0E8",  swatch: "#D9D0E8" },  // lilac
  { name: "天蓝",   value: "#a5d8f3",  swatch: "#a5d8f3" },  // sky tint
  { name: "珊瑚",   value: "#9bc4e8",  swatch: "#9bc4e8" },  // alarm
  { name: "石墨",   value: "#D0CBC0",  swatch: "#D0CBC0" },  // graphite
];

// Font colors — slightly richer + deeper so writing on tinted bg stays
// readable. The darkest neutral is not pure black — it matches --ink.
const PALETTE_FG = [
  { name: "默认",   value: null,       swatch: "#1c1917" },
  { name: "墨",     value: "#1c1917",  swatch: "#1c1917" },
  { name: "朱砂",   value: "#9B1C1C",  swatch: "#9B1C1C" },  // deeper vermilion
  { name: "灰蓝",   value: "#075985",  swatch: "#075985" },  // deep sky
  { name: "钢青",   value: "#0e7490",  swatch: "#0e7490" },  // steel teal
  { name: "松",     value: "#14532D",  swatch: "#14532D" },  // pine
  { name: "靛",     value: "#1E3A8A",  swatch: "#1E3A8A" },  // indigo
  { name: "蔷薇",   value: "#A21CAF",  swatch: "#A21CAF" },  // rose-purple
  { name: "青灰",   value: "#44403C",  swatch: "#44403C" },  // softer neutral
];

// Stable key for a cell selection target.
const cellKey = (rowId, fieldId) => `${rowId}::${fieldId}`;

function makeEmptySelection() {
  // Set of "rowId::fieldId" strings.
  return new Set();
}

// Resolve effective style for a cell across the master/derived split.
function getCellStyle(viewKey, row, fieldId, viewStyles) {
  if (!row) return null;
  if (viewKey === "master") {
    const cs = row.cellStyles;
    return (cs && cs[fieldId]) || null;
  }
  const bucket = (viewStyles && viewStyles[viewKey]) || null;
  if (!bucket) return null;
  const rowMap = bucket[row.id];
  return (rowMap && rowMap[fieldId]) || null;
}

// ---------------------------------------------------------------------------
// Sticky-column helper
// ---------------------------------------------------------------------------
// Every table view that shows a row-number column followed by 集 / 场 wants
// the same sticky behaviour: rownum (40px) → ji (42px, optional) → chang
// (42px, optional). The columns to "freeze" are intersected with what
// actually exists in profile.columns.

const STICKY_CANDIDATES = ["ji", "chang"];
const STICKY_WIDTH = { ji: 42, chang: 104 };
const ROWNUM_WIDTH = 28;

function useStickyCols(columns, leadingOffset = ROWNUM_WIDTH) {
  return useMemo(() => {
    const cols = STICKY_CANDIDATES.filter(
      (id) => columns.some((c) => c.id === id)
    );
    const leftOf = {};
    let left = leadingOffset;
    for (const id of cols) {
      leftOf[id] = left;
      left += STICKY_WIDTH[id] || 42;
    }
    return { cols, leftOf };
  }, [columns, leadingOffset]);
}

// ---------------------------------------------------------------------------
// SceneSearchWidget — 集-场 快速搜索浮层 (Ctrl+G 唤出)
// ---------------------------------------------------------------------------
function SceneSearchWidget({ rows }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [matchIdx, setMatchIdx] = useState(0);
  const inputRef = useRef(null);

  const matches = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.trim().replace(/[－—–]/g, "-");
    return rows.filter((r) => {
      const ji = (r.fields?.ji ?? "").toString();
      const chang = (r.fields?.chang ?? "").toString();
      const label = ji + "-" + chang;
      if (label.includes(q)) return true;
      if (q.indexOf("-") === -1) {
        return chang === q || ji === q;
      }
      return false;
    });
  }, [rows, query]);

  useEffect(() => {
    if (open && inputRef.current) inputRef.current.focus();
  }, [open]);

  useEffect(() => {
    const handler = (e) => {
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const doScroll = (idx) => {
    const row = matches[idx];
    if (!row) return;
    const el = document.querySelector(`[data-row-id="${row.id}"]`);
    if (!el) return;
    const scrollParent = el.closest(".tab-panel") || el.closest(".main") || el.parentElement;
    if (scrollParent) {
      const rect = el.getBoundingClientRect();
      const parentRect = scrollParent.getBoundingClientRect();
      const offset = rect.top - parentRect.top - parentRect.height / 2 + rect.height / 2;
      scrollParent.scrollBy({ top: offset, behavior: "smooth" });
    } else {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    document.querySelectorAll(".scene-search-hit").forEach((e) => e.classList.remove("scene-search-hit"));
    el.classList.add("scene-search-hit");
    setTimeout(() => el.classList.remove("scene-search-hit"), 2000);
  };

  useEffect(() => {
    if (matches.length > 0) {
      setTimeout(() => doScroll(matchIdx), 50);
    }
  }, [matchIdx, matches.length > 0 ? matches[matchIdx]?.id : null]);

  const goNext = () => setMatchIdx((i) => (i + 1) % (matches.length || 1));
  const goPrev = () => setMatchIdx((i) => (i - 1 + (matches.length || 1)) % (matches.length || 1));

  const onKeyDown = (e) => {
    if (e.key === "Enter") { e.shiftKey ? goPrev() : goNext(); e.preventDefault(); }
    if (e.key === "Escape") { setOpen(false); setQuery(""); }
  };

  if (!open) return null;

  return (
    <div className="scene-search-overlay">
      <div className="scene-search-bar">
        <span className="scene-search-icon">🔍</span>
        <input
          ref={inputRef}
          className="scene-search-input"
          placeholder="集-场，如 6-25"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setMatchIdx(0); }}
          onKeyDown={onKeyDown}
        />
        <span className="scene-search-count">
          {query.trim() ? `${matches.length ? matchIdx + 1 : 0}/${matches.length}` : ""}
        </span>
        <button className="scene-search-nav" onClick={() => goPrev()} disabled={!matches.length} title="上一个 (Shift+Enter)">▲</button>
        <button className="scene-search-nav" onClick={() => goNext()} disabled={!matches.length} title="下一个 (Enter)">▼</button>
        <button className="scene-search-close" onClick={() => { setOpen(false); setQuery(""); }} title="关闭 (Esc)">✕</button>
      </div>
    </div>
  );
}

// Selection hook — Excel-like behaviour with mouse-drag support:
//   click row-handle  → select whole row (Shift = range, ⌘ = toggle)
//   drag row-handle   → extend row range as the cursor moves
//   click col-header  → select whole column (Shift = range from last col)
//   drag col-header   → extend column range
//   click cell        → select single cell (Shift = range, ⌘ = toggle)
//   drag cell         → select rectangular range (⌘ adds to prior selection)
//   ⌘A                → select all visible cells
//   Esc               → clear
function useSelection({ orderedRows, orderedColumns, groupOf }) {
  // selection: Set<"rowId::fieldId">
  const [selection, setSelection] = useState(() => makeEmptySelection());
  // anchor: { kind: "cell"|"row"|"col", rowId?, fieldId?, groupKey? }
  // groupKey = 上一次落在某个分组内的"锚"。点列头/⌘A 会限定到这个分组,
  // ⇧⌘ 修饰键可绕过分组限定。
  const [anchor, setAnchor] = useState(null);

  const groupOfFn = groupOf || (() => "_all_");

  // Drag state lives in a ref so the window-level mousemove/up handlers see
  // the latest value without re-subscribing on every render. A parallel
  // `isDragging` state lets callers hide inline text selection via CSS.
  const dragRef = useRef(null);
  const dragBaseRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  const allCellsForRow = useCallback((rowId) => {
    return orderedColumns.map((c) => cellKey(rowId, c.id));
  }, [orderedColumns]);

  // groupKey: 限定只返回属于该分组的行。null/undefined = 全表。
  const allCellsForCol = useCallback((fieldId, groupKey) => {
    if (groupKey == null) return orderedRows.map((r) => cellKey(r.id, fieldId));
    return orderedRows
      .filter((r) => groupOfFn(r.id) === groupKey)
      .map((r) => cellKey(r.id, fieldId));
  }, [orderedRows, groupOfFn]);

  const allCells = useCallback((groupKey) => {
    const filtered = groupKey == null
      ? orderedRows
      : orderedRows.filter((r) => groupOfFn(r.id) === groupKey);
    const out = [];
    for (const r of filtered) {
      for (const c of orderedColumns) out.push(cellKey(r.id, c.id));
    }
    return out;
  }, [orderedRows, orderedColumns, groupOfFn]);

  const clear = useCallback(() => {
    setSelection(makeEmptySelection());
    setAnchor(null);
  }, []);

  const selectCells = useCallback((keys, mode) => {
    setSelection((prev) => {
      if (mode === "replace") return new Set(keys);
      const next = new Set(prev);
      if (mode === "toggle") {
        for (const k of keys) {
          if (next.has(k)) next.delete(k); else next.add(k);
        }
      } else { // "add"
        for (const k of keys) next.add(k);
      }
      return next;
    });
  }, []);

  // Compute the keys covered by a drag between two coordinates.
  // kind: "cell" | "row" | "col"
  const computeDragKeys = useCallback((drag, endRowId, endFieldId) => {
    if (drag.kind === "cell") {
      const r0i = orderedRows.findIndex((r) => r.id === drag.startRowId);
      const r1i = orderedRows.findIndex((r) => r.id === endRowId);
      const c0i = orderedColumns.findIndex((c) => c.id === drag.startFieldId);
      const c1i = orderedColumns.findIndex((c) => c.id === endFieldId);
      if (r0i < 0 || r1i < 0 || c0i < 0 || c1i < 0) return [];
      const rLo = Math.min(r0i, r1i), rHi = Math.max(r0i, r1i);
      const cLo = Math.min(c0i, c1i), cHi = Math.max(c0i, c1i);
      const keys = [];
      for (let i = rLo; i <= rHi; i++) {
        for (let j = cLo; j <= cHi; j++) {
          keys.push(cellKey(orderedRows[i].id, orderedColumns[j].id));
        }
      }
      return keys;
    }
    if (drag.kind === "row") {
      const r0i = orderedRows.findIndex((r) => r.id === drag.startRowId);
      const r1i = orderedRows.findIndex((r) => r.id === endRowId);
      if (r0i < 0 || r1i < 0) return [];
      const rLo = Math.min(r0i, r1i), rHi = Math.max(r0i, r1i);
      const groupKey = drag.groupKey;
      const keys = [];
      for (let i = rLo; i <= rHi; i++) {
        const rid = orderedRows[i].id;
        if (groupKey != null && groupOfFn(rid) !== groupKey) continue;
        keys.push(...allCellsForRow(rid));
      }
      return keys;
    }
    if (drag.kind === "col") {
      const c0i = orderedColumns.findIndex((c) => c.id === drag.startFieldId);
      const c1i = orderedColumns.findIndex((c) => c.id === endFieldId);
      if (c0i < 0 || c1i < 0) return [];
      const cLo = Math.min(c0i, c1i), cHi = Math.max(c0i, c1i);
      const keys = [];
      for (let j = cLo; j <= cHi; j++) keys.push(...allCellsForCol(orderedColumns[j].id));
      return keys;
    }
    return [];
  }, [orderedRows, orderedColumns, allCellsForRow, allCellsForCol]);

  const updateDragPreview = useCallback((endRowId, endFieldId) => {
    const drag = dragRef.current;
    if (!drag) return;
    // 第一次真正"移到别的格子"时，才正式标记进入拖动状态。
    // 这样单纯的"点一下"不会触发 .cell-input 的 pointer-events: none。
    const movedAway = (
      (drag.kind === "cell" && (endRowId !== drag.startRowId || endFieldId !== drag.startFieldId)) ||
      (drag.kind === "row"  && endRowId !== drag.startRowId) ||
      (drag.kind === "col"  && endFieldId !== drag.startFieldId)
    );
    if (drag.armed && movedAway) {
      drag.armed = false;
      setIsDragging(true);
    }
    if (!movedAway && drag.armed) return;
    const keys = computeDragKeys(drag, endRowId, endFieldId);
    const base = dragBaseRef.current;
    if (drag.additive && base) {
      const next = new Set(base);
      for (const k of keys) next.add(k);
      setSelection(next);
    } else {
      setSelection(new Set(keys));
    }
  }, [computeDragKeys]);

  const startDrag = useCallback((kind, rowId, fieldId, ev) => {
    const additive = !!(ev && (ev.metaKey || ev.ctrlKey));
    dragRef.current = {
      kind,
      startRowId: rowId,
      startFieldId: fieldId,
      groupKey: rowId ? groupOfFn(rowId) : null,
      additive,
      armed: true,
    };
    dragBaseRef.current = additive ? new Set(selection) : null;
    // 不立刻进入"拖动中"状态 — 这会让 .cell-input 失去 pointer-events，
    // 阻止 input 获得焦点。只有在鼠标真的移动到了别的格子触发
    // updateDragPreview 时，才把 isDragging 置为 true。
  }, [selection, groupOfFn]);

  // Install global mouseup once to end any drag.
  useEffect(() => {
    const onUp = () => {
      if (dragRef.current) {
        dragRef.current = null;
        dragBaseRef.current = null;
        setIsDragging(false);
      }
    };
    window.addEventListener("mouseup", onUp);
    return () => window.removeEventListener("mouseup", onUp);
  }, []);

  // ----- Cell interactions ----------------------------------------------
  const onCellMouseDown = useCallback((rowId, fieldId, ev) => {
    const k = cellKey(rowId, fieldId);
    const ri = orderedRows.findIndex((r) => r.id === rowId);
    const ci = orderedColumns.findIndex((c) => c.id === fieldId);
    if (ev.shiftKey && anchor && anchor.kind === "cell") {
      const rA = orderedRows.findIndex((r) => r.id === anchor.rowId);
      const cA = orderedColumns.findIndex((c) => c.id === anchor.fieldId);
      if (rA < 0 || cA < 0) {
        selectCells([k], "replace");
      } else {
        const r0 = Math.min(rA, ri), r1 = Math.max(rA, ri);
        const c0 = Math.min(cA, ci), c1 = Math.max(cA, ci);
        const keys = [];
        for (let i = r0; i <= r1; i++) {
          for (let j = c0; j <= c1; j++) {
            keys.push(cellKey(orderedRows[i].id, orderedColumns[j].id));
          }
        }
        selectCells(keys, "replace");
      }
    } else if (ev.metaKey || ev.ctrlKey) {
      selectCells([k], "toggle");
      setAnchor({ kind: "cell", rowId, fieldId, groupKey: groupOfFn(rowId) });
      startDrag("cell", rowId, fieldId, ev);
    } else {
      selectCells([k], "replace");
      setAnchor({ kind: "cell", rowId, fieldId, groupKey: groupOfFn(rowId) });
      startDrag("cell", rowId, fieldId, ev);
    }
  }, [anchor, orderedRows, orderedColumns, selectCells, startDrag, groupOfFn]);

  const onCellMouseEnter = useCallback((rowId, fieldId) => {
    const drag = dragRef.current;
    if (!drag || drag.kind !== "cell") return;
    updateDragPreview(rowId, fieldId);
  }, [updateDragPreview]);

  // ----- Row handle interactions ----------------------------------------
  const onRowHandleMouseDown = useCallback((rowId, ev) => {
    if (ev && ev.button != null && ev.button !== 0) return;
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
    if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
    const ri = orderedRows.findIndex((r) => r.id === rowId);
    const gk = groupOfFn(rowId);
    if (ev.shiftKey && anchor && anchor.kind === "row") {
      if (anchor.groupKey !== gk) {
        selectCells(allCellsForRow(rowId), "replace");
        setAnchor({ kind: "row", rowId, groupKey: gk });
        startDrag("row", rowId, null, ev);
        return;
      }
      const rA = orderedRows.findIndex((r) => r.id === anchor.rowId);
      if (rA < 0) { selectCells(allCellsForRow(rowId), "replace"); return; }
      const r0 = Math.min(rA, ri), r1 = Math.max(rA, ri);
      const rangeGroupKey = anchor.groupKey || gk;
      const keys = [];
      for (let i = r0; i <= r1; i++) {
        const rid = orderedRows[i].id;
        if (rangeGroupKey != null && groupOfFn(rid) !== rangeGroupKey) continue;
        keys.push(...allCellsForRow(rid));
      }
      selectCells(keys, "replace");
    } else if (ev.metaKey || ev.ctrlKey) {
      selectCells(allCellsForRow(rowId), "toggle");
      setAnchor({ kind: "row", rowId, groupKey: gk });
      startDrag("row", rowId, null, ev);
    } else {
      selectCells(allCellsForRow(rowId), "replace");
      setAnchor({ kind: "row", rowId, groupKey: gk });
      startDrag("row", rowId, null, ev);
    }
  }, [anchor, orderedRows, allCellsForRow, selectCells, startDrag, groupOfFn]);

  const onRowHandleEnter = useCallback((rowId) => {
    const drag = dragRef.current;
    if (!drag || drag.kind !== "row") return;
    updateDragPreview(rowId, null);
  }, [updateDragPreview]);

  // ----- Column header interactions -------------------------------------
  // 单击列头:默认按上一次锚定的 groupKey 限定到该分组的这一列。
  // ⇧⌘(⇧⌃) 修饰键可绕过分组限定,选整列(全表)。
  const onColHeaderMouseDown = useCallback((fieldId, ev) => {
    const ci = orderedColumns.findIndex((c) => c.id === fieldId);
    const escapeGroup = !!(ev.metaKey && ev.shiftKey) || !!(ev.ctrlKey && ev.shiftKey);
    const groupKey = (!escapeGroup && anchor && anchor.groupKey) ? anchor.groupKey : null;
    if (ev.shiftKey && !escapeGroup && anchor && anchor.kind === "col") {
      const cA = orderedColumns.findIndex((c) => c.id === anchor.fieldId);
      if (cA < 0) { selectCells(allCellsForCol(fieldId, groupKey), "replace"); return; }
      const c0 = Math.min(cA, ci), c1 = Math.max(cA, ci);
      const keys = [];
      for (let j = c0; j <= c1; j++) keys.push(...allCellsForCol(orderedColumns[j].id, groupKey));
      selectCells(keys, "replace");
    } else if (ev.metaKey || ev.ctrlKey) {
      // ⌘ 或 ⌘⇧ 都进入 add 模式,这里 escapeGroup 已计算过
      selectCells(allCellsForCol(fieldId, groupKey), "add");
      setAnchor({ kind: "col", fieldId, groupKey });
      startDrag("col", null, fieldId, ev);
    } else {
      selectCells(allCellsForCol(fieldId, groupKey), "replace");
      setAnchor({ kind: "col", fieldId, groupKey });
      startDrag("col", null, fieldId, ev);
    }
  }, [anchor, orderedColumns, allCellsForCol, selectCells, startDrag]);

  const onColHeaderEnter = useCallback((fieldId) => {
    const drag = dragRef.current;
    if (!drag || drag.kind !== "col") return;
    updateDragPreview(null, fieldId);
  }, [updateDragPreview]);

  // ⌘A 按上一次 anchor 的分组限定;⇧⌘A 跨组全选
  const selectAll = useCallback((escapeGroup = false) => {
    const groupKey = (!escapeGroup && anchor && anchor.groupKey) ? anchor.groupKey : null;
    selectCells(allCells(groupKey), "replace");
  }, [allCells, selectCells, anchor]);

  // Convert internal Set into ordered array of {rowId, fieldId}
  const targets = useMemo(() => {
    const out = [];
    for (const k of selection) {
      const idx = k.indexOf("::");
      if (idx < 0) continue;
      out.push({ rowId: k.slice(0, idx), fieldId: k.slice(idx + 2) });
    }
    return out;
  }, [selection]);

  // ----- Keyboard navigation: Arrow keys move anchor, Shift+Arrow extends selection -----
  const handleKeyNavWrapped = useCallback((ev) => {
    const { key, shiftKey } = ev;
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) return;
    if (!anchor) return;

    // Row-mode: clicked row handle → Shift+↑↓ extends row selection
    if (anchor.kind === "row") {
      if (key !== "ArrowUp" && key !== "ArrowDown") return;
      ev.preventDefault();
      const focusRowId = anchor._focusRow || anchor.rowId;
      const fri = orderedRows.findIndex((r) => r.id === focusRowId);
      if (fri < 0) return;
      let nr = fri;
      if (key === "ArrowUp") nr = Math.max(0, fri - 1);
      else nr = Math.min(orderedRows.length - 1, fri + 1);
      if (nr === fri) return;
      const newRowId = orderedRows[nr].id;
      if (shiftKey) {
        const groupKey = anchor.groupKey || groupOfFn(anchor.rowId);
        if (groupKey != null && groupOfFn(newRowId) !== groupKey) return;
        const rA = orderedRows.findIndex((r) => r.id === anchor.rowId);
        const r0 = Math.min(rA, nr), r1 = Math.max(rA, nr);
        const keys = [];
        for (let i = r0; i <= r1; i++) {
          const rid = orderedRows[i].id;
          if (groupKey != null && groupOfFn(rid) !== groupKey) continue;
          keys.push(...allCellsForRow(rid));
        }
        selectCells(keys, "replace");
        setAnchor((prev) => ({ ...prev, _focusRow: newRowId }));
      } else {
        selectCells(allCellsForRow(newRowId), "replace");
        setAnchor({ kind: "row", rowId: newRowId, groupKey: groupOfFn(newRowId) });
      }
      return;
    }

    // Cell-mode
    if (anchor.kind !== "cell") return;
    ev.preventDefault();

    const focusRowId = anchor._focusRow || anchor.rowId;
    const focusFieldId = anchor._focusCol || anchor.fieldId;
    const fri = orderedRows.findIndex((r) => r.id === focusRowId);
    const fci = orderedColumns.findIndex((c) => c.id === focusFieldId);
    if (fri < 0 || fci < 0) return;

    let nr = fri, nc = fci;
    if (key === "ArrowUp") nr = Math.max(0, fri - 1);
    else if (key === "ArrowDown") nr = Math.min(orderedRows.length - 1, fri + 1);
    else if (key === "ArrowLeft") nc = Math.max(0, fci - 1);
    else if (key === "ArrowRight") nc = Math.min(orderedColumns.length - 1, fci + 1);

    if (nr === fri && nc === fci) return;

    const newRowId = orderedRows[nr].id;
    const newFieldId = orderedColumns[nc].id;

    if (shiftKey) {
      const rA = orderedRows.findIndex((r) => r.id === anchor.rowId);
      const cA = orderedColumns.findIndex((c) => c.id === anchor.fieldId);
      const r0 = Math.min(rA, nr), r1 = Math.max(rA, nr);
      const c0 = Math.min(cA, nc), c1 = Math.max(cA, nc);
      const keys = [];
      for (let i = r0; i <= r1; i++) {
        for (let j = c0; j <= c1; j++) {
          keys.push(cellKey(orderedRows[i].id, orderedColumns[j].id));
        }
      }
      selectCells(keys, "replace");
      setAnchor((prev) => ({ ...prev, _focusRow: newRowId, _focusCol: newFieldId }));
    } else {
      const k = cellKey(newRowId, newFieldId);
      selectCells([k], "replace");
      setAnchor({ kind: "cell", rowId: newRowId, fieldId: newFieldId, groupKey: groupOfFn(newRowId) });
    }
  }, [anchor, orderedRows, orderedColumns, selectCells, allCellsForRow, groupOfFn]);

  return {
    selection,
    targets,
    anchor,
    isSelected: (rowId, fieldId) => selection.has(cellKey(rowId, fieldId)),
    isDragging,
    onCellMouseDown,
    onCellMouseEnter,
    onRowHandleMouseDown,
    onRowHandleEnter,
    onColHeaderMouseDown,
    onColHeaderEnter,
    selectAll,
    clear,
    count: selection.size,
    orderedRows,
    orderedColumns,
    handleKeyNav: handleKeyNavWrapped,
  };
}

// Color palette toolbar — sticky strip below main toolbar.
// Shown on tabs that support coloring; respects the active selection.
function PaletteBar({ count, onApplyBg, onApplyFg, onClearStyle, onClearSelection, onSelectAll, viewLabel, zoom = 100, onZoom, extraActions }) {
  const hasPalette = !!onApplyBg;
  return (
    <div className="palette-bar">
      {hasPalette && <span className="palette-info">
        <span className="palette-info-label">{viewLabel}</span>
        <span className="palette-info-count">
          {count > 0 ? `已选 ${count} 格` : "未选择 — 点击行号 / 列头 / 单元格"}
        </span>
      </span>}
      {hasPalette && <div className="palette-group" title="底色 — 选中后点击应用">
        <span className="palette-group-label">底色</span>
        {PALETTE_BG.map((c) => (
          <button
            key={`bg-${c.name}`}
            className={`palette-swatch ${c.value === null ? "is-clear" : ""}`}
            disabled={count === 0}
            style={{ background: c.swatch }}
            title={`底色：${c.name}`}
            onClick={() => onApplyBg(c.value)}
          >
            {c.value === null ? "⌀" : ""}
          </button>
        ))}
      </div>}
      {hasPalette && <div className="palette-group" title="字色 — 选中后点击应用">
        <span className="palette-group-label">字色</span>
        {PALETTE_FG.map((c) => (
          <button
            key={`fg-${c.name}`}
            className={`palette-swatch palette-swatch-fg ${c.value === null ? "is-clear" : ""}`}
            disabled={count === 0}
            style={{ color: c.swatch, borderColor: c.value === null ? null : c.swatch }}
            title={`字色：${c.name}`}
            onClick={() => onApplyFg(c.value)}
          >
            {c.value === null ? "⌀" : "A"}
          </button>
        ))}
      </div>}
      {hasPalette && <div className="palette-actions">
      </div>}
      {extraActions && (
        <div className="palette-extra-actions">
          {extraActions}
        </div>
      )}
      {onZoom && (
        <div className="palette-zoom" style={!hasPalette && !extraActions ? { marginLeft: "auto" } : undefined}>
          <button className="zoom-btn" onClick={() => onZoom(z => Math.max(60, z - 10))} disabled={zoom <= 60} title="缩小">－</button>
          <span className="zoom-label" onClick={() => onZoom(100)} title="点击重置为 100%">{zoom}%</span>
          <button className="zoom-btn" onClick={() => onZoom(z => Math.min(150, z + 10))} disabled={zoom >= 150} title="放大">＋</button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Custom hooks
// ---------------------------------------------------------------------------

function useDebouncedSave(state, profile) {
  const masterTimer = useRef(null);
  const scheduleTimer = useRef(null);
  const roleSchedTimer = useRef(null);
  const prTimer = useRef(null);
  const vsTimer = useRef(null);
  const [saving, setSaving] = useState(false);
  const lastMasterRef = useRef(null);
  const lastScheduleRef = useRef(null);
  const lastRoleSchedRef = useRef(null);
  const lastPrRef = useRef(null);
  const lastVsRef = useRef(null);

  useEffect(() => {
    if (!profile) return;
    if (lastMasterRef.current === state.master) return;
    lastMasterRef.current = state.master;

    if (masterTimer.current) clearTimeout(masterTimer.current);
    masterTimer.current = setTimeout(async () => {
      setSaving(true);
      try { await apiPost("/api/master", state.master); } catch {}
      setSaving(false);
    }, SAVE_DEBOUNCE_MS);
    return () => masterTimer.current && clearTimeout(masterTimer.current);
  }, [state.master, profile]);

  useEffect(() => {
    if (!profile) return;
    if (lastScheduleRef.current === state.schedule) return;
    lastScheduleRef.current = state.schedule;

    if (scheduleTimer.current) clearTimeout(scheduleTimer.current);
    const payload = state.schedule;
    scheduleTimer.current = setTimeout(async () => {
      scheduleTimer.current = null;
      setSaving(true);
      try { await apiPost("/api/schedule", payload); } catch {}
      setSaving(false);
    }, SAVE_DEBOUNCE_MS);
    return () => {
      if (scheduleTimer.current) {
        clearTimeout(scheduleTimer.current);
        scheduleTimer.current = null;
      }
    };
  }, [state.schedule, profile]);

  useEffect(() => {
    if (!profile) return;
    const flushPending = () => {
      if (scheduleTimer.current && lastScheduleRef.current) {
        clearTimeout(scheduleTimer.current);
        scheduleTimer.current = null;
        try {
          fetch("/api/schedule", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(lastScheduleRef.current),
            keepalive: true,
          }).catch(() => {});
        } catch {}
      }
    };
    window.addEventListener("beforeunload", flushPending);
    const onVis = () => { if (document.visibilityState === "hidden") flushPending(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("beforeunload", flushPending);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    if (lastRoleSchedRef.current === state.roleSchedule) return;
    lastRoleSchedRef.current = state.roleSchedule;

    if (roleSchedTimer.current) clearTimeout(roleSchedTimer.current);
    roleSchedTimer.current = setTimeout(async () => {
      setSaving(true);
      try { await apiPost("/api/role_schedule", state.roleSchedule); } catch {}
      setSaving(false);
    }, SAVE_DEBOUNCE_MS);
    return () => roleSchedTimer.current && clearTimeout(roleSchedTimer.current);
  }, [state.roleSchedule, profile]);

  useEffect(() => {
    if (!profile) return;
    if (lastPrRef.current === state.productionReports) return;
    lastPrRef.current = state.productionReports;

    if (prTimer.current) clearTimeout(prTimer.current);
    prTimer.current = setTimeout(async () => {
      setSaving(true);
      try { await apiPost("/api/production_reports", state.productionReports); } catch {}
      setSaving(false);
    }, SAVE_DEBOUNCE_MS);
    return () => prTimer.current && clearTimeout(prTimer.current);
  }, [state.productionReports, profile]);

  useEffect(() => {
    if (!profile) return;
    if (lastVsRef.current === state.viewStyles) return;
    lastVsRef.current = state.viewStyles;

    if (vsTimer.current) clearTimeout(vsTimer.current);
    vsTimer.current = setTimeout(async () => {
      setSaving(true);
      try { await apiPost("/api/view_styles", state.viewStyles); } catch {}
      setSaving(false);
    }, SAVE_DEBOUNCE_MS);
    return () => vsTimer.current && clearTimeout(vsTimer.current);
  }, [state.viewStyles, profile]);

  const lsTimer = useRef(null);
  const lastLsRef = useRef(null);

  useEffect(() => {
    if (!profile) return;
    if (lastLsRef.current === state.locationStatus) return;
    lastLsRef.current = state.locationStatus;

    if (lsTimer.current) clearTimeout(lsTimer.current);
    lsTimer.current = setTimeout(async () => {
      setSaving(true);
      try { await apiPost("/api/location_status", state.locationStatus); } catch {}
      setSaving(false);
    }, SAVE_DEBOUNCE_MS);
    return () => lsTimer.current && clearTimeout(lsTimer.current);
  }, [state.locationStatus, profile]);

  return saving;
}

function useKeyboardShortcuts(dispatch, onToast) {
  useEffect(() => {
    const onKey = (e) => {
      const active = document.activeElement;
      const isEditing = active && (
        active.tagName === "INPUT" ||
        active.tagName === "TEXTAREA" ||
        active.isContentEditable
      );
      // allow undo/redo even when input focused (matches Excel/most editors)
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === "z" && !e.shiftKey) {
        if (isEditing) return; // let input handle its own undo
        e.preventDefault();
        dispatch({ type: "UNDO" });
        onToast && onToast({ message: "↩ 已撤销", action: null, variant: "undo" });
      } else if (meta && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
        if (isEditing) return;
        e.preventDefault();
        dispatch({ type: "REDO" });
        onToast && onToast({ message: "↪ 已重做", action: null, variant: "undo" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch, onToast]);
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

