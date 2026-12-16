function BigPlanView({ master, schedule, roleSchedule, profile, dispatch, onShowConfirm, viewStyles, bpSelection, onToast, bpCollapseSignal: bpCollapseSignalProp, showExportModal: showExportModalProp, onCloseExportModal, readOnly }) {
  const [selected, setSelected] = useState(() => new Set());
  const [draggingType, setDraggingType] = useState(null);  // "scenes" | "group" | null
  const [dragGroupId, setDragGroupId] = useState(null);
  const [dragOverGroup, setDragOverGroup] = useState(null);
  const [dragOverInsertIdx, setDragOverInsertIdx] = useState(null);

  const showExportModal = showExportModalProp || false;
  const setShowExportModal = onCloseExportModal ? (v) => { if (!v) onCloseExportModal(); } : () => {};

  const hideStatusSuffix = !!(viewStyles && viewStyles.hideStatusSuffix);
  const roleAbbreviations = useMemo(
    () => buildRoleAbbreviations(profile, master.rows),
    [profile, master.rows],
  );

  const cols = useMemo(() => {
    // BigPlan keeps "场" (chang) — only drop shoot_notes and hidden cols
    const base = profile.columns.filter((c) => c.id !== "shoot_notes" && !c.hidden);
    return base;
  }, [profile.columns]);

  const rowsById = useMemo(() => {
    const m = new Map();
    for (const r of master.rows) {
      if (!r.discarded) m.set(r.id, r);
    }
    return m;
  }, [master.rows]);

  const tagsById = useMemo(
    () => new Map((schedule.tags || []).map((t) => [t.id, t])),
    [schedule.tags],
  );

  const scheduledIds = useMemo(() => {
    const s = new Set();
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
      if (r.discarded) { dead.push(r); continue; }
      plain.push(r);
    }

    // Sort by sceneGroups order, then per-scene custom row order (sceneRowOrder),
    // then subscene dictionary order → 集/场.
    const flatOrder = master.sceneGroups ? flattenSceneOrder(master.sceneGroups) : (master.sceneOrder || []);
    const sceneRowOrder = master.sceneRowOrder || {};
    const sortPlain = (rows) => {
      const orderMap = new Map(flatOrder.map((k, i) => [k, i]));
      const rowOrderMaps = new Map();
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
      retake:  [],
      reshoot: [],
      shuai:   [],
      plain:   sorted,
      dead:    sortByJiChang(dead),
      all: [...sorted, ...sortByJiChang(dead)],
    };
  }, [master.rows, master.sceneGroups, master.sceneOrder, master.sceneRowOrder, scheduledIds, schedule.sceneState]);

  const [lastSelectId, setLastSelectId] = useState(null);  // for shift-range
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
        // shift+click = 勾选从 lastSelectId 到 id 之间的所有行 (按 unscheduled + schedule.groups 顺序)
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
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    setLastSelectId(id);
  };
  const clearSelection = () => setSelected(new Set());

  // 行号列拖选 — 在 rownum 按下,拖到另一行的 rownum 时把区间内所有行选中
  const [rowDragAnchor, setRowDragAnchor] = useState(null);
  const onRowDragStart = useCallback((id, scopeId = "_all_", orderedIds = []) => {
    const ids = orderedIds.length ? orderedIds : [id];
    rowDragRef.current = { anchorId: id, scopeId, orderedIds: ids };
    setRowDragAnchor(id);
    setSelected(new Set([id]));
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
      setSelected(new Set([id]));
      setLastSelectId(id);
      lastSelectScopeRef.current = scopeId;
      return;
    }
    if (!setSelectionRangeInScope(scopeId, orderedIds, lastSelectId, id)) {
      setSelected(new Set([id]));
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
  // 全局 mouseup → 即使松开时鼠标不在 rownum 上也能结束
  useEffect(() => {
    if (!rowDragAnchor) return;
    const onUp = () => {
      rowDragRef.current = null;
      setRowDragAnchor(null);
    };
    window.addEventListener("mouseup", onUp);
    return () => window.removeEventListener("mouseup", onUp);
  }, [rowDragAnchor]);

  // Drag start (scene)
  const onSceneDragStart = (e, sceneId) => {
    let dragSet = selected;
    if (!selected.has(sceneId)) {
      dragSet = new Set([sceneId]);
      setSelected(dragSet);
    }
    setDraggingType("scenes");
    e.dataTransfer.setData("application/x-scenes", JSON.stringify([...dragSet]));
    e.dataTransfer.effectAllowed = "move";
  };

  // Drag start (group banner)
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
    const na = (a.tagId && tagsById.get(a.tagId)?.name) || a.subGroup || "";
    const nb = (b.tagId && tagsById.get(b.tagId)?.name) || b.subGroup || "";
    return na === nb;
  };

  // Drop scenes onto a group (whole group banner)
  const onGroupDrop = (e, targetGroupId) => {
    e.preventDefault();
    const data = e.dataTransfer.getData("application/x-scenes");
    if (data) {
      const ids = JSON.parse(data);
      dispatch({ type: "MOVE_SCENES_TO_GROUP", sceneIds: ids, targetGroupId });
      setSelected(new Set());
      onDragEnd();
    }
    const groupData = e.dataTransfer.getData("application/x-group");
    if (groupData && groupData !== targetGroupId) {
      const fromGroup = schedule.groups.find((g) => g.id === groupData);
      const targetGroup = schedule.groups.find((g) => g.id === targetGroupId);
      if (isSameDateAndTag(fromGroup, targetGroup)) {
        dispatch({ type: "GROUP_MERGE_INTO", fromId: groupData, targetId: targetGroupId });
        const tagLabel = (targetGroup.tagId && tagsById.get(targetGroup.tagId)?.name) || targetGroup.subGroup || "";
        if (onToast) onToast(`已自动合并同日同组（${targetGroup.date}${tagLabel ? " · " + tagLabel : ""}）`);
      } else {
        // group dropped onto group — interpret as reorder before target group
        const idx = schedule.groups.findIndex((g) => g.id === targetGroupId);
        if (idx >= 0) {
          dispatch({ type: "GROUP_REORDER", fromId: groupData, toIndex: idx });
        }
      }
      onDragEnd();
    }
  };

  // Drop into insert zone between groups
  const onInsertZoneDrop = (e, insertIdx) => {
    e.preventDefault();
    const data = e.dataTransfer.getData("application/x-scenes");
    if (data) {
      const ids = JSON.parse(data);
      // Atomic: insert a new draft group at insertIdx with these scenes (single undo)
      dispatch({ type: "GROUP_INSERT_WITH_SCENES", insertIdx, sceneIds: ids });
      setSelected(new Set());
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
          const tagLabel = (mergeTarget.tagId && tagsById.get(mergeTarget.tagId)?.name) || mergeTarget.subGroup || "";
          if (onToast) onToast(`已自动合并同日同组（${mergeTarget.date}${tagLabel ? " · " + tagLabel : ""}）`);
        } else {
          dispatch({ type: "GROUP_REORDER", fromId: groupData, toIndex: insertIdx });
        }
      }
    }
    onDragEnd();
  };

  // (helper kept for backwards compatibility — not used anymore)
  const handleInsertWithScenes = (insertIdx, ids) => {
    dispatch({ type: "GROUP_INSERT_WITH_SCENES", insertIdx, sceneIds: ids });
  };

  // Multi-select bar
  const onClearSelection = () => setSelected(new Set());
  const onMoveSelectedToUnscheduled = () => {
    dispatch({ type: "MOVE_SCENES_TO_GROUP", sceneIds: [...selected], targetGroupId: null });
    setSelected(new Set());
  };
  // 把当前选中场次一键移到任意一天 (或 null = 未排期)
  const onMoveSelectedToGroup = (targetGroupId) => {
    if (selected.size === 0) return;
    dispatch({ type: "MOVE_SCENES_TO_GROUP", sceneIds: [...selected], targetGroupId });
    setSelected(new Set());
    setClipboard(null);
  };

  // ---- 剪切 / 粘贴 ---------------------------------------------------------
  // clipboard: { sceneIds: string[] } | null
  // 状态被设置时,这些 sceneIds 在表格里会变虚 (.bp-cut)
  const [clipboard, setClipboard] = useState(null);
  const cutSet = useMemo(
    () => new Set(clipboard?.sceneIds || []),
    [clipboard]
  );

  // ⌘X / ⌘V / Esc 全局监听 (仅当当前 tab 是大计划时生效)
  // 由于这个组件只在大计划 tab 渲染,挂载即生效;卸载即清掉
  useEffect(() => {
    const onKey = (e) => {
      // 输入框中不拦截
      const t = e.target;
      const tag = t && t.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || (t && t.isContentEditable)) return;

      const cmd = e.metaKey || e.ctrlKey;

      // ⌘X / Ctrl+X — 剪切当前选中
      if (cmd && (e.key === "x" || e.key === "X") && selected.size > 0) {
        e.preventDefault();
        setClipboard({ sceneIds: [...selected] });
        return;
      }

      // ⌘V / Ctrl+V — 粘贴到"当前活跃 group" (鼠标悬停的或上次粘贴的 fallback)
      // 这里我们读 document.activeElement / hover 不太靠谱;改成:
      //   如果剪贴板有内容,V 触发"显示移到面板"或者"粘贴到上次目标"
      // 简化版:V 不直接粘贴,而是聚焦到 selection-bar 的"移到"按钮
      // 用户用 Tab/方向键选完确认;但更简单的做法是把粘贴交给 group banner 的悬停态
      // 我们走更直接的办法:V 时如果鼠标悬停在某个 group 内,直接粘到该 group
      if (cmd && (e.key === "v" || e.key === "V") && clipboard && clipboard.sceneIds.length > 0) {
        const hoverGroupId = window.__fpwHoverGroupId;
        const hoverRowId = window.__fpwHoverRowId;
        if (hoverGroupId !== undefined) {
          e.preventDefault();
          dispatch({
            type: "MOVE_SCENES_TO_GROUP",
            sceneIds: clipboard.sceneIds,
            targetGroupId: hoverGroupId,
            beforeSceneId: hoverRowId || null,
          });
          setClipboard(null);
          setSelected(new Set());
        }
        return;
      }

      // Esc — 清掉剪贴板
      if (e.key === "Escape" && clipboard) {
        e.preventDefault();
        setClipboard(null);
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, clipboard, dispatch]);

  // 按日期计算拍摄天数 — 同一日期的多个组共享同一天号
  const dateDayMap = useMemo(() => {
    const dates = [...new Set(schedule.groups.map((g) => g.date).filter(Boolean))].sort();
    const m = {};
    dates.forEach((d, i) => { m[d] = i + 1; });
    return m;
  }, [schedule.groups]);

  // 给 banner 列表用 — 给 selection-bar 里的"移到"下拉提供数据源
  const groupOptions = useMemo(() => {
    const opts = [];
    schedule.groups.filter((g) => !g.archived).forEach((g) => {
      const dn = g.date ? dateDayMap[g.date] : null;
      // Collect unique main scenes for this day (exclude OS/deleted)
      const dayScenes = [...new Set(
        g.sceneIds
          .map((sid) => master.rows.find((r) => r.id === sid))
          .filter((r) => r && !r.discarded && !isDiscardSceneKey(r.fields?.scene) && r.fields?.scene !== "OS")
          .map((r) => r.fields.scene)
          .filter(Boolean)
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
        label: dn ? `第 ${dn} 天` : "(无日期)",
        sub: g.date ? formatDateCN(g.date) : "",
        count,
        pages,
        scenes: dayScenes,
        date: g.date || null,
      });
    });
    const unscheduledActive = unscheduledRows.all.filter((r) => !r.discarded && !isDiscardSceneKey(r.fields?.scene));
    opts.push({ id: null, label: "未排期", sub: "", count: unscheduledActive.length, pages: unscheduledActive.reduce((s, r) => s + (r.fields?.pages || 0), 0), scenes: [], date: null });
    return opts;
  }, [schedule.groups, unscheduledRows.length, dateDayMap, master.rows]);

  // 大计划右键单元格 → 把此格的值填充到本组(同 group / 同 day)的同列其他格
  // 计算"右键单元格所属的可见分组"内的所有 row(按场景子分组划分)
  // 大计划里同一天可能有多个场景子分组(如"东日恒远汽修洗车厂"),
  // 填充范围必须严格限定在同一(day, scene)子分组内
  const findGroupRowsForBigPlan = useCallback((srcRowId) => {
    // 1) 找出此 row 所属的 day group (或 null=未排期)
    let dayRows = null;
    for (const g of schedule.groups) {
      if (g.sceneIds.includes(srcRowId)) {
        dayRows = g.sceneIds.map((sid) => master.rows.find((r) => r.id === sid)).filter(Boolean);
        break;
      }
    }
    if (!dayRows) dayRows = unscheduledRows;

    // 2) 在 dayRows 里找到 srcRow 自己 → 取它的 scene 字段 → 同 scene 才是"同一子分组"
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
    const patches = new Map();
    for (const r of groupRows) {
      if (r.id === srcRowId) continue;
      patches.set(r.id, { [fieldId]: srcVal });
    }
    if (patches.size > 0) dispatch({ type: "FILL_CELLS", patches });
  }, [findGroupRowsForBigPlan, dispatch]);

  // 全局单例右键菜单 — 解决多次右键叠加的问题
  const cellMenu = useCellMenu((rowId, fieldId, close) => {
    const groupRows = findGroupRowsForBigPlan(rowId);
    const groupSize = groupRows.length;
    // 找出 rowId 所属的 schedule group (null = 未排期)
    let owningGroupId = null;
    for (const g of schedule.groups) {
      if (g.sceneIds.includes(rowId)) { owningGroupId = g.id; break; }
    }
    // 继承当前所在分组的 scene (子分组 key)
    const srcRow = master.rows.find((r) => r.id === rowId);
    const inherit = srcRow ? {
      scene: srcRow.fields?.scene || "",
      ji: srcRow.fields?.ji || "",
    } : {};
    const row = master.rows.find((r) => r.id === rowId);
    const isVirtual = !!(row && row.isVirtual);
    return [
      {
        label: `把此格的值填满本组 (${groupSize > 0 ? groupSize - 1 : 0} 行)`,
        onClick: () => fillFromCell(rowId, fieldId),
      },
      { separator: true },
      {
        label: "在本行上方加场",
        onClick: () => {
          if (owningGroupId) {
            // 大计划里:先插 master + group;由于现有 INSERT_SCENE_INTO_GROUP 只支持 after,
            // 我们改为: 先 INSERT_ROW above 到 master, 再手动 dispatch group append-before.
            dispatch({ type: "INSERT_ROW", afterId: rowId, where: "above", inherit });
            // 用 timestamp 推断新行 id 不可靠; 简化为: INSERT_ROW 后,用 useEffect 跟踪 master.rows 长度变化,
            // 把新行 id 自动加到该 group 的 rowId 之前。
            // 为简化,先只 INSERT_ROW,大计划 group 顺序由分场表兼容逻辑处理(sourceOrder -1 会在当前 group 头部)。
            // 由于 BigPlan 用 group.sceneIds 严格渲染,新行不会自动出现 — 告知用户需手动拉进来。
          } else {
            dispatch({ type: "INSERT_ROW", afterId: rowId, where: "above", inherit });
          }
        },
      },
      {
        label: "在本行下方加场",
        onClick: () => {
          if (owningGroupId) {
            dispatch({ type: "INSERT_SCENE_INTO_GROUP", groupId: owningGroupId, beforeSceneId: rowId, inherit });
          } else {
            dispatch({ type: "INSERT_ROW", afterId: rowId, where: "below", inherit });
          }
        },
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
  });
  const onContextFill = cellMenu.onContextFill;

  return (
    <div className="view-root">
      {cellMenu.node}
      {showExportModal && (
        <BigPlanExportModal
          schedule={schedule}
          onClose={() => setShowExportModal(false)}
          onExport={async ({ mode, startDate, days }) => {
            await apiPost("/api/master", master);
            await apiPost("/api/schedule", schedule);
            const result = await apiPost("/api/export_bigplan", { mode, startDate, days });
            // Reveal in Finder first (reliable), then attempt browser download
            apiPost("/api/open-folder", { path: result.path }).catch(() => {});
            if (result.filename) await triggerDownload(result.filename);
            if (onToast) onToast({
              message: `已导出 → ${result.filename || result.path}`,
              action: { label: "打开所在文件夹", onClick: () => apiPost("/api/open-folder", { path: result.path }).catch(() => {}) },
            });
            return result;
          }}
        />
      )}
      {schedule.groups.map((g, origIdx) => ({ g, origIdx })).filter(({ g }) => !g.archived && !g.completed).map(({ g, origIdx }) => (
        <Fragment key={g.id}>
          <InsertZone
            idx={origIdx}
            onDrop={(e) => onInsertZoneDrop(e, origIdx)}
            isDragging={!!draggingType}
            isOver={dragOverInsertIdx === origIdx}
            onDragOver={(e) => {
              if (!draggingType) return;
              e.preventDefault();
              setDragOverInsertIdx(origIdx);
            }}
            onDragLeave={() => setDragOverInsertIdx(null)}
            onInsertDays={(n) => dispatch({ type: "GROUP_INSERT_BATCH_AT", insertIdx: origIdx, count: n })}
          />
          <DayGroup
            group={g}
            dayNumber={g.date ? dateDayMap[g.date] : null}
            rowsById={rowsById}
            cols={cols}
            sceneState={schedule.sceneState}
            selected={selected}
            toggleSelect={toggleSelect}
            onSceneDragStart={onSceneDragStart}
            onGroupDragStart={(e) => onGroupDragStart(e, g.id)}
            onDragEnd={onDragEnd}
            onGroupDrop={(e) => onGroupDrop(e, g.id)}
            onSetNote={(sceneId, note) => dispatch({
              type: "SET_SCENE_NOTE",
              sceneId,
              note,
            })}
            onUpdateGroup={(patch) => dispatch({ type: "GROUP_UPDATE", groupId: g.id, patch })}
            onCascadeDates={() => dispatch({ type: "GROUP_CASCADE_FROM", groupId: g.id })}
            onDeleteGroup={() => {
              if (g.sceneIds.length === 0) {
                dispatch({ type: "GROUP_DELETE_UNSCHEDULE", groupId: g.id });
                return;
              }
              onShowConfirm({
                title: `删除「${formatDateCN(g.date) || "草稿天"}」？`,
                message: `这一天下有 ${g.sceneIds.length} 场戏。删除后这些场要去哪里？`,
                options: [
                  { label: "取消" },
                  { label: "并到上一天", onSelect: () => dispatch({ type: "GROUP_DELETE_MERGE_UP", groupId: g.id }) },
                  { label: "退回未排期", onSelect: () => dispatch({ type: "GROUP_DELETE_UNSCHEDULE", groupId: g.id }), primary: true },
                ],
              });
            }}
            onReorderInGroup={(fromSceneIds, beforeSceneId) => {
              dispatch({ type: "REORDER_SCENES_IN_GROUP", groupId: g.id, fromSceneIds, beforeSceneId });
            }}
            onMoveScenesIntoGroup={(sceneIds, beforeSceneId) => {
              dispatch({ type: "MOVE_SCENES_TO_GROUP", sceneIds, targetGroupId: g.id, beforeSceneId });
              setSelected(new Set());
            }}
            isOver={dragOverGroup === g.id}
            setIsOver={(v) => setDragOverGroup(v ? g.id : null)}
            draggingType={draggingType}
            isBeingDragged={dragGroupId === g.id}
            schedule={schedule}
            roleSchedule={roleSchedule}
            bpSelection={bpSelection}
            viewStyles={viewStyles}
            cutSet={cutSet}
            dispatch={dispatch}
            roleAbbreviations={roleAbbreviations}
            onContextFill={onContextFill}
            onRowDragStart={onRowDragStart}
            onRowDragEnter={onRowDragEnter}
            onRowDragEnd={onRowDragEnd}
            onRowShiftSelect={onRowShiftSelect}
            onRowToggleSelect={onRowToggleSelect}
            collapseSignal={bpCollapseSignal}
            clearSelection={clearSelection}
            tagColor={g.tagId ? (tagsById.get(g.tagId) || {}).color : null}
            hideStatusSuffix={hideStatusSuffix}
            sceneOrder={master.sceneGroups ? flattenSceneOrder(master.sceneGroups) : (master.sceneOrder || [])}
            readOnly={readOnly}
          />
        </Fragment>
      ))}

      {/* Always render a trailing insert zone — also serves as the only zone when no groups exist */}
      <InsertZone
        idx={schedule.groups.length}
        onDrop={(e) => onInsertZoneDrop(e, schedule.groups.length)}
        isDragging={!!draggingType}
        isOver={dragOverInsertIdx === schedule.groups.length}
        onDragOver={(e) => {
          if (!draggingType) return;
          e.preventDefault();
          setDragOverInsertIdx(schedule.groups.length);
        }}
        onDragLeave={() => setDragOverInsertIdx(null)}
        onInsertDays={(n) => dispatch({ type: "GROUP_INSERT_BATCH_AT", insertIdx: schedule.groups.length, count: n })}
        trailing={true}
      />

      {/* Unscheduled section (always at bottom per user choice EE) */}
      <UnscheduledSections
        unscheduledRows={unscheduledRows}
        cols={cols}
        selected={selected}
        toggleSelect={toggleSelect}
        onSceneDragStart={onSceneDragStart}
        onDragEnd={onDragEnd}
        onDrop={(e) => {
          e.preventDefault();
          const data = e.dataTransfer.getData("application/x-scenes");
          if (data) {
            const ids = JSON.parse(data);
            dispatch({ type: "MOVE_SCENES_TO_GROUP", sceneIds: ids, targetGroupId: null });
            setSelected(new Set());
            onDragEnd();
          }
        }}
        sceneState={schedule.sceneState}
        bpSelection={bpSelection}
        cutSet={cutSet}
        viewStyles={viewStyles}
        dispatch={dispatch}
        roleAbbreviations={roleAbbreviations}
        onContextFill={onContextFill}
        onRowDragStart={onRowDragStart}
        onRowDragEnter={onRowDragEnter}
        onRowDragEnd={onRowDragEnd}
        onRowShiftSelect={onRowShiftSelect}
        onRowToggleSelect={onRowToggleSelect}
        clearSelection={clearSelection}
        hideStatusSuffix={hideStatusSuffix}
        sceneOrder={master.sceneGroups ? flattenSceneOrder(master.sceneGroups) : (master.sceneOrder || [])}
        onSceneOrderChange={(newOrder) => dispatch({ type: "SET_SCENE_ORDER", sceneOrder: newOrder })}
      />
        {(selected.size > 0 || clipboard) && <div className="selection-bar">
          {selected.size > 0 && (
            <Fragment>
              <span className="count">{selected.size}</span>
              <span className="hint">
                已选场次 — 拖动 / 剪切 <kbd>⌘X</kbd> / 移到 ▾
              </span>
              <MoveToPicker
                groupOptions={groupOptions}
                onPick={(targetGroupId) => onMoveSelectedToGroup(targetGroupId)}
                onAddDay={() => {
                  const savedScroll = window.scrollY;
                  const lastGroup = schedule.groups.filter((g) => !g.archived).slice(-1)[0];
                  const lastDate = lastGroup?.date || null;
                  const newDate = lastDate ? nextDate(lastDate) : null;
                  const sceneIds = [...selected];
                  dispatch({ type: "GROUP_INSERT_WITH_SCENES", insertIdx: schedule.groups.length, sceneIds, date: newDate });
                  onClearSelection();
                  requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: savedScroll, behavior: "instant" })));
                }}
              />
              <button onClick={() => { setClipboard({ sceneIds: [...selected] }); }} title="⌘X 剪切到剪贴板,鼠标移到任意一天后 ⌘V 粘贴">
                ✂ 剪切
              </button>
              <button onClick={onMoveSelectedToUnscheduled}>退回未排期</button>
              <button onClick={onClearSelection}>取消选中</button>
            </Fragment>
          )}
          {selected.size === 0 && clipboard && (
            <Fragment>
              <span className="count cut">{clipboard.sceneIds.length}</span>
              <span className="hint">
                已剪切 — 鼠标移到目标天的场次表上,按 <kbd>⌘V</kbd> 粘贴 (或选目标 ▾ / <kbd>Esc</kbd> 取消)
              </span>
              <MoveToPicker
                groupOptions={groupOptions}
                onPick={(targetGroupId) => {
                  dispatch({ type: "MOVE_SCENES_TO_GROUP", sceneIds: clipboard.sceneIds, targetGroupId, beforeSceneId: window.__fpwHoverRowId || null });
                  setClipboard(null);
                }}
                label="粘贴到 ▾"
              />
              <button onClick={() => setClipboard(null)}>取消剪切</button>
            </Fragment>
          )}
        </div>}
      )}
    </div>
  );
}

// 大计划"移到 ▾"下拉:列出所有天 + 未排期
function MoveToPicker({ groupOptions, onPick, onAddDay, label = "移到 ▾" }) {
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

  return (
    <Fragment>
      <button
        ref={ref}
        className="move-to-btn"
        onClick={() => setOpen((o) => !o)}
      >{label}</button>
      {open && rect && (
        <div
          className="move-to-menu"
          style={(() => {
            return { left: 16, right: 16, bottom: rect.bottom + 6 };
          })()}
        >
          {groupOptions.map((opt) => (
            <div
              key={String(opt.id)}
              className={`move-to-item ${opt.id === null ? "to-unscheduled" : ""}`}
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
                onPick(opt.id);
              }}
            >
              <span className="move-to-label">
                {opt.label}
                {opt.scenes && opt.scenes.length > 0 && (
                  <span className="move-to-scenes">（{opt.scenes.join("·")}）</span>
                )}
              </span>
              {opt.sub && <span className="move-to-sub">{opt.sub}</span>}
              <span className="move-to-count">
                {opt.count} 场
                {opt.pages > 0 && <span className="move-to-pages"> · {pageDisp(opt.pages)} 页</span>}
              </span>
            </div>
          ))}
          {onAddDay && (
            <div
              className="move-to-item move-to-add-day"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
                onAddDay();
              }}
            >
              <span className="move-to-label">＋ 新增一天</span>
            </div>
          )}
        </div>
      )}
    </Fragment>
  );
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

  return (
    <div
      className={`bigplan-insert-zone ${isOver ? "drop-target" : ""} ${open ? "open" : ""} ${trailing ? "trailing" : ""}`}
      onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="insert-line"></div>
      {!open && <span className="insert-hint">+ 在此插入新的一天</span>}
      {open && (
        <div
          className="insert-popover"
          ref={popRef}
          onClick={(e) => e.stopPropagation()}
        >
          <span>插入</span>
          <input
            type="number"
            min="1"
            max="60"
            value={nDays}
            autoFocus
            onChange={(e) => setNDays(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleConfirm();
              if (e.key === "Escape") setOpen(false);
            }}
          />
          <span>天</span>
          <button className="insert-confirm" onClick={handleConfirm}>确认</button>
          <button className="insert-cancel" onClick={() => setOpen(false)}>取消</button>
        </div>
      )}
    </div>
  );
}

function DayGroup({
  group, dayNumber, rowsById, cols, sceneState, selected, toggleSelect,
  onSceneDragStart, onGroupDragStart, onDragEnd, onGroupDrop,
  onSetNote, onUpdateGroup, onDeleteGroup, onCascadeDates,
  onReorderInGroup, onMoveScenesIntoGroup,
  isOver, setIsOver, draggingType, isBeingDragged, schedule, roleSchedule,
  bpSelection, viewStyles, dispatch, roleAbbreviations, cutSet, onContextFill,
  onRowDragStart, onRowDragEnter, onRowDragEnd, onRowShiftSelect, onRowToggleSelect, collapseSignal, clearSelection,
  tagColor, hideStatusSuffix,
  sceneOrder = null,
  readOnly = false,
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

  return (
    <div
      style={{ marginBottom: 0, opacity: isBeingDragged ? 0.4 : 1 }}
      onMouseEnter={() => { window.__fpwHoverGroupId = group.id; }}
      onMouseLeave={() => { if (window.__fpwHoverGroupId === group.id) window.__fpwHoverGroupId = undefined; }}
      onDragOver={(e) => { if (draggingType === "scenes" || draggingType === "group") { e.preventDefault(); setIsOver(true); } }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(e) => { setIsOver(false); onGroupDrop(e); }}
    >
      <div
        className={`bigplan-banner ${isOver ? "drop-target" : ""} ${collapsed ? "is-collapsed" : ""}`}
        draggable
        onDragStart={onGroupDragStart}
        onDragEnd={onDragEnd}
        onClick={() => setCollapsed((v) => !v)}
        title={collapsed ? "点击展开 / 拖动排序" : "点击折叠 / 拖动排序"}
        style={tagColor ? {
          "--banner-accent": tagColor,
          "--banner-bg": `color-mix(in srgb, ${tagColor} 12%, var(--surface))`,
          "--banner-fg": `color-mix(in srgb, ${tagColor} 70%, var(--ink))`,
          borderLeft: `3px solid ${tagColor}`,
        } : null}
      >
        <span className="bigplan-banner-grip">⋮⋮</span>
        <button
          className={`banner-collapse-toggle ${collapsed ? "collapsed" : ""}`}
          onClick={(e) => { e.stopPropagation(); setCollapsed((v) => !v); }}
          onMouseDown={(e) => e.stopPropagation()}
          onDragStart={(e) => e.stopPropagation()}
          title={collapsed ? "展开这一天" : "折叠这一天"}
        >▼</button>
        <input
          type="date"
          className="banner-date-input"
          value={group.date || ""}
          onChange={(e) => {
            const value = e.target.value || null;
            // auto-fill from previous group +1 day if creating from blank
            onUpdateGroup({ date: value });
          }}
          title={group.date ? `计划拍摄日期 ${formatDateCN(group.date)}` : "选择计划拍摄日期"}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onDragStart={(e) => e.stopPropagation()}
        />
        <span className="bigplan-banner-num">{dayNumber ? `第 ${dayNumber} 天` : "(未定日期)"}</span>
        <span className="bigplan-banner-stats">
          <span><span className="stat-num">{stats.count}</span> 场</span>
          <span><span className="stat-num">{pageDisp(stats.pagesInt)}</span> 页</span>
        </span>
        <BannerTagPicker
          tags={tags}
          currentTag={currentTag}
          onSelect={(tagId) => onUpdateGroup({ tagId })}
          dispatch={dispatch}
        />
        {editingNote ? (
          <input
            type="text"
            className="banner-note-input"
            autoFocus
            defaultValue={group.note || ""}
            placeholder="备注"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onDragStart={(e) => e.stopPropagation()}
            onBlur={(e) => { onUpdateGroup({ note: e.target.value }); setEditingNote(false); }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.target.blur(); }}}
          />
        ) : (
          <span
            className={`bigplan-banner-note ${group.note ? "" : "empty"}`}
            onClick={(e) => { e.stopPropagation(); setEditingNote(true); }}
            onMouseDown={(e) => e.stopPropagation()}
            onDragStart={(e) => e.stopPropagation()}
            title="点击编辑备注"
          >
            {group.note || "点击添加备注"}
          </span>
        )}
        <span className="bigplan-banner-actions">
          {!readOnly && group.date && onCascadeDates && (
            <button
              className="banner-action-btn cascade"
              onClick={(e) => { e.stopPropagation(); onCascadeDates(); }}
              onMouseDown={(e) => e.stopPropagation()}
              onDragStart={(e) => e.stopPropagation()}
              title="以此日期为起点,自动顺延后续所有天"
            >⇣ 顺延</button>
          )}
          {!readOnly && (
          <button
            className="banner-action-btn danger"
            onClick={(e) => { e.stopPropagation(); onDeleteGroup(); }}
            onMouseDown={(e) => e.stopPropagation()}
            onDragStart={(e) => e.stopPropagation()}
          >× 删除</button>
          )}
        </span>
      </div>

      {!collapsed && (sceneRows.length === 0 ? (
        <div style={{
          padding: "20px 18px", color: "var(--ink-3)", fontSize: 12,
          background: "var(--surface)", borderBottom: "1px solid var(--border)",
        }}>
          这一天还没安排场次 — 把"未排期"区里的场拖进来。
        </div>
      ) : (
        <BigPlanTable
          rows={sceneRows}
          cols={cols}
          selected={selected}
          toggleSelect={toggleSelect}
          onSceneDragStart={onSceneDragStart}
          onDragEnd={onDragEnd}
          sceneState={sceneState}
          onSetNote={onSetNote}
          onReorder={onReorderInGroup}
          plannedDate={group.date}
          showStateColumns={true}
          groupId={group.id}
          roleSchedule={roleSchedule}
          bpSelection={bpSelection}
          viewStyles={viewStyles}
          dispatch={dispatch}
          roleAbbreviations={roleAbbreviations}
          cutSet={cutSet}
          onContextFill={onContextFill}
          onRowDragStart={onRowDragStart}
          onRowDragEnter={onRowDragEnter}
          onRowDragEnd={onRowDragEnd}
          onRowShiftSelect={onRowShiftSelect}
          onRowToggleSelect={onRowToggleSelect}
          clearSelection={clearSelection}
          hideStatusSuffix={hideStatusSuffix}
          sceneOrder={sceneOrder}
        />
      ))}
    </div>
  );
}

function BigPlanTable({
  rows, cols, selected, toggleSelect, onSceneDragStart, onDragEnd,
  sceneState, onSetNote,
  onReorder, plannedDate, showStateColumns, roleSchedule,
  bpSelection, viewStyles, dispatch, roleAbbreviations,
  groupId = null, cutSet, onContextFill,
  onRowDragStart, onRowDragEnter, onRowDragEnd, onRowShiftSelect, onRowToggleSelect, clearSelection,
  hideStatusSuffix = false,
  sceneOrder = null,
  onSceneOrderChange = null,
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

  // BigPlan rows have a row-number column (40px) before the first data column,
  // so sticky offsets start at 28px.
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
        hits:   explainStatus(entry, plannedDate),
      };
    }
    return out;
  }, [cols, roleSchedule, plannedDate, showStatusRow]);

  const sceneGroups = useMemo(() => {
    const map = new Map();
    let discardedRows = [];
    for (const r of rows) {
      if (r.discarded || isDiscardSceneKey(r.fields.scene)) {
        discardedRows.push(r);
        continue;
      }
      const key = r.fields.scene || "(未填写场景)";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    }
    const groups = [...map.entries()].map(([key, rs]) => ({
      key, rows: rs, pagesInt: sumPages(rs),
      isOS: key === "OS",
      isDiscarded: false,
    }));
    // 排序: 若有 sceneOrder 则按其顺序; 否则按场数倒序; OS/删场固定末尾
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
        key: "删场",
        rows: discardedRows,
        pagesInt: sumPages(discardedRows),
        isOS: false,
        isDiscarded: true,
      });
    }
    return groups;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sceneOrder ? sceneOrder.join("|") : ""]);

  // 每个 scene group 的折叠状态; 默认全部展开。删场组默认折叠。
  const [collapsedGroups, setCollapsedGroups] = useState(() => new Set());
  useEffect(() => {
    // 初次或场景集变化时,把删场组默认折叠
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      for (const sg of sceneGroups) {
        if (sg.isDiscarded && !prev.has(sg.key)) next.add(sg.key);
      }
      return next;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneGroups.map((g) => g.key).join("|")]);
  const toggleGroup = (key) => setCollapsedGroups((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const totalCols = cols.length + 1 + (showStateColumns ? 1 : 0);
  const visibleRowsForSelection = [];
  for (const sg of sceneGroups) {
    visibleRowsForSelection.push(...sg.rows);
  }

  const renderRow = (r, idx, allRows) => {
    const isSelected = selected.has(r.id);
    const state = sceneState[r.id] || { status: "未拍", actualDate: null };
    const dropAbove = dragOverId === r.id && dragOverPos === "above";
    const dropBelow = dragOverId === r.id && dragOverPos === "below";
    const isCut = cutSet && cutSet.has(r.id);
    const rowSelectScope = groupId || "__unscheduled__";
    const rowSelectIds = visibleRowsForSelection.map((row) => row.id);
    return (
      <tr
        key={r.id}
        data-row-id={r.id}
        className={[
          "bigplan-row",
          isSelected ? "selected" : "",
          isCut ? "bp-cut" : "",
          r.isVirtual ? "row-virtual" : "",
          dropAbove ? "drop-above" : "",
          dropBelow ? "drop-below" : "",
        ].filter(Boolean).join(" ")}
        onDragOver={(e) => {
          if (e.dataTransfer.types && Array.from(e.dataTransfer.types).includes("application/x-group")) return;
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          const isAbove = (e.clientY - rect.top) < rect.height / 2;
          setDragOverId(r.id);
          setDragOverPos(isAbove ? "above" : "below");
          window.__fpwHoverRowId = r.id;
        }}
        onDragLeave={() => { setDragOverId(null); setDragOverPos(null); }}
        onMouseEnter={() => { window.__fpwHoverRowId = r.id; }}
        onMouseLeave={() => { if (window.__fpwHoverRowId === r.id) window.__fpwHoverRowId = null; }}
        onDrop={(e) => {
          e.preventDefault();
          const data = e.dataTransfer.getData("application/x-scenes");
          if (data) {
            const ids = JSON.parse(data);
            const globalIdx = allRows.indexOf(r);
            const beforeId = dragOverPos === "above" ? r.id : (allRows[globalIdx + 1]?.id || null);
            onReorder(ids, beforeId);
          }
          setDragOverId(null); setDragOverPos(null);
        }}
      >
        <td
          className={`col-handle col-rownum sticky-left bp-row-select ${isSelected ? "bp-row-selected" : ""}`}
          style={{ left: 0 }}
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            suppressClearClickRef.current = true;
            if (e.shiftKey) {
              // Shift+click: range select from last anchor
              if (onRowShiftSelect) onRowShiftSelect(r.id, rowSelectScope, rowSelectIds);
              else toggleSelect(r.id, true);
            } else if (e.metaKey || e.ctrlKey) {
              // Cmd/Ctrl+click: toggle individual row
              if (onRowToggleSelect) onRowToggleSelect(r.id, rowSelectScope);
              else toggleSelect(r.id);
            } else {
              // Plain click: select this row as anchor, then allow drag-to-extend
              onRowDragStart && onRowDragStart(r.id, rowSelectScope, rowSelectIds);
            }
          }}
          onMouseEnter={() => { if (onRowDragEnter) onRowDragEnter(r.id, rowSelectScope); }}
          onMouseUp={() => { if (onRowDragEnd) onRowDragEnd(); }}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
          title="点击选中 · 拖动划选多行 · Shift+点击选区间 · Cmd+点击多选"
        >
          <span
            className="bp-row-grip"
            draggable
            onDragStart={(e) => { e.stopPropagation(); onSceneDragStart(e, r.id); }}
            onDragEnd={(e) => { onDragEnd(e); }}
            onMouseDown={(e) => e.stopPropagation()}
            title="拖动排序"
          >⠿</span>
        </td>
        {cols.map((col) => {
          const stickyIdx = stickyCols.indexOf(col.id);
          const isSticky = stickyIdx >= 0;
          const isLastSticky = isSticky && stickyIdx === stickyCols.length - 1;
          const left = isSticky ? stickyLeftOf[col.id] : null;
          return (
            <DerivedCell
              key={col.id}
              col={col}
              row={r}
              roleAbbreviations={roleAbbreviations}
              viewKey="bigPlan"
              viewStyles={viewStyles}
              selection={bpSelection}
              dispatch={dispatch}
              statusForRow={state.status}
              isSticky={isSticky}
              isLastSticky={isLastSticky}
              stickyLeft={left}
              onContextFill={onContextFill}
              hideStatusSuffix={hideStatusSuffix}
            />
          );
        })}
        {showStateColumns && (
          <Fragment>
            <td>
              <CellInput
                value={state.note || ""}
                placeholder="备注"
                onCommit={(v) => onSetNote && onSetNote(r.id, v)}
              />
            </td>
          </Fragment>
        )}
      </tr>
    );
  };

  return (
    <div className="table-wrap">
      <table className="table" onClick={(e) => {
        if (suppressClearClickRef.current) {
          suppressClearClickRef.current = false;
          return;
        }
        if (selected.size > 0 && !e.target.closest('.bp-row-select')) {
          clearSelection && clearSelection();
        }
      }}>
        <thead>
          <tr>
            <th className="col-handle col-rownum sticky-left bp-row-select-head" style={{ left: 0 }}></th>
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
                    bpSelection ? "colhead-selectable" : "",
                  ].filter(Boolean).join(" ")}
                  style={isSticky ? { left } : null}
                  onMouseDown={(e) => bpSelection && bpSelection.onColHeaderMouseDown(col.id, e)}
                  onMouseEnter={() => bpSelection && bpSelection.onColHeaderEnter(col.id)}
                  title={bpSelection ? "点击选整列 / 拖动多列（Shift = 区间，⌘ = 加选）" : null}>
                  {col.type === "role"
                    ? <span className="role-label">{col.label}</span>
                    : col.label}
                </th>
              );
            })}
            {showStateColumns && (
              <Fragment>
                <th style={{ width: 160 }}>备注</th>
              </Fragment>
            )}
          </tr>
          {showStatusRow && (
            <tr className="rs-status-row">
              <th className="col-handle col-rownum sticky-left bp-row-select-head" style={{ left: 0 }}></th>
              {cols.map((col) => {
                const stickyIdx = stickyCols.indexOf(col.id);
                const isSticky = stickyIdx >= 0;
                const stickyStyle = isSticky ? { left: stickyLeftOf[col.id] } : null;
                if (col.type !== "role") return <th key={col.id} className={`col-${col.id} ${isSticky ? "sticky-left" : ""}`} style={stickyStyle}></th>;
                const info = roleStatusByCol[col.id];
                if (!info) return <th key={col.id} className="role-col"></th>;
                const cls = STATUS_CLASS[info.status];
                const sym = STATUS_SYMBOL[info.status];
                const tipParts = [`${col.label} · ${formatDateCN(plannedDate)}`, STATUS_LABEL_CN[info.status]];
                if (info.hits.length > 0) {
                  tipParts.push(info.hits.map((s) =>
                    `${SEGMENT_TYPE_LABEL[s.type]}: ${formatSegment(s)}${s.note ? " · " + s.note : ""}`
                  ).join(" / "));
                }
                return (
                  <th key={col.id} className={`role-col rs-status-cell ${cls}`}
                      title={tipParts.join("\n")}>{sym}</th>
                );
              })}
              {showStateColumns && <Fragment><th></th></Fragment>}
            </tr>
          )}
        </thead>
        <tbody>
          {groupId === null ? (
            // 未排期：保留主场景分组 banner，支持折叠和场景顺序调整
            sceneGroups.map((sg) => {
              const isCollapsed = collapsedGroups.has(sg.key);
              const bannerCls = [
                "bp-scene-banner",
                sg.isOS ? "bp-scene-banner-os" : "",
                sg.isDiscarded ? "bp-scene-banner-discarded" : "",
              ].filter(Boolean).join(" ");
              const sgIdx = sceneGroups.indexOf(sg);
              return (
                <Fragment key={sg.key}>
                  <tr className={bannerCls} onClick={() => toggleGroup(sg.key)}>
                    <td colSpan={totalCols} style={{ cursor: "pointer" }} title={isCollapsed ? "点击展开" : "点击折叠"}>
                      <span className={`bp-scene-toggle ${isCollapsed ? "collapsed" : ""}`}>▼</span>
                      <span className="bp-scene-name">{sg.key}</span>
                      <span className="bp-scene-stats">{sg.rows.length} 场 · {pageDisp(sg.pagesInt)} 页</span>
                      {sceneOrder && onSceneOrderChange && (
                        <span className="bp-scene-order-btns" onClick={(e) => e.stopPropagation()}>
                          <button disabled={sgIdx === 0} onClick={() => {
                            const next = sceneGroups.map((g) => g.key);
                            [next[sgIdx - 1], next[sgIdx]] = [next[sgIdx], next[sgIdx - 1]];
                            onSceneOrderChange(next.flatMap((k) => sceneGroups.find((g) => g.key === k)?.rows.map((r) => r.fields?.scene || k) || [k]));
                          }}>↑</button>
                          <button disabled={sgIdx === sceneGroups.length - 1} onClick={() => {
                            const next = sceneGroups.map((g) => g.key);
                            [next[sgIdx], next[sgIdx + 1]] = [next[sgIdx + 1], next[sgIdx]];
                            onSceneOrderChange(next.flatMap((k) => sceneGroups.find((g) => g.key === k)?.rows.map((r) => r.fields?.scene || k) || [k]));
                          }}>↓</button>
                        </span>
                      )}
                    </td>
                  </tr>
                  {!isCollapsed && sg.rows.map((r, idx) => renderRow(r, idx, rows))}
                </Fragment>
              );
            })
          ) : (
            // 已排期天数：直接平铺，不显示主场景分组
            sceneGroups.flatMap((sg) => sg.rows.map((r, idx) => renderRow(r, idx, rows)))
          )}
        </tbody>
      </table>
    </div>
  );
}

function UnscheduledSection({ rows, label, badgeClass, hint, cols, selected, toggleSelect, onSceneDragStart, onDragEnd, onDrop, sceneState, bpSelection, viewStyles, dispatch, roleAbbreviations, cutSet, onContextFill, onRowDragStart, onRowDragEnter, onRowDragEnd, onRowShiftSelect, onRowToggleSelect, clearSelection, hideStatusSuffix = false, sceneOrder = null, onSceneOrderChange = null }) {
  const [collapsed, setCollapsed] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const stats = groupStats(rows);
  return (
    <div
      onMouseEnter={() => { window.__fpwHoverGroupId = null; }}
      onMouseLeave={() => { if (window.__fpwHoverGroupId === null) window.__fpwHoverGroupId = undefined; }}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => { setDragOver(false); onDrop(e); }}
    >
      <div
        className="unscheduled-banner"
        onClick={() => setCollapsed(!collapsed)}
        style={{
          cursor: "pointer",
          ...(dragOver ? { background: "var(--accent-bg)", outline: "2px solid var(--accent)", outlineOffset: -2 } : null),
        }}
        title={collapsed ? "点击展开" : "点击折叠"}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontFamily: "var(--font-mono)", color: "var(--accent)", transform: collapsed ? "rotate(-90deg)" : "none", transition: "transform 0.15s", display: "inline-block" }}>▼</span>
          <span className={`badge ${badgeClass || ""}`}>{label}</span>
        </span>
        <span style={{ color: "var(--ink-2)" }}>
          <span className="stat-num">{stats.count}</span> 场 ·{" "}
          <span className="stat-num">{pageDisp(stats.pagesInt)}</span> 页
        </span>
        {hint && (
          <span style={{ color: "var(--ink-3)", fontSize: 11, fontFamily: "var(--font-mono)" }}>{hint}</span>
        )}
      </div>
      {!collapsed && rows.length > 0 && (
        <BigPlanTable
          rows={rows}
          cols={cols}
          selected={selected}
          toggleSelect={toggleSelect}
          onSceneDragStart={onSceneDragStart}
          onDragEnd={onDragEnd}
          sceneState={sceneState}
          onSetNote={(sid, note) => dispatch({ type: "SET_SCENE_NOTE", sceneId: sid, note })}
          onReorder={(fromRowIds, beforeRowId) => {
            // In unscheduled section, dragging rows reorders scene groups via sceneOrder
            if (!onSceneOrderChange || !sceneOrder) return;
            const ids = Array.isArray(fromRowIds) ? fromRowIds : [fromRowIds];
            const beforeRow = beforeRowId ? rows.find((r) => r.id === beforeRowId) : null;
            const beforeScene = beforeRow ? (beforeRow.fields?.scene || "") : null;
            // Collect unique scene keys for dragged rows (preserve order)
            const fromScenes = [...new Set(
              ids.map((id) => rows.find((r) => r.id === id)?.fields?.scene).filter(Boolean)
            )];
            if (!fromScenes.length) return;
            const presentKeys = [...new Set(rows.filter((r) => !r.discarded && r.fields?.scene).map((r) => r.fields.scene))];
            const ordered = sceneOrder.length > 0
              ? [...sceneOrder.filter((k) => presentKeys.includes(k)), ...presentKeys.filter((k) => !sceneOrder.includes(k))]
              : presentKeys;
            const fromSet = new Set(fromScenes);
            const remaining = ordered.filter((k) => !fromSet.has(k));
            const insertIdx = beforeScene ? remaining.indexOf(beforeScene) : remaining.length;
            remaining.splice(insertIdx < 0 ? remaining.length : insertIdx, 0, ...fromScenes);
            // Merge back with full sceneOrder (preserve keys not in this section)
            const inSection = new Set(presentKeys);
            const fullOrder = sceneOrder.length > 0 ? [...sceneOrder] : [];
            const merged = [];
            let ni = 0;
            for (const k of fullOrder) {
              if (inSection.has(k)) { if (ni < remaining.length) merged.push(remaining[ni++]); }
              else merged.push(k);
            }
            while (ni < remaining.length) merged.push(remaining[ni++]);
            onSceneOrderChange(merged);
          }}
          plannedDate={null}
          showStateColumns={true}
          bpSelection={bpSelection}
          viewStyles={viewStyles}
          dispatch={dispatch}
          roleAbbreviations={roleAbbreviations}
          cutSet={cutSet}
          onContextFill={onContextFill}
          onRowDragStart={onRowDragStart}
          onRowDragEnter={onRowDragEnter}
          onRowDragEnd={onRowDragEnd}
          onRowShiftSelect={onRowShiftSelect}
          onRowToggleSelect={onRowToggleSelect}
          clearSelection={clearSelection}
          hideStatusSuffix={hideStatusSuffix}
          sceneOrder={sceneOrder}
        />
      )}
      {!collapsed && rows.length === 0 && (
        <div style={{
          padding: "16px 18px", textAlign: "center", color: "var(--ink-3)",
          fontSize: 12, background: "var(--bg)", borderBottom: "1px solid var(--border)",
        }}>
          暂无
        </div>
      )}
    </div>
  );
}

// 大计划底部：统一"未排期"分区（甩/补/重场次混入，行上显示状态标记）
function UnscheduledSections({ unscheduledRows, cols, selected, toggleSelect, onSceneDragStart, onDragEnd, onDrop, sceneState, bpSelection, viewStyles, dispatch, roleAbbreviations, cutSet, onContextFill, onRowDragStart, onRowDragEnter, onRowDragEnd, onRowShiftSelect, onRowToggleSelect, clearSelection, hideStatusSuffix = false, sceneOrder = null, onSceneOrderChange = null }) {
  const sharedProps = { cols, selected, toggleSelect, onSceneDragStart, onDragEnd, sceneState, bpSelection, viewStyles, dispatch, roleAbbreviations, cutSet, onContextFill, onRowDragStart, onRowDragEnter, onRowDragEnd, onRowShiftSelect, onRowToggleSelect, clearSelection, hideStatusSuffix };
  return (
    <Fragment>
      <UnscheduledSection
        {...sharedProps}
        rows={unscheduledRows.plain}
        label="未排期"
        badgeClass=""
        hint="多选场次拖入任意一天 / 拖到这里取消排期 / 拖行调整场景顺序 · 甩/补/重场次带状态标记"
        onDrop={onDrop}
        sceneOrder={sceneOrder}
        onSceneOrderChange={onSceneOrderChange}
      />
      {unscheduledRows.dead.length > 0 && (
        <UnscheduledSection
          {...sharedProps}
          rows={unscheduledRows.dead}
          label="删场"
          badgeClass="badge-cut"
          hint=""
          onDrop={onDrop}
        />
      )}
    </Fragment>
  );
}


// Role Progress view — stats table with warnings
// ---------------------------------------------------------------------------

// 计算每个角色的统计数据 — 顺场表 + 大计划 + 角色档期 三方数据汇总
// 给 RolesView 的所有子视图共享使用,避免重复计算
