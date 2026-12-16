function BigPlanView({ master, schedule, roleSchedule, profile, dispatch, onShowConfirm, viewStyles, bpSelection, onToast, bpCollapseSignal: bpCollapseSignalProp, showExportModal: showExportModalProp, onCloseExportModal, readOnly }) {
  const [selected, setSelected] = useState(() => /* @__PURE__ */ new Set());
  const [draggingType, setDraggingType] = useState(null);
  const [dragGroupId, setDragGroupId] = useState(null);
  const [dragOverGroup, setDragOverGroup] = useState(null);
  const [dragOverInsertIdx, setDragOverInsertIdx] = useState(null);
  const showExportModal = showExportModalProp || false;
  const setShowExportModal = onCloseExportModal ? (v) => {
    if (!v) onCloseExportModal();
  } : () => {
  };
  const hideStatusSuffix = !!(viewStyles && viewStyles.hideStatusSuffix);
  const roleAbbreviations = useMemo(
    () => buildRoleAbbreviations(profile, master.rows),
    [profile, master.rows]
  );
  const cols = useMemo(() => {
    const base = profile.columns.filter((c) => c.id !== "shoot_notes" && !c.hidden);
    return base;
  }, [profile.columns]);
  const rowsById = useMemo(() => {
    const m = /* @__PURE__ */ new Map();
    for (const r of master.rows) {
      if (!r.discarded) m.set(r.id, r);
    }
    return m;
  }, [master.rows]);
  const tagsById = useMemo(
    () => new Map((schedule.tags || []).map((t) => [t.id, t])),
    [schedule.tags]
  );
  const scheduledIds = useMemo(() => {
    const s = /* @__PURE__ */ new Set();
    for (const g of schedule.groups) {
      for (const sid of g.sceneIds) s.add(sid);
    }
    return s;
  }, [schedule.groups]);
  const unscheduledRows = useMemo(() => {
    const plain = [];
    const dead = [];
    for (const r of master.rows) {
      if (scheduledIds.has(r.id)) continue;
      if (r.discarded) {
        dead.push(r);
        continue;
      }
      plain.push(r);
    }
    const flatOrder = master.sceneGroups ? flattenSceneOrder(master.sceneGroups) : master.sceneOrder || [];
    const sceneRowOrder = master.sceneRowOrder || {};
    const sortPlain = (rows) => {
      const orderMap = new Map(flatOrder.map((k, i) => [k, i]));
      const rowOrderMaps = /* @__PURE__ */ new Map();
      for (const [k, ids] of Object.entries(sceneRowOrder)) {
        if (Array.isArray(ids) && ids.length) rowOrderMaps.set(k, new Map(ids.map((id, i) => [id, i])));
      }
      const base = sortBySubsceneThenJiChang(rows);
      const baseIdx = new Map(base.map((r, i) => [r.id, i]));
      return [...rows].sort((a, b) => {
        const sa = a.fields.scene || "";
        const sb = b.fields.scene || "";
        if (flatOrder.length) {
          const ia = orderMap.has(sa) ? orderMap.get(sa) : Infinity;
          const ib = orderMap.has(sb) ? orderMap.get(sb) : Infinity;
          if (ia !== ib) return ia - ib;
        }
        if (sa === sb) {
          const rm = rowOrderMaps.get(sa);
          if (rm) {
            const ra = rm.has(a.id) ? rm.get(a.id) : Infinity;
            const rb = rm.has(b.id) ? rm.get(b.id) : Infinity;
            if (ra !== rb) return ra - rb;
          }
        }
        return (baseIdx.get(a.id) ?? 0) - (baseIdx.get(b.id) ?? 0);
      });
    };
    const sorted = sortPlain(plain);
    return {
      retake: [],
      reshoot: [],
      shuai: [],
      plain: sorted,
      dead: sortByJiChang(dead),
      all: [...sorted, ...sortByJiChang(dead)]
    };
  }, [master.rows, master.sceneGroups, master.sceneOrder, master.sceneRowOrder, scheduledIds, schedule.sceneState]);
  const [lastSelectId, setLastSelectId] = useState(null);
  const lastSelectScopeRef = useRef(null);
  const rowDragRef = useRef(null);
  const bpCollapseSignal = bpCollapseSignalProp || { value: null, n: 0 };
  const setSelectionRangeInScope = useCallback((scopeId, orderedIds, anchorId, targetId) => {
    const a = orderedIds.indexOf(anchorId);
    const b = orderedIds.indexOf(targetId);
    if (a < 0 || b < 0) return false;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    setSelected(new Set(orderedIds.slice(lo, hi + 1)));
    lastSelectScopeRef.current = scopeId;
    return true;
  }, []);
  const toggleSelect = (id, shiftRange = false) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (shiftRange && lastSelectId && lastSelectId !== id) {
        const allIds = [];
        for (const g of schedule.groups) for (const sid of g.sceneIds) allIds.push(sid);
        for (const r of unscheduledRows.all) allIds.push(r.id);
        const a = allIds.indexOf(lastSelectId);
        const b = allIds.indexOf(id);
        if (a >= 0 && b >= 0) {
          const lo = Math.min(a, b), hi = Math.max(a, b);
          for (let i = lo; i <= hi; i++) next.add(allIds[i]);
          return next;
        }
      }
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setLastSelectId(id);
  };
  const clearSelection = () => setSelected(/* @__PURE__ */ new Set());
  const [rowDragAnchor, setRowDragAnchor] = useState(null);
  const onRowDragStart = useCallback((id, scopeId = "_all_", orderedIds = []) => {
    const ids = orderedIds.length ? orderedIds : [id];
    rowDragRef.current = { anchorId: id, scopeId, orderedIds: ids };
    setRowDragAnchor(id);
    setSelected(/* @__PURE__ */ new Set([id]));
    setLastSelectId(id);
    lastSelectScopeRef.current = scopeId;
  }, []);
  const onRowDragEnter = useCallback((id, scopeId = "_all_") => {
    const drag = rowDragRef.current;
    if (!drag || drag.scopeId !== scopeId) return;
    setSelectionRangeInScope(drag.scopeId, drag.orderedIds, drag.anchorId, id);
  }, [setSelectionRangeInScope]);
  const onRowDragEnd = useCallback(() => {
    rowDragRef.current = null;
    setRowDragAnchor(null);
  }, []);
  const onRowShiftSelect = useCallback((id, scopeId = "_all_", orderedIds = []) => {
    if (!lastSelectId || lastSelectId === id || lastSelectScopeRef.current !== scopeId) {
      setSelected(/* @__PURE__ */ new Set([id]));
      setLastSelectId(id);
      lastSelectScopeRef.current = scopeId;
      return;
    }
    if (!setSelectionRangeInScope(scopeId, orderedIds, lastSelectId, id)) {
      setSelected(/* @__PURE__ */ new Set([id]));
      lastSelectScopeRef.current = scopeId;
    }
    setLastSelectId(id);
  }, [lastSelectId, setSelectionRangeInScope]);
  const onRowToggleSelect = useCallback((id, scopeId = "_all_") => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setLastSelectId(id);
    lastSelectScopeRef.current = scopeId;
  }, []);
  useEffect(() => {
    if (!rowDragAnchor) return;
    const onUp = () => {
      rowDragRef.current = null;
      setRowDragAnchor(null);
    };
    window.addEventListener("mouseup", onUp);
    return () => window.removeEventListener("mouseup", onUp);
  }, [rowDragAnchor]);
  const onSceneDragStart = (e, sceneId) => {
    let dragSet = selected;
    if (!selected.has(sceneId)) {
      dragSet = /* @__PURE__ */ new Set([sceneId]);
      setSelected(dragSet);
    }
    setDraggingType("scenes");
    e.dataTransfer.setData("application/x-scenes", JSON.stringify([...dragSet]));
    e.dataTransfer.effectAllowed = "move";
  };
  const onGroupDragStart = (e, groupId) => {
    setDraggingType("group");
    setDragGroupId(groupId);
    e.dataTransfer.setData("application/x-group", groupId);
    e.dataTransfer.effectAllowed = "move";
  };
  const onDragEnd = () => {
    setDraggingType(null);
    setDragGroupId(null);
    setDragOverGroup(null);
    setDragOverInsertIdx(null);
  };
  const isSameDateAndTag = (a, b) => {
    if (!a || !b || !a.date || a.date !== b.date) return false;
    const keyOf = (g) => {
      if (g.tagId) {
        const t = tagsById.get(g.tagId);
        return t ? `id:${g.tagId}|name:${t.name}` : `id:${g.tagId}`;
      }
      return g.subGroup ? `name:${g.subGroup}` : "";
    };
    const ka = keyOf(a);
    const kb = keyOf(b);
    if (ka === kb) return true;
    const na = a.tagId && tagsById.get(a.tagId)?.name || a.subGroup || "";
    const nb = b.tagId && tagsById.get(b.tagId)?.name || b.subGroup || "";
    return na === nb;
  };
  const onGroupDrop = (e, targetGroupId) => {
    e.preventDefault();
    const data = e.dataTransfer.getData("application/x-scenes");
    if (data) {
      const ids = JSON.parse(data);
      dispatch({ type: "MOVE_SCENES_TO_GROUP", sceneIds: ids, targetGroupId });
      setSelected(/* @__PURE__ */ new Set());
      onDragEnd();
    }
    const groupData = e.dataTransfer.getData("application/x-group");
    if (groupData && groupData !== targetGroupId) {
      const fromGroup = schedule.groups.find((g) => g.id === groupData);
      const targetGroup = schedule.groups.find((g) => g.id === targetGroupId);
      if (isSameDateAndTag(fromGroup, targetGroup)) {
        dispatch({ type: "GROUP_MERGE_INTO", fromId: groupData, targetId: targetGroupId });
        const tagLabel = targetGroup.tagId && tagsById.get(targetGroup.tagId)?.name || targetGroup.subGroup || "";
        if (onToast) onToast(`\u5DF2\u81EA\u52A8\u5408\u5E76\u540C\u65E5\u540C\u7EC4\uFF08${targetGroup.date}${tagLabel ? " \xB7 " + tagLabel : ""}\uFF09`);
      } else {
        const idx = schedule.groups.findIndex((g) => g.id === targetGroupId);
        if (idx >= 0) {
          dispatch({ type: "GROUP_REORDER", fromId: groupData, toIndex: idx });
        }
      }
      onDragEnd();
    }
  };
  const onInsertZoneDrop = (e, insertIdx) => {
    e.preventDefault();
    const data = e.dataTransfer.getData("application/x-scenes");
    if (data) {
      const ids = JSON.parse(data);
      dispatch({ type: "GROUP_INSERT_WITH_SCENES", insertIdx, sceneIds: ids });
      setSelected(/* @__PURE__ */ new Set());
    } else {
      const groupData = e.dataTransfer.getData("application/x-group");
      if (groupData) {
        const fromGroup = schedule.groups.find((g) => g.id === groupData);
        const prevGroup = insertIdx > 0 ? schedule.groups[insertIdx - 1] : null;
        const nextGroup = insertIdx < schedule.groups.length ? schedule.groups[insertIdx] : null;
        const mergeTarget = [nextGroup, prevGroup].find(
          (cand) => cand && cand.id !== groupData && !cand.archived && !cand.completed && isSameDateAndTag(fromGroup, cand)
        );
        if (mergeTarget) {
          dispatch({ type: "GROUP_MERGE_INTO", fromId: groupData, targetId: mergeTarget.id });
          const tagLabel = mergeTarget.tagId && tagsById.get(mergeTarget.tagId)?.name || mergeTarget.subGroup || "";
          if (onToast) onToast(`\u5DF2\u81EA\u52A8\u5408\u5E76\u540C\u65E5\u540C\u7EC4\uFF08${mergeTarget.date}${tagLabel ? " \xB7 " + tagLabel : ""}\uFF09`);
        } else {
          dispatch({ type: "GROUP_REORDER", fromId: groupData, toIndex: insertIdx });
        }
      }
    }
    onDragEnd();
  };
  const handleInsertWithScenes = (insertIdx, ids) => {
    dispatch({ type: "GROUP_INSERT_WITH_SCENES", insertIdx, sceneIds: ids });
  };
  const onClearSelection = () => setSelected(/* @__PURE__ */ new Set());
  const onMoveSelectedToUnscheduled = () => {
    dispatch({ type: "MOVE_SCENES_TO_GROUP", sceneIds: [...selected], targetGroupId: null });
    setSelected(/* @__PURE__ */ new Set());
  };
  const onMoveSelectedToGroup = (targetGroupId) => {
    if (selected.size === 0) return;
    dispatch({ type: "MOVE_SCENES_TO_GROUP", sceneIds: [...selected], targetGroupId });
    setSelected(/* @__PURE__ */ new Set());
    setClipboard(null);
  };
  const [clipboard, setClipboard] = useState(null);
  const cutSet = useMemo(
    () => new Set(clipboard?.sceneIds || []),
    [clipboard]
  );
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      const tag = t && t.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || t && t.isContentEditable) return;
      const cmd = e.metaKey || e.ctrlKey;
      if (cmd && (e.key === "x" || e.key === "X") && selected.size > 0) {
        e.preventDefault();
        setClipboard({ sceneIds: [...selected] });
        return;
      }
      if (cmd && (e.key === "v" || e.key === "V") && clipboard && clipboard.sceneIds.length > 0) {
        const hoverGroupId = window.__fpwHoverGroupId;
        const hoverRowId = window.__fpwHoverRowId;
        if (hoverGroupId !== void 0) {
          e.preventDefault();
          dispatch({
            type: "MOVE_SCENES_TO_GROUP",
            sceneIds: clipboard.sceneIds,
            targetGroupId: hoverGroupId,
            beforeSceneId: hoverRowId || null
          });
          setClipboard(null);
          setSelected(/* @__PURE__ */ new Set());
        }
        return;
      }
      if (e.key === "Escape" && clipboard) {
        e.preventDefault();
        setClipboard(null);
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, clipboard, dispatch]);
  const dateDayMap = useMemo(() => {
    const dates = [...new Set(schedule.groups.map((g) => g.date).filter(Boolean))].sort();
    const m = {};
    dates.forEach((d, i) => {
      m[d] = i + 1;
    });
    return m;
  }, [schedule.groups]);
  const groupOptions = useMemo(() => {
    const opts = [];
    schedule.groups.filter((g) => !g.archived).forEach((g) => {
      const dn = g.date ? dateDayMap[g.date] : null;
      const dayScenes = [...new Set(
        g.sceneIds.map((sid) => master.rows.find((r) => r.id === sid)).filter((r) => r && !r.discarded && !isDiscardSceneKey(r.fields?.scene) && r.fields?.scene !== "OS").map((r) => r.fields.scene).filter(Boolean)
      )];
      const pages = g.sceneIds.reduce((sum, sid) => {
        const r = master.rows.find((row) => row.id === sid);
        if (!r || r.discarded || isDiscardSceneKey(r.fields?.scene)) return sum;
        return sum + (r.fields?.pages || 0);
      }, 0);
      const count = g.sceneIds.filter((sid) => {
        const r = master.rows.find((row) => row.id === sid);
        return r && !r.discarded && !isDiscardSceneKey(r.fields?.scene);
      }).length;
      opts.push({
        id: g.id,
        label: dn ? `\u7B2C ${dn} \u5929` : "(\u65E0\u65E5\u671F)",
        sub: g.date ? formatDateCN(g.date) : "",
        count,
        pages,
        scenes: dayScenes,
        date: g.date || null
      });
    });
    const unscheduledActive = unscheduledRows.all.filter((r) => !r.discarded && !isDiscardSceneKey(r.fields?.scene));
    opts.push({ id: null, label: "\u672A\u6392\u671F", sub: "", count: unscheduledActive.length, pages: unscheduledActive.reduce((s, r) => s + (r.fields?.pages || 0), 0), scenes: [], date: null });
    return opts;
  }, [schedule.groups, unscheduledRows.length, dateDayMap, master.rows]);
  const findGroupRowsForBigPlan = useCallback((srcRowId) => {
    let dayRows = null;
    for (const g of schedule.groups) {
      if (g.sceneIds.includes(srcRowId)) {
        dayRows = g.sceneIds.map((sid) => master.rows.find((r) => r.id === sid)).filter(Boolean);
        break;
      }
    }
    if (!dayRows) dayRows = unscheduledRows;
    const srcRow = dayRows.find((r) => r.id === srcRowId);
    if (!srcRow) return [];
    const srcScene = srcRow.fields?.scene || "";
    return dayRows.filter((r) => (r.fields?.scene || "") === srcScene);
  }, [schedule.groups, master.rows, unscheduledRows]);
  const fillFromCell = useCallback((srcRowId, fieldId) => {
    const groupRows = findGroupRowsForBigPlan(srcRowId);
    const src = groupRows.find((r) => r.id === srcRowId);
    if (!src) return;
    const srcVal = src.fields[fieldId];
    const patches = /* @__PURE__ */ new Map();
    for (const r of groupRows) {
      if (r.id === srcRowId) continue;
      patches.set(r.id, { [fieldId]: srcVal });
    }
    if (patches.size > 0) dispatch({ type: "FILL_CELLS", patches });
  }, [findGroupRowsForBigPlan, dispatch]);
  const cellMenu = useCellMenu((rowId, fieldId, close) => {
    const groupRows = findGroupRowsForBigPlan(rowId);
    const groupSize = groupRows.length;
    let owningGroupId = null;
    for (const g of schedule.groups) {
      if (g.sceneIds.includes(rowId)) {
        owningGroupId = g.id;
        break;
      }
    }
    const srcRow = master.rows.find((r) => r.id === rowId);
    const inherit = srcRow ? {
      scene: srcRow.fields?.scene || "",
      ji: srcRow.fields?.ji || ""
    } : {};
    const row = master.rows.find((r) => r.id === rowId);
    const isVirtual = !!(row && row.isVirtual);
    return [
      {
        label: `\u628A\u6B64\u683C\u7684\u503C\u586B\u6EE1\u672C\u7EC4 (${groupSize > 0 ? groupSize - 1 : 0} \u884C)`,
        onClick: () => fillFromCell(rowId, fieldId)
      },
      { separator: true },
      {
        label: "\u5728\u672C\u884C\u4E0A\u65B9\u52A0\u573A",
        onClick: () => {
          if (owningGroupId) {
            dispatch({ type: "INSERT_ROW", afterId: rowId, where: "above", inherit });
          } else {
            dispatch({ type: "INSERT_ROW", afterId: rowId, where: "above", inherit });
          }
        }
      },
      {
        label: "\u5728\u672C\u884C\u4E0B\u65B9\u52A0\u573A",
        onClick: () => {
          if (owningGroupId) {
            dispatch({ type: "INSERT_SCENE_INTO_GROUP", groupId: owningGroupId, beforeSceneId: rowId, inherit });
          } else {
            dispatch({ type: "INSERT_ROW", afterId: rowId, where: "below", inherit });
          }
        }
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
  });
  const onContextFill = cellMenu.onContextFill;
  return /* @__PURE__ */ React.createElement("div", { className: "view-root" }, cellMenu.node, showExportModal && /* @__PURE__ */ React.createElement(
    BigPlanExportModal,
    {
      schedule,
      onClose: () => setShowExportModal(false),
      onExport: async ({ mode, startDate, days }) => {
        await apiPost("/api/master", master);
        await apiPost("/api/schedule", schedule);
        const result = await apiPost("/api/export_bigplan", { mode, startDate, days });
        apiPost("/api/open-folder", { path: result.path }).catch(() => {
        });
        if (result.filename) await triggerDownload(result.filename);
        if (onToast) onToast({
          message: `\u5DF2\u5BFC\u51FA \u2192 ${result.filename || result.path}`,
          action: { label: "\u6253\u5F00\u6240\u5728\u6587\u4EF6\u5939", onClick: () => apiPost("/api/open-folder", { path: result.path }).catch(() => {
          }) }
        });
        return result;
      }
    }
  ), schedule.groups.map((g, origIdx) => ({ g, origIdx })).filter(({ g }) => !g.archived && !g.completed).map(({ g, origIdx }) => /* @__PURE__ */ React.createElement(Fragment, { key: g.id }, /* @__PURE__ */ React.createElement(
    InsertZone,
    {
      idx: origIdx,
      onDrop: (e) => onInsertZoneDrop(e, origIdx),
      isDragging: !!draggingType,
      isOver: dragOverInsertIdx === origIdx,
      onDragOver: (e) => {
        if (!draggingType) return;
        e.preventDefault();
        setDragOverInsertIdx(origIdx);
      },
      onDragLeave: () => setDragOverInsertIdx(null),
      onInsertDays: (n) => dispatch({ type: "GROUP_INSERT_BATCH_AT", insertIdx: origIdx, count: n })
    }
  ), /* @__PURE__ */ React.createElement(
    DayGroup,
    {
      group: g,
      dayNumber: g.date ? dateDayMap[g.date] : null,
      rowsById,
      cols,
      sceneState: schedule.sceneState,
      selected,
      toggleSelect,
      onSceneDragStart,
      onGroupDragStart: (e) => onGroupDragStart(e, g.id),
      onDragEnd,
      onGroupDrop: (e) => onGroupDrop(e, g.id),
      onSetNote: (sceneId, note) => dispatch({
        type: "SET_SCENE_NOTE",
        sceneId,
        note
      }),
      onUpdateGroup: (patch) => dispatch({ type: "GROUP_UPDATE", groupId: g.id, patch }),
      onCascadeDates: () => dispatch({ type: "GROUP_CASCADE_FROM", groupId: g.id }),
      onDeleteGroup: () => {
        if (g.sceneIds.length === 0) {
          dispatch({ type: "GROUP_DELETE_UNSCHEDULE", groupId: g.id });
          return;
        }
        onShowConfirm({
          title: `\u5220\u9664\u300C${formatDateCN(g.date) || "\u8349\u7A3F\u5929"}\u300D\uFF1F`,
          message: `\u8FD9\u4E00\u5929\u4E0B\u6709 ${g.sceneIds.length} \u573A\u620F\u3002\u5220\u9664\u540E\u8FD9\u4E9B\u573A\u8981\u53BB\u54EA\u91CC\uFF1F`,
          options: [
            { label: "\u53D6\u6D88" },
            { label: "\u5E76\u5230\u4E0A\u4E00\u5929", onSelect: () => dispatch({ type: "GROUP_DELETE_MERGE_UP", groupId: g.id }) },
            { label: "\u9000\u56DE\u672A\u6392\u671F", onSelect: () => dispatch({ type: "GROUP_DELETE_UNSCHEDULE", groupId: g.id }), primary: true }
          ]
        });
      },
      onReorderInGroup: (fromSceneIds, beforeSceneId) => {
        dispatch({ type: "REORDER_SCENES_IN_GROUP", groupId: g.id, fromSceneIds, beforeSceneId });
      },
      onMoveScenesIntoGroup: (sceneIds, beforeSceneId) => {
        dispatch({ type: "MOVE_SCENES_TO_GROUP", sceneIds, targetGroupId: g.id, beforeSceneId });
        setSelected(/* @__PURE__ */ new Set());
      },
      isOver: dragOverGroup === g.id,
      setIsOver: (v) => setDragOverGroup(v ? g.id : null),
      draggingType,
      isBeingDragged: dragGroupId === g.id,
      schedule,
      roleSchedule,
      bpSelection,
      viewStyles,
      cutSet,
      dispatch,
      roleAbbreviations,
      onContextFill,
      onRowDragStart,
      onRowDragEnter,
      onRowDragEnd,
      onRowShiftSelect,
      onRowToggleSelect,
      collapseSignal: bpCollapseSignal,
      clearSelection,
      tagColor: g.tagId ? (tagsById.get(g.tagId) || {}).color : null,
      hideStatusSuffix,
      sceneOrder: master.sceneGroups ? flattenSceneOrder(master.sceneGroups) : master.sceneOrder || [],
      readOnly
    }
  ))), /* @__PURE__ */ React.createElement(
    InsertZone,
    {
      idx: schedule.groups.length,
      onDrop: (e) => onInsertZoneDrop(e, schedule.groups.length),
      isDragging: !!draggingType,
      isOver: dragOverInsertIdx === schedule.groups.length,
      onDragOver: (e) => {
        if (!draggingType) return;
        e.preventDefault();
        setDragOverInsertIdx(schedule.groups.length);
      },
      onDragLeave: () => setDragOverInsertIdx(null),
      onInsertDays: (n) => dispatch({ type: "GROUP_INSERT_BATCH_AT", insertIdx: schedule.groups.length, count: n }),
      trailing: true
    }
  ), /* @__PURE__ */ React.createElement(
    UnscheduledSections,
    {
      unscheduledRows,
      cols,
      selected,
      toggleSelect,
      onSceneDragStart,
      onDragEnd,
      onDrop: (e) => {
        e.preventDefault();
        const data = e.dataTransfer.getData("application/x-scenes");
        if (data) {
          const ids = JSON.parse(data);
          dispatch({ type: "MOVE_SCENES_TO_GROUP", sceneIds: ids, targetGroupId: null });
          setSelected(/* @__PURE__ */ new Set());
          onDragEnd();
        }
      },
      sceneState: schedule.sceneState,
      bpSelection,
      cutSet,
      viewStyles,
      dispatch,
      roleAbbreviations,
      onContextFill,
      onRowDragStart,
      onRowDragEnter,
      onRowDragEnd,
      onRowShiftSelect,
      onRowToggleSelect,
      clearSelection,
      hideStatusSuffix,
      sceneOrder: master.sceneGroups ? flattenSceneOrder(master.sceneGroups) : master.sceneOrder || [],
      onSceneOrderChange: (newOrder) => dispatch({ type: "SET_SCENE_ORDER", sceneOrder: newOrder })
    }
  ), (selected.size > 0 || clipboard) && /* @__PURE__ */ React.createElement("div", { className: "selection-bar" }, selected.size > 0 && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("span", { className: "count" }, selected.size), /* @__PURE__ */ React.createElement("span", { className: "hint" }, "\u5DF2\u9009\u573A\u6B21 \u2014 \u62D6\u52A8 / \u526A\u5207 ", /* @__PURE__ */ React.createElement("kbd", null, "\u2318X"), " / \u79FB\u5230 \u25BE"), /* @__PURE__ */ React.createElement(
    MoveToPicker,
    {
      groupOptions,
      onPick: (targetGroupId) => onMoveSelectedToGroup(targetGroupId),
      onAddDay: () => {
        const savedScroll = window.scrollY;
        const lastGroup = schedule.groups.filter((g) => !g.archived).slice(-1)[0];
        const lastDate = lastGroup?.date || null;
        const newDate = lastDate ? nextDate(lastDate) : null;
        const sceneIds = [...selected];
        dispatch({ type: "GROUP_INSERT_WITH_SCENES", insertIdx: schedule.groups.length, sceneIds, date: newDate });
        onClearSelection();
        requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: savedScroll, behavior: "instant" })));
      }
    }
  ), /* @__PURE__ */ React.createElement("button", { onClick: () => {
    setClipboard({ sceneIds: [...selected] });
  }, title: "\u2318X \u526A\u5207\u5230\u526A\u8D34\u677F,\u9F20\u6807\u79FB\u5230\u4EFB\u610F\u4E00\u5929\u540E \u2318V \u7C98\u8D34" }, "\u2702 \u526A\u5207"), /* @__PURE__ */ React.createElement("button", { onClick: onMoveSelectedToUnscheduled }, "\u9000\u56DE\u672A\u6392\u671F"), /* @__PURE__ */ React.createElement("button", { onClick: onClearSelection }, "\u53D6\u6D88\u9009\u4E2D")), selected.size === 0 && clipboard && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("span", { className: "count cut" }, clipboard.sceneIds.length), /* @__PURE__ */ React.createElement("span", { className: "hint" }, "\u5DF2\u526A\u5207 \u2014 \u9F20\u6807\u79FB\u5230\u76EE\u6807\u5929\u7684\u573A\u6B21\u8868\u4E0A,\u6309 ", /* @__PURE__ */ React.createElement("kbd", null, "\u2318V"), " \u7C98\u8D34 (\u6216\u9009\u76EE\u6807 \u25BE / ", /* @__PURE__ */ React.createElement("kbd", null, "Esc"), " \u53D6\u6D88)"), /* @__PURE__ */ React.createElement(
    MoveToPicker,
    {
      groupOptions,
      onPick: (targetGroupId) => {
        dispatch({ type: "MOVE_SCENES_TO_GROUP", sceneIds: clipboard.sceneIds, targetGroupId, beforeSceneId: window.__fpwHoverRowId || null });
        setClipboard(null);
      },
      label: "\u7C98\u8D34\u5230 \u25BE"
    }
  ), /* @__PURE__ */ React.createElement("button", { onClick: () => setClipboard(null) }, "\u53D6\u6D88\u526A\u5207"))), ")}");
}
function MoveToPicker({ groupOptions, onPick, onAddDay, label = "\u79FB\u5230 \u25BE" }) {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const r = ref.current?.getBoundingClientRect();
    if (r) setRect({ left: r.left, bottom: window.innerHeight - r.top });
    const onDoc = (e) => {
      if (ref.current && ref.current.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);
  return /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement(
    "button",
    {
      ref,
      className: "move-to-btn",
      onClick: () => setOpen((o) => !o)
    },
    label
  ), open && rect && /* @__PURE__ */ React.createElement(
    "div",
    {
      className: "move-to-menu",
      style: (() => {
        return { left: 16, right: 16, bottom: rect.bottom + 6 };
      })()
    },
    groupOptions.map((opt) => /* @__PURE__ */ React.createElement(
      "div",
      {
        key: String(opt.id),
        className: `move-to-item ${opt.id === null ? "to-unscheduled" : ""}`,
        onMouseDown: (e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          onPick(opt.id);
        }
      },
      /* @__PURE__ */ React.createElement("span", { className: "move-to-label" }, opt.label, opt.scenes && opt.scenes.length > 0 && /* @__PURE__ */ React.createElement("span", { className: "move-to-scenes" }, "\uFF08", opt.scenes.join("\xB7"), "\uFF09")),
      opt.sub && /* @__PURE__ */ React.createElement("span", { className: "move-to-sub" }, opt.sub),
      /* @__PURE__ */ React.createElement("span", { className: "move-to-count" }, opt.count, " \u573A", opt.pages > 0 && /* @__PURE__ */ React.createElement("span", { className: "move-to-pages" }, " \xB7 ", pageDisp(opt.pages), " \u9875"))
    )),
    onAddDay && /* @__PURE__ */ React.createElement(
      "div",
      {
        className: "move-to-item move-to-add-day",
        onMouseDown: (e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          onAddDay();
        }
      },
      /* @__PURE__ */ React.createElement("span", { className: "move-to-label" }, "\uFF0B \u65B0\u589E\u4E00\u5929")
    )
  ));
}
function InsertZone({ idx, onDrop, isDragging, isOver, onDragOver, onDragLeave, onInsertDays, trailing }) {
  const [open, setOpen] = useState(false);
  const [nDays, setNDays] = useState(1);
  const popRef = React.useRef(null);
  React.useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (popRef.current && !popRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);
  const handleConfirm = () => {
    const n = Math.max(1, Math.min(60, parseInt(nDays, 10) || 1));
    onInsertDays(n);
    setOpen(false);
    setNDays(1);
  };
  return /* @__PURE__ */ React.createElement(
    "div",
    {
      className: `bigplan-insert-zone ${isOver ? "drop-target" : ""} ${open ? "open" : ""} ${trailing ? "trailing" : ""}`,
      onClick: (e) => {
        e.stopPropagation();
        setOpen((v) => !v);
      },
      onDragOver,
      onDragLeave,
      onDrop
    },
    /* @__PURE__ */ React.createElement("div", { className: "insert-line" }),
    !open && /* @__PURE__ */ React.createElement("span", { className: "insert-hint" }, "+ \u5728\u6B64\u63D2\u5165\u65B0\u7684\u4E00\u5929"),
    open && /* @__PURE__ */ React.createElement(
      "div",
      {
        className: "insert-popover",
        ref: popRef,
        onClick: (e) => e.stopPropagation()
      },
      /* @__PURE__ */ React.createElement("span", null, "\u63D2\u5165"),
      /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "number",
          min: "1",
          max: "60",
          value: nDays,
          autoFocus: true,
          onChange: (e) => setNDays(e.target.value),
          onKeyDown: (e) => {
            if (e.key === "Enter") handleConfirm();
            if (e.key === "Escape") setOpen(false);
          }
        }
      ),
      /* @__PURE__ */ React.createElement("span", null, "\u5929"),
      /* @__PURE__ */ React.createElement("button", { className: "insert-confirm", onClick: handleConfirm }, "\u786E\u8BA4"),
      /* @__PURE__ */ React.createElement("button", { className: "insert-cancel", onClick: () => setOpen(false) }, "\u53D6\u6D88")
    )
  );
}
function DayGroup({
  group,
  dayNumber,
  rowsById,
  cols,
  sceneState,
  selected,
  toggleSelect,
  onSceneDragStart,
  onGroupDragStart,
  onDragEnd,
  onGroupDrop,
  onSetNote,
  onUpdateGroup,
  onDeleteGroup,
  onCascadeDates,
  onReorderInGroup,
  onMoveScenesIntoGroup,
  isOver,
  setIsOver,
  draggingType,
  isBeingDragged,
  schedule,
  roleSchedule,
  bpSelection,
  viewStyles,
  dispatch,
  roleAbbreviations,
  cutSet,
  onContextFill,
  onRowDragStart,
  onRowDragEnter,
  onRowDragEnd,
  onRowShiftSelect,
  onRowToggleSelect,
  collapseSignal,
  clearSelection,
  tagColor,
  hideStatusSuffix,
  sceneOrder = null,
  readOnly = false
}) {
  const sceneRows = group.sceneIds.map((sid) => rowsById.get(sid)).filter(Boolean);
  const stats = groupStats(sceneRows);
  const [editingNote, setEditingNote] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    if (!collapseSignal || collapseSignal.value === null) return;
    setCollapsed(collapseSignal.value);
  }, [collapseSignal && collapseSignal.n]);
  const tags = schedule?.tags || [];
  const currentTag = tags.find((t) => t.id === group.tagId) || null;
  return /* @__PURE__ */ React.createElement(
    "div",
    {
      style: { marginBottom: 0, opacity: isBeingDragged ? 0.4 : 1 },
      onMouseEnter: () => {
        window.__fpwHoverGroupId = group.id;
      },
      onMouseLeave: () => {
        if (window.__fpwHoverGroupId === group.id) window.__fpwHoverGroupId = void 0;
      },
      onDragOver: (e) => {
        if (draggingType === "scenes" || draggingType === "group") {
          e.preventDefault();
          setIsOver(true);
        }
      },
      onDragLeave: () => setIsOver(false),
      onDrop: (e) => {
        setIsOver(false);
        onGroupDrop(e);
      }
    },
    /* @__PURE__ */ React.createElement(
      "div",
      {
        className: `bigplan-banner ${isOver ? "drop-target" : ""} ${collapsed ? "is-collapsed" : ""}`,
        draggable: true,
        onDragStart: onGroupDragStart,
        onDragEnd,
        onClick: () => setCollapsed((v) => !v),
        title: collapsed ? "\u70B9\u51FB\u5C55\u5F00 / \u62D6\u52A8\u6392\u5E8F" : "\u70B9\u51FB\u6298\u53E0 / \u62D6\u52A8\u6392\u5E8F",
        style: tagColor ? {
          "--banner-accent": tagColor,
          "--banner-bg": `color-mix(in srgb, ${tagColor} 12%, var(--surface))`,
          "--banner-fg": `color-mix(in srgb, ${tagColor} 70%, var(--ink))`,
          borderLeft: `3px solid ${tagColor}`
        } : null
      },
      /* @__PURE__ */ React.createElement("span", { className: "bigplan-banner-grip" }, "\u22EE\u22EE"),
      /* @__PURE__ */ React.createElement(
        "button",
        {
          className: `banner-collapse-toggle ${collapsed ? "collapsed" : ""}`,
          onClick: (e) => {
            e.stopPropagation();
            setCollapsed((v) => !v);
          },
          onMouseDown: (e) => e.stopPropagation(),
          onDragStart: (e) => e.stopPropagation(),
          title: collapsed ? "\u5C55\u5F00\u8FD9\u4E00\u5929" : "\u6298\u53E0\u8FD9\u4E00\u5929"
        },
        "\u25BC"
      ),
      /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "date",
          className: "banner-date-input",
          value: group.date || "",
          onChange: (e) => {
            const value = e.target.value || null;
            onUpdateGroup({ date: value });
          },
          title: group.date ? `\u8BA1\u5212\u62CD\u6444\u65E5\u671F ${formatDateCN(group.date)}` : "\u9009\u62E9\u8BA1\u5212\u62CD\u6444\u65E5\u671F",
          onClick: (e) => e.stopPropagation(),
          onMouseDown: (e) => e.stopPropagation(),
          onDragStart: (e) => e.stopPropagation()
        }
      ),
      /* @__PURE__ */ React.createElement("span", { className: "bigplan-banner-num" }, dayNumber ? `\u7B2C ${dayNumber} \u5929` : "(\u672A\u5B9A\u65E5\u671F)"),
      /* @__PURE__ */ React.createElement("span", { className: "bigplan-banner-stats" }, /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("span", { className: "stat-num" }, stats.count), " \u573A"), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("span", { className: "stat-num" }, pageDisp(stats.pagesInt)), " \u9875")),
      /* @__PURE__ */ React.createElement(
        BannerTagPicker,
        {
          tags,
          currentTag,
          onSelect: (tagId) => onUpdateGroup({ tagId }),
          dispatch
        }
      ),
      editingNote ? /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "text",
          className: "banner-note-input",
          autoFocus: true,
          defaultValue: group.note || "",
          placeholder: "\u5907\u6CE8",
          onClick: (e) => e.stopPropagation(),
          onMouseDown: (e) => e.stopPropagation(),
          onDragStart: (e) => e.stopPropagation(),
          onBlur: (e) => {
            onUpdateGroup({ note: e.target.value });
            setEditingNote(false);
          },
          onKeyDown: (e) => {
            if (e.key === "Enter" || e.key === "Escape") {
              e.target.blur();
            }
          }
        }
      ) : /* @__PURE__ */ React.createElement(
        "span",
        {
          className: `bigplan-banner-note ${group.note ? "" : "empty"}`,
          onClick: (e) => {
            e.stopPropagation();
            setEditingNote(true);
          },
          onMouseDown: (e) => e.stopPropagation(),
          onDragStart: (e) => e.stopPropagation(),
          title: "\u70B9\u51FB\u7F16\u8F91\u5907\u6CE8"
        },
        group.note || "\u70B9\u51FB\u6DFB\u52A0\u5907\u6CE8"
      ),
      /* @__PURE__ */ React.createElement("span", { className: "bigplan-banner-actions" }, !readOnly && group.date && onCascadeDates && /* @__PURE__ */ React.createElement(
        "button",
        {
          className: "banner-action-btn cascade",
          onClick: (e) => {
            e.stopPropagation();
            onCascadeDates();
          },
          onMouseDown: (e) => e.stopPropagation(),
          onDragStart: (e) => e.stopPropagation(),
          title: "\u4EE5\u6B64\u65E5\u671F\u4E3A\u8D77\u70B9,\u81EA\u52A8\u987A\u5EF6\u540E\u7EED\u6240\u6709\u5929"
        },
        "\u21E3 \u987A\u5EF6"
      ), !readOnly && /* @__PURE__ */ React.createElement(
        "button",
        {
          className: "banner-action-btn danger",
          onClick: (e) => {
            e.stopPropagation();
            onDeleteGroup();
          },
          onMouseDown: (e) => e.stopPropagation(),
          onDragStart: (e) => e.stopPropagation()
        },
        "\xD7 \u5220\u9664"
      ))
    ),
    !collapsed && (sceneRows.length === 0 ? /* @__PURE__ */ React.createElement("div", { style: {
      padding: "20px 18px",
      color: "var(--ink-3)",
      fontSize: 12,
      background: "var(--surface)",
      borderBottom: "1px solid var(--border)"
    } }, '\u8FD9\u4E00\u5929\u8FD8\u6CA1\u5B89\u6392\u573A\u6B21 \u2014 \u628A"\u672A\u6392\u671F"\u533A\u91CC\u7684\u573A\u62D6\u8FDB\u6765\u3002') : /* @__PURE__ */ React.createElement(
      BigPlanTable,
      {
        rows: sceneRows,
        cols,
        selected,
        toggleSelect,
        onSceneDragStart,
        onDragEnd,
        sceneState,
        onSetNote,
        onReorder: onReorderInGroup,
        plannedDate: group.date,
        showStateColumns: true,
        groupId: group.id,
        roleSchedule,
        bpSelection,
        viewStyles,
        dispatch,
        roleAbbreviations,
        cutSet,
        onContextFill,
        onRowDragStart,
        onRowDragEnter,
        onRowDragEnd,
        onRowShiftSelect,
        onRowToggleSelect,
        clearSelection,
        hideStatusSuffix,
        sceneOrder
      }
    ))
  );
}
function BigPlanTable({
  rows,
  cols,
  selected,
  toggleSelect,
  onSceneDragStart,
  onDragEnd,
  sceneState,
  onSetNote,
  onReorder,
  plannedDate,
  showStateColumns,
  roleSchedule,
  bpSelection,
  viewStyles,
  dispatch,
  roleAbbreviations,
  groupId = null,
  cutSet,
  onContextFill,
  onRowDragStart,
  onRowDragEnter,
  onRowDragEnd,
  onRowShiftSelect,
  onRowToggleSelect,
  clearSelection,
  hideStatusSuffix = false,
  sceneOrder = null,
  onSceneOrderChange = null
}) {
  const [dragOverId, setDragOverId] = useState(null);
  const [dragOverPos, setDragOverPos] = useState(null);
  const suppressSceneDragRef = useRef(false);
  const suppressClearClickRef = useRef(false);
  useEffect(() => {
    const onUp = () => {
      suppressSceneDragRef.current = false;
    };
    window.addEventListener("mouseup", onUp);
    return () => window.removeEventListener("mouseup", onUp);
  }, []);
  const BP_LEADING = 28;
  const { cols: stickyCols, leftOf: stickyLeftOf } = useStickyCols(cols, BP_LEADING);
  const showStatusRow = !!(plannedDate && roleSchedule);
  const roleStatusByCol = useMemo(() => {
    if (!showStatusRow) return {};
    const out = {};
    for (const col of cols) {
      if (col.type !== "role") continue;
      const entry = _rsFind(roleSchedule.roles, col.label);
      out[col.id] = {
        status: roleStatusOnDate(entry, plannedDate),
        hits: explainStatus(entry, plannedDate)
      };
    }
    return out;
  }, [cols, roleSchedule, plannedDate, showStatusRow]);
  const sceneGroups = useMemo(() => {
    const map = /* @__PURE__ */ new Map();
    let discardedRows = [];
    for (const r of rows) {
      if (r.discarded || isDiscardSceneKey(r.fields.scene)) {
        discardedRows.push(r);
        continue;
      }
      const key = r.fields.scene || "(\u672A\u586B\u5199\u573A\u666F)";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    }
    const groups = [...map.entries()].map(([key, rs]) => ({
      key,
      rows: rs,
      pagesInt: sumPages(rs),
      isOS: key === "OS",
      isDiscarded: false
    }));
    if (sceneOrder && sceneOrder.length > 0) {
      const orderMap = new Map(sceneOrder.map((k, i) => [k, i]));
      groups.sort((a, b) => {
        if (a.isOS !== b.isOS) return a.isOS ? 1 : -1;
        const ia = orderMap.has(a.key) ? orderMap.get(a.key) : Infinity;
        const ib = orderMap.has(b.key) ? orderMap.get(b.key) : Infinity;
        if (ia !== ib) return ia - ib;
        return a.key.localeCompare(b.key, "zh");
      });
    } else {
      groups.sort((a, b) => {
        if (a.isOS !== b.isOS) return a.isOS ? 1 : -1;
        if (b.rows.length !== a.rows.length) return b.rows.length - a.rows.length;
        if (b.pagesInt !== a.pagesInt) return b.pagesInt - a.pagesInt;
        return a.key.localeCompare(b.key, "zh");
      });
    }
    if (discardedRows.length > 0) {
      groups.push({
        key: "\u5220\u573A",
        rows: discardedRows,
        pagesInt: sumPages(discardedRows),
        isOS: false,
        isDiscarded: true
      });
    }
    return groups;
  }, [rows, sceneOrder ? sceneOrder.join("|") : ""]);
  const [collapsedGroups, setCollapsedGroups] = useState(() => /* @__PURE__ */ new Set());
  useEffect(() => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      for (const sg of sceneGroups) {
        if (sg.isDiscarded && !prev.has(sg.key)) next.add(sg.key);
      }
      return next;
    });
  }, [sceneGroups.map((g) => g.key).join("|")]);
  const toggleGroup = (key) => setCollapsedGroups((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const totalCols = cols.length + 1 + (showStateColumns ? 1 : 0);
  const visibleRowsForSelection = [];
  for (const sg of sceneGroups) {
    visibleRowsForSelection.push(...sg.rows);
  }
  const renderRow = (r, idx, allRows) => {
    const isSelected = selected.has(r.id);
    const state = sceneState[r.id] || { status: "\u672A\u62CD", actualDate: null };
    const dropAbove = dragOverId === r.id && dragOverPos === "above";
    const dropBelow = dragOverId === r.id && dragOverPos === "below";
    const isCut = cutSet && cutSet.has(r.id);
    const rowSelectScope = groupId || "__unscheduled__";
    const rowSelectIds = visibleRowsForSelection.map((row) => row.id);
    return /* @__PURE__ */ React.createElement(
      "tr",
      {
        key: r.id,
        "data-row-id": r.id,
        className: [
          "bigplan-row",
          isSelected ? "selected" : "",
          isCut ? "bp-cut" : "",
          r.isVirtual ? "row-virtual" : "",
          dropAbove ? "drop-above" : "",
          dropBelow ? "drop-below" : ""
        ].filter(Boolean).join(" "),
        onDragOver: (e) => {
          if (e.dataTransfer.types && Array.from(e.dataTransfer.types).includes("application/x-group")) return;
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          const isAbove = e.clientY - rect.top < rect.height / 2;
          setDragOverId(r.id);
          setDragOverPos(isAbove ? "above" : "below");
          window.__fpwHoverRowId = r.id;
        },
        onDragLeave: () => {
          setDragOverId(null);
          setDragOverPos(null);
        },
        onMouseEnter: () => {
          window.__fpwHoverRowId = r.id;
        },
        onMouseLeave: () => {
          if (window.__fpwHoverRowId === r.id) window.__fpwHoverRowId = null;
        },
        onDrop: (e) => {
          e.preventDefault();
          const data = e.dataTransfer.getData("application/x-scenes");
          if (data) {
            const ids = JSON.parse(data);
            const globalIdx = allRows.indexOf(r);
            const beforeId = dragOverPos === "above" ? r.id : allRows[globalIdx + 1]?.id || null;
            onReorder(ids, beforeId);
          }
          setDragOverId(null);
          setDragOverPos(null);
        }
      },
      /* @__PURE__ */ React.createElement(
        "td",
        {
          className: `col-handle col-rownum sticky-left bp-row-select ${isSelected ? "bp-row-selected" : ""}`,
          style: { left: 0 },
          onMouseDown: (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            suppressClearClickRef.current = true;
            if (e.shiftKey) {
              if (onRowShiftSelect) onRowShiftSelect(r.id, rowSelectScope, rowSelectIds);
              else toggleSelect(r.id, true);
            } else if (e.metaKey || e.ctrlKey) {
              if (onRowToggleSelect) onRowToggleSelect(r.id, rowSelectScope);
              else toggleSelect(r.id);
            } else {
              onRowDragStart && onRowDragStart(r.id, rowSelectScope, rowSelectIds);
            }
          },
          onMouseEnter: () => {
            if (onRowDragEnter) onRowDragEnter(r.id, rowSelectScope);
          },
          onMouseUp: () => {
            if (onRowDragEnd) onRowDragEnd();
          },
          onClick: (e) => {
            e.preventDefault();
            e.stopPropagation();
          },
          title: "\u70B9\u51FB\u9009\u4E2D \xB7 \u62D6\u52A8\u5212\u9009\u591A\u884C \xB7 Shift+\u70B9\u51FB\u9009\u533A\u95F4 \xB7 Cmd+\u70B9\u51FB\u591A\u9009"
        },
        /* @__PURE__ */ React.createElement(
          "span",
          {
            className: "bp-row-grip",
            draggable: true,
            onDragStart: (e) => {
              e.stopPropagation();
              onSceneDragStart(e, r.id);
            },
            onDragEnd: (e) => {
              onDragEnd(e);
            },
            onMouseDown: (e) => e.stopPropagation(),
            title: "\u62D6\u52A8\u6392\u5E8F"
          },
          "\u283F"
        )
      ),
      cols.map((col) => {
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
            viewKey: "bigPlan",
            viewStyles,
            selection: bpSelection,
            dispatch,
            statusForRow: state.status,
            isSticky,
            isLastSticky,
            stickyLeft: left,
            onContextFill,
            hideStatusSuffix
          }
        );
      }),
      showStateColumns && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(
        CellInput,
        {
          value: state.note || "",
          placeholder: "\u5907\u6CE8",
          onCommit: (v) => onSetNote && onSetNote(r.id, v)
        }
      )))
    );
  };
  return /* @__PURE__ */ React.createElement("div", { className: "table-wrap" }, /* @__PURE__ */ React.createElement("table", { className: "table", onClick: (e) => {
    if (suppressClearClickRef.current) {
      suppressClearClickRef.current = false;
      return;
    }
    if (selected.size > 0 && !e.target.closest(".bp-row-select")) {
      clearSelection && clearSelection();
    }
  } }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", { className: "col-handle col-rownum sticky-left bp-row-select-head", style: { left: 0 } }), cols.map((col) => {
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
          bpSelection ? "colhead-selectable" : ""
        ].filter(Boolean).join(" "),
        style: isSticky ? { left } : null,
        onMouseDown: (e) => bpSelection && bpSelection.onColHeaderMouseDown(col.id, e),
        onMouseEnter: () => bpSelection && bpSelection.onColHeaderEnter(col.id),
        title: bpSelection ? "\u70B9\u51FB\u9009\u6574\u5217 / \u62D6\u52A8\u591A\u5217\uFF08Shift = \u533A\u95F4\uFF0C\u2318 = \u52A0\u9009\uFF09" : null
      },
      col.type === "role" ? /* @__PURE__ */ React.createElement("span", { className: "role-label" }, col.label) : col.label
    );
  }), showStateColumns && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("th", { style: { width: 160 } }, "\u5907\u6CE8"))), showStatusRow && /* @__PURE__ */ React.createElement("tr", { className: "rs-status-row" }, /* @__PURE__ */ React.createElement("th", { className: "col-handle col-rownum sticky-left bp-row-select-head", style: { left: 0 } }), cols.map((col) => {
    const stickyIdx = stickyCols.indexOf(col.id);
    const isSticky = stickyIdx >= 0;
    const stickyStyle = isSticky ? { left: stickyLeftOf[col.id] } : null;
    if (col.type !== "role") return /* @__PURE__ */ React.createElement("th", { key: col.id, className: `col-${col.id} ${isSticky ? "sticky-left" : ""}`, style: stickyStyle });
    const info = roleStatusByCol[col.id];
    if (!info) return /* @__PURE__ */ React.createElement("th", { key: col.id, className: "role-col" });
    const cls = STATUS_CLASS[info.status];
    const sym = STATUS_SYMBOL[info.status];
    const tipParts = [`${col.label} \xB7 ${formatDateCN(plannedDate)}`, STATUS_LABEL_CN[info.status]];
    if (info.hits.length > 0) {
      tipParts.push(info.hits.map(
        (s) => `${SEGMENT_TYPE_LABEL[s.type]}: ${formatSegment(s)}${s.note ? " \xB7 " + s.note : ""}`
      ).join(" / "));
    }
    return /* @__PURE__ */ React.createElement(
      "th",
      {
        key: col.id,
        className: `role-col rs-status-cell ${cls}`,
        title: tipParts.join("\n")
      },
      sym
    );
  }), showStateColumns && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("th", null)))), /* @__PURE__ */ React.createElement("tbody", null, groupId === null ? (
    // 未排期：保留主场景分组 banner，支持折叠和场景顺序调整
    sceneGroups.map((sg) => {
      const isCollapsed = collapsedGroups.has(sg.key);
      const bannerCls = [
        "bp-scene-banner",
        sg.isOS ? "bp-scene-banner-os" : "",
        sg.isDiscarded ? "bp-scene-banner-discarded" : ""
      ].filter(Boolean).join(" ");
      const sgIdx = sceneGroups.indexOf(sg);
      return /* @__PURE__ */ React.createElement(Fragment, { key: sg.key }, /* @__PURE__ */ React.createElement("tr", { className: bannerCls, onClick: () => toggleGroup(sg.key) }, /* @__PURE__ */ React.createElement("td", { colSpan: totalCols, style: { cursor: "pointer" }, title: isCollapsed ? "\u70B9\u51FB\u5C55\u5F00" : "\u70B9\u51FB\u6298\u53E0" }, /* @__PURE__ */ React.createElement("span", { className: `bp-scene-toggle ${isCollapsed ? "collapsed" : ""}` }, "\u25BC"), /* @__PURE__ */ React.createElement("span", { className: "bp-scene-name" }, sg.key), /* @__PURE__ */ React.createElement("span", { className: "bp-scene-stats" }, sg.rows.length, " \u573A \xB7 ", pageDisp(sg.pagesInt), " \u9875"), sceneOrder && onSceneOrderChange && /* @__PURE__ */ React.createElement("span", { className: "bp-scene-order-btns", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("button", { disabled: sgIdx === 0, onClick: () => {
        const next = sceneGroups.map((g) => g.key);
        [next[sgIdx - 1], next[sgIdx]] = [next[sgIdx], next[sgIdx - 1]];
        onSceneOrderChange(next.flatMap((k) => sceneGroups.find((g) => g.key === k)?.rows.map((r) => r.fields?.scene || k) || [k]));
      } }, "\u2191"), /* @__PURE__ */ React.createElement("button", { disabled: sgIdx === sceneGroups.length - 1, onClick: () => {
        const next = sceneGroups.map((g) => g.key);
        [next[sgIdx], next[sgIdx + 1]] = [next[sgIdx + 1], next[sgIdx]];
        onSceneOrderChange(next.flatMap((k) => sceneGroups.find((g) => g.key === k)?.rows.map((r) => r.fields?.scene || k) || [k]));
      } }, "\u2193")))), !isCollapsed && sg.rows.map((r, idx) => renderRow(r, idx, rows)));
    })
  ) : (
    // 已排期天数：直接平铺，不显示主场景分组
    sceneGroups.flatMap((sg) => sg.rows.map((r, idx) => renderRow(r, idx, rows)))
  ))));
}
function UnscheduledSection({ rows, label, badgeClass, hint, cols, selected, toggleSelect, onSceneDragStart, onDragEnd, onDrop, sceneState, bpSelection, viewStyles, dispatch, roleAbbreviations, cutSet, onContextFill, onRowDragStart, onRowDragEnter, onRowDragEnd, onRowShiftSelect, onRowToggleSelect, clearSelection, hideStatusSuffix = false, sceneOrder = null, onSceneOrderChange = null }) {
  const [collapsed, setCollapsed] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const stats = groupStats(rows);
  return /* @__PURE__ */ React.createElement(
    "div",
    {
      onMouseEnter: () => {
        window.__fpwHoverGroupId = null;
      },
      onMouseLeave: () => {
        if (window.__fpwHoverGroupId === null) window.__fpwHoverGroupId = void 0;
      },
      onDragOver: (e) => {
        e.preventDefault();
        setDragOver(true);
      },
      onDragLeave: () => setDragOver(false),
      onDrop: (e) => {
        setDragOver(false);
        onDrop(e);
      }
    },
    /* @__PURE__ */ React.createElement(
      "div",
      {
        className: "unscheduled-banner",
        onClick: () => setCollapsed(!collapsed),
        style: {
          cursor: "pointer",
          ...dragOver ? { background: "var(--accent-bg)", outline: "2px solid var(--accent)", outlineOffset: -2 } : null
        },
        title: collapsed ? "\u70B9\u51FB\u5C55\u5F00" : "\u70B9\u51FB\u6298\u53E0"
      },
      /* @__PURE__ */ React.createElement("span", { style: { display: "inline-flex", alignItems: "center", gap: 6 } }, /* @__PURE__ */ React.createElement("span", { style: { fontFamily: "var(--font-mono)", color: "var(--accent)", transform: collapsed ? "rotate(-90deg)" : "none", transition: "transform 0.15s", display: "inline-block" } }, "\u25BC"), /* @__PURE__ */ React.createElement("span", { className: `badge ${badgeClass || ""}` }, label)),
      /* @__PURE__ */ React.createElement("span", { style: { color: "var(--ink-2)" } }, /* @__PURE__ */ React.createElement("span", { className: "stat-num" }, stats.count), " \u573A \xB7", " ", /* @__PURE__ */ React.createElement("span", { className: "stat-num" }, pageDisp(stats.pagesInt)), " \u9875"),
      hint && /* @__PURE__ */ React.createElement("span", { style: { color: "var(--ink-3)", fontSize: 11, fontFamily: "var(--font-mono)" } }, hint)
    ),
    !collapsed && rows.length > 0 && /* @__PURE__ */ React.createElement(
      BigPlanTable,
      {
        rows,
        cols,
        selected,
        toggleSelect,
        onSceneDragStart,
        onDragEnd,
        sceneState,
        onSetNote: (sid, note) => dispatch({ type: "SET_SCENE_NOTE", sceneId: sid, note }),
        onReorder: (fromRowIds, beforeRowId) => {
          if (!onSceneOrderChange || !sceneOrder) return;
          const ids = Array.isArray(fromRowIds) ? fromRowIds : [fromRowIds];
          const beforeRow = beforeRowId ? rows.find((r) => r.id === beforeRowId) : null;
          const beforeScene = beforeRow ? beforeRow.fields?.scene || "" : null;
          const fromScenes = [...new Set(
            ids.map((id) => rows.find((r) => r.id === id)?.fields?.scene).filter(Boolean)
          )];
          if (!fromScenes.length) return;
          const presentKeys = [...new Set(rows.filter((r) => !r.discarded && r.fields?.scene).map((r) => r.fields.scene))];
          const ordered = sceneOrder.length > 0 ? [...sceneOrder.filter((k) => presentKeys.includes(k)), ...presentKeys.filter((k) => !sceneOrder.includes(k))] : presentKeys;
          const fromSet = new Set(fromScenes);
          const remaining = ordered.filter((k) => !fromSet.has(k));
          const insertIdx = beforeScene ? remaining.indexOf(beforeScene) : remaining.length;
          remaining.splice(insertIdx < 0 ? remaining.length : insertIdx, 0, ...fromScenes);
          const inSection = new Set(presentKeys);
          const fullOrder = sceneOrder.length > 0 ? [...sceneOrder] : [];
          const merged = [];
          let ni = 0;
          for (const k of fullOrder) {
            if (inSection.has(k)) {
              if (ni < remaining.length) merged.push(remaining[ni++]);
            } else merged.push(k);
          }
          while (ni < remaining.length) merged.push(remaining[ni++]);
          onSceneOrderChange(merged);
        },
        plannedDate: null,
        showStateColumns: true,
        bpSelection,
        viewStyles,
        dispatch,
        roleAbbreviations,
        cutSet,
        onContextFill,
        onRowDragStart,
        onRowDragEnter,
        onRowDragEnd,
        onRowShiftSelect,
        onRowToggleSelect,
        clearSelection,
        hideStatusSuffix,
        sceneOrder
      }
    ),
    !collapsed && rows.length === 0 && /* @__PURE__ */ React.createElement("div", { style: {
      padding: "16px 18px",
      textAlign: "center",
      color: "var(--ink-3)",
      fontSize: 12,
      background: "var(--bg)",
      borderBottom: "1px solid var(--border)"
    } }, "\u6682\u65E0")
  );
}
function UnscheduledSections({ unscheduledRows, cols, selected, toggleSelect, onSceneDragStart, onDragEnd, onDrop, sceneState, bpSelection, viewStyles, dispatch, roleAbbreviations, cutSet, onContextFill, onRowDragStart, onRowDragEnter, onRowDragEnd, onRowShiftSelect, onRowToggleSelect, clearSelection, hideStatusSuffix = false, sceneOrder = null, onSceneOrderChange = null }) {
  const sharedProps = { cols, selected, toggleSelect, onSceneDragStart, onDragEnd, sceneState, bpSelection, viewStyles, dispatch, roleAbbreviations, cutSet, onContextFill, onRowDragStart, onRowDragEnter, onRowDragEnd, onRowShiftSelect, onRowToggleSelect, clearSelection, hideStatusSuffix };
  return /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement(
    UnscheduledSection,
    {
      ...sharedProps,
      rows: unscheduledRows.plain,
      label: "\u672A\u6392\u671F",
      badgeClass: "",
      hint: "\u591A\u9009\u573A\u6B21\u62D6\u5165\u4EFB\u610F\u4E00\u5929 / \u62D6\u5230\u8FD9\u91CC\u53D6\u6D88\u6392\u671F / \u62D6\u884C\u8C03\u6574\u573A\u666F\u987A\u5E8F \xB7 \u7529/\u8865/\u91CD\u573A\u6B21\u5E26\u72B6\u6001\u6807\u8BB0",
      onDrop,
      sceneOrder,
      onSceneOrderChange
    }
  ), unscheduledRows.dead.length > 0 && /* @__PURE__ */ React.createElement(
    UnscheduledSection,
    {
      ...sharedProps,
      rows: unscheduledRows.dead,
      label: "\u5220\u573A",
      badgeClass: "badge-cut",
      hint: "",
      onDrop
    }
  ));
}
