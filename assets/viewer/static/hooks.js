function makeBlankRow(inheritFields = {}) {
  const id = `_new_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    excelRow: null,
    sourceOrder: -1,
    discarded: false,
    isVirtual: true,
    // 标记手工新增,用于视觉区分
    fields: { ...inheritFields }
  };
}
const PALETTE_BG = [
  { name: "\u65E0", value: null, swatch: "transparent" },
  { name: "\u6C99\u9EC4", value: "#F4E4BC", swatch: "#F4E4BC" },
  // vintage paper
  { name: "\u8584\u8377", value: "#C8E6D0", swatch: "#C8E6D0" },
  // map mint
  { name: "\u5929\u9752", value: "#C7D9E8", swatch: "#C7D9E8" },
  // blueprint
  { name: "\u6843\u7C89", value: "#F5CEC7", swatch: "#F5CEC7" },
  // warm rose
  { name: "\u4E01\u9999", value: "#D9D0E8", swatch: "#D9D0E8" },
  // lilac
  { name: "\u5929\u84DD", value: "#a5d8f3", swatch: "#a5d8f3" },
  // sky tint
  { name: "\u73CA\u745A", value: "#9bc4e8", swatch: "#9bc4e8" },
  // alarm
  { name: "\u77F3\u58A8", value: "#D0CBC0", swatch: "#D0CBC0" }
  // graphite
];
const PALETTE_FG = [
  { name: "\u9ED8\u8BA4", value: null, swatch: "#1c1917" },
  { name: "\u58A8", value: "#1c1917", swatch: "#1c1917" },
  { name: "\u6731\u7802", value: "#9B1C1C", swatch: "#9B1C1C" },
  // deeper vermilion
  { name: "\u7070\u84DD", value: "#075985", swatch: "#075985" },
  // deep sky
  { name: "\u94A2\u9752", value: "#0e7490", swatch: "#0e7490" },
  // steel teal
  { name: "\u677E", value: "#14532D", swatch: "#14532D" },
  // pine
  { name: "\u975B", value: "#1E3A8A", swatch: "#1E3A8A" },
  // indigo
  { name: "\u8537\u8587", value: "#A21CAF", swatch: "#A21CAF" },
  // rose-purple
  { name: "\u9752\u7070", value: "#44403C", swatch: "#44403C" }
  // softer neutral
];
const cellKey = (rowId, fieldId) => `${rowId}::${fieldId}`;
function makeEmptySelection() {
  return /* @__PURE__ */ new Set();
}
function getCellStyle(viewKey, row, fieldId, viewStyles) {
  if (!row) return null;
  if (viewKey === "master") {
    const cs = row.cellStyles;
    return cs && cs[fieldId] || null;
  }
  const bucket = viewStyles && viewStyles[viewKey] || null;
  if (!bucket) return null;
  const rowMap = bucket[row.id];
  return rowMap && rowMap[fieldId] || null;
}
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
    setTimeout(() => el.classList.remove("scene-search-hit"), 2e3);
  };
  useEffect(() => {
    if (matches.length > 0) {
      setTimeout(() => doScroll(matchIdx), 50);
    }
  }, [matchIdx, matches.length > 0 ? matches[matchIdx]?.id : null]);
  const goNext = () => setMatchIdx((i) => (i + 1) % (matches.length || 1));
  const goPrev = () => setMatchIdx((i) => (i - 1 + (matches.length || 1)) % (matches.length || 1));
  const onKeyDown = (e) => {
    if (e.key === "Enter") {
      e.shiftKey ? goPrev() : goNext();
      e.preventDefault();
    }
    if (e.key === "Escape") {
      setOpen(false);
      setQuery("");
    }
  };
  if (!open) return null;
  return /* @__PURE__ */ React.createElement("div", { className: "scene-search-overlay" }, /* @__PURE__ */ React.createElement("div", { className: "scene-search-bar" }, /* @__PURE__ */ React.createElement("span", { className: "scene-search-icon" }, "\u{1F50D}"), /* @__PURE__ */ React.createElement(
    "input",
    {
      ref: inputRef,
      className: "scene-search-input",
      placeholder: "\u96C6-\u573A\uFF0C\u5982 6-25",
      value: query,
      onChange: (e) => {
        setQuery(e.target.value);
        setMatchIdx(0);
      },
      onKeyDown
    }
  ), /* @__PURE__ */ React.createElement("span", { className: "scene-search-count" }, query.trim() ? `${matches.length ? matchIdx + 1 : 0}/${matches.length}` : ""), /* @__PURE__ */ React.createElement("button", { className: "scene-search-nav", onClick: () => goPrev(), disabled: !matches.length, title: "\u4E0A\u4E00\u4E2A (Shift+Enter)" }, "\u25B2"), /* @__PURE__ */ React.createElement("button", { className: "scene-search-nav", onClick: () => goNext(), disabled: !matches.length, title: "\u4E0B\u4E00\u4E2A (Enter)" }, "\u25BC"), /* @__PURE__ */ React.createElement("button", { className: "scene-search-close", onClick: () => {
    setOpen(false);
    setQuery("");
  }, title: "\u5173\u95ED (Esc)" }, "\u2715")));
}
function useSelection({ orderedRows, orderedColumns, groupOf }) {
  const [selection, setSelection] = useState(() => makeEmptySelection());
  const [anchor, setAnchor] = useState(null);
  const groupOfFn = groupOf || (() => "_all_");
  const dragRef = useRef(null);
  const dragBaseRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const allCellsForRow = useCallback((rowId) => {
    return orderedColumns.map((c) => cellKey(rowId, c.id));
  }, [orderedColumns]);
  const allCellsForCol = useCallback((fieldId, groupKey) => {
    if (groupKey == null) return orderedRows.map((r) => cellKey(r.id, fieldId));
    return orderedRows.filter((r) => groupOfFn(r.id) === groupKey).map((r) => cellKey(r.id, fieldId));
  }, [orderedRows, groupOfFn]);
  const allCells = useCallback((groupKey) => {
    const filtered = groupKey == null ? orderedRows : orderedRows.filter((r) => groupOfFn(r.id) === groupKey);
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
          if (next.has(k)) next.delete(k);
          else next.add(k);
        }
      } else {
        for (const k of keys) next.add(k);
      }
      return next;
    });
  }, []);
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
    const movedAway = drag.kind === "cell" && (endRowId !== drag.startRowId || endFieldId !== drag.startFieldId) || drag.kind === "row" && endRowId !== drag.startRowId || drag.kind === "col" && endFieldId !== drag.startFieldId;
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
      armed: true
    };
    dragBaseRef.current = additive ? new Set(selection) : null;
  }, [selection, groupOfFn]);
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
      if (rA < 0) {
        selectCells(allCellsForRow(rowId), "replace");
        return;
      }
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
  const onColHeaderMouseDown = useCallback((fieldId, ev) => {
    const ci = orderedColumns.findIndex((c) => c.id === fieldId);
    const escapeGroup = !!(ev.metaKey && ev.shiftKey) || !!(ev.ctrlKey && ev.shiftKey);
    const groupKey = !escapeGroup && anchor && anchor.groupKey ? anchor.groupKey : null;
    if (ev.shiftKey && !escapeGroup && anchor && anchor.kind === "col") {
      const cA = orderedColumns.findIndex((c) => c.id === anchor.fieldId);
      if (cA < 0) {
        selectCells(allCellsForCol(fieldId, groupKey), "replace");
        return;
      }
      const c0 = Math.min(cA, ci), c1 = Math.max(cA, ci);
      const keys = [];
      for (let j = c0; j <= c1; j++) keys.push(...allCellsForCol(orderedColumns[j].id, groupKey));
      selectCells(keys, "replace");
    } else if (ev.metaKey || ev.ctrlKey) {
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
  const selectAll = useCallback((escapeGroup = false) => {
    const groupKey = !escapeGroup && anchor && anchor.groupKey ? anchor.groupKey : null;
    selectCells(allCells(groupKey), "replace");
  }, [allCells, selectCells, anchor]);
  const targets = useMemo(() => {
    const out = [];
    for (const k of selection) {
      const idx = k.indexOf("::");
      if (idx < 0) continue;
      out.push({ rowId: k.slice(0, idx), fieldId: k.slice(idx + 2) });
    }
    return out;
  }, [selection]);
  const handleKeyNavWrapped = useCallback((ev) => {
    const { key, shiftKey } = ev;
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) return;
    if (!anchor) return;
    if (anchor.kind === "row") {
      if (key !== "ArrowUp" && key !== "ArrowDown") return;
      ev.preventDefault();
      const focusRowId2 = anchor._focusRow || anchor.rowId;
      const fri2 = orderedRows.findIndex((r) => r.id === focusRowId2);
      if (fri2 < 0) return;
      let nr2 = fri2;
      if (key === "ArrowUp") nr2 = Math.max(0, fri2 - 1);
      else nr2 = Math.min(orderedRows.length - 1, fri2 + 1);
      if (nr2 === fri2) return;
      const newRowId2 = orderedRows[nr2].id;
      if (shiftKey) {
        const groupKey = anchor.groupKey || groupOfFn(anchor.rowId);
        if (groupKey != null && groupOfFn(newRowId2) !== groupKey) return;
        const rA = orderedRows.findIndex((r) => r.id === anchor.rowId);
        const r0 = Math.min(rA, nr2), r1 = Math.max(rA, nr2);
        const keys = [];
        for (let i = r0; i <= r1; i++) {
          const rid = orderedRows[i].id;
          if (groupKey != null && groupOfFn(rid) !== groupKey) continue;
          keys.push(...allCellsForRow(rid));
        }
        selectCells(keys, "replace");
        setAnchor((prev) => ({ ...prev, _focusRow: newRowId2 }));
      } else {
        selectCells(allCellsForRow(newRowId2), "replace");
        setAnchor({ kind: "row", rowId: newRowId2, groupKey: groupOfFn(newRowId2) });
      }
      return;
    }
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
    handleKeyNav: handleKeyNavWrapped
  };
}
function PaletteBar({ count, onApplyBg, onApplyFg, onClearStyle, onClearSelection, onSelectAll, viewLabel, zoom = 100, onZoom, extraActions }) {
  const hasPalette = !!onApplyBg;
  return /* @__PURE__ */ React.createElement("div", { className: "palette-bar" }, hasPalette && /* @__PURE__ */ React.createElement("span", { className: "palette-info" }, /* @__PURE__ */ React.createElement("span", { className: "palette-info-label" }, viewLabel), /* @__PURE__ */ React.createElement("span", { className: "palette-info-count" }, count > 0 ? `\u5DF2\u9009 ${count} \u683C` : "\u672A\u9009\u62E9 \u2014 \u70B9\u51FB\u884C\u53F7 / \u5217\u5934 / \u5355\u5143\u683C")), hasPalette && /* @__PURE__ */ React.createElement("div", { className: "palette-group", title: "\u5E95\u8272 \u2014 \u9009\u4E2D\u540E\u70B9\u51FB\u5E94\u7528" }, /* @__PURE__ */ React.createElement("span", { className: "palette-group-label" }, "\u5E95\u8272"), PALETTE_BG.map((c) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: `bg-${c.name}`,
      className: `palette-swatch ${c.value === null ? "is-clear" : ""}`,
      disabled: count === 0,
      style: { background: c.swatch },
      title: `\u5E95\u8272\uFF1A${c.name}`,
      onClick: () => onApplyBg(c.value)
    },
    c.value === null ? "\u2300" : ""
  ))), hasPalette && /* @__PURE__ */ React.createElement("div", { className: "palette-group", title: "\u5B57\u8272 \u2014 \u9009\u4E2D\u540E\u70B9\u51FB\u5E94\u7528" }, /* @__PURE__ */ React.createElement("span", { className: "palette-group-label" }, "\u5B57\u8272"), PALETTE_FG.map((c) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: `fg-${c.name}`,
      className: `palette-swatch palette-swatch-fg ${c.value === null ? "is-clear" : ""}`,
      disabled: count === 0,
      style: { color: c.swatch, borderColor: c.value === null ? null : c.swatch },
      title: `\u5B57\u8272\uFF1A${c.name}`,
      onClick: () => onApplyFg(c.value)
    },
    c.value === null ? "\u2300" : "A"
  ))), hasPalette && /* @__PURE__ */ React.createElement("div", { className: "palette-actions" }), extraActions && /* @__PURE__ */ React.createElement("div", { className: "palette-extra-actions" }, extraActions), onZoom && /* @__PURE__ */ React.createElement("div", { className: "palette-zoom", style: !hasPalette && !extraActions ? { marginLeft: "auto" } : void 0 }, /* @__PURE__ */ React.createElement("button", { className: "zoom-btn", onClick: () => onZoom((z) => Math.max(60, z - 10)), disabled: zoom <= 60, title: "\u7F29\u5C0F" }, "\uFF0D"), /* @__PURE__ */ React.createElement("span", { className: "zoom-label", onClick: () => onZoom(100), title: "\u70B9\u51FB\u91CD\u7F6E\u4E3A 100%" }, zoom, "%"), /* @__PURE__ */ React.createElement("button", { className: "zoom-btn", onClick: () => onZoom((z) => Math.min(150, z + 10)), disabled: zoom >= 150, title: "\u653E\u5927" }, "\uFF0B")));
}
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
      try {
        await apiPost("/api/master", state.master);
      } catch {
      }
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
      try {
        await apiPost("/api/schedule", payload);
      } catch {
      }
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
            keepalive: true
          }).catch(() => {
          });
        } catch {
        }
      }
    };
    window.addEventListener("beforeunload", flushPending);
    const onVis = () => {
      if (document.visibilityState === "hidden") flushPending();
    };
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
      try {
        await apiPost("/api/role_schedule", state.roleSchedule);
      } catch {
      }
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
      try {
        await apiPost("/api/production_reports", state.productionReports);
      } catch {
      }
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
      try {
        await apiPost("/api/view_styles", state.viewStyles);
      } catch {
      }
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
      try {
        await apiPost("/api/location_status", state.locationStatus);
      } catch {
      }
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
      const isEditing = active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable);
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === "z" && !e.shiftKey) {
        if (isEditing) return;
        e.preventDefault();
        dispatch({ type: "UNDO" });
        onToast && onToast({ message: "\u21A9 \u5DF2\u64A4\u9500", action: null, variant: "undo" });
      } else if (meta && (e.key.toLowerCase() === "y" || e.key.toLowerCase() === "z" && e.shiftKey)) {
        if (isEditing) return;
        e.preventDefault();
        dispatch({ type: "REDO" });
        onToast && onToast({ message: "\u21AA \u5DF2\u91CD\u505A", action: null, variant: "undo" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch, onToast]);
}
