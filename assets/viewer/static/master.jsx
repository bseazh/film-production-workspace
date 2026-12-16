function MasterTable({ master, profile, setProfile, dispatch, onShowConfirm, selection, schedule, showStatusColumns = false, hideStatuses = null, highlightStatus = null, rowClipboard, onCopyRow, onPasteRow }) {
  const visibleColumns = useMemo(() => profile.columns.filter(c => !c.hidden), [profile.columns]);
  const roleAbbreviations = useMemo(
    () => buildRoleAbbreviations(profile, master.rows),
    [profile, master.rows],
  );

  // Abbreviation editor: {colLabel, value, saving}
  const [abbrevEditor, setAbbrevEditor] = useState(null);
  const abbrevInputRef = useRef(null);
  useEffect(() => {
    if (abbrevEditor && abbrevInputRef.current) abbrevInputRef.current.select();
  }, [abbrevEditor?.colLabel]);

  const openAbbrevEditor = (col) => {
    const current = roleAbbreviations[col.label] || col.label.charAt(0);
    setAbbrevEditor({ colLabel: col.label, value: current, saving: false });
  };
  const commitAbbrev = async () => {
    if (!abbrevEditor) return;
    const next = abbrevEditor.value.trim();
    if (!next) return;
    setAbbrevEditor((e) => ({ ...e, saving: true }));
    const updated = { ...((profile.roleAbbreviations) || {}), [abbrevEditor.colLabel]: next };
    try {
      await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleAbbreviations: updated }),
      });
      if (setProfile) setProfile((p) => ({ ...p, roleAbbreviations: updated }));
    } catch (_) {}
    setAbbrevEditor(null);
  };

  // 销场 tab 可以隐藏特定状态的行（如 未拍、甩戏）
  const visibleRows = useMemo(() => {
    if (!hideStatuses || !hideStatuses.length) return master.rows;
    const hideSet = new Set(hideStatuses);
    return master.rows.filter((r) => {
      const status = r.discarded ? "删场" : ((schedule?.sceneState || {})[r.id] || {}).status || "未拍";
      return !hideSet.has(status);
    });
  }, [master.rows, hideStatuses, schedule?.sceneState]);

  // Freeze 集/场 columns (only those present in this project) behind the
  // row-number column so they stay visible while scrolling horizontally.
  const { cols: stickyCols, leftOf: stickyLeftOf } = useStickyCols(visibleColumns);

  // Map row.id → planned date (from schedule.groups), used by 销场 view
  const plannedDateById = useMemo(() => {
    const m = new Map();
    if (!schedule) return m;
    for (const g of schedule.groups || []) {
      for (const sid of g.sceneIds || []) m.set(sid, g.date || "");
    }
    return m;
  }, [schedule]);
  const groupIdByRowId = useMemo(() => {
    const m = new Map();
    if (!schedule) return m;
    for (const g of schedule.groups || []) {
      for (const sid of g.sceneIds || []) m.set(sid, g.id);
    }
    return m;
  }, [schedule]);

  const onDeleteRow = (row) => {
    onShowConfirm({
      title: row.discarded ? "取消删场？" : "标记为删场？",
      message: row.discarded
        ? "取消后此场恢复正常,会重新计入分场表 / 角色戏份表 / 大计划。"
        : "删场不会从顺场表删除,但不计入分场表 / 角色戏份表的统计。销场中此场状态会自动设为「删场」,带删除线保留。",
      options: [
        { label: "取消" },
        {
          label: row.discarded ? "取消删场" : "标记删场",
          primary: true,
          onSelect: () => dispatch({ type: "TOGGLE_DISCARDED", rowId: row.id, discarded: !row.discarded }),
        },
      ],
    });
  };

  const onHardDeleteRow = (row) => {
    onShowConfirm({
      title: "删除此行？",
      message: "此行是手工新增的，删除后将从所有表格中移除，无法恢复。",
      options: [
        { label: "取消" },
        {
          label: "确认删除",
          primary: true,
          danger: true,
          onSelect: () => dispatch({ type: "DELETE_ROW", rowId: row.id }),
        },
      ],
    });
  };

  const [dragRowId, setDragRowId] = useState(null);
  const [dragOverRowId, setDragOverRowId] = useState(null);

  const onRowDragStart = (rowId, e) => {
    setDragRowId(rowId);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/x-master-row", rowId);
  };
  const onRowDragOver = (targetRowId) => {
    if (dragRowId && dragRowId !== targetRowId && dragOverRowId !== targetRowId) {
      setDragOverRowId(targetRowId);
    }
  };
  const onRowDrop = (targetRowId, e) => {
    e.preventDefault();
    const fromId = dragRowId || e.dataTransfer.getData("text/x-master-row");
    setDragRowId(null);
    setDragOverRowId(null);
    if (fromId && targetRowId && fromId !== targetRowId) {
      dispatch({ type: "REORDER_MASTER_ROW", fromId, targetId: targetRowId });
    }
  };
  const onRowDragEnd = () => {
    setDragRowId(null);
    setDragOverRowId(null);
  };

  // Index of the LAST sticky column in profile.columns. The status / 删场
  // columns insert right after it when showStatusColumns is on (销场 tab).
  const lastStickyIdxInProfile = useMemo(() => {
    if (!stickyCols.length) return -1;
    let last = -1;
    visibleColumns.forEach((c, i) => {
      if (stickyCols.indexOf(c.id) >= 0) last = i;
    });
    return last;
  }, [visibleColumns, stickyCols]);

  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th className="col-handle col-rownum sticky-left" style={{ left: 0 }} />
            {visibleColumns.map((col, idx) => {
              const stickyIdx = stickyCols.indexOf(col.id);
              const isSticky = stickyIdx >= 0;
              const isLastSticky = isSticky && stickyIdx === stickyCols.length - 1;
              const left = isSticky ? stickyLeftOf[col.id] : null;
              const headerTh = (
                <th
                  key={col.id}
                  className={[
                    isSticky ? "sticky-left" : "",
                    isLastSticky ? "last" : "",
                    col.type === "role" ? "role-col" : "",
                    col.id === "summary" ? "col-summary" : "",
                    `col-${col.id}`,
                    "colhead-selectable",
                  ].filter(Boolean).join(" ")}
                  style={isSticky ? { left } : null}
                  onMouseDown={(e) => selection && selection.onColHeaderMouseDown(col.id, e)}
                  onMouseEnter={() => selection && selection.onColHeaderEnter(col.id)}
                  title={col.type === "role" ? `${col.label}（双击编辑缩写）` : "点击选整列 / 拖动多列（Shift = 区间，⌘ = 加选）"}
                  onDoubleClick={col.type === "role" ? () => openAbbrevEditor(col) : undefined}
                >
                  {col.type === "role" ? (
                    abbrevEditor && abbrevEditor.colLabel === col.label ? (
                      <span className="role-abbrev-editor" onClick={(e) => e.stopPropagation()}>
                        <input
                          ref={abbrevInputRef}
                          className="role-abbrev-input"
                          value={abbrevEditor.value}
                          onChange={(e) => setAbbrevEditor((ed) => ({ ...ed, value: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitAbbrev();
                            if (e.key === "Escape") setAbbrevEditor(null);
                          }}
                          onBlur={commitAbbrev}
                          disabled={abbrevEditor.saving}
                          maxLength={4}
                          style={{ width: 48 }}
                        />
                      </span>
                    ) : (
                      <span className="role-label" title={`缩写：${roleAbbreviations[col.label] || col.label.charAt(0)}（双击修改）`}>
                        {col.label}
                        <span className="role-abbrev-hint">{roleAbbreviations[col.label] || col.label.charAt(0)}</span>
                      </span>
                    )
                  ) : col.label}
                </th>
              );
              // Insert the 销场 status columns + the 删场 action column
              // immediately after the last sticky column. Order in the screen:
              //   ... 场 | 状态 | 计划日 | 实际拍摄日 | 删场 | 场景 | 次场景 | ...
              if (showStatusColumns && idx === lastStickyIdxInProfile) {
                return (
                  <Fragment key={col.id}>
                    {headerTh}
                    <th key="__status__" style={{ width: 96 }}>状态</th>
                    <th key="__planned__" style={{ width: 110 }}>计划日</th>
                    <th key="__actual__" style={{ width: 116 }}>实际拍摄日</th>
                  </Fragment>
                );
              }
              return headerTh;
            })}
            {!showStatusColumns && (
              <th className="col-action" style={{ width: 80 }}>删场</th>
            )}
          </tr>
        </thead>
        <tbody>
          {visibleRows.map((row, rIdx) => (
            <MasterRow
              key={row.id}
              row={row}
              rowIndex={rIdx}
              columns={visibleColumns}
              stickyCols={stickyCols}
              stickyLeftOf={stickyLeftOf}
              roleAbbreviations={roleAbbreviations}
              selection={selection}
              onSetField={(fieldId, value) => dispatch({ type: "SET_FIELD", rowId: row.id, fieldId, value })}
              onToggleRole={(roleId, abbrev) => dispatch({ type: "TOGGLE_ROLE_CELL", rowId: row.id, roleId, abbrev })}
              onInsertRow={(where) => dispatch({ type: "INSERT_ROW", afterId: row.id, where })}
              onToggleDiscard={() => onDeleteRow(row)}
              onHardDelete={() => onHardDeleteRow(row)}
              onCopyRow={onCopyRow ? () => onCopyRow(row) : null}
              onPasteRow={onPasteRow ? () => onPasteRow(row.id) : null}
              hasPasteRow={!!(rowClipboard)}
              showStatusColumns={showStatusColumns}
              sceneState={schedule?.sceneState}
              plannedDate={plannedDateById.get(row.id) || ""}
              groupId={groupIdByRowId.get(row.id) || null}
              dispatch={dispatch}
              statusInsertAfterIdx={lastStickyIdxInProfile}
              highlightStatus={highlightStatus}
              dragRowId={dragRowId}
              dragOverRowId={dragOverRowId}
              onRowDragStart={onRowDragStart}
              onRowDragOver={onRowDragOver}
              onRowDrop={onRowDrop}
              onRowDragEnd={onRowDragEnd}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MasterRow({ row, rowIndex, columns, stickyCols, stickyLeftOf, roleAbbreviations, selection, onSetField, onToggleRole, onInsertRow, onToggleDiscard, onHardDelete, onCopyRow, onPasteRow, hasPasteRow, showStatusColumns = false, sceneState, plannedDate, groupId = null, dispatch, statusInsertAfterIdx = -1, highlightStatus = null, dragRowId = null, dragOverRowId = null, onRowDragStart, onRowDragOver, onRowDrop, onRowDragEnd }) {
  const [showCtx, setShowCtx] = useState(null); // {x, y}
  const onContextMenu = (e) => {
    e.preventDefault();
    setShowCtx({ x: e.clientX, y: e.clientY });
  };
  const st = (sceneState || {})[row.id] || {};
  const status = row.discarded ? "删场" : (st.status || "未拍");

  // 销场 tab 里这三列直接写回大计划/状态数据。
  const renderStatusBlock = () => (
    <Fragment>
      <td className="col-status">
        <StatusPill
          value={status}
          onChange={(nextStatus, defaultActualDate) => dispatch({
            type: "SET_SCENE_STATUS",
            sceneId: row.id,
            status: nextStatus,
            defaultActualDate: defaultActualDate || plannedDate || null,
          })}
          defaultActualDate={plannedDate || null}
        />
      </td>
      <td className="col-planned">
        <input
          type="date"
          className="date-input sp-date-input"
          value={plannedDate || ""}
          disabled={!groupId}
          title={groupId ? "修改此场所在大计划分组的计划日" : "此场尚未排入大计划,暂无计划日可改"}
          onChange={(e) => {
            if (!groupId) return;
            dispatch({ type: "GROUP_UPDATE", groupId, patch: { date: e.target.value || null } });
          }}
        />
      </td>
      <td className="col-actual">
        <input
          type="date"
          className="date-input sp-date-input"
          value={st.actualDate || ""}
          title="修改实际拍摄日"
          onChange={(e) => dispatch({ type: "SET_ACTUAL_DATE", sceneId: row.id, date: e.target.value || null })}
        />
      </td>
    </Fragment>
  );

  const hlList = Array.isArray(highlightStatus) ? highlightStatus : (highlightStatus ? [highlightStatus] : []);
  const hlMatch = hlList.length > 0 && hlList.includes(status);
  const hlClass = hlMatch ? ("hl-" + ((STATUS_OPTIONS.find((o) => o.value === status) || {}).className || "")) : "";

  return (
    <Fragment>
      <tr
        className={[row.discarded ? "discarded" : "", row.isVirtual ? "row-virtual" : "", hlClass, dragRowId === row.id ? "scene-dragging" : "", dragOverRowId === row.id ? "scene-drop-target" : ""].filter(Boolean).join(" ")}
        onContextMenu={onContextMenu}
        onDragOver={(e) => { if (dragRowId) { e.preventDefault(); onRowDragOver && onRowDragOver(row.id); } }}
        onDrop={(e) => onRowDrop && onRowDrop(row.id, e)}
        data-row-id={row.id}
      >
        <td
          className="col-handle col-rownum sticky-left"
          style={{ left: 0 }}
          onMouseDown={(e) => selection && selection.onRowHandleMouseDown(row.id, e)}
          onMouseEnter={() => selection && selection.onRowHandleEnter(row.id)}
          title="拖动 ⋮⋮ 调整行序 · 点击选整行（Shift = 区间，⌘ = 加选） · 右键插入新行"
        >
          <span
            className="row-drag-grip"
            draggable
            onMouseDown={(e) => e.stopPropagation()}
            onDragStart={(e) => { e.stopPropagation(); onRowDragStart && onRowDragStart(row.id, e); }}
            onDragEnd={onRowDragEnd}
            style={{ cursor: "grab", marginRight: 3, opacity: 0.55, userSelect: "none" }}
            title="拖拽调整行顺序"
          >⋮⋮</span>
          <span className="rownum">{rowIndex + 1}</span>
        </td>
        {columns.map((col, idx) => {
          const stickyIdx = stickyCols.indexOf(col.id);
          const isSticky = stickyIdx >= 0;
          const isLastSticky = isSticky && stickyIdx === stickyCols.length - 1;
          const left = isSticky ? stickyLeftOf[col.id] : null;
          const cell = (
            <MasterCell
              key={col.id}
              col={col}
              row={row}
              roleAbbreviations={roleAbbreviations}
              isSticky={isSticky}
              isLastSticky={isLastSticky}
              left={left}
              selection={selection}
              onSetField={onSetField}
              onToggleRole={onToggleRole}
              statusForRow={showStatusColumns ? status : null}
            />
          );
          if (showStatusColumns && idx === statusInsertAfterIdx) {
            return (
              <Fragment key={col.id}>
                {cell}
                {renderStatusBlock()}
              </Fragment>
            );
          }
          return cell;
        })}
        {!showStatusColumns && (
          <td className="col-action">
            <button
              className={`discard-toggle ${row.discarded ? "active" : ""}`}
              onClick={onToggleDiscard}
            >
              {row.discarded ? "已删场" : "删场"}
            </button>
          </td>
        )}
      </tr>
      {showCtx && (
        <ContextMenu
          x={showCtx.x}
          y={showCtx.y}
          onClose={() => setShowCtx(null)}
          options={[
            { label: "在上方插入空行",  onClick: () => onInsertRow("above") },
            { label: "在下方插入空行",  onClick: () => onInsertRow("below") },
            { separator: true },
            { label: "复制此行", onClick: () => { onCopyRow && onCopyRow(); setShowCtx(null); } },
            { label: "在此行上方粘贴行", onClick: () => { onPasteRow && onPasteRow(); setShowCtx(null); }, disabled: !hasPasteRow },
            { separator: true },
            ...(row.isVirtual
              ? [{ label: "删除此行", onClick: onHardDelete, danger: true }]
              : [{ label: row.discarded ? "取消删场" : "标记为删场", onClick: onToggleDiscard, danger: !row.discarded }]
            ),
          ]}
        />
      )}
    </Fragment>
  );
}

// ---------------------------------------------------------------------------
// LodgingAddressInput — 驻地地址输入 + 高德搜索确认
// ---------------------------------------------------------------------------
function LodgingAddressInput({ value, confirmed, onCommit }) {
  const [draft, setDraft] = useState(value || "");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [popRect, setPopRect] = useState(null);
  const inputRef = useRef(null);
  const popRef = useRef(null);
  const debounceRef = useRef(null);

  useEffect(() => { setDraft(value || ""); }, [value]);

  const recomputeRect = () => {
    if (!inputRef.current) return;
    const r = inputRef.current.getBoundingClientRect();
    setPopRect({ left: r.left, top: r.bottom + 4, width: Math.max(r.width, 320) });
  };

  useEffect(() => {
    if (!open) return;
    recomputeRect();
    const onDocMouseDown = (e) => {
      const isIn = inputRef.current?.contains(e.target) || popRef.current?.contains(e.target);
      if (!isIn) setOpen(false);
    };
    const onScroll = () => recomputeRect();
    document.addEventListener("mousedown", onDocMouseDown);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const search = (q) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!q || q.trim().length < 2) { setResults([]); return; }
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/place_search?q=${encodeURIComponent(q.trim())}`);
        const d = await r.json();
        if (d.ok) setResults(d.results || []);
        else setResults([]);
      } catch { setResults([]); }
      setLoading(false);
    }, 300);
  };

  const pick = (poi) => {
    const label = poi.district ? `${poi.district} · ${poi.name}` : poi.name;
    setDraft(label);
    setOpen(false);
    onCommit(label, true);
    if (poi.location) {
      fetch("/api/geocode/put", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: label,
          location: poi.location,
          name: poi.name,
          address: poi.address || "",
          adcode: poi.adcode || "",
          cityname: poi.city || poi.cityname || "",
          adname: poi.district || "",
        }),
      }).catch(() => {});
    }
  };

  const commitDraft = () => {
    if (draft !== (value || "")) onCommit(draft, false);
    setOpen(false);
  };

  return (
    <Fragment>
      <div className={`lodging-addr-wrap${confirmed ? " lodging-confirmed" : ""}`}>
        <input
          ref={inputRef}
          type="text"
          className="lodging-addr-input"
          placeholder="搜索驻地地址（高德）"
          value={draft}
          onFocus={() => { setOpen(true); recomputeRect(); if (draft.length >= 2) search(draft); }}
          onChange={(e) => { setDraft(e.target.value); setOpen(true); search(e.target.value); setActiveIdx(0); }}
          onBlur={() => { setTimeout(() => { if (!popRef.current?.matches(":hover")) commitDraft(); }, 150); }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              if (open && results[activeIdx]) { pick(results[activeIdx]); e.preventDefault(); }
              else { commitDraft(); e.target.blur(); }
            } else if (e.key === "Escape") { setDraft(value || ""); setOpen(false); e.target.blur(); }
            else if (e.key === "ArrowDown") { if (results.length) { setActiveIdx((i) => Math.min(results.length - 1, i + 1)); e.preventDefault(); } }
            else if (e.key === "ArrowUp") { if (results.length) { setActiveIdx((i) => Math.max(0, i - 1)); e.preventDefault(); } }
          }}
        />
        {confirmed && <span className="lodging-confirmed-badge" title="已确认地址">✓</span>}
      </div>
      {open && popRect && results.length > 0 && ReactDOM.createPortal(
        <div className="loc-pop lodging-pop" ref={popRef} style={{ left: popRect.left, top: popRect.top, width: popRect.width }}>
          {loading && <div className="loc-pop-loading">搜索中...</div>}
          {results.map((poi, idx) => (
            <div
              key={idx}
              className={`loc-pop-item${idx === activeIdx ? " active" : ""}`}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseDown={(e) => { e.preventDefault(); pick(poi); }}
            >
              <span className="loc-pop-name">{poi.name}</span>
              <span className="loc-pop-addr">{poi.district || ""} {poi.address || ""}</span>
            </div>
          ))}
        </div>,
        document.body
      )}
    </Fragment>
  );
}

function LocationCell({ value, onCommit, scene }) {
  const [draft, setDraft] = useState(value == null ? "" : String(value));
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [popRect, setPopRect] = useState(null);   // {left, top, width}
  const [locTab, setLocTab] = useState("local");  // "local" | "amap"
  const inputRef = useRef(null);
  const popRef = useRef(null);
  const debounceRef = useRef(null);

  useEffect(() => { setDraft(value == null ? "" : String(value)); }, [value]);

  const recomputeRect = () => {
    if (!inputRef.current) return;
    const r = inputRef.current.getBoundingClientRect();
    setPopRect({ left: r.left, top: r.bottom + 4, width: Math.max(r.width, 320) });
  };

  useEffect(() => {
    if (!open) return;
    recomputeRect();
    const onDocMouseDown = (e) => {
      const isInInput = inputRef.current && inputRef.current.contains(e.target);
      const isInPop = popRef.current && popRef.current.contains(e.target);
      if (!isInInput && !isInPop) setOpen(false);
    };
    const onScroll = () => recomputeRect();
    document.addEventListener("mousedown", onDocMouseDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  const search = (q) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setErr("");
    if (!q || q.trim().length < 1) { setResults([]); setLoading(false); return; }
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ q: q.trim() });
        if (scene && String(scene).trim()) params.set("scene", String(scene).trim());
        const r = await fetch(`/api/place_search?${params.toString()}`);
        const d = await r.json();
        if (d.ok) {
          setResults(d.results || []);
        } else {
          setResults([]);
          setErr(d.error || "搜索失败");
        }
      } catch (ex) {
        setResults([]);
        setErr(String(ex));
      }
      setLoading(false);
    }, 250);
  };

  const commit = (v) => {
    const final = v == null ? draft : v;
    if (final !== (value == null ? "" : String(value))) onCommit(final);
    setOpen(false);
  };

  const pick = (poi) => {
    const isLocal = poi.type === "local" || poi.source === "local";
    const label = isLocal ? poi.name : (poi.district ? `${poi.district} · ${poi.name}` : poi.name);
    setDraft(label);
    commit(label);
    setEditing(false);
    if (isLocal) {
      fetch("/api/geocode/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queries: [label] }),
      }).catch(() => {});
    } else if (poi.location) {
      fetch("/api/geocode/put", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: label,
          location: poi.location,
          name: poi.name,
          address: poi.address || "",
          adcode: poi.adcode || "",
          cityname: poi.city || poi.cityname || "",
          adname: poi.district || "",
        }),
      }).catch(() => {});
    }
  };

  const showHint = !draft || draft.trim().length === 0;

  if (!editing) {
    return (
      <div
        className="cell-input cell-display loc-display"
        onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}
        title="双击编辑实拍地"
      >
        {draft || <span className="cell-placeholder">实拍地</span>}
      </div>
    );
  }

  return (
    <Fragment>
      <input
        ref={inputRef}
        className="cell-input loc-input"
        value={draft}
        placeholder="实拍地,点击搜索..."
        onFocus={() => { setOpen(true); recomputeRect(); if (draft && draft.trim().length >= 1) search(draft); }}
        onChange={(e) => {
          setDraft(e.target.value);
          setOpen(true);
          recomputeRect();
          search(e.target.value);
        }}
        autoFocus
        onBlur={() => { setTimeout(() => { if (!popRef.current?.matches(":hover")) { commit(); setEditing(false); } }, 150); }}
        onContextMenu={(e) => {
          // 阻止浏览器默认菜单,让外层 td 的 onContextMenu 接管
          e.preventDefault();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            if (open && results[activeIdx]) { pick(results[activeIdx]); e.preventDefault(); }
            else { e.target.blur(); }
          } else if (e.key === "Escape") {
            setDraft(value == null ? "" : String(value));
            setOpen(false); setEditing(false); e.target.blur();
          } else if (e.key === "ArrowDown") {
            if (results.length) { setActiveIdx((i) => Math.min(results.length - 1, i + 1)); e.preventDefault(); }
          } else if (e.key === "ArrowUp") {
            if (results.length) { setActiveIdx((i) => Math.max(0, i - 1)); e.preventDefault(); }
          }
        }}
      />
      {open && popRect && ReactDOM.createPortal((
        <div
          className="loc-pop"
          ref={popRef}
          style={{ left: popRect.left, top: popRect.top, width: popRect.width }}
        >
          {/* Tab switcher */}
          <div className="loc-pop-tabs">
            <button
              className={`loc-pop-tab${locTab === "local" ? " active" : ""}`}
              onMouseDown={(e) => { e.preventDefault(); setLocTab("local"); setActiveIdx(0); }}
            >📁 项目备选</button>
            <button
              className={`loc-pop-tab${locTab === "amap" ? " active" : ""}`}
              onMouseDown={(e) => { e.preventDefault(); setLocTab("amap"); setActiveIdx(0); }}
            >🗺 高德地图</button>
            <span className="loc-pop-hint" style={{marginLeft:"auto",paddingRight:8}}>
              {showHint ? "输入关键字搜索" : (loading ? "搜索中…" : "")}
            </span>
          </div>
          {err && <div className="loc-pop-error">⚠ {err}</div>}
          {showHint && !loading && (
            <div className="loc-pop-empty">
              输入地点名称(如「华美空间」「万丽酒店」),回车选中第一条
            </div>
          )}
          {(() => {
            const isLocal = (p) => p.type === "local" || p.source === "local";
            const filtered = results.filter(locTab === "local" ? isLocal : (p) => !isLocal(p));
            if (!showHint && !loading && filtered.length === 0 && !err) {
              return <div className="loc-pop-empty">{locTab === "local" ? "无项目内备选" : "无高德结果 — 换个关键字试试"}</div>;
            }
            return filtered.map((p, i) => (
              <div
                key={p.id || i}
                className={`loc-pop-item ${i === activeIdx ? "active" : ""}`}
                onMouseDown={(e) => { e.preventDefault(); pick(p); }}
                onMouseEnter={() => setActiveIdx(i)}
                title={p.address}
              >
                <div className="loc-pop-row">
                  <span className="loc-pop-name">{p.name}</span>
                  <span className="loc-pop-region">{[p.city, p.district].filter(Boolean).join(" · ")}</span>
                </div>
                {p.address && <div className="loc-pop-addr">{p.address}</div>}
              </div>
            ));
          })()}
          {draft && draft.trim().length > 0 && (
            <div
              className="loc-pop-keep"
              onMouseDown={(e) => { e.preventDefault(); commit(draft); }}
              title="保留手动输入的文字"
            >
              ⤷ 直接保存「{draft}」(不选高德候选)
            </div>
          )}
        </div>
      ), document.body)}
    </Fragment>
  );
}

function MasterCell({ col, row, roleAbbreviations, isSticky, isLastSticky, left, selection, onSetField, onToggleRole, statusForRow = null }) {
  const value = row.fields[col.id];
  const isSel = selection ? selection.isSelected(row.id, col.id) : false;
  const cellStyle = (row.cellStyles || {})[col.id] || null;
  const suffix = (col.id === "chang" && statusForRow && STATUS_LABEL_SUFFIX[statusForRow])
    ? STATUS_LABEL_SUFFIX[statusForRow]
    : "";
  const cls = [
    isSticky ? "sticky-left" : "",
    isLastSticky ? "last" : "",
    col.type === "role" ? "role-cell" : "",
    col.type === "role" && value ? "has-value" : "",
    col.type === "page" ? "col-page" : "",
    col.id === "tod" ? "col-tod" : "",
    col.id === "io" ? "col-io" : "",
    `col-${col.id}`,
    col.type !== "role" ? "editable" : "",
    isSel ? "cell-selected" : "",
    cellStyle ? "cell-styled" : "",
  ].filter(Boolean).join(" ");

  const style = { ...(isSticky ? { left } : null) };
  if (cellStyle) {
    if (cellStyle.bg) style.background = cellStyle.bg;
    if (cellStyle.fg) style.color = cellStyle.fg;
  }

  // Selection click: a bare mousedown on the cell chrome picks it.
  // We let the click through (no preventDefault) so the <input> inside
  // can still focus for editing. The selection state just tracks what
  // was clicked — it doesn't steal keyboard focus from the input.
  const handleMouseDown = (e) => {
    if (!selection) return;
    selection.onCellMouseDown(row.id, col.id, e);
  };
  const handleMouseEnter = () => {
    if (selection) selection.onCellMouseEnter(row.id, col.id);
  };

  if (col.type === "role") {
    const abbrev = roleAbbreviations[col.label] || col.label.charAt(0);
    return (
      <td
        className={cls}
        style={style}
        onMouseDown={handleMouseDown}
        onMouseEnter={handleMouseEnter}
        onDoubleClick={(e) => {
          if (e.shiftKey || e.metaKey || e.ctrlKey) return;
          if (value) {
            // 已有值 → 弹出 inline input 让用户自由编辑
            const td = e.currentTarget;
            const input = document.createElement("input");
            input.className = "role-cell-inline-input";
            input.value = value;
            input.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:none;outline:2px solid var(--accent);background:#fff;font:inherit;font-size:inherit;text-align:center;padding:0 2px;box-sizing:border-box;z-index:10;border-radius:0;";
            td.style.position = "relative";
            td.appendChild(input);
            input.focus();
            input.select();
            const commit = () => {
              const v = input.value.trim();
              if (v !== value) onSetField(col.id, v);
              input.remove();
              td.style.position = "";
            };
            input.addEventListener("blur", commit);
            input.addEventListener("keydown", (ev) => {
              if (ev.key === "Enter") { ev.preventDefault(); commit(); }
              if (ev.key === "Escape") { input.remove(); td.style.position = ""; }
            });
          } else {
            // 空格 → 原来的 toggle 行为（填入缩写）
            onToggleRole(col.id, abbrev);
          }
        }}
        title={`${col.label}：${value ? "出场（双击编辑内容）" : "未出场（双击标记出场）"}`}
      >
        {value || ""}
      </td>
    );
  }
  if (col.type === "page") {
    return (
      <td className={cls} style={style} onMouseDown={handleMouseDown} onMouseEnter={handleMouseEnter}>
        <CellInput
          value={pageDisp(value)}
          onCommit={(v) => {
            const num = parseFloat(v);
            const intH = isNaN(num) ? 0 : Math.round(num * 100);
            onSetField(col.id, intH);
          }}
          className="col-page"
        />
      </td>
    );
  }
  if (col.id === "location") {
    return (
      <td className={cls} style={style} onMouseDown={handleMouseDown} onMouseEnter={handleMouseEnter}>
        <LocationCell
          value={value}
          scene={row.fields.scene}
          onCommit={(v) => onSetField(col.id, v)}
        />
      </td>
    );
  }
  if (col.id === "chang" && suffix) {
    return (
      <td className={cls} style={style} onMouseDown={handleMouseDown} onMouseEnter={handleMouseEnter}>
        <span className="col-chang-display">
          <CellInput
            value={value == null ? "" : String(value)}
            onCommit={(v) => onSetField(col.id, v)}
          />
          <span className={`chang-suffix chang-suffix-${statusClass(statusForRow)}`}>{suffix}</span>
        </span>
      </td>
    );
  }
  const isLongText = col.group === "extras" ||
    ["summary", "shoot_notes", "props_notes", "special_dept", "os_notes", "background", "extra_cast"].includes(col.id);
  return (
    <td className={`${cls}${isLongText ? " wrap-col" : ""}`} style={style} onMouseDown={handleMouseDown} onMouseEnter={handleMouseEnter}>
      <CellInput
        value={value == null ? "" : String(value)}
        onCommit={(v) => onSetField(col.id, v)}
        multiline={isLongText}
      />
    </td>
  );
}

function ContextMenu({ x, y, options, onClose }) {
  useEffect(() => {
    const onClick = () => onClose();
    setTimeout(() => document.addEventListener("click", onClick), 0);
    return () => document.removeEventListener("click", onClick);
  }, [onClose]);
  return (
    <div
      style={{
        position: "fixed",
        left: x, top: y,
        background: "var(--surface)",
        border: "1px solid var(--border-2)",
        borderRadius: "var(--radius)",
        boxShadow: "var(--shadow-3)",
        padding: "4px 0",
        minWidth: 160,
        zIndex: 100,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {options.map((opt, i) => {
        if (opt.separator) {
          return <div key={i} style={{ height: 1, background: "var(--border)", margin: "4px 0" }} />;
        }
        return (
          <div
            key={i}
            onClick={() => { if (!opt.disabled) { opt.onClick && opt.onClick(); onClose(); } }}
            style={{
              padding: "6px 14px",
              cursor: opt.disabled ? "default" : "pointer",
              color: opt.disabled ? "var(--ink-3)" : opt.danger ? "#b91c1c" : "var(--ink)",
              fontSize: 12.5,
              opacity: opt.disabled ? 0.45 : 1,
            }}
            onMouseEnter={(e) => { if (!opt.disabled) e.currentTarget.style.background = opt.danger ? "#fef2f2" : "var(--bg-shade)"; }}
            onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
          >
            {opt.label}
          </div>
        );
      })}
    </div>
  );
}

// Global cell-menu hook: parent components use this to host a single
// context menu across all DerivedCells. Each cell call to its onContextFill
// dispatches HERE (not in the cell), so multiple right-clicks always replace
// rather than stack.
function useCellMenu(buildOptions) {
  const [menu, setMenu] = useState(null);  // {x, y, rowId, fieldId}
  // onContextFill matches DerivedCell's signature (rowId, fieldId, evt)
  const onContextFill = useCallback((rowId, fieldId, evt) => {
    if (evt && evt.preventDefault) evt.preventDefault();
    setMenu({ x: evt?.clientX || 0, y: evt?.clientY || 0, rowId, fieldId });
  }, []);
  const close = useCallback(() => setMenu(null), []);
  const node = menu ? (
    <ContextMenu
      x={menu.x}
      y={menu.y}
      options={buildOptions(menu.rowId, menu.fieldId, close)}
      onClose={close}
    />
  ) : null;
  return { onContextFill, node };
}

// ---------------------------------------------------------------------------
// Read-only grouped views: by 场景 / by 角色
// ---------------------------------------------------------------------------

function GroupedReadonlyTable({ master, profile, mode, defaultExpanded, viewKey, viewStyles, dispatch, selection, onContextFill, roleAbbreviations: roleAbbreviationsProp = null, addGroupRef = null }) {
  // sceneGroups: array of { id, name, color, scenes[] } — drives byScene super-groups
  const sceneGroups = (mode === "byScene" && master.sceneGroups) ? master.sceneGroups : null;
  const sceneOrder  = sceneGroups ? flattenSceneOrder(sceneGroups) : (master.sceneOrder || null);

  // locationStatus: { "scene::subscene": "未定"|"已提报"|"已定" } — only used in byScene mode
  const locationStatus = (mode === "byScene" && master.locationStatus) ? master.locationStatus : null;

  const LOCATION_STATUS_OPTIONS = ["未定", "已提报", "已定", "已杀景", "无效"];
  const LOCATION_STATUS_CLS = { "未定": "ls-undecided", "已提报": "ls-submitted", "已定": "ls-confirmed", "已杀景": "ls-wrapped", "无效": "ls-na" };

  // Key rule: if location is non-empty, use "location::<location>" so all rows
  // sharing the same real location stay in sync; otherwise fall back to "scene::subscene".
  const lsKeyFor = (scene, subscene, location) => {
    const loc = (location || "").trim();
    return loc ? `location::${loc}` : `${scene}::${subscene}`;
  };

  const cycleLocationStatus = (scene, subscene, location) => {
    if (!dispatch) return;
    const key = lsKeyFor(scene, subscene, location);
    const rawCur = (locationStatus && locationStatus[key]) || "未定";
    const cur = rawCur === "不适用" ? "无效" : rawCur;
    const idx = LOCATION_STATUS_OPTIONS.indexOf(cur);
    const next = LOCATION_STATUS_OPTIONS[(idx + 1) % LOCATION_STATUS_OPTIONS.length];
    dispatch({ type: "SET_LOCATION_STATUS", key, value: next });
  };

  const [expanded, setExpanded] = useState(() => {
    if (defaultExpanded) return "ALL";
    // byScene: all super-groups expanded by default, scene sub-groups collapsed
    const superKeys = sceneGroups ? sceneGroups.map((sg) => `__super__${sg.id}`) : ["__super__g_valid", "__super__g_invalid"];
    return new Set(superKeys);
  });

  const sceneRowOrder = (mode === "byScene" && master.sceneRowOrder) ? master.sceneRowOrder : null;

  const groups = useMemo(() => {
    if (mode === "byScene") return groupByScene(master.rows, sceneGroups, sceneRowOrder);
    if (mode === "byRole") {
      const roleColumns = profile.columns.filter((c) => c.type === "role");
      return groupByRole(master.rows, roleColumns);
    }
    return [];
  }, [master.rows, profile.columns, mode, sceneGroups ? JSON.stringify(sceneGroups.map(g=>({id:g.id,scenes:g.scenes}))) : null, sceneRowOrder]);

  // Seed sceneGroups if not yet initialised
  useEffect(() => {
    if (mode !== "byScene" || !dispatch) return;
    if (master.sceneGroups && master.sceneGroups.length > 0) return;
    const validKeys = groups.filter((g) => !g.isOS && !g.isDiscarded).map((g) => g.key);
    if (validKeys.length === 0) return;
    dispatch({ type: "SET_SCENE_ORDER", sceneOrder: validKeys });
  }, [mode, master.sceneGroups, groups.length]);

  const cols = useMemo(() => {
    const base = profile.columns.filter((c) => !HIDE_IN_DERIVED.has(c.id) && !c.hidden);
    if (mode !== "byScene") return base;
    // Insert virtual locationStatus column right after "location"
    const locIdx = base.findIndex((c) => c.id === "location");
    const virtualCol = { id: "__locationStatus", label: "状态", type: "__locationStatus", _virtual: true };
    if (locIdx >= 0) {
      const result = [...base];
      result.splice(locIdx + 1, 0, virtualCol);
      return result;
    }
    return [...base, virtualCol];
  }, [profile.columns, mode]);

  // Same sticky-column treatment as 顺场表 — keep 集 / 场 visible while
  // scrolling horizontally so the user always knows which row they're on.
  const { cols: stickyCols, leftOf: stickyLeftOf } = useStickyCols(cols);

  const isExpanded = (key) => expanded === "ALL" || expanded.has(key);
  const toggle = (key) => {
    if (expanded === "ALL") {
      // collapse this one only
      const all = new Set(groups.map((g) => g.key));
      all.delete(key);
      setExpanded(all);
    } else {
      const next = new Set(expanded);
      if (next.has(key)) next.delete(key); else next.add(key);
      setExpanded(next);
    }
  };

  const expandAll = () => setExpanded("ALL");
  const collapseAll = () => setExpanded(new Set());

  // Move a scene to a different super-group (cross-group transfer)
  const moveSceneToGroup = (sceneKey, targetSgId) => {
    if (!dispatch || mode !== "byScene" || !sceneGroups) return;
    const srcSg = sceneGroups.find((g) => g.scenes.includes(sceneKey));
    if (!srcSg || srcSg.id === targetSgId) return;
    const next = sceneGroups.map((g) => {
      if (g.id === srcSg.id) return { ...g, scenes: g.scenes.filter((s) => s !== sceneKey) };
      if (g.id === targetSgId) return { ...g, scenes: [...g.scenes, sceneKey] };
      return g;
    });
    dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: next });
  };

  // Scene order controls — move a scene key within its super-group
  const moveScene = (sceneKey, dir, superGroupId) => {
    if (!dispatch || mode !== "byScene" || !sceneGroups) return;
    const sg = sceneGroups.find((g) => g.id === superGroupId);
    if (!sg) return;
    const scenes = [...sg.scenes];
    const idx = scenes.indexOf(sceneKey);
    if (idx < 0) return;
    if (dir === "top")    { scenes.splice(idx, 1); scenes.unshift(sceneKey); }
    else if (dir === "up" && idx > 0)   { scenes.splice(idx, 1); scenes.splice(idx - 1, 0, sceneKey); }
    else if (dir === "down" && idx < scenes.length - 1) { scenes.splice(idx, 1); scenes.splice(idx + 1, 0, sceneKey); }
    else if (dir === "bot")  { scenes.splice(idx, 1); scenes.push(sceneKey); }
    else return;
    const next = sceneGroups.map((g) => g.id === superGroupId ? { ...g, scenes } : g);
    dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: next });
  };

  // Drag state for scene sub-group reorder (within or across super-groups)
  const [dragKey, setDragKey] = useState(null);   // scene key being dragged
  const [dragOver, setDragOver] = useState(null); // scene key hovered
  const [dragSuperOver, setDragSuperOver] = useState(null); // super-group id hovered (for cross-group drop)
  const dragCounterRef = useRef({});

  // Drag state for super-group reorder
  const [dragSuperKey, setDragSuperKey] = useState(null);
  const [dragSuperTarget, setDragSuperTarget] = useState(null);

  // Drag state for row reorder within a scene group (byScene only, strictly intra-scene)
  const [dragSceneRow, setDragSceneRow] = useState(null); // { sceneKey, rowId }
  const [dragOverSceneRowId, setDragOverSceneRowId] = useState(null);

  const onSceneRowDragStart = (sceneKey, rowId, e) => {
    setDragSceneRow({ sceneKey, rowId });
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/x-byscene-row", JSON.stringify({ sceneKey, rowId }));
  };
  const onSceneRowDragOver = (sceneKey, targetRowId, e) => {
    if (!dragSceneRow || dragSceneRow.sceneKey !== sceneKey) return;
    e.preventDefault();
    if (dragSceneRow.rowId !== targetRowId && dragOverSceneRowId !== targetRowId) {
      setDragOverSceneRowId(targetRowId);
    }
  };
  const onSceneRowDrop = (sceneKey, targetRowId, orderedIds, e) => {
    e.preventDefault();
    e.stopPropagation();
    let payload = dragSceneRow;
    if (!payload) {
      try { payload = JSON.parse(e.dataTransfer.getData("text/x-byscene-row") || "null"); } catch {}
    }
    setDragSceneRow(null);
    setDragOverSceneRowId(null);
    if (!payload || payload.sceneKey !== sceneKey || payload.rowId === targetRowId || !dispatch) return;
    dispatch({
      type: "REORDER_SCENE_ROW",
      sceneKey,
      fromId: payload.rowId,
      targetId: targetRowId,
      orderedIds,
    });
  };
  const onSceneRowDragEnd = () => {
    setDragSceneRow(null);
    setDragOverSceneRowId(null);
  };

  const onDragStart = (key, e) => {
    setDragKey(key);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/x-scene-key", key);
  };
  const onDragEnd = () => {
    setDragKey(null); setDragOver(null); setDragSuperOver(null);
    setDragSuperKey(null); setDragSuperTarget(null);
    dragCounterRef.current = {};
  };
  const onDragEnter = (key, e) => {
    e.preventDefault();
    dragCounterRef.current[key] = (dragCounterRef.current[key] || 0) + 1;
    if (key !== dragKey) setDragOver(key);
  };
  const onDragLeave = (key) => {
    dragCounterRef.current[key] = (dragCounterRef.current[key] || 1) - 1;
    if (dragCounterRef.current[key] <= 0) { dragCounterRef.current[key] = 0; if (dragOver === key) setDragOver(null); }
  };
  const onDrop = (targetKey, targetSuperGroupId, e) => {
    e.preventDefault();
    setDragOver(null); setDragSuperOver(null);
    dragCounterRef.current = {};
    if (!dragKey || !dispatch || !sceneGroups) return;
    if (dragKey === targetKey) { setDragKey(null); return; }
    // Find source super-group
    let srcGroupId = null;
    for (const sg of sceneGroups) {
      if (sg.scenes.includes(dragKey)) { srcGroupId = sg.id; break; }
    }
    if (!srcGroupId) { setDragKey(null); return; }
    const isCrossGroup = srcGroupId !== targetSuperGroupId;
    if (isCrossGroup) {
      // 仅允许组内拖拽调整顺序，不允许跨组拖拽
      setDragKey(null);
      return;
    }
    const next = sceneGroups.map((sg) => {
      if (sg.id !== srcGroupId) return sg;
      const scenes = [...sg.scenes];
      const fromIdx = scenes.indexOf(dragKey);
      const toIdx = targetKey ? scenes.indexOf(targetKey) : scenes.length;
      if (fromIdx < 0) return sg;
      scenes.splice(fromIdx, 1);
      scenes.splice(toIdx < 0 ? scenes.length : toIdx, 0, dragKey);
      return { ...sg, scenes };
    });
    dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: next });
    setDragKey(null);
  };

  // Drop scene onto super-group banner — disabled for cross-group drag
  const onDropOntoSuper = (targetSuperGroupId, e) => {
    e.preventDefault();
    setDragSuperOver(null);
    setDragKey(null);
  };

  // Super-group reorder drag
  const onSuperDragStart = (sgId, e) => {
    e.stopPropagation();
    setDragSuperKey(sgId);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/x-super-group", sgId);
  };
  const onSuperDrop = (targetSgId, e) => {
    e.preventDefault();
    if (!dragSuperKey || dragSuperKey === targetSgId || !dispatch || !sceneGroups) return;
    const arr = [...sceneGroups];
    const fromIdx = arr.findIndex((g) => g.id === dragSuperKey);
    const toIdx   = arr.findIndex((g) => g.id === targetSgId);
    if (fromIdx < 0 || toIdx < 0) return;
    arr.splice(fromIdx, 1);
    arr.splice(toIdx, 0, sceneGroups[fromIdx]);
    dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: arr });
    setDragSuperKey(null); setDragSuperTarget(null);
  };

  const roleAbbreviations = roleAbbreviationsProp || buildRoleAbbreviations(profile, master.rows);

  // Color presets
  const COLOR_PRESETS = [
    { id: "green",  bg: "#dcfce7", fg: "#14532d", border: "#86efac", scene: "#f0fdf4", sceneAccent: "#4ade80", sceneName: "#166534" },
    { id: "red",    bg: "#fee2e2", fg: "#7f1d1d", border: "#fca5a5", scene: "#fff1f2", sceneAccent: "#f87171", sceneName: "#991b1b" },
    { id: "blue",   bg: "#dbeafe", fg: "#1e3a5f", border: "#93c5fd", scene: "#eff6ff", sceneAccent: "#60a5fa", sceneName: "#1e40af" },
    { id: "purple", bg: "#ede9fe", fg: "#3b0764", border: "#c4b5fd", scene: "#f5f3ff", sceneAccent: "#a78bfa", sceneName: "#5b21b6" },
    { id: "amber",  bg: "#fef3c7", fg: "#78350f", border: "#fcd34d", scene: "#fffbeb", sceneAccent: "#fbbf24", sceneName: "#92400e" },
    { id: "teal",   bg: "#ccfbf1", fg: "#134e4a", border: "#5eead4", scene: "#f0fdfa", sceneAccent: "#2dd4bf", sceneName: "#0f766e" },
    { id: "rose",   bg: "#ffe4e6", fg: "#881337", border: "#fda4af", scene: "#fff1f2", sceneAccent: "#fb7185", sceneName: "#be123c" },
    { id: "slate",  bg: "#f1f5f9", fg: "#1e293b", border: "#94a3b8", scene: "#f8fafc", sceneAccent: "#64748b", sceneName: "#334155" },
  ];

  // Color picker — stored per super-group id in localStorage
  const loadColors = () => {
    try { return JSON.parse(localStorage.getItem("superGroupColors") || "{}"); }
    catch { return {}; }
  };
  const [superColors, setSuperColors] = useState(loadColors);
  const [colorPop, setColorPop] = useState(null); // { sgId, x, y }
  const colorPopRef = useRef(null);
  useEffect(() => {
    if (!colorPop) return;
    const onDown = (e) => { if (colorPopRef.current && !colorPopRef.current.contains(e.target)) setColorPop(null); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [colorPop]);

  const setColor = (sgId, colorId) => {
    // Also update the sceneGroups color field
    if (dispatch && sceneGroups) {
      const next = sceneGroups.map((g) => g.id === sgId ? { ...g, color: colorId } : g);
      dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: next });
    }
    const next = { ...superColors, [sgId]: colorId };
    setSuperColors(next);
    try { localStorage.setItem("superGroupColors", JSON.stringify(next)); } catch {}
    setColorPop(null);
  };

  const superStyle = (sg) => {
    // color priority: sceneGroups[].color > localStorage > default by index
    const defaults = ["green", "red", "blue", "purple", "amber", "teal", "rose", "slate"];
    const colorId = superColors[sg.id] || sg.color || defaults[sceneGroups ? sceneGroups.indexOf(sg) % defaults.length : 0] || "green";
    const preset = COLOR_PRESETS.find((p) => p.id === colorId) || COLOR_PRESETS[0];
    return {
      "--super-bg": preset.bg, "--super-fg": preset.fg, "--super-border": preset.border,
      "--super-stats": preset.fg, "--scene-bg": preset.scene,
      "--scene-accent": preset.sceneAccent, "--scene-name": preset.sceneName,
    };
  };

  // Rename / add / delete group state
  const [renamingId, setRenamingId] = useState(null);
  const [renameVal, setRenameVal] = useState("");
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupColor, setNewGroupColor] = useState("blue");
  const renameInputRef = useRef(null);
  const addInputRef = useRef(null);
  useEffect(() => { if (renamingId && renameInputRef.current) renameInputRef.current.select(); }, [renamingId]);
  useEffect(() => { if (addingGroup && addInputRef.current) addInputRef.current.focus(); }, [addingGroup]);
  useEffect(() => { if (addGroupRef && mode === "byScene") addGroupRef.current = () => setAddingGroup(true); }, [addGroupRef, mode]);

  const commitRename = () => {
    if (!renamingId || !dispatch || !sceneGroups) return;
    const name = renameVal.trim();
    if (name) {
      const next = sceneGroups.map((g) => g.id === renamingId ? { ...g, name } : g);
      dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: next });
    }
    setRenamingId(null);
  };

  const commitAddGroup = () => {
    if (!dispatch || !sceneGroups) return;
    const name = newGroupName.trim() || "新分组";
    const newGroup = {
      id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name, color: newGroupColor, scenes: [],
    };
    dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: [...sceneGroups, newGroup] });
    setAddingGroup(false); setNewGroupName(""); setNewGroupColor("blue");
  };

  const deleteGroup = (sgId) => {
    if (!dispatch || !sceneGroups) return;
    const sg = sceneGroups.find((g) => g.id === sgId);
    if (!sg) return;
    const remaining = sceneGroups.filter((g) => g.id !== sgId);
    if (remaining.length === 0) return; // 不能删最后一个
    const hasScenes = sg.scenes.length > 0;
    // Scenes go to first remaining group; user can drag them later
    const targetGroup = remaining[0];
    const msg = hasScenes
      ? `确认删除分组「${sg.name}」？\n\n该分组包含 ${sg.scenes.length} 个场景，删除后将全部移入「${targetGroup.name}」。`
      : `确认删除空分组「${sg.name}」？`;
    if (!window.confirm(msg)) return;
    const next = hasScenes
      ? remaining.map((g) => g.id === targetGroup.id ? { ...g, scenes: [...g.scenes, ...sg.scenes] } : g)
      : remaining;
    dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: next });
  };

  return (
    <div className="view-root">
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th className="col-handle col-rownum sticky-left" style={{ left: 0 }} />
              {cols.map((col) => {
                const stickyIdx = stickyCols.indexOf(col.id);
                const isSticky = stickyIdx >= 0;
                const isLastSticky = isSticky && stickyIdx === stickyCols.length - 1;
                const left = isSticky ? stickyLeftOf[col.id] : null;
                return (
                  <th key={col.id}
                    className={[
                      isSticky ? "sticky-left" : "",
                      isLastSticky ? "last" : "",
                      col.type === "role" ? "role-col" : "",
                      `col-${col.id}`,
                      "colhead-selectable",
                    ].filter(Boolean).join(" ")}
                    style={isSticky ? { left } : null}
                    onMouseDown={(e) => selection && selection.onColHeaderMouseDown(col.id, e)}
                    onMouseEnter={() => selection && selection.onColHeaderEnter(col.id)}
                    title={col._virtual ? "场地勘景状态（点击行内单元格切换）" : "点击选整列 / 拖动多列（Shift = 区间，⌘ = 加选）"}
                  >
                    {col.type === "role"
                      ? <span className="role-label">{col.label}</span>
                      : col.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {mode === "byScene" ? (() => {
              const superOpen = (sgId) => expanded === "ALL" || expanded.has(`__super__${sgId}`);
              const toggleSuper = (sgId) => {
                const sk = `__super__${sgId}`;
                if (expanded === "ALL") {
                  const all = new Set([...groups.map((g) => g.key), ...(sceneGroups || []).map((sg) => `__super__${sg.id}`)]);
                  all.delete(sk);
                  setExpanded(all);
                } else {
                  const next = new Set(expanded);
                  if (next.has(sk)) next.delete(sk); else next.add(sk);
                  setExpanded(next);
                }
              };

              // renderSceneGroup: renders one scene sub-group banner + its rows
              const renderSceneGroup = (g, parentStyle, sgId) => {
                const open = isExpanded(g.key);
                const stats = sceneBannerStats(g.rows);
                const pageStr = pageDisp(sumPages(g.rows));
                const isDragging = dragKey === g.key;
                const isDropTarget = dragOver === g.key && dragKey !== g.key;
                const bannerCls = ["banner-row", "banner-scene",
                  g.isOS ? "banner-os" : "",
                  g.isDiscarded ? "banner-discarded" : "",
                  isDragging ? "scene-dragging" : "",
                  isDropTarget ? "scene-drop-target" : "",
                ].filter(Boolean).join(" ");
                return (
                  <Fragment key={g.key}>
                    <tr
                      className={bannerCls}
                      style={parentStyle}
                      draggable
                      onDragStart={(e) => onDragStart(g.key, e)}
                      onDragEnd={onDragEnd}
                      onDragOver={(e) => e.preventDefault()}
                      onDragEnter={(e) => onDragEnter(g.key, e)}
                      onDragLeave={() => onDragLeave(g.key)}
                      onDrop={(e) => onDrop(g.key, sgId, e)}
                    >
                      <td colSpan={cols.length + 1} style={{ cursor: "pointer" }} title={open ? "点击折叠" : "点击展开"} onClick={() => toggle(g.key)}>
                        <span className="scene-order-btns always-visible" onClick={(e) => e.stopPropagation()}>
                          <span className="scene-order-btn drag-handle" title="组内拖拽排序" style={{ cursor: "grab" }}>
                            <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
                              <circle cx="3" cy="2.5" r="1.2"/><circle cx="7" cy="2.5" r="1.2"/>
                              <circle cx="3" cy="7" r="1.2"/><circle cx="7" cy="7" r="1.2"/>
                              <circle cx="3" cy="11.5" r="1.2"/><circle cx="7" cy="11.5" r="1.2"/>
                            </svg>
                          </span>
                        </span>
                        <span className={`banner-toggle ${open ? "" : "collapsed"}`}>▼</span>
                        <span className="banner-name">{g.key}</span>
                        <span className="banner-stats">
                          {g.rows.length}场 / {pageStr}页
                          {" · "}{stats.byTodStr}{"  ·  "}{stats.byIoStr}
                        </span>
                        <span className="scene-order-btns" onClick={(e) => e.stopPropagation()}>
                          {sceneGroups && sceneGroups.length > 1 && sceneGroups.filter((sg) => sg.id !== sgId).map((targetSg) => (
                            <button key={targetSg.id} className="scene-order-btn scene-move-group-btn" title={`移入「${targetSg.name}」`} onClick={() => moveSceneToGroup(g.key, targetSg.id)}>
                              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="2,4 6,8 10,4"/>
                                <line x1="6" y1="1" x2="6" y2="8"/>
                                <line x1="2" y1="11" x2="10" y2="11"/>
                              </svg>
                            </button>
                          ))}
                          <button className="scene-order-btn" title="置顶" onClick={() => moveScene(g.key, "top", sgId)}>
                            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                              <line x1="2" y1="1.5" x2="10" y2="1.5"/><polyline points="4,5 6,3 8,5"/><line x1="6" y1="3" x2="6" y2="10.5"/>
                            </svg>
                          </button>
                          <button className="scene-order-btn" title="上移" onClick={() => moveScene(g.key, "up", sgId)}>
                            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="3,7.5 6,4 9,7.5"/>
                            </svg>
                          </button>
                          <button className="scene-order-btn" title="下移" onClick={() => moveScene(g.key, "down", sgId)}>
                            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="3,4.5 6,8 9,4.5"/>
                            </svg>
                          </button>
                          {sceneRowOrder && sceneRowOrder[g.key] && sceneRowOrder[g.key].length > 0 && (
                            <button
                              className="scene-order-btn"
                              title="恢复默认排序（次场景字典序 → 集/场）"
                              onClick={() => dispatch && dispatch({ type: "RESET_SCENE_ROW_ORDER", sceneKey: g.key })}
                            >↺</button>
                          )}
                          <button className="scene-order-btn" title="置底" onClick={() => moveScene(g.key, "bot", sgId)}>
                            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                              <line x1="2" y1="10.5" x2="10" y2="10.5"/><polyline points="4,7 6,9 8,7"/><line x1="6" y1="9" x2="6" y2="1.5"/>
                            </svg>
                          </button>
                        </span>
                      </td>
                    </tr>
                    {open && g.rows.map((r, rIdx) => {
                      const isRowDragging = dragSceneRow && dragSceneRow.sceneKey === g.key && dragSceneRow.rowId === r.id;
                      const isRowDropTarget = dragSceneRow && dragSceneRow.sceneKey === g.key && dragOverSceneRowId === r.id;
                      const orderedIds = g.rows.map((x) => x.id);
                      return (
                      <tr
                        key={r.id}
                        data-row-id={r.id}
                        className={[
                          r.discarded ? "discarded" : "",
                          r.isVirtual ? "row-virtual" : "",
                          isRowDragging ? "scene-dragging" : "",
                          isRowDropTarget ? "scene-drop-target" : "",
                        ].filter(Boolean).join(" ")}
                        onDragOver={(e) => onSceneRowDragOver(g.key, r.id, e)}
                        onDrop={(e) => onSceneRowDrop(g.key, r.id, orderedIds, e)}
                      >
                        <td className="col-handle col-rownum sticky-left" style={{ left: 0 }}
                          onMouseDown={(e) => selection && selection.onRowHandleMouseDown(r.id, e)}
                          onMouseEnter={() => selection && selection.onRowHandleEnter(r.id)}
                          title="拖动 ⋮⋮ 调整本主场景内顺序 · 点击选整行（Shift = 区间，⌘ = 加选）">
                          <span
                            className="row-drag-grip"
                            draggable
                            onMouseDown={(e) => e.stopPropagation()}
                            onDragStart={(e) => { e.stopPropagation(); onSceneRowDragStart(g.key, r.id, e); }}
                            onDragEnd={onSceneRowDragEnd}
                            style={{ cursor: "grab", marginRight: 3, opacity: 0.55, userSelect: "none" }}
                            title="拖拽调整本主场景内场次顺序"
                          >⋮⋮</span>
                          <span className="rownum">{rIdx + 1}</span>
                        </td>
                        {cols.map((col) => {
                          const stickyIdx = stickyCols.indexOf(col.id);
                          const isSticky = stickyIdx >= 0;
                          const isLastSticky = isSticky && stickyIdx === stickyCols.length - 1;
                          const left = isSticky ? stickyLeftOf[col.id] : null;
                          if (col.id === "__locationStatus") {
                            const scene = r.fields.scene || "";
                            const subscene = r.fields.subscene || "";
                            const location = (r.fields.location || "").trim();
                            const lsKey = lsKeyFor(scene, subscene, location);
                            const rawLsVal = (locationStatus && locationStatus[lsKey]) || "未定";
                            const lsVal = rawLsVal === "不适用" ? "无效" : rawLsVal;
                            const lsCls = LOCATION_STATUS_CLS[lsVal] || "ls-undecided";
                            return (
                              <td key="__locationStatus" className="col-__locationStatus ls-cell" title="点击切换场地状态">
                                <button className={`ls-badge ${lsCls}`} onClick={() => cycleLocationStatus(scene, subscene, location)}>
                                  {lsVal}
                                </button>
                              </td>
                            );
                          }
                          return (
                            <DerivedCell key={col.id} col={col} row={r}
                              roleAbbreviations={roleAbbreviations} viewKey={viewKey}
                              viewStyles={viewStyles} selection={selection} dispatch={dispatch}
                              isSticky={isSticky} isLastSticky={isLastSticky} stickyLeft={left}
                              onContextFill={onContextFill} />
                          );
                        })}
                      </tr>
                      );
                    })}
                  </Fragment>
                );
              };

              // Build a map: sceneKey → superGroupId for quick lookup
              const sceneToSgId = new Map();
              if (sceneGroups) {
                for (const sg of sceneGroups) {
                  for (const s of (sg.scenes || [])) sceneToSgId.set(s, sg.id);
                }
              }
              // Fallback group id for scenes not assigned to any group (OS, 删场, etc.)
              const fallbackSgId = sceneGroups && sceneGroups.length > 0 ? sceneGroups[sceneGroups.length - 1].id : null;

              return (
                <Fragment>
                  {(sceneGroups || []).map((sg) => {
                    const sgGroups = groups.filter((g) => {
                      const gid = g.superGroupId || sceneToSgId.get(g.key);
                      if (gid) return gid === sg.id;
                      // No group assigned (OS/删场 not in any scenes list) → show in last group
                      return sg.id === fallbackSgId;
                    });
                    const sgRows   = sgGroups.flatMap((g) => g.rows);
                    const sgPages  = pageDisp(sumPages(sgRows));
                    const sStyle   = superStyle(sg);
                    const isOpen   = superOpen(sg.id);
                    const isDraggingSuper = dragSuperKey === sg.id;
                    const isSuperTarget   = dragSuperTarget === sg.id && dragSuperKey !== sg.id;
                    const isSuperDropZone = dragKey && dragSuperOver === sg.id;
                    return (
                      <Fragment key={sg.id}>
                        <tr
                          className={["banner-row banner-super",
                            isDraggingSuper ? "scene-dragging" : "",
                            isSuperTarget ? "super-group-drag-over" : "",
                          ].filter(Boolean).join(" ")}
                          style={sStyle}
                          draggable
                          onDragStart={(e) => onSuperDragStart(sg.id, e)}
                          onDragEnd={onDragEnd}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragSuperKey && dragSuperKey !== sg.id) setDragSuperTarget(sg.id);
                            if (dragKey) setDragSuperOver(sg.id);
                          }}
                          onDragLeave={() => { setDragSuperTarget(null); setDragSuperOver(null); }}
                          onDrop={(e) => {
                            if (dragSuperKey) { onSuperDrop(sg.id, e); return; }
                            if (dragKey) onDropOntoSuper(sg.id, e);
                          }}
                        >
                          <td colSpan={cols.length + 1} style={{ cursor: "pointer" }}>
                            <span className="scene-order-btns always-visible" onClick={(e) => e.stopPropagation()}>
                              <span className="scene-order-btn drag-handle" title="拖拽调整分组顺序" style={{ cursor: "grab" }}>
                                <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
                                  <circle cx="3" cy="2.5" r="1.2"/><circle cx="7" cy="2.5" r="1.2"/>
                                  <circle cx="3" cy="7" r="1.2"/><circle cx="7" cy="7" r="1.2"/>
                                  <circle cx="3" cy="11.5" r="1.2"/><circle cx="7" cy="11.5" r="1.2"/>
                                </svg>
                              </span>
                            </span>
                            <span className={`banner-toggle ${isOpen ? "" : "collapsed"}`} onClick={() => toggleSuper(sg.id)}>▼</span>
                            {renamingId === sg.id ? (
                              <input
                                ref={renameInputRef}
                                className="super-group-rename-input"
                                value={renameVal}
                                onChange={(e) => setRenameVal(e.target.value)}
                                onKeyDown={(e) => { if (e.key === "Enter") commitRename(); if (e.key === "Escape") setRenamingId(null); }}
                                onBlur={commitRename}
                                onClick={(e) => e.stopPropagation()}
                                maxLength={20}
                              />
                            ) : (
                              <span className="banner-name" onClick={() => toggleSuper(sg.id)} onDoubleClick={(e) => { e.stopPropagation(); setRenamingId(sg.id); setRenameVal(sg.name); }}>{sg.name}</span>
                            )}
                            <span className="banner-stats" onClick={() => toggleSuper(sg.id)}>
                              {sgGroups.length} 个场景 · {sgRows.length} 场 / {sgPages} 页
                            </span>
                            <button
                              className="super-color-btn"
                              title="更换颜色"
                              onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setColorPop({ sgId: sg.id, x: r.left, y: r.bottom + 4 }); }}
                            >
                              <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor"><circle cx="5" cy="5" r="4"/></svg>
                            </button>
                            {sceneGroups.length > 1 && (
                              <button
                                className="super-group-delete-btn"
                                title={sg.scenes.length > 0 ? `删除分组（${sg.scenes.length} 个场景将移入第一个分组）` : "删除空分组"}
                                onClick={(e) => { e.stopPropagation(); deleteGroup(sg.id); }}
                              >×</button>
                            )}
                          </td>
                        </tr>
                        {isOpen && sgGroups.map((g) => renderSceneGroup(g, sStyle, sg.id))}
                        {isOpen && isSuperDropZone && sgGroups.length === 0 && (
                          <tr><td colSpan={cols.length + 1} style={{ height: 32, background: "var(--accent-bg)", borderBottom: "2px dashed var(--accent)", textAlign: "center", fontSize: 11, color: "var(--accent)" }}>拖到此处加入分组</td></tr>
                        )}
                      </Fragment>
                    );
                  })}

                  {/* 新增分组行内表单 */}
                  {addingGroup && (
                    <tr className="banner-row banner-super" style={superStyle({ id: "__new__", color: newGroupColor })}>
                      <td colSpan={cols.length + 1}>
                        <input
                          ref={addInputRef}
                          className="super-group-rename-input"
                          placeholder="分组名称"
                          value={newGroupName}
                          onChange={(e) => setNewGroupName(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") commitAddGroup(); if (e.key === "Escape") setAddingGroup(false); }}
                          maxLength={20}
                        />
                        <span style={{ marginLeft: 8, display: "inline-flex", gap: 4, verticalAlign: "middle" }}>
                          {COLOR_PRESETS.map((p) => (
                            <span
                              key={p.id}
                              style={{ width: 16, height: 16, borderRadius: 3, background: p.bg, border: `2px solid ${newGroupColor === p.id ? p.fg : p.border}`, cursor: "pointer", display: "inline-block" }}
                              title={p.id}
                              onMouseDown={(e) => { e.preventDefault(); setNewGroupColor(p.id); }}
                            />
                          ))}
                        </span>
                        <button className="scene-group-add-btn confirm" style={{ marginLeft: 10 }} onClick={commitAddGroup}>确认</button>
                        <button className="scene-group-add-btn cancel" style={{ marginLeft: 4 }} onClick={() => setAddingGroup(false)}>取消</button>
                      </td>
                    </tr>
                  )}

                  {/* 颜色选择弹窗 */}
                  {colorPop && ReactDOM.createPortal(
                    <div ref={colorPopRef} className="super-color-pop" style={{ left: colorPop.x, top: colorPop.y }} onClick={(e) => e.stopPropagation()}>
                      <div className="super-color-pop-title">选择分组颜色</div>
                      <div className="super-color-swatches">
                        {COLOR_PRESETS.map((p) => {
                          const curColorId = superColors[colorPop.sgId] || (sceneGroups && sceneGroups.find((g) => g.id === colorPop.sgId)?.color) || "green";
                          return (
                            <div
                              key={p.id}
                              className={`super-color-swatch${curColorId === p.id ? " active" : ""}`}
                              style={{ background: p.bg, borderColor: curColorId === p.id ? p.fg : "transparent", outline: `2px solid ${p.border}` }}
                              title={p.id}
                              onMouseDown={(e) => { e.preventDefault(); setColor(colorPop.sgId, p.id); }}
                            />
                          );
                        })}
                      </div>
                    </div>,
                    document.body
                  )}
                </Fragment>
              );
            })() : groups.map((g) => {
              const open = isExpanded(g.key);
              const pageStr = pageDisp(sumPages(g.rows));
              const bannerCls = ["banner-row",
                g.isOS ? "banner-os" : "",
                g.isDiscarded ? "banner-discarded" : "",
              ].filter(Boolean).join(" ");
              return (
                <Fragment key={g.key}>
                  <tr className={bannerCls}>
                    <td colSpan={cols.length + 1} style={{ cursor: "pointer" }} title={open ? "点击折叠" : "点击展开"}>
                      <span className={`banner-toggle ${open ? "" : "collapsed"}`} onClick={() => toggle(g.key)}>▼</span>
                      <Fragment>
                        <span className="banner-name" onClick={() => toggle(g.key)}>{g.key}</span>
                        <span className="banner-stats" onClick={() => toggle(g.key)}>
                          {g.rows.length}场 / {pageStr}页
                          {" · "}场次比重 {(g.rows.length / g.totalScenes * 100).toFixed(1)}%
                          {" · "}页数比重 {(sumPages(g.rows) / g.totalPages * 100).toFixed(1)}%
                        </span>
                      </Fragment>
                    </td>
                  </tr>
                  {open && g.rows.map((r, rIdx) => (
                    <tr key={r.id} data-row-id={r.id} className={[r.discarded ? "discarded" : "", r.isVirtual ? "row-virtual" : ""].filter(Boolean).join(" ")}>
                      <td className="col-handle col-rownum sticky-left" style={{ left: 0 }}
                        onMouseDown={(e) => selection && selection.onRowHandleMouseDown(r.id, e)}
                        onMouseEnter={() => selection && selection.onRowHandleEnter(r.id)}
                        title="点击选整行 / 拖动多行（Shift = 区间，⌘ = 加选）">
                        <span className="rownum">{rIdx + 1}</span>
                      </td>
                      {cols.map((col) => {
                        const stickyIdx = stickyCols.indexOf(col.id);
                        const isSticky = stickyIdx >= 0;
                        const isLastSticky = isSticky && stickyIdx === stickyCols.length - 1;
                        const left = isSticky ? stickyLeftOf[col.id] : null;
                        return (
                          <DerivedCell key={col.id} col={col} row={r}
                            roleAbbreviations={roleAbbreviations} viewKey={viewKey}
                            viewStyles={viewStyles} selection={selection} dispatch={dispatch}
                            isSticky={isSticky} isLastSticky={isLastSticky} stickyLeft={left}
                            onContextFill={onContextFill} />
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Cell renderer used by derived views (byScene / byRole / bigPlan).
// Unlike MasterCell it:
//   - Edits the master row fields (dispatch SET_FIELD / TOGGLE_ROLE_CELL)
//   - Reads cell color from viewStyles[viewKey][rowId][fieldId] — NOT from row
//   - Participates in the per-view selection model
function DerivedCell({ col, row, roleAbbreviations, viewKey, viewStyles, selection, dispatch, extraClass = "", isSticky = false, isLastSticky = false, stickyLeft = null, statusForRow = null, onContextFill = null, hideStatusSuffix = false }) {
  const value = row.fields[col.id];
  const isSel = selection ? selection.isSelected(row.id, col.id) : false;
  const bucket = (viewStyles && viewStyles[viewKey]) || null;
  const cellStyle = (bucket && bucket[row.id] && bucket[row.id][col.id]) || null;
  // Display suffix for 场号 when scene has a non-default status: "1-33(补)" etc.
  const suffix = (!hideStatusSuffix && col.id === "chang" && statusForRow && STATUS_LABEL_SUFFIX[statusForRow])
    ? STATUS_LABEL_SUFFIX[statusForRow]
    : "";
  const cls = [
    isSticky ? "sticky-left" : "",
    isLastSticky ? "last" : "",
    col.type === "role" ? "role-cell" : "",
    col.type === "role" && value ? "has-value" : "",
    col.type === "page" ? "col-page" : "",
    col.id === "tod" ? "col-tod" : "",
    col.id === "io" ? "col-io" : "",
    `col-${col.id}`,
    col.type !== "role" ? "editable" : "",
    isSel ? "cell-selected" : "",
    cellStyle ? "cell-styled" : "",
    extraClass,
  ].filter(Boolean).join(" ");

  const style = {};
  if (isSticky && stickyLeft != null) style.left = stickyLeft;
  if (cellStyle) {
    if (cellStyle.bg) style.background = cellStyle.bg;
    if (cellStyle.fg) style.color = cellStyle.fg;
  }

  const [ctxMenu, setCtxMenu] = useState(null); // unused - kept for future per-cell actions

  const handleMouseDown = (e) => {
    if (!selection) return;
    selection.onCellMouseDown(row.id, col.id, e);
  };
  const handleMouseEnter = () => {
    if (selection) selection.onCellMouseEnter(row.id, col.id);
  };
  // Right-click: ask the parent to show ONE global menu (avoids stacking).
  // onContextFill receives the click event and the cell coords.
  const handleContextMenu = (e) => {
    if (!onContextFill) return;
    e.preventDefault();
    onContextFill(row.id, col.id, e);
  };

  const onSetField = (fieldId, v) => dispatch({ type: "SET_FIELD", rowId: row.id, fieldId, value: v });
  const onToggleRole = () => {
    const abbrev = roleAbbreviations[col.label] || col.label.charAt(0);
    dispatch({ type: "TOGGLE_ROLE_CELL", rowId: row.id, roleId: col.id, abbrev });
  };

  if (col.type === "role") {
    return (
      <td
        className={cls}
        style={style}
        onMouseDown={handleMouseDown}
        onMouseEnter={handleMouseEnter}
        onContextMenu={handleContextMenu}
        onDoubleClick={(e) => {
          if (e.shiftKey || e.metaKey || e.ctrlKey) return;
          if (value) {
            const td = e.currentTarget;
            const input = document.createElement("input");
            input.className = "role-cell-inline-input";
            input.value = value;
            input.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:none;outline:2px solid var(--accent);background:#fff;font:inherit;font-size:inherit;text-align:center;padding:0 2px;box-sizing:border-box;z-index:10;border-radius:0;";
            td.style.position = "relative";
            td.appendChild(input);
            input.focus();
            input.select();
            const commit = () => {
              const v = input.value.trim();
              if (v !== value) onSetField(col.id, v);
              input.remove();
              td.style.position = "";
            };
            input.addEventListener("blur", commit);
            input.addEventListener("keydown", (ev) => {
              if (ev.key === "Enter") { ev.preventDefault(); commit(); }
              if (ev.key === "Escape") { input.remove(); td.style.position = ""; }
            });
          } else {
            onToggleRole();
          }
        }}
        title={`${col.label}：${value ? "出场（双击编辑内容）" : "未出场（双击标记出场）"}`}
      >
        {value || ""}
      </td>
    );
  }
  if (col.type === "page") {
    return (
      <td className={cls} style={style} onMouseDown={handleMouseDown} onMouseEnter={handleMouseEnter} onContextMenu={handleContextMenu}>
        <CellInput
          value={pageDisp(value)}
          onCommit={(v) => {
            const num = parseFloat(v);
            const intH = isNaN(num) ? 0 : Math.round(num * 100);
            onSetField(col.id, intH);
          }}
          className="col-page"
        />
      </td>
    );
  }
  if (col.id === "location") {
    return (
      <td className={cls} style={style} onMouseDown={handleMouseDown} onMouseEnter={handleMouseEnter} onContextMenu={handleContextMenu}>
        <LocationCell
          value={value}
          scene={row.fields.scene}
          onCommit={(v) => onSetField(col.id, v)}
        />
      </td>
    );
  }
  if (col.id === "chang" && suffix) {
    return (
      <td className={cls} style={style} onMouseDown={handleMouseDown} onMouseEnter={handleMouseEnter} onContextMenu={handleContextMenu}>
        <span className="col-chang-display">
          <CellInput
            value={value == null ? "" : String(value)}
            onCommit={(v) => onSetField(col.id, v)}
          />
          <span className={`chang-suffix chang-suffix-${statusClass(statusForRow)}`}>{suffix}</span>
        </span>
      </td>
    );
  }
  const isLongText = col.group === "extras" ||
    ["summary", "shoot_notes", "props_notes", "special_dept", "os_notes", "background", "extra_cast"].includes(col.id);
  return (
    <td className={`${cls}${isLongText ? " wrap-col" : ""}`} style={style} onMouseDown={handleMouseDown} onMouseEnter={handleMouseEnter} onContextMenu={handleContextMenu}>
      <CellInput
        value={value == null ? "" : String(value)}
        onCommit={(v) => onSetField(col.id, v)}
        multiline={isLongText}
      />
    </td>
  );
}

function ReadOnlyCell({ col, row }) {
  const v = row.fields[col.id];
  const cls = [
    col.type === "role" ? "role-cell" : "",
    col.type === "role" && v ? "has-value" : "",
    col.type === "page" ? "col-page" : "",
    col.id === "tod" ? "col-tod" : "",
    col.id === "io" ? "col-io" : "",
    `col-${col.id}`,
  ].filter(Boolean).join(" ");
  let display = v == null ? "" : String(v);
  if (col.type === "page") display = pageDisp(v);
  return <td className={cls}>{display}</td>;
}

// ---------------------------------------------------------------------------
// Big Plan view — the most complex
// ---------------------------------------------------------------------------


