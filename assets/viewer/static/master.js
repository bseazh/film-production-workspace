function MasterTable({ master, profile, setProfile, dispatch, onShowConfirm, selection, schedule, showStatusColumns = false, hideStatuses = null, highlightStatus = null, rowClipboard, onCopyRow, onPasteRow }) {
  const visibleColumns = useMemo(() => profile.columns.filter((c) => !c.hidden), [profile.columns]);
  const roleAbbreviations = useMemo(
    () => buildRoleAbbreviations(profile, master.rows),
    [profile, master.rows]
  );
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
    const updated = { ...profile.roleAbbreviations || {}, [abbrevEditor.colLabel]: next };
    try {
      await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleAbbreviations: updated })
      });
      if (setProfile) setProfile((p) => ({ ...p, roleAbbreviations: updated }));
    } catch (_) {
    }
    setAbbrevEditor(null);
  };
  const visibleRows = useMemo(() => {
    if (!hideStatuses || !hideStatuses.length) return master.rows;
    const hideSet = new Set(hideStatuses);
    return master.rows.filter((r) => {
      const status = r.discarded ? "\u5220\u573A" : ((schedule?.sceneState || {})[r.id] || {}).status || "\u672A\u62CD";
      return !hideSet.has(status);
    });
  }, [master.rows, hideStatuses, schedule?.sceneState]);
  const { cols: stickyCols, leftOf: stickyLeftOf } = useStickyCols(visibleColumns);
  const plannedDateById = useMemo(() => {
    const m = /* @__PURE__ */ new Map();
    if (!schedule) return m;
    for (const g of schedule.groups || []) {
      for (const sid of g.sceneIds || []) m.set(sid, g.date || "");
    }
    return m;
  }, [schedule]);
  const groupIdByRowId = useMemo(() => {
    const m = /* @__PURE__ */ new Map();
    if (!schedule) return m;
    for (const g of schedule.groups || []) {
      for (const sid of g.sceneIds || []) m.set(sid, g.id);
    }
    return m;
  }, [schedule]);
  const onDeleteRow = (row) => {
    onShowConfirm({
      title: row.discarded ? "\u53D6\u6D88\u5220\u573A\uFF1F" : "\u6807\u8BB0\u4E3A\u5220\u573A\uFF1F",
      message: row.discarded ? "\u53D6\u6D88\u540E\u6B64\u573A\u6062\u590D\u6B63\u5E38,\u4F1A\u91CD\u65B0\u8BA1\u5165\u5206\u573A\u8868 / \u89D2\u8272\u620F\u4EFD\u8868 / \u5927\u8BA1\u5212\u3002" : "\u5220\u573A\u4E0D\u4F1A\u4ECE\u987A\u573A\u8868\u5220\u9664,\u4F46\u4E0D\u8BA1\u5165\u5206\u573A\u8868 / \u89D2\u8272\u620F\u4EFD\u8868\u7684\u7EDF\u8BA1\u3002\u9500\u573A\u4E2D\u6B64\u573A\u72B6\u6001\u4F1A\u81EA\u52A8\u8BBE\u4E3A\u300C\u5220\u573A\u300D,\u5E26\u5220\u9664\u7EBF\u4FDD\u7559\u3002",
      options: [
        { label: "\u53D6\u6D88" },
        {
          label: row.discarded ? "\u53D6\u6D88\u5220\u573A" : "\u6807\u8BB0\u5220\u573A",
          primary: true,
          onSelect: () => dispatch({ type: "TOGGLE_DISCARDED", rowId: row.id, discarded: !row.discarded })
        }
      ]
    });
  };
  const onHardDeleteRow = (row) => {
    onShowConfirm({
      title: "\u5220\u9664\u6B64\u884C\uFF1F",
      message: "\u6B64\u884C\u662F\u624B\u5DE5\u65B0\u589E\u7684\uFF0C\u5220\u9664\u540E\u5C06\u4ECE\u6240\u6709\u8868\u683C\u4E2D\u79FB\u9664\uFF0C\u65E0\u6CD5\u6062\u590D\u3002",
      options: [
        { label: "\u53D6\u6D88" },
        {
          label: "\u786E\u8BA4\u5220\u9664",
          primary: true,
          danger: true,
          onSelect: () => dispatch({ type: "DELETE_ROW", rowId: row.id })
        }
      ]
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
  const lastStickyIdxInProfile = useMemo(() => {
    if (!stickyCols.length) return -1;
    let last = -1;
    visibleColumns.forEach((c, i) => {
      if (stickyCols.indexOf(c.id) >= 0) last = i;
    });
    return last;
  }, [visibleColumns, stickyCols]);
  return /* @__PURE__ */ React.createElement("div", { className: "table-wrap" }, /* @__PURE__ */ React.createElement("table", { className: "table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", { className: "col-handle col-rownum sticky-left", style: { left: 0 } }), visibleColumns.map((col, idx) => {
    const stickyIdx = stickyCols.indexOf(col.id);
    const isSticky = stickyIdx >= 0;
    const isLastSticky = isSticky && stickyIdx === stickyCols.length - 1;
    const left = isSticky ? stickyLeftOf[col.id] : null;
    const headerTh = /* @__PURE__ */ React.createElement(
      "th",
      {
        key: col.id,
        className: [
          isSticky ? "sticky-left" : "",
          isLastSticky ? "last" : "",
          col.type === "role" ? "role-col" : "",
          col.id === "summary" ? "col-summary" : "",
          `col-${col.id}`,
          "colhead-selectable"
        ].filter(Boolean).join(" "),
        style: isSticky ? { left } : null,
        onMouseDown: (e) => selection && selection.onColHeaderMouseDown(col.id, e),
        onMouseEnter: () => selection && selection.onColHeaderEnter(col.id),
        title: col.type === "role" ? `${col.label}\uFF08\u53CC\u51FB\u7F16\u8F91\u7F29\u5199\uFF09` : "\u70B9\u51FB\u9009\u6574\u5217 / \u62D6\u52A8\u591A\u5217\uFF08Shift = \u533A\u95F4\uFF0C\u2318 = \u52A0\u9009\uFF09",
        onDoubleClick: col.type === "role" ? () => openAbbrevEditor(col) : void 0
      },
      col.type === "role" ? abbrevEditor && abbrevEditor.colLabel === col.label ? /* @__PURE__ */ React.createElement("span", { className: "role-abbrev-editor", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement(
        "input",
        {
          ref: abbrevInputRef,
          className: "role-abbrev-input",
          value: abbrevEditor.value,
          onChange: (e) => setAbbrevEditor((ed) => ({ ...ed, value: e.target.value })),
          onKeyDown: (e) => {
            if (e.key === "Enter") commitAbbrev();
            if (e.key === "Escape") setAbbrevEditor(null);
          },
          onBlur: commitAbbrev,
          disabled: abbrevEditor.saving,
          maxLength: 4,
          style: { width: 48 }
        }
      )) : /* @__PURE__ */ React.createElement("span", { className: "role-label", title: `\u7F29\u5199\uFF1A${roleAbbreviations[col.label] || col.label.charAt(0)}\uFF08\u53CC\u51FB\u4FEE\u6539\uFF09` }, col.label, /* @__PURE__ */ React.createElement("span", { className: "role-abbrev-hint" }, roleAbbreviations[col.label] || col.label.charAt(0))) : col.label
    );
    if (showStatusColumns && idx === lastStickyIdxInProfile) {
      return /* @__PURE__ */ React.createElement(Fragment, { key: col.id }, headerTh, /* @__PURE__ */ React.createElement("th", { key: "__status__", style: { width: 96 } }, "\u72B6\u6001"), /* @__PURE__ */ React.createElement("th", { key: "__planned__", style: { width: 110 } }, "\u8BA1\u5212\u65E5"), /* @__PURE__ */ React.createElement("th", { key: "__actual__", style: { width: 116 } }, "\u5B9E\u9645\u62CD\u6444\u65E5"));
    }
    return headerTh;
  }), !showStatusColumns && /* @__PURE__ */ React.createElement("th", { className: "col-action", style: { width: 80 } }, "\u5220\u573A"))), /* @__PURE__ */ React.createElement("tbody", null, visibleRows.map((row, rIdx) => /* @__PURE__ */ React.createElement(
    MasterRow,
    {
      key: row.id,
      row,
      rowIndex: rIdx,
      columns: visibleColumns,
      stickyCols,
      stickyLeftOf,
      roleAbbreviations,
      selection,
      onSetField: (fieldId, value) => dispatch({ type: "SET_FIELD", rowId: row.id, fieldId, value }),
      onToggleRole: (roleId, abbrev) => dispatch({ type: "TOGGLE_ROLE_CELL", rowId: row.id, roleId, abbrev }),
      onInsertRow: (where) => dispatch({ type: "INSERT_ROW", afterId: row.id, where }),
      onToggleDiscard: () => onDeleteRow(row),
      onHardDelete: () => onHardDeleteRow(row),
      onCopyRow: onCopyRow ? () => onCopyRow(row) : null,
      onPasteRow: onPasteRow ? () => onPasteRow(row.id) : null,
      hasPasteRow: !!rowClipboard,
      showStatusColumns,
      sceneState: schedule?.sceneState,
      plannedDate: plannedDateById.get(row.id) || "",
      groupId: groupIdByRowId.get(row.id) || null,
      dispatch,
      statusInsertAfterIdx: lastStickyIdxInProfile,
      highlightStatus,
      dragRowId,
      dragOverRowId,
      onRowDragStart,
      onRowDragOver,
      onRowDrop,
      onRowDragEnd
    }
  )))));
}
function MasterRow({ row, rowIndex, columns, stickyCols, stickyLeftOf, roleAbbreviations, selection, onSetField, onToggleRole, onInsertRow, onToggleDiscard, onHardDelete, onCopyRow, onPasteRow, hasPasteRow, showStatusColumns = false, sceneState, plannedDate, groupId = null, dispatch, statusInsertAfterIdx = -1, highlightStatus = null, dragRowId = null, dragOverRowId = null, onRowDragStart, onRowDragOver, onRowDrop, onRowDragEnd }) {
  const [showCtx, setShowCtx] = useState(null);
  const onContextMenu = (e) => {
    e.preventDefault();
    setShowCtx({ x: e.clientX, y: e.clientY });
  };
  const st = (sceneState || {})[row.id] || {};
  const status = row.discarded ? "\u5220\u573A" : st.status || "\u672A\u62CD";
  const renderStatusBlock = () => /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("td", { className: "col-status" }, /* @__PURE__ */ React.createElement(
    StatusPill,
    {
      value: status,
      onChange: (nextStatus, defaultActualDate) => dispatch({
        type: "SET_SCENE_STATUS",
        sceneId: row.id,
        status: nextStatus,
        defaultActualDate: defaultActualDate || plannedDate || null
      }),
      defaultActualDate: plannedDate || null
    }
  )), /* @__PURE__ */ React.createElement("td", { className: "col-planned" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      className: "date-input sp-date-input",
      value: plannedDate || "",
      disabled: !groupId,
      title: groupId ? "\u4FEE\u6539\u6B64\u573A\u6240\u5728\u5927\u8BA1\u5212\u5206\u7EC4\u7684\u8BA1\u5212\u65E5" : "\u6B64\u573A\u5C1A\u672A\u6392\u5165\u5927\u8BA1\u5212,\u6682\u65E0\u8BA1\u5212\u65E5\u53EF\u6539",
      onChange: (e) => {
        if (!groupId) return;
        dispatch({ type: "GROUP_UPDATE", groupId, patch: { date: e.target.value || null } });
      }
    }
  )), /* @__PURE__ */ React.createElement("td", { className: "col-actual" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      className: "date-input sp-date-input",
      value: st.actualDate || "",
      title: "\u4FEE\u6539\u5B9E\u9645\u62CD\u6444\u65E5",
      onChange: (e) => dispatch({ type: "SET_ACTUAL_DATE", sceneId: row.id, date: e.target.value || null })
    }
  )));
  const hlList = Array.isArray(highlightStatus) ? highlightStatus : highlightStatus ? [highlightStatus] : [];
  const hlMatch = hlList.length > 0 && hlList.includes(status);
  const hlClass = hlMatch ? "hl-" + ((STATUS_OPTIONS.find((o) => o.value === status) || {}).className || "") : "";
  return /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement(
    "tr",
    {
      className: [row.discarded ? "discarded" : "", row.isVirtual ? "row-virtual" : "", hlClass, dragRowId === row.id ? "scene-dragging" : "", dragOverRowId === row.id ? "scene-drop-target" : ""].filter(Boolean).join(" "),
      onContextMenu,
      onDragOver: (e) => {
        if (dragRowId) {
          e.preventDefault();
          onRowDragOver && onRowDragOver(row.id);
        }
      },
      onDrop: (e) => onRowDrop && onRowDrop(row.id, e),
      "data-row-id": row.id
    },
    /* @__PURE__ */ React.createElement(
      "td",
      {
        className: "col-handle col-rownum sticky-left",
        style: { left: 0 },
        onMouseDown: (e) => selection && selection.onRowHandleMouseDown(row.id, e),
        onMouseEnter: () => selection && selection.onRowHandleEnter(row.id),
        title: "\u62D6\u52A8 \u22EE\u22EE \u8C03\u6574\u884C\u5E8F \xB7 \u70B9\u51FB\u9009\u6574\u884C\uFF08Shift = \u533A\u95F4\uFF0C\u2318 = \u52A0\u9009\uFF09 \xB7 \u53F3\u952E\u63D2\u5165\u65B0\u884C"
      },
      /* @__PURE__ */ React.createElement(
        "span",
        {
          className: "row-drag-grip",
          draggable: true,
          onMouseDown: (e) => e.stopPropagation(),
          onDragStart: (e) => {
            e.stopPropagation();
            onRowDragStart && onRowDragStart(row.id, e);
          },
          onDragEnd: onRowDragEnd,
          style: { cursor: "grab", marginRight: 3, opacity: 0.55, userSelect: "none" },
          title: "\u62D6\u62FD\u8C03\u6574\u884C\u987A\u5E8F"
        },
        "\u22EE\u22EE"
      ),
      /* @__PURE__ */ React.createElement("span", { className: "rownum" }, rowIndex + 1)
    ),
    columns.map((col, idx) => {
      const stickyIdx = stickyCols.indexOf(col.id);
      const isSticky = stickyIdx >= 0;
      const isLastSticky = isSticky && stickyIdx === stickyCols.length - 1;
      const left = isSticky ? stickyLeftOf[col.id] : null;
      const cell = /* @__PURE__ */ React.createElement(
        MasterCell,
        {
          key: col.id,
          col,
          row,
          roleAbbreviations,
          isSticky,
          isLastSticky,
          left,
          selection,
          onSetField,
          onToggleRole,
          statusForRow: showStatusColumns ? status : null
        }
      );
      if (showStatusColumns && idx === statusInsertAfterIdx) {
        return /* @__PURE__ */ React.createElement(Fragment, { key: col.id }, cell, renderStatusBlock());
      }
      return cell;
    }),
    !showStatusColumns && /* @__PURE__ */ React.createElement("td", { className: "col-action" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        className: `discard-toggle ${row.discarded ? "active" : ""}`,
        onClick: onToggleDiscard
      },
      row.discarded ? "\u5DF2\u5220\u573A" : "\u5220\u573A"
    ))
  ), showCtx && /* @__PURE__ */ React.createElement(
    ContextMenu,
    {
      x: showCtx.x,
      y: showCtx.y,
      onClose: () => setShowCtx(null),
      options: [
        { label: "\u5728\u4E0A\u65B9\u63D2\u5165\u7A7A\u884C", onClick: () => onInsertRow("above") },
        { label: "\u5728\u4E0B\u65B9\u63D2\u5165\u7A7A\u884C", onClick: () => onInsertRow("below") },
        { separator: true },
        { label: "\u590D\u5236\u6B64\u884C", onClick: () => {
          onCopyRow && onCopyRow();
          setShowCtx(null);
        } },
        { label: "\u5728\u6B64\u884C\u4E0A\u65B9\u7C98\u8D34\u884C", onClick: () => {
          onPasteRow && onPasteRow();
          setShowCtx(null);
        }, disabled: !hasPasteRow },
        { separator: true },
        ...row.isVirtual ? [{ label: "\u5220\u9664\u6B64\u884C", onClick: onHardDelete, danger: true }] : [{ label: row.discarded ? "\u53D6\u6D88\u5220\u573A" : "\u6807\u8BB0\u4E3A\u5220\u573A", onClick: onToggleDiscard, danger: !row.discarded }]
      ]
    }
  ));
}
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
  useEffect(() => {
    setDraft(value || "");
  }, [value]);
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
    if (!q || q.trim().length < 2) {
      setResults([]);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/place_search?q=${encodeURIComponent(q.trim())}`);
        const d = await r.json();
        if (d.ok) setResults(d.results || []);
        else setResults([]);
      } catch {
        setResults([]);
      }
      setLoading(false);
    }, 300);
  };
  const pick = (poi) => {
    const label = poi.district ? `${poi.district} \xB7 ${poi.name}` : poi.name;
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
          adname: poi.district || ""
        })
      }).catch(() => {
      });
    }
  };
  const commitDraft = () => {
    if (draft !== (value || "")) onCommit(draft, false);
    setOpen(false);
  };
  return /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("div", { className: `lodging-addr-wrap${confirmed ? " lodging-confirmed" : ""}` }, /* @__PURE__ */ React.createElement(
    "input",
    {
      ref: inputRef,
      type: "text",
      className: "lodging-addr-input",
      placeholder: "\u641C\u7D22\u9A7B\u5730\u5730\u5740\uFF08\u9AD8\u5FB7\uFF09",
      value: draft,
      onFocus: () => {
        setOpen(true);
        recomputeRect();
        if (draft.length >= 2) search(draft);
      },
      onChange: (e) => {
        setDraft(e.target.value);
        setOpen(true);
        search(e.target.value);
        setActiveIdx(0);
      },
      onBlur: () => {
        setTimeout(() => {
          if (!popRef.current?.matches(":hover")) commitDraft();
        }, 150);
      },
      onKeyDown: (e) => {
        if (e.key === "Enter") {
          if (open && results[activeIdx]) {
            pick(results[activeIdx]);
            e.preventDefault();
          } else {
            commitDraft();
            e.target.blur();
          }
        } else if (e.key === "Escape") {
          setDraft(value || "");
          setOpen(false);
          e.target.blur();
        } else if (e.key === "ArrowDown") {
          if (results.length) {
            setActiveIdx((i) => Math.min(results.length - 1, i + 1));
            e.preventDefault();
          }
        } else if (e.key === "ArrowUp") {
          if (results.length) {
            setActiveIdx((i) => Math.max(0, i - 1));
            e.preventDefault();
          }
        }
      }
    }
  ), confirmed && /* @__PURE__ */ React.createElement("span", { className: "lodging-confirmed-badge", title: "\u5DF2\u786E\u8BA4\u5730\u5740" }, "\u2713")), open && popRect && results.length > 0 && ReactDOM.createPortal(
    /* @__PURE__ */ React.createElement("div", { className: "loc-pop lodging-pop", ref: popRef, style: { left: popRect.left, top: popRect.top, width: popRect.width } }, loading && /* @__PURE__ */ React.createElement("div", { className: "loc-pop-loading" }, "\u641C\u7D22\u4E2D..."), results.map((poi, idx) => /* @__PURE__ */ React.createElement(
      "div",
      {
        key: idx,
        className: `loc-pop-item${idx === activeIdx ? " active" : ""}`,
        onMouseEnter: () => setActiveIdx(idx),
        onMouseDown: (e) => {
          e.preventDefault();
          pick(poi);
        }
      },
      /* @__PURE__ */ React.createElement("span", { className: "loc-pop-name" }, poi.name),
      /* @__PURE__ */ React.createElement("span", { className: "loc-pop-addr" }, poi.district || "", " ", poi.address || "")
    ))),
    document.body
  ));
}
function LocationCell({ value, onCommit, scene }) {
  const [draft, setDraft] = useState(value == null ? "" : String(value));
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [popRect, setPopRect] = useState(null);
  const [locTab, setLocTab] = useState("local");
  const inputRef = useRef(null);
  const popRef = useRef(null);
  const debounceRef = useRef(null);
  useEffect(() => {
    setDraft(value == null ? "" : String(value));
  }, [value]);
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
    if (!q || q.trim().length < 1) {
      setResults([]);
      setLoading(false);
      return;
    }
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
          setErr(d.error || "\u641C\u7D22\u5931\u8D25");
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
    const label = isLocal ? poi.name : poi.district ? `${poi.district} \xB7 ${poi.name}` : poi.name;
    setDraft(label);
    commit(label);
    setEditing(false);
    if (isLocal) {
      fetch("/api/geocode/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queries: [label] })
      }).catch(() => {
      });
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
          adname: poi.district || ""
        })
      }).catch(() => {
      });
    }
  };
  const showHint = !draft || draft.trim().length === 0;
  if (!editing) {
    return /* @__PURE__ */ React.createElement(
      "div",
      {
        className: "cell-input cell-display loc-display",
        onDoubleClick: (e) => {
          e.stopPropagation();
          setEditing(true);
        },
        title: "\u53CC\u51FB\u7F16\u8F91\u5B9E\u62CD\u5730"
      },
      draft || /* @__PURE__ */ React.createElement("span", { className: "cell-placeholder" }, "\u5B9E\u62CD\u5730")
    );
  }
  return /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement(
    "input",
    {
      ref: inputRef,
      className: "cell-input loc-input",
      value: draft,
      placeholder: "\u5B9E\u62CD\u5730,\u70B9\u51FB\u641C\u7D22...",
      onFocus: () => {
        setOpen(true);
        recomputeRect();
        if (draft && draft.trim().length >= 1) search(draft);
      },
      onChange: (e) => {
        setDraft(e.target.value);
        setOpen(true);
        recomputeRect();
        search(e.target.value);
      },
      autoFocus: true,
      onBlur: () => {
        setTimeout(() => {
          if (!popRef.current?.matches(":hover")) {
            commit();
            setEditing(false);
          }
        }, 150);
      },
      onContextMenu: (e) => {
        e.preventDefault();
      },
      onKeyDown: (e) => {
        if (e.key === "Enter") {
          if (open && results[activeIdx]) {
            pick(results[activeIdx]);
            e.preventDefault();
          } else {
            e.target.blur();
          }
        } else if (e.key === "Escape") {
          setDraft(value == null ? "" : String(value));
          setOpen(false);
          setEditing(false);
          e.target.blur();
        } else if (e.key === "ArrowDown") {
          if (results.length) {
            setActiveIdx((i) => Math.min(results.length - 1, i + 1));
            e.preventDefault();
          }
        } else if (e.key === "ArrowUp") {
          if (results.length) {
            setActiveIdx((i) => Math.max(0, i - 1));
            e.preventDefault();
          }
        }
      }
    }
  ), open && popRect && ReactDOM.createPortal(/* @__PURE__ */ React.createElement(
    "div",
    {
      className: "loc-pop",
      ref: popRef,
      style: { left: popRect.left, top: popRect.top, width: popRect.width }
    },
    /* @__PURE__ */ React.createElement("div", { className: "loc-pop-tabs" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        className: `loc-pop-tab${locTab === "local" ? " active" : ""}`,
        onMouseDown: (e) => {
          e.preventDefault();
          setLocTab("local");
          setActiveIdx(0);
        }
      },
      "\u{1F4C1} \u9879\u76EE\u5907\u9009"
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: `loc-pop-tab${locTab === "amap" ? " active" : ""}`,
        onMouseDown: (e) => {
          e.preventDefault();
          setLocTab("amap");
          setActiveIdx(0);
        }
      },
      "\u{1F5FA} \u9AD8\u5FB7\u5730\u56FE"
    ), /* @__PURE__ */ React.createElement("span", { className: "loc-pop-hint", style: { marginLeft: "auto", paddingRight: 8 } }, showHint ? "\u8F93\u5165\u5173\u952E\u5B57\u641C\u7D22" : loading ? "\u641C\u7D22\u4E2D\u2026" : "")),
    err && /* @__PURE__ */ React.createElement("div", { className: "loc-pop-error" }, "\u26A0 ", err),
    showHint && !loading && /* @__PURE__ */ React.createElement("div", { className: "loc-pop-empty" }, "\u8F93\u5165\u5730\u70B9\u540D\u79F0(\u5982\u300C\u534E\u7F8E\u7A7A\u95F4\u300D\u300C\u4E07\u4E3D\u9152\u5E97\u300D),\u56DE\u8F66\u9009\u4E2D\u7B2C\u4E00\u6761"),
    (() => {
      const isLocal = (p) => p.type === "local" || p.source === "local";
      const filtered = results.filter(locTab === "local" ? isLocal : (p) => !isLocal(p));
      if (!showHint && !loading && filtered.length === 0 && !err) {
        return /* @__PURE__ */ React.createElement("div", { className: "loc-pop-empty" }, locTab === "local" ? "\u65E0\u9879\u76EE\u5185\u5907\u9009" : "\u65E0\u9AD8\u5FB7\u7ED3\u679C \u2014 \u6362\u4E2A\u5173\u952E\u5B57\u8BD5\u8BD5");
      }
      return filtered.map((p, i) => /* @__PURE__ */ React.createElement(
        "div",
        {
          key: p.id || i,
          className: `loc-pop-item ${i === activeIdx ? "active" : ""}`,
          onMouseDown: (e) => {
            e.preventDefault();
            pick(p);
          },
          onMouseEnter: () => setActiveIdx(i),
          title: p.address
        },
        /* @__PURE__ */ React.createElement("div", { className: "loc-pop-row" }, /* @__PURE__ */ React.createElement("span", { className: "loc-pop-name" }, p.name), /* @__PURE__ */ React.createElement("span", { className: "loc-pop-region" }, [p.city, p.district].filter(Boolean).join(" \xB7 "))),
        p.address && /* @__PURE__ */ React.createElement("div", { className: "loc-pop-addr" }, p.address)
      ));
    })(),
    draft && draft.trim().length > 0 && /* @__PURE__ */ React.createElement(
      "div",
      {
        className: "loc-pop-keep",
        onMouseDown: (e) => {
          e.preventDefault();
          commit(draft);
        },
        title: "\u4FDD\u7559\u624B\u52A8\u8F93\u5165\u7684\u6587\u5B57"
      },
      "\u2937 \u76F4\u63A5\u4FDD\u5B58\u300C",
      draft,
      "\u300D(\u4E0D\u9009\u9AD8\u5FB7\u5019\u9009)"
    )
  ), document.body));
}
function MasterCell({ col, row, roleAbbreviations, isSticky, isLastSticky, left, selection, onSetField, onToggleRole, statusForRow = null }) {
  const value = row.fields[col.id];
  const isSel = selection ? selection.isSelected(row.id, col.id) : false;
  const cellStyle = (row.cellStyles || {})[col.id] || null;
  const suffix = col.id === "chang" && statusForRow && STATUS_LABEL_SUFFIX[statusForRow] ? STATUS_LABEL_SUFFIX[statusForRow] : "";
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
    cellStyle ? "cell-styled" : ""
  ].filter(Boolean).join(" ");
  const style = { ...isSticky ? { left } : null };
  if (cellStyle) {
    if (cellStyle.bg) style.background = cellStyle.bg;
    if (cellStyle.fg) style.color = cellStyle.fg;
  }
  const handleMouseDown = (e) => {
    if (!selection) return;
    selection.onCellMouseDown(row.id, col.id, e);
  };
  const handleMouseEnter = () => {
    if (selection) selection.onCellMouseEnter(row.id, col.id);
  };
  if (col.type === "role") {
    const abbrev = roleAbbreviations[col.label] || col.label.charAt(0);
    return /* @__PURE__ */ React.createElement(
      "td",
      {
        className: cls,
        style,
        onMouseDown: handleMouseDown,
        onMouseEnter: handleMouseEnter,
        onDoubleClick: (e) => {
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
              if (ev.key === "Enter") {
                ev.preventDefault();
                commit();
              }
              if (ev.key === "Escape") {
                input.remove();
                td.style.position = "";
              }
            });
          } else {
            onToggleRole(col.id, abbrev);
          }
        },
        title: `${col.label}\uFF1A${value ? "\u51FA\u573A\uFF08\u53CC\u51FB\u7F16\u8F91\u5185\u5BB9\uFF09" : "\u672A\u51FA\u573A\uFF08\u53CC\u51FB\u6807\u8BB0\u51FA\u573A\uFF09"}`
      },
      value || ""
    );
  }
  if (col.type === "page") {
    return /* @__PURE__ */ React.createElement("td", { className: cls, style, onMouseDown: handleMouseDown, onMouseEnter: handleMouseEnter }, /* @__PURE__ */ React.createElement(
      CellInput,
      {
        value: pageDisp(value),
        onCommit: (v) => {
          const num = parseFloat(v);
          const intH = isNaN(num) ? 0 : Math.round(num * 100);
          onSetField(col.id, intH);
        },
        className: "col-page"
      }
    ));
  }
  if (col.id === "location") {
    return /* @__PURE__ */ React.createElement("td", { className: cls, style, onMouseDown: handleMouseDown, onMouseEnter: handleMouseEnter }, /* @__PURE__ */ React.createElement(
      LocationCell,
      {
        value,
        scene: row.fields.scene,
        onCommit: (v) => onSetField(col.id, v)
      }
    ));
  }
  if (col.id === "chang" && suffix) {
    return /* @__PURE__ */ React.createElement("td", { className: cls, style, onMouseDown: handleMouseDown, onMouseEnter: handleMouseEnter }, /* @__PURE__ */ React.createElement("span", { className: "col-chang-display" }, /* @__PURE__ */ React.createElement(
      CellInput,
      {
        value: value == null ? "" : String(value),
        onCommit: (v) => onSetField(col.id, v)
      }
    ), /* @__PURE__ */ React.createElement("span", { className: `chang-suffix chang-suffix-${statusClass(statusForRow)}` }, suffix)));
  }
  const isLongText = col.group === "extras" || ["summary", "shoot_notes", "props_notes", "special_dept", "os_notes", "background", "extra_cast"].includes(col.id);
  return /* @__PURE__ */ React.createElement("td", { className: `${cls}${isLongText ? " wrap-col" : ""}`, style, onMouseDown: handleMouseDown, onMouseEnter: handleMouseEnter }, /* @__PURE__ */ React.createElement(
    CellInput,
    {
      value: value == null ? "" : String(value),
      onCommit: (v) => onSetField(col.id, v),
      multiline: isLongText
    }
  ));
}
function ContextMenu({ x, y, options, onClose }) {
  useEffect(() => {
    const onClick = () => onClose();
    setTimeout(() => document.addEventListener("click", onClick), 0);
    return () => document.removeEventListener("click", onClick);
  }, [onClose]);
  return /* @__PURE__ */ React.createElement(
    "div",
    {
      style: {
        position: "fixed",
        left: x,
        top: y,
        background: "var(--surface)",
        border: "1px solid var(--border-2)",
        borderRadius: "var(--radius)",
        boxShadow: "var(--shadow-3)",
        padding: "4px 0",
        minWidth: 160,
        zIndex: 100
      },
      onClick: (e) => e.stopPropagation()
    },
    options.map((opt, i) => {
      if (opt.separator) {
        return /* @__PURE__ */ React.createElement("div", { key: i, style: { height: 1, background: "var(--border)", margin: "4px 0" } });
      }
      return /* @__PURE__ */ React.createElement(
        "div",
        {
          key: i,
          onClick: () => {
            if (!opt.disabled) {
              opt.onClick && opt.onClick();
              onClose();
            }
          },
          style: {
            padding: "6px 14px",
            cursor: opt.disabled ? "default" : "pointer",
            color: opt.disabled ? "var(--ink-3)" : opt.danger ? "#b91c1c" : "var(--ink)",
            fontSize: 12.5,
            opacity: opt.disabled ? 0.45 : 1
          },
          onMouseEnter: (e) => {
            if (!opt.disabled) e.currentTarget.style.background = opt.danger ? "#fef2f2" : "var(--bg-shade)";
          },
          onMouseLeave: (e) => e.currentTarget.style.background = "transparent"
        },
        opt.label
      );
    })
  );
}
function useCellMenu(buildOptions) {
  const [menu, setMenu] = useState(null);
  const onContextFill = useCallback((rowId, fieldId, evt) => {
    if (evt && evt.preventDefault) evt.preventDefault();
    setMenu({ x: evt?.clientX || 0, y: evt?.clientY || 0, rowId, fieldId });
  }, []);
  const close = useCallback(() => setMenu(null), []);
  const node = menu ? /* @__PURE__ */ React.createElement(
    ContextMenu,
    {
      x: menu.x,
      y: menu.y,
      options: buildOptions(menu.rowId, menu.fieldId, close),
      onClose: close
    }
  ) : null;
  return { onContextFill, node };
}
function GroupedReadonlyTable({ master, profile, mode, defaultExpanded, viewKey, viewStyles, dispatch, selection, onContextFill, roleAbbreviations: roleAbbreviationsProp = null, addGroupRef = null }) {
  const sceneGroups = mode === "byScene" && master.sceneGroups ? master.sceneGroups : null;
  const sceneOrder = sceneGroups ? flattenSceneOrder(sceneGroups) : master.sceneOrder || null;
  const locationStatus = mode === "byScene" && master.locationStatus ? master.locationStatus : null;
  const LOCATION_STATUS_OPTIONS = ["\u672A\u5B9A", "\u5DF2\u63D0\u62A5", "\u5DF2\u5B9A", "\u5DF2\u6740\u666F", "\u65E0\u6548"];
  const LOCATION_STATUS_CLS = { "\u672A\u5B9A": "ls-undecided", "\u5DF2\u63D0\u62A5": "ls-submitted", "\u5DF2\u5B9A": "ls-confirmed", "\u5DF2\u6740\u666F": "ls-wrapped", "\u65E0\u6548": "ls-na" };
  const lsKeyFor = (scene, subscene, location) => {
    const loc = (location || "").trim();
    return loc ? `location::${loc}` : `${scene}::${subscene}`;
  };
  const cycleLocationStatus = (scene, subscene, location) => {
    if (!dispatch) return;
    const key = lsKeyFor(scene, subscene, location);
    const rawCur = locationStatus && locationStatus[key] || "\u672A\u5B9A";
    const cur = rawCur === "\u4E0D\u9002\u7528" ? "\u65E0\u6548" : rawCur;
    const idx = LOCATION_STATUS_OPTIONS.indexOf(cur);
    const next = LOCATION_STATUS_OPTIONS[(idx + 1) % LOCATION_STATUS_OPTIONS.length];
    dispatch({ type: "SET_LOCATION_STATUS", key, value: next });
  };
  const [expanded, setExpanded] = useState(() => {
    if (defaultExpanded) return "ALL";
    const superKeys = sceneGroups ? sceneGroups.map((sg) => `__super__${sg.id}`) : ["__super__g_valid", "__super__g_invalid"];
    return new Set(superKeys);
  });
  const sceneRowOrder = mode === "byScene" && master.sceneRowOrder ? master.sceneRowOrder : null;
  const groups = useMemo(() => {
    if (mode === "byScene") return groupByScene(master.rows, sceneGroups, sceneRowOrder);
    if (mode === "byRole") {
      const roleColumns = profile.columns.filter((c) => c.type === "role");
      return groupByRole(master.rows, roleColumns);
    }
    return [];
  }, [master.rows, profile.columns, mode, sceneGroups ? JSON.stringify(sceneGroups.map((g) => ({ id: g.id, scenes: g.scenes }))) : null, sceneRowOrder]);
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
    const locIdx = base.findIndex((c) => c.id === "location");
    const virtualCol = { id: "__locationStatus", label: "\u72B6\u6001", type: "__locationStatus", _virtual: true };
    if (locIdx >= 0) {
      const result = [...base];
      result.splice(locIdx + 1, 0, virtualCol);
      return result;
    }
    return [...base, virtualCol];
  }, [profile.columns, mode]);
  const { cols: stickyCols, leftOf: stickyLeftOf } = useStickyCols(cols);
  const isExpanded = (key) => expanded === "ALL" || expanded.has(key);
  const toggle = (key) => {
    if (expanded === "ALL") {
      const all = new Set(groups.map((g) => g.key));
      all.delete(key);
      setExpanded(all);
    } else {
      const next = new Set(expanded);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      setExpanded(next);
    }
  };
  const expandAll = () => setExpanded("ALL");
  const collapseAll = () => setExpanded(/* @__PURE__ */ new Set());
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
  const moveScene = (sceneKey, dir, superGroupId) => {
    if (!dispatch || mode !== "byScene" || !sceneGroups) return;
    const sg = sceneGroups.find((g) => g.id === superGroupId);
    if (!sg) return;
    const scenes = [...sg.scenes];
    const idx = scenes.indexOf(sceneKey);
    if (idx < 0) return;
    if (dir === "top") {
      scenes.splice(idx, 1);
      scenes.unshift(sceneKey);
    } else if (dir === "up" && idx > 0) {
      scenes.splice(idx, 1);
      scenes.splice(idx - 1, 0, sceneKey);
    } else if (dir === "down" && idx < scenes.length - 1) {
      scenes.splice(idx, 1);
      scenes.splice(idx + 1, 0, sceneKey);
    } else if (dir === "bot") {
      scenes.splice(idx, 1);
      scenes.push(sceneKey);
    } else return;
    const next = sceneGroups.map((g) => g.id === superGroupId ? { ...g, scenes } : g);
    dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: next });
  };
  const [dragKey, setDragKey] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [dragSuperOver, setDragSuperOver] = useState(null);
  const dragCounterRef = useRef({});
  const [dragSuperKey, setDragSuperKey] = useState(null);
  const [dragSuperTarget, setDragSuperTarget] = useState(null);
  const [dragSceneRow, setDragSceneRow] = useState(null);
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
      try {
        payload = JSON.parse(e.dataTransfer.getData("text/x-byscene-row") || "null");
      } catch {
      }
    }
    setDragSceneRow(null);
    setDragOverSceneRowId(null);
    if (!payload || payload.sceneKey !== sceneKey || payload.rowId === targetRowId || !dispatch) return;
    dispatch({
      type: "REORDER_SCENE_ROW",
      sceneKey,
      fromId: payload.rowId,
      targetId: targetRowId,
      orderedIds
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
    setDragKey(null);
    setDragOver(null);
    setDragSuperOver(null);
    setDragSuperKey(null);
    setDragSuperTarget(null);
    dragCounterRef.current = {};
  };
  const onDragEnter = (key, e) => {
    e.preventDefault();
    dragCounterRef.current[key] = (dragCounterRef.current[key] || 0) + 1;
    if (key !== dragKey) setDragOver(key);
  };
  const onDragLeave = (key) => {
    dragCounterRef.current[key] = (dragCounterRef.current[key] || 1) - 1;
    if (dragCounterRef.current[key] <= 0) {
      dragCounterRef.current[key] = 0;
      if (dragOver === key) setDragOver(null);
    }
  };
  const onDrop = (targetKey, targetSuperGroupId, e) => {
    e.preventDefault();
    setDragOver(null);
    setDragSuperOver(null);
    dragCounterRef.current = {};
    if (!dragKey || !dispatch || !sceneGroups) return;
    if (dragKey === targetKey) {
      setDragKey(null);
      return;
    }
    let srcGroupId = null;
    for (const sg of sceneGroups) {
      if (sg.scenes.includes(dragKey)) {
        srcGroupId = sg.id;
        break;
      }
    }
    if (!srcGroupId) {
      setDragKey(null);
      return;
    }
    const isCrossGroup = srcGroupId !== targetSuperGroupId;
    if (isCrossGroup) {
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
  const onDropOntoSuper = (targetSuperGroupId, e) => {
    e.preventDefault();
    setDragSuperOver(null);
    setDragKey(null);
  };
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
    const toIdx = arr.findIndex((g) => g.id === targetSgId);
    if (fromIdx < 0 || toIdx < 0) return;
    arr.splice(fromIdx, 1);
    arr.splice(toIdx, 0, sceneGroups[fromIdx]);
    dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: arr });
    setDragSuperKey(null);
    setDragSuperTarget(null);
  };
  const roleAbbreviations = roleAbbreviationsProp || buildRoleAbbreviations(profile, master.rows);
  const COLOR_PRESETS = [
    { id: "green", bg: "#dcfce7", fg: "#14532d", border: "#86efac", scene: "#f0fdf4", sceneAccent: "#4ade80", sceneName: "#166534" },
    { id: "red", bg: "#fee2e2", fg: "#7f1d1d", border: "#fca5a5", scene: "#fff1f2", sceneAccent: "#f87171", sceneName: "#991b1b" },
    { id: "blue", bg: "#dbeafe", fg: "#1e3a5f", border: "#93c5fd", scene: "#eff6ff", sceneAccent: "#60a5fa", sceneName: "#1e40af" },
    { id: "purple", bg: "#ede9fe", fg: "#3b0764", border: "#c4b5fd", scene: "#f5f3ff", sceneAccent: "#a78bfa", sceneName: "#5b21b6" },
    { id: "amber", bg: "#fef3c7", fg: "#78350f", border: "#fcd34d", scene: "#fffbeb", sceneAccent: "#fbbf24", sceneName: "#92400e" },
    { id: "teal", bg: "#ccfbf1", fg: "#134e4a", border: "#5eead4", scene: "#f0fdfa", sceneAccent: "#2dd4bf", sceneName: "#0f766e" },
    { id: "rose", bg: "#ffe4e6", fg: "#881337", border: "#fda4af", scene: "#fff1f2", sceneAccent: "#fb7185", sceneName: "#be123c" },
    { id: "slate", bg: "#f1f5f9", fg: "#1e293b", border: "#94a3b8", scene: "#f8fafc", sceneAccent: "#64748b", sceneName: "#334155" }
  ];
  const loadColors = () => {
    try {
      return JSON.parse(localStorage.getItem("superGroupColors") || "{}");
    } catch {
      return {};
    }
  };
  const [superColors, setSuperColors] = useState(loadColors);
  const [colorPop, setColorPop] = useState(null);
  const colorPopRef = useRef(null);
  useEffect(() => {
    if (!colorPop) return;
    const onDown = (e) => {
      if (colorPopRef.current && !colorPopRef.current.contains(e.target)) setColorPop(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [colorPop]);
  const setColor = (sgId, colorId) => {
    if (dispatch && sceneGroups) {
      const next2 = sceneGroups.map((g) => g.id === sgId ? { ...g, color: colorId } : g);
      dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: next2 });
    }
    const next = { ...superColors, [sgId]: colorId };
    setSuperColors(next);
    try {
      localStorage.setItem("superGroupColors", JSON.stringify(next));
    } catch {
    }
    setColorPop(null);
  };
  const superStyle = (sg) => {
    const defaults = ["green", "red", "blue", "purple", "amber", "teal", "rose", "slate"];
    const colorId = superColors[sg.id] || sg.color || defaults[sceneGroups ? sceneGroups.indexOf(sg) % defaults.length : 0] || "green";
    const preset = COLOR_PRESETS.find((p) => p.id === colorId) || COLOR_PRESETS[0];
    return {
      "--super-bg": preset.bg,
      "--super-fg": preset.fg,
      "--super-border": preset.border,
      "--super-stats": preset.fg,
      "--scene-bg": preset.scene,
      "--scene-accent": preset.sceneAccent,
      "--scene-name": preset.sceneName
    };
  };
  const [renamingId, setRenamingId] = useState(null);
  const [renameVal, setRenameVal] = useState("");
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupColor, setNewGroupColor] = useState("blue");
  const renameInputRef = useRef(null);
  const addInputRef = useRef(null);
  useEffect(() => {
    if (renamingId && renameInputRef.current) renameInputRef.current.select();
  }, [renamingId]);
  useEffect(() => {
    if (addingGroup && addInputRef.current) addInputRef.current.focus();
  }, [addingGroup]);
  useEffect(() => {
    if (addGroupRef && mode === "byScene") addGroupRef.current = () => setAddingGroup(true);
  }, [addGroupRef, mode]);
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
    const name = newGroupName.trim() || "\u65B0\u5206\u7EC4";
    const newGroup = {
      id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      color: newGroupColor,
      scenes: []
    };
    dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: [...sceneGroups, newGroup] });
    setAddingGroup(false);
    setNewGroupName("");
    setNewGroupColor("blue");
  };
  const deleteGroup = (sgId) => {
    if (!dispatch || !sceneGroups) return;
    const sg = sceneGroups.find((g) => g.id === sgId);
    if (!sg) return;
    const remaining = sceneGroups.filter((g) => g.id !== sgId);
    if (remaining.length === 0) return;
    const hasScenes = sg.scenes.length > 0;
    const targetGroup = remaining[0];
    const msg = hasScenes ? `\u786E\u8BA4\u5220\u9664\u5206\u7EC4\u300C${sg.name}\u300D\uFF1F

\u8BE5\u5206\u7EC4\u5305\u542B ${sg.scenes.length} \u4E2A\u573A\u666F\uFF0C\u5220\u9664\u540E\u5C06\u5168\u90E8\u79FB\u5165\u300C${targetGroup.name}\u300D\u3002` : `\u786E\u8BA4\u5220\u9664\u7A7A\u5206\u7EC4\u300C${sg.name}\u300D\uFF1F`;
    if (!window.confirm(msg)) return;
    const next = hasScenes ? remaining.map((g) => g.id === targetGroup.id ? { ...g, scenes: [...g.scenes, ...sg.scenes] } : g) : remaining;
    dispatch({ type: "SET_SCENE_GROUPS", sceneGroups: next });
  };
  return /* @__PURE__ */ React.createElement("div", { className: "view-root" }, /* @__PURE__ */ React.createElement("div", { className: "table-wrap" }, /* @__PURE__ */ React.createElement("table", { className: "table" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", { className: "col-handle col-rownum sticky-left", style: { left: 0 } }), cols.map((col) => {
    const stickyIdx = stickyCols.indexOf(col.id);
    const isSticky = stickyIdx >= 0;
    const isLastSticky = isSticky && stickyIdx === stickyCols.length - 1;
    const left = isSticky ? stickyLeftOf[col.id] : null;
    return /* @__PURE__ */ React.createElement(
      "th",
      {
        key: col.id,
        className: [
          isSticky ? "sticky-left" : "",
          isLastSticky ? "last" : "",
          col.type === "role" ? "role-col" : "",
          `col-${col.id}`,
          "colhead-selectable"
        ].filter(Boolean).join(" "),
        style: isSticky ? { left } : null,
        onMouseDown: (e) => selection && selection.onColHeaderMouseDown(col.id, e),
        onMouseEnter: () => selection && selection.onColHeaderEnter(col.id),
        title: col._virtual ? "\u573A\u5730\u52D8\u666F\u72B6\u6001\uFF08\u70B9\u51FB\u884C\u5185\u5355\u5143\u683C\u5207\u6362\uFF09" : "\u70B9\u51FB\u9009\u6574\u5217 / \u62D6\u52A8\u591A\u5217\uFF08Shift = \u533A\u95F4\uFF0C\u2318 = \u52A0\u9009\uFF09"
      },
      col.type === "role" ? /* @__PURE__ */ React.createElement("span", { className: "role-label" }, col.label) : col.label
    );
  }))), /* @__PURE__ */ React.createElement("tbody", null, mode === "byScene" ? (() => {
    const superOpen = (sgId) => expanded === "ALL" || expanded.has(`__super__${sgId}`);
    const toggleSuper = (sgId) => {
      const sk = `__super__${sgId}`;
      if (expanded === "ALL") {
        const all = /* @__PURE__ */ new Set([...groups.map((g) => g.key), ...(sceneGroups || []).map((sg) => `__super__${sg.id}`)]);
        all.delete(sk);
        setExpanded(all);
      } else {
        const next = new Set(expanded);
        if (next.has(sk)) next.delete(sk);
        else next.add(sk);
        setExpanded(next);
      }
    };
    const renderSceneGroup = (g, parentStyle, sgId) => {
      const open = isExpanded(g.key);
      const stats = sceneBannerStats(g.rows);
      const pageStr = pageDisp(sumPages(g.rows));
      const isDragging = dragKey === g.key;
      const isDropTarget = dragOver === g.key && dragKey !== g.key;
      const bannerCls = [
        "banner-row",
        "banner-scene",
        g.isOS ? "banner-os" : "",
        g.isDiscarded ? "banner-discarded" : "",
        isDragging ? "scene-dragging" : "",
        isDropTarget ? "scene-drop-target" : ""
      ].filter(Boolean).join(" ");
      return /* @__PURE__ */ React.createElement(Fragment, { key: g.key }, /* @__PURE__ */ React.createElement(
        "tr",
        {
          className: bannerCls,
          style: parentStyle,
          draggable: true,
          onDragStart: (e) => onDragStart(g.key, e),
          onDragEnd,
          onDragOver: (e) => e.preventDefault(),
          onDragEnter: (e) => onDragEnter(g.key, e),
          onDragLeave: () => onDragLeave(g.key),
          onDrop: (e) => onDrop(g.key, sgId, e)
        },
        /* @__PURE__ */ React.createElement("td", { colSpan: cols.length + 1, style: { cursor: "pointer" }, title: open ? "\u70B9\u51FB\u6298\u53E0" : "\u70B9\u51FB\u5C55\u5F00", onClick: () => toggle(g.key) }, /* @__PURE__ */ React.createElement("span", { className: "scene-order-btns always-visible", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("span", { className: "scene-order-btn drag-handle", title: "\u7EC4\u5185\u62D6\u62FD\u6392\u5E8F", style: { cursor: "grab" } }, /* @__PURE__ */ React.createElement("svg", { width: "10", height: "14", viewBox: "0 0 10 14", fill: "currentColor" }, /* @__PURE__ */ React.createElement("circle", { cx: "3", cy: "2.5", r: "1.2" }), /* @__PURE__ */ React.createElement("circle", { cx: "7", cy: "2.5", r: "1.2" }), /* @__PURE__ */ React.createElement("circle", { cx: "3", cy: "7", r: "1.2" }), /* @__PURE__ */ React.createElement("circle", { cx: "7", cy: "7", r: "1.2" }), /* @__PURE__ */ React.createElement("circle", { cx: "3", cy: "11.5", r: "1.2" }), /* @__PURE__ */ React.createElement("circle", { cx: "7", cy: "11.5", r: "1.2" })))), /* @__PURE__ */ React.createElement("span", { className: `banner-toggle ${open ? "" : "collapsed"}` }, "\u25BC"), /* @__PURE__ */ React.createElement("span", { className: "banner-name" }, g.key), /* @__PURE__ */ React.createElement("span", { className: "banner-stats" }, g.rows.length, "\u573A / ", pageStr, "\u9875", " \xB7 ", stats.byTodStr, "  \xB7  ", stats.byIoStr), /* @__PURE__ */ React.createElement("span", { className: "scene-order-btns", onClick: (e) => e.stopPropagation() }, sceneGroups && sceneGroups.length > 1 && sceneGroups.filter((sg) => sg.id !== sgId).map((targetSg) => /* @__PURE__ */ React.createElement("button", { key: targetSg.id, className: "scene-order-btn scene-move-group-btn", title: `\u79FB\u5165\u300C${targetSg.name}\u300D`, onClick: () => moveSceneToGroup(g.key, targetSg.id) }, /* @__PURE__ */ React.createElement("svg", { width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("polyline", { points: "2,4 6,8 10,4" }), /* @__PURE__ */ React.createElement("line", { x1: "6", y1: "1", x2: "6", y2: "8" }), /* @__PURE__ */ React.createElement("line", { x1: "2", y1: "11", x2: "10", y2: "11" })))), /* @__PURE__ */ React.createElement("button", { className: "scene-order-btn", title: "\u7F6E\u9876", onClick: () => moveScene(g.key, "top", sgId) }, /* @__PURE__ */ React.createElement("svg", { width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("line", { x1: "2", y1: "1.5", x2: "10", y2: "1.5" }), /* @__PURE__ */ React.createElement("polyline", { points: "4,5 6,3 8,5" }), /* @__PURE__ */ React.createElement("line", { x1: "6", y1: "3", x2: "6", y2: "10.5" }))), /* @__PURE__ */ React.createElement("button", { className: "scene-order-btn", title: "\u4E0A\u79FB", onClick: () => moveScene(g.key, "up", sgId) }, /* @__PURE__ */ React.createElement("svg", { width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("polyline", { points: "3,7.5 6,4 9,7.5" }))), /* @__PURE__ */ React.createElement("button", { className: "scene-order-btn", title: "\u4E0B\u79FB", onClick: () => moveScene(g.key, "down", sgId) }, /* @__PURE__ */ React.createElement("svg", { width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("polyline", { points: "3,4.5 6,8 9,4.5" }))), sceneRowOrder && sceneRowOrder[g.key] && sceneRowOrder[g.key].length > 0 && /* @__PURE__ */ React.createElement(
          "button",
          {
            className: "scene-order-btn",
            title: "\u6062\u590D\u9ED8\u8BA4\u6392\u5E8F\uFF08\u6B21\u573A\u666F\u5B57\u5178\u5E8F \u2192 \u96C6/\u573A\uFF09",
            onClick: () => dispatch && dispatch({ type: "RESET_SCENE_ROW_ORDER", sceneKey: g.key })
          },
          "\u21BA"
        ), /* @__PURE__ */ React.createElement("button", { className: "scene-order-btn", title: "\u7F6E\u5E95", onClick: () => moveScene(g.key, "bot", sgId) }, /* @__PURE__ */ React.createElement("svg", { width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("line", { x1: "2", y1: "10.5", x2: "10", y2: "10.5" }), /* @__PURE__ */ React.createElement("polyline", { points: "4,7 6,9 8,7" }), /* @__PURE__ */ React.createElement("line", { x1: "6", y1: "9", x2: "6", y2: "1.5" })))))
      ), open && g.rows.map((r, rIdx) => {
        const isRowDragging = dragSceneRow && dragSceneRow.sceneKey === g.key && dragSceneRow.rowId === r.id;
        const isRowDropTarget = dragSceneRow && dragSceneRow.sceneKey === g.key && dragOverSceneRowId === r.id;
        const orderedIds = g.rows.map((x) => x.id);
        return /* @__PURE__ */ React.createElement(
          "tr",
          {
            key: r.id,
            "data-row-id": r.id,
            className: [
              r.discarded ? "discarded" : "",
              r.isVirtual ? "row-virtual" : "",
              isRowDragging ? "scene-dragging" : "",
              isRowDropTarget ? "scene-drop-target" : ""
            ].filter(Boolean).join(" "),
            onDragOver: (e) => onSceneRowDragOver(g.key, r.id, e),
            onDrop: (e) => onSceneRowDrop(g.key, r.id, orderedIds, e)
          },
          /* @__PURE__ */ React.createElement(
            "td",
            {
              className: "col-handle col-rownum sticky-left",
              style: { left: 0 },
              onMouseDown: (e) => selection && selection.onRowHandleMouseDown(r.id, e),
              onMouseEnter: () => selection && selection.onRowHandleEnter(r.id),
              title: "\u62D6\u52A8 \u22EE\u22EE \u8C03\u6574\u672C\u4E3B\u573A\u666F\u5185\u987A\u5E8F \xB7 \u70B9\u51FB\u9009\u6574\u884C\uFF08Shift = \u533A\u95F4\uFF0C\u2318 = \u52A0\u9009\uFF09"
            },
            /* @__PURE__ */ React.createElement(
              "span",
              {
                className: "row-drag-grip",
                draggable: true,
                onMouseDown: (e) => e.stopPropagation(),
                onDragStart: (e) => {
                  e.stopPropagation();
                  onSceneRowDragStart(g.key, r.id, e);
                },
                onDragEnd: onSceneRowDragEnd,
                style: { cursor: "grab", marginRight: 3, opacity: 0.55, userSelect: "none" },
                title: "\u62D6\u62FD\u8C03\u6574\u672C\u4E3B\u573A\u666F\u5185\u573A\u6B21\u987A\u5E8F"
              },
              "\u22EE\u22EE"
            ),
            /* @__PURE__ */ React.createElement("span", { className: "rownum" }, rIdx + 1)
          ),
          cols.map((col) => {
            const stickyIdx = stickyCols.indexOf(col.id);
            const isSticky = stickyIdx >= 0;
            const isLastSticky = isSticky && stickyIdx === stickyCols.length - 1;
            const left = isSticky ? stickyLeftOf[col.id] : null;
            if (col.id === "__locationStatus") {
              const scene = r.fields.scene || "";
              const subscene = r.fields.subscene || "";
              const location = (r.fields.location || "").trim();
              const lsKey = lsKeyFor(scene, subscene, location);
              const rawLsVal = locationStatus && locationStatus[lsKey] || "\u672A\u5B9A";
              const lsVal = rawLsVal === "\u4E0D\u9002\u7528" ? "\u65E0\u6548" : rawLsVal;
              const lsCls = LOCATION_STATUS_CLS[lsVal] || "ls-undecided";
              return /* @__PURE__ */ React.createElement("td", { key: "__locationStatus", className: "col-__locationStatus ls-cell", title: "\u70B9\u51FB\u5207\u6362\u573A\u5730\u72B6\u6001" }, /* @__PURE__ */ React.createElement("button", { className: `ls-badge ${lsCls}`, onClick: () => cycleLocationStatus(scene, subscene, location) }, lsVal));
            }
            return /* @__PURE__ */ React.createElement(
              DerivedCell,
              {
                key: col.id,
                col,
                row: r,
                roleAbbreviations,
                viewKey,
                viewStyles,
                selection,
                dispatch,
                isSticky,
                isLastSticky,
                stickyLeft: left,
                onContextFill
              }
            );
          })
        );
      }));
    };
    const sceneToSgId = /* @__PURE__ */ new Map();
    if (sceneGroups) {
      for (const sg of sceneGroups) {
        for (const s of sg.scenes || []) sceneToSgId.set(s, sg.id);
      }
    }
    const fallbackSgId = sceneGroups && sceneGroups.length > 0 ? sceneGroups[sceneGroups.length - 1].id : null;
    return /* @__PURE__ */ React.createElement(Fragment, null, (sceneGroups || []).map((sg) => {
      const sgGroups = groups.filter((g) => {
        const gid = g.superGroupId || sceneToSgId.get(g.key);
        if (gid) return gid === sg.id;
        return sg.id === fallbackSgId;
      });
      const sgRows = sgGroups.flatMap((g) => g.rows);
      const sgPages = pageDisp(sumPages(sgRows));
      const sStyle = superStyle(sg);
      const isOpen = superOpen(sg.id);
      const isDraggingSuper = dragSuperKey === sg.id;
      const isSuperTarget = dragSuperTarget === sg.id && dragSuperKey !== sg.id;
      const isSuperDropZone = dragKey && dragSuperOver === sg.id;
      return /* @__PURE__ */ React.createElement(Fragment, { key: sg.id }, /* @__PURE__ */ React.createElement(
        "tr",
        {
          className: [
            "banner-row banner-super",
            isDraggingSuper ? "scene-dragging" : "",
            isSuperTarget ? "super-group-drag-over" : ""
          ].filter(Boolean).join(" "),
          style: sStyle,
          draggable: true,
          onDragStart: (e) => onSuperDragStart(sg.id, e),
          onDragEnd,
          onDragOver: (e) => {
            e.preventDefault();
            if (dragSuperKey && dragSuperKey !== sg.id) setDragSuperTarget(sg.id);
            if (dragKey) setDragSuperOver(sg.id);
          },
          onDragLeave: () => {
            setDragSuperTarget(null);
            setDragSuperOver(null);
          },
          onDrop: (e) => {
            if (dragSuperKey) {
              onSuperDrop(sg.id, e);
              return;
            }
            if (dragKey) onDropOntoSuper(sg.id, e);
          }
        },
        /* @__PURE__ */ React.createElement("td", { colSpan: cols.length + 1, style: { cursor: "pointer" } }, /* @__PURE__ */ React.createElement("span", { className: "scene-order-btns always-visible", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("span", { className: "scene-order-btn drag-handle", title: "\u62D6\u62FD\u8C03\u6574\u5206\u7EC4\u987A\u5E8F", style: { cursor: "grab" } }, /* @__PURE__ */ React.createElement("svg", { width: "10", height: "14", viewBox: "0 0 10 14", fill: "currentColor" }, /* @__PURE__ */ React.createElement("circle", { cx: "3", cy: "2.5", r: "1.2" }), /* @__PURE__ */ React.createElement("circle", { cx: "7", cy: "2.5", r: "1.2" }), /* @__PURE__ */ React.createElement("circle", { cx: "3", cy: "7", r: "1.2" }), /* @__PURE__ */ React.createElement("circle", { cx: "7", cy: "7", r: "1.2" }), /* @__PURE__ */ React.createElement("circle", { cx: "3", cy: "11.5", r: "1.2" }), /* @__PURE__ */ React.createElement("circle", { cx: "7", cy: "11.5", r: "1.2" })))), /* @__PURE__ */ React.createElement("span", { className: `banner-toggle ${isOpen ? "" : "collapsed"}`, onClick: () => toggleSuper(sg.id) }, "\u25BC"), renamingId === sg.id ? /* @__PURE__ */ React.createElement(
          "input",
          {
            ref: renameInputRef,
            className: "super-group-rename-input",
            value: renameVal,
            onChange: (e) => setRenameVal(e.target.value),
            onKeyDown: (e) => {
              if (e.key === "Enter") commitRename();
              if (e.key === "Escape") setRenamingId(null);
            },
            onBlur: commitRename,
            onClick: (e) => e.stopPropagation(),
            maxLength: 20
          }
        ) : /* @__PURE__ */ React.createElement("span", { className: "banner-name", onClick: () => toggleSuper(sg.id), onDoubleClick: (e) => {
          e.stopPropagation();
          setRenamingId(sg.id);
          setRenameVal(sg.name);
        } }, sg.name), /* @__PURE__ */ React.createElement("span", { className: "banner-stats", onClick: () => toggleSuper(sg.id) }, sgGroups.length, " \u4E2A\u573A\u666F \xB7 ", sgRows.length, " \u573A / ", sgPages, " \u9875"), /* @__PURE__ */ React.createElement(
          "button",
          {
            className: "super-color-btn",
            title: "\u66F4\u6362\u989C\u8272",
            onClick: (e) => {
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              setColorPop({ sgId: sg.id, x: r.left, y: r.bottom + 4 });
            }
          },
          /* @__PURE__ */ React.createElement("svg", { width: "10", height: "10", viewBox: "0 0 10 10", fill: "currentColor" }, /* @__PURE__ */ React.createElement("circle", { cx: "5", cy: "5", r: "4" }))
        ), sceneGroups.length > 1 && /* @__PURE__ */ React.createElement(
          "button",
          {
            className: "super-group-delete-btn",
            title: sg.scenes.length > 0 ? `\u5220\u9664\u5206\u7EC4\uFF08${sg.scenes.length} \u4E2A\u573A\u666F\u5C06\u79FB\u5165\u7B2C\u4E00\u4E2A\u5206\u7EC4\uFF09` : "\u5220\u9664\u7A7A\u5206\u7EC4",
            onClick: (e) => {
              e.stopPropagation();
              deleteGroup(sg.id);
            }
          },
          "\xD7"
        ))
      ), isOpen && sgGroups.map((g) => renderSceneGroup(g, sStyle, sg.id)), isOpen && isSuperDropZone && sgGroups.length === 0 && /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", { colSpan: cols.length + 1, style: { height: 32, background: "var(--accent-bg)", borderBottom: "2px dashed var(--accent)", textAlign: "center", fontSize: 11, color: "var(--accent)" } }, "\u62D6\u5230\u6B64\u5904\u52A0\u5165\u5206\u7EC4")));
    }), addingGroup && /* @__PURE__ */ React.createElement("tr", { className: "banner-row banner-super", style: superStyle({ id: "__new__", color: newGroupColor }) }, /* @__PURE__ */ React.createElement("td", { colSpan: cols.length + 1 }, /* @__PURE__ */ React.createElement(
      "input",
      {
        ref: addInputRef,
        className: "super-group-rename-input",
        placeholder: "\u5206\u7EC4\u540D\u79F0",
        value: newGroupName,
        onChange: (e) => setNewGroupName(e.target.value),
        onKeyDown: (e) => {
          if (e.key === "Enter") commitAddGroup();
          if (e.key === "Escape") setAddingGroup(false);
        },
        maxLength: 20
      }
    ), /* @__PURE__ */ React.createElement("span", { style: { marginLeft: 8, display: "inline-flex", gap: 4, verticalAlign: "middle" } }, COLOR_PRESETS.map((p) => /* @__PURE__ */ React.createElement(
      "span",
      {
        key: p.id,
        style: { width: 16, height: 16, borderRadius: 3, background: p.bg, border: `2px solid ${newGroupColor === p.id ? p.fg : p.border}`, cursor: "pointer", display: "inline-block" },
        title: p.id,
        onMouseDown: (e) => {
          e.preventDefault();
          setNewGroupColor(p.id);
        }
      }
    ))), /* @__PURE__ */ React.createElement("button", { className: "scene-group-add-btn confirm", style: { marginLeft: 10 }, onClick: commitAddGroup }, "\u786E\u8BA4"), /* @__PURE__ */ React.createElement("button", { className: "scene-group-add-btn cancel", style: { marginLeft: 4 }, onClick: () => setAddingGroup(false) }, "\u53D6\u6D88"))), colorPop && ReactDOM.createPortal(
      /* @__PURE__ */ React.createElement("div", { ref: colorPopRef, className: "super-color-pop", style: { left: colorPop.x, top: colorPop.y }, onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "super-color-pop-title" }, "\u9009\u62E9\u5206\u7EC4\u989C\u8272"), /* @__PURE__ */ React.createElement("div", { className: "super-color-swatches" }, COLOR_PRESETS.map((p) => {
        const curColorId = superColors[colorPop.sgId] || sceneGroups && sceneGroups.find((g) => g.id === colorPop.sgId)?.color || "green";
        return /* @__PURE__ */ React.createElement(
          "div",
          {
            key: p.id,
            className: `super-color-swatch${curColorId === p.id ? " active" : ""}`,
            style: { background: p.bg, borderColor: curColorId === p.id ? p.fg : "transparent", outline: `2px solid ${p.border}` },
            title: p.id,
            onMouseDown: (e) => {
              e.preventDefault();
              setColor(colorPop.sgId, p.id);
            }
          }
        );
      }))),
      document.body
    ));
  })() : groups.map((g) => {
    const open = isExpanded(g.key);
    const pageStr = pageDisp(sumPages(g.rows));
    const bannerCls = [
      "banner-row",
      g.isOS ? "banner-os" : "",
      g.isDiscarded ? "banner-discarded" : ""
    ].filter(Boolean).join(" ");
    return /* @__PURE__ */ React.createElement(Fragment, { key: g.key }, /* @__PURE__ */ React.createElement("tr", { className: bannerCls }, /* @__PURE__ */ React.createElement("td", { colSpan: cols.length + 1, style: { cursor: "pointer" }, title: open ? "\u70B9\u51FB\u6298\u53E0" : "\u70B9\u51FB\u5C55\u5F00" }, /* @__PURE__ */ React.createElement("span", { className: `banner-toggle ${open ? "" : "collapsed"}`, onClick: () => toggle(g.key) }, "\u25BC"), /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("span", { className: "banner-name", onClick: () => toggle(g.key) }, g.key), /* @__PURE__ */ React.createElement("span", { className: "banner-stats", onClick: () => toggle(g.key) }, g.rows.length, "\u573A / ", pageStr, "\u9875", " \xB7 ", "\u573A\u6B21\u6BD4\u91CD ", (g.rows.length / g.totalScenes * 100).toFixed(1), "%", " \xB7 ", "\u9875\u6570\u6BD4\u91CD ", (sumPages(g.rows) / g.totalPages * 100).toFixed(1), "%")))), open && g.rows.map((r, rIdx) => /* @__PURE__ */ React.createElement("tr", { key: r.id, "data-row-id": r.id, className: [r.discarded ? "discarded" : "", r.isVirtual ? "row-virtual" : ""].filter(Boolean).join(" ") }, /* @__PURE__ */ React.createElement(
      "td",
      {
        className: "col-handle col-rownum sticky-left",
        style: { left: 0 },
        onMouseDown: (e) => selection && selection.onRowHandleMouseDown(r.id, e),
        onMouseEnter: () => selection && selection.onRowHandleEnter(r.id),
        title: "\u70B9\u51FB\u9009\u6574\u884C / \u62D6\u52A8\u591A\u884C\uFF08Shift = \u533A\u95F4\uFF0C\u2318 = \u52A0\u9009\uFF09"
      },
      /* @__PURE__ */ React.createElement("span", { className: "rownum" }, rIdx + 1)
    ), cols.map((col) => {
      const stickyIdx = stickyCols.indexOf(col.id);
      const isSticky = stickyIdx >= 0;
      const isLastSticky = isSticky && stickyIdx === stickyCols.length - 1;
      const left = isSticky ? stickyLeftOf[col.id] : null;
      return /* @__PURE__ */ React.createElement(
        DerivedCell,
        {
          key: col.id,
          col,
          row: r,
          roleAbbreviations,
          viewKey,
          viewStyles,
          selection,
          dispatch,
          isSticky,
          isLastSticky,
          stickyLeft: left,
          onContextFill
        }
      );
    }))));
  })))));
}
function DerivedCell({ col, row, roleAbbreviations, viewKey, viewStyles, selection, dispatch, extraClass = "", isSticky = false, isLastSticky = false, stickyLeft = null, statusForRow = null, onContextFill = null, hideStatusSuffix = false }) {
  const value = row.fields[col.id];
  const isSel = selection ? selection.isSelected(row.id, col.id) : false;
  const bucket = viewStyles && viewStyles[viewKey] || null;
  const cellStyle = bucket && bucket[row.id] && bucket[row.id][col.id] || null;
  const suffix = !hideStatusSuffix && col.id === "chang" && statusForRow && STATUS_LABEL_SUFFIX[statusForRow] ? STATUS_LABEL_SUFFIX[statusForRow] : "";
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
    extraClass
  ].filter(Boolean).join(" ");
  const style = {};
  if (isSticky && stickyLeft != null) style.left = stickyLeft;
  if (cellStyle) {
    if (cellStyle.bg) style.background = cellStyle.bg;
    if (cellStyle.fg) style.color = cellStyle.fg;
  }
  const [ctxMenu, setCtxMenu] = useState(null);
  const handleMouseDown = (e) => {
    if (!selection) return;
    selection.onCellMouseDown(row.id, col.id, e);
  };
  const handleMouseEnter = () => {
    if (selection) selection.onCellMouseEnter(row.id, col.id);
  };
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
    return /* @__PURE__ */ React.createElement(
      "td",
      {
        className: cls,
        style,
        onMouseDown: handleMouseDown,
        onMouseEnter: handleMouseEnter,
        onContextMenu: handleContextMenu,
        onDoubleClick: (e) => {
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
              if (ev.key === "Enter") {
                ev.preventDefault();
                commit();
              }
              if (ev.key === "Escape") {
                input.remove();
                td.style.position = "";
              }
            });
          } else {
            onToggleRole();
          }
        },
        title: `${col.label}\uFF1A${value ? "\u51FA\u573A\uFF08\u53CC\u51FB\u7F16\u8F91\u5185\u5BB9\uFF09" : "\u672A\u51FA\u573A\uFF08\u53CC\u51FB\u6807\u8BB0\u51FA\u573A\uFF09"}`
      },
      value || ""
    );
  }
  if (col.type === "page") {
    return /* @__PURE__ */ React.createElement("td", { className: cls, style, onMouseDown: handleMouseDown, onMouseEnter: handleMouseEnter, onContextMenu: handleContextMenu }, /* @__PURE__ */ React.createElement(
      CellInput,
      {
        value: pageDisp(value),
        onCommit: (v) => {
          const num = parseFloat(v);
          const intH = isNaN(num) ? 0 : Math.round(num * 100);
          onSetField(col.id, intH);
        },
        className: "col-page"
      }
    ));
  }
  if (col.id === "location") {
    return /* @__PURE__ */ React.createElement("td", { className: cls, style, onMouseDown: handleMouseDown, onMouseEnter: handleMouseEnter, onContextMenu: handleContextMenu }, /* @__PURE__ */ React.createElement(
      LocationCell,
      {
        value,
        scene: row.fields.scene,
        onCommit: (v) => onSetField(col.id, v)
      }
    ));
  }
  if (col.id === "chang" && suffix) {
    return /* @__PURE__ */ React.createElement("td", { className: cls, style, onMouseDown: handleMouseDown, onMouseEnter: handleMouseEnter, onContextMenu: handleContextMenu }, /* @__PURE__ */ React.createElement("span", { className: "col-chang-display" }, /* @__PURE__ */ React.createElement(
      CellInput,
      {
        value: value == null ? "" : String(value),
        onCommit: (v) => onSetField(col.id, v)
      }
    ), /* @__PURE__ */ React.createElement("span", { className: `chang-suffix chang-suffix-${statusClass(statusForRow)}` }, suffix)));
  }
  const isLongText = col.group === "extras" || ["summary", "shoot_notes", "props_notes", "special_dept", "os_notes", "background", "extra_cast"].includes(col.id);
  return /* @__PURE__ */ React.createElement("td", { className: `${cls}${isLongText ? " wrap-col" : ""}`, style, onMouseDown: handleMouseDown, onMouseEnter: handleMouseEnter, onContextMenu: handleContextMenu }, /* @__PURE__ */ React.createElement(
    CellInput,
    {
      value: value == null ? "" : String(value),
      onCommit: (v) => onSetField(col.id, v),
      multiline: isLongText
    }
  ));
}
function ReadOnlyCell({ col, row }) {
  const v = row.fields[col.id];
  const cls = [
    col.type === "role" ? "role-cell" : "",
    col.type === "role" && v ? "has-value" : "",
    col.type === "page" ? "col-page" : "",
    col.id === "tod" ? "col-tod" : "",
    col.id === "io" ? "col-io" : "",
    `col-${col.id}`
  ].filter(Boolean).join(" ");
  let display = v == null ? "" : String(v);
  if (col.type === "page") display = pageDisp(v);
  return /* @__PURE__ */ React.createElement("td", { className: cls }, display);
}
