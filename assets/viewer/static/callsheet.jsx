function CallSheetView({ master, schedule, profile, roleSchedule, productionReports, dispatch, setProfile, onToast }) {
  const groups = (schedule.groups || []).filter((g) => (g.sceneIds || []).length > 0);
  const today = new Date().toISOString().slice(0, 10);

  // 两步选择: 先选日期, 再选该日期下的组别
  const uniqueDates = useMemo(() => {
    const ds = [...new Set(groups.map((g) => g.date).filter(Boolean))].sort();
    return ds;
  }, [groups]);

  const defaultDate = useMemo(() => {
    return uniqueDates.find((d) => d >= today) || uniqueDates[0] || "";
  }, [uniqueDates, today]);

  const [selectedDate, setSelectedDate] = useState(defaultDate);

  const groupsForDate = useMemo(() => {
    return groups.filter((g) => g.date === selectedDate);
  }, [groups, selectedDate]);

  const defaultGroupId = useMemo(() => {
    return groupsForDate[0]?.id || "";
  }, [groupsForDate]);

  const [selectedGroupId, setSelectedGroupId] = useState(defaultGroupId);

  // 日期变化时自动选中该日期下的第一个组
  useEffect(() => {
    const gfd = groups.filter((g) => g.date === selectedDate);
    if (gfd.length > 0 && !gfd.find((g) => g.id === selectedGroupId)) {
      setSelectedGroupId(gfd[0].id);
    }
  }, [selectedDate, groups]);

  const [showSettings, setShowSettings] = useState(false);
  const [showRouteCalc, setShowRouteCalc] = useState(false);
  const [editingLocIdx, setEditingLocIdx] = useState(null);
  const [showLodgingMgr, setShowLodgingMgr] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [calcBusy, setCalcBusy] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewScale, setPreviewScale] = useState(0.72);
  const supportsPreviewZoom = typeof document !== "undefined" && !!document.body && ("zoom" in document.body.style);

  const dayPR = (productionReports || {})[selectedGroupId] || {};
  const cs = dayPR.callSheet || {};
  const dayNum = useMemo(() => {
    const dates = [...new Set(groups.map((g) => g.date).filter(Boolean))].sort();
    const idx = dates.indexOf(selectedDate);
    return idx >= 0 ? idx + 1 : null;
  }, [groups, selectedDate]);
  const rowsById = useMemo(() => new Map((master.rows || []).map((r) => [r.id, r])), [master.rows]);
  const sortedGroups = useMemo(() => {
    return [...groups].sort((a, b) => {
      const ad = a.date || "";
      const bd = b.date || "";
      if (ad !== bd) return ad.localeCompare(bd);
      return String(a.id || "").localeCompare(String(b.id || ""));
    });
  }, [groups]);
  const autoDay2GroupId = useMemo(() => {
    if (!selectedGroupId) return "";
    const cur = sortedGroups.find((g) => g.id === selectedGroupId);
    if (!cur) return "";
    const curDate = cur.date || "";
    const curSub = cur.subGroup || "";
    // 找下一个拍摄日（日期严格大于当前）
    const nextDate = sortedGroups
      .map((g) => g.date)
      .filter((d) => d > curDate)
      .sort()[0];
    if (!nextDate) return "";
    // 在下一天里找 subGroup 相同的 group
    const match = sortedGroups.find(
      (g) => g.date === nextDate && (g.subGroup || "") === curSub
    );
    return match?.id || "";
  }, [sortedGroups, selectedGroupId]);

  // 下一天是否存在（不管组别），用于给用户提示"下一天有排期但无同组"
  const nextDayInfo = useMemo(() => {
    if (!selectedGroupId) return null;
    const cur = sortedGroups.find((g) => g.id === selectedGroupId);
    if (!cur) return null;
    const curDate = cur.date || "";
    const nextDate = sortedGroups.map((g) => g.date).filter((d) => d > curDate).sort()[0];
    if (!nextDate) return null;
    const nextGroups = sortedGroups.filter((g) => g.date === nextDate);
    return { date: nextDate, groups: nextGroups };
  }, [sortedGroups, selectedGroupId]);
  const day2PR = autoDay2GroupId ? ((productionReports || {})[autoDay2GroupId] || {}) : {};
  const clampPreviewScale = (n) => Math.max(0.5, Math.min(1, Math.round(n * 100) / 100));
  const resetPreviewScale = () => setPreviewScale(0.72);
  const bumpPreviewScale = (delta) => setPreviewScale((prev) => clampPreviewScale(prev + delta));

  const patchCallSheet = useCallback((patch) => {
    if (!selectedGroupId) return;
    dispatch({
      type: "PR_PATCH",
      groupId: selectedGroupId,
      patch: { callSheet: { ...((productionReports || {})[selectedGroupId] || {}).callSheet, ...(patch || {}) } },
    });
  }, [selectedGroupId, productionReports, dispatch]);
  const setCsField = useCallback((field, value) => {
    patchCallSheet({ [field]: value });
  }, [patchCallSheet]);

  // ----- Lodgings (project-level: { alias, address }) ---------------
  const lodgings = profile.lodgings || [];

  // Migrate any old lodgings that used `name` instead of `alias`. We do
  // this transparently so old data shows up as `alias`.
  const lodgingsView = useMemo(() =>
    (lodgings || []).map((l) => ({
      alias:   l.alias || l.name || "",
      address: l.address || "",
    })), [lodgings]);

  const sceneLocationMap = useMemo(() => {
    const map = new Map();
    (master.rows || []).filter((r) => !r.discarded).forEach((r) => {
      const loc = ((r.fields || {}).location || "").trim();
      const scene = ((r.fields || {}).scene || "").trim();
      if (loc) {
        if (!map.has(loc)) map.set(loc, new Set());
        if (scene) map.get(loc).add(scene);
      }
    });
    return map;
  }, [master.rows]);

  const persistLodgings = async (next) => {
    setProfile({ ...profile, lodgings: next });
    try {
      await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lodgings: next }),
      });
    } catch {}
  };
  const persistCarRatio = async (n) => {
    const r = parseFloat(n);
    if (!isFinite(r) || r <= 0) return;
    setProfile({ ...profile, carRatio: r });
    try {
      await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ carRatio: r }),
      });
    } catch {}
  };

  // ----- Locations list (per-day) -----------------------------------
  // Each item is { mainName, actualAddress, sceneIds, lodgingDistances?, transitionFromPrev? }.
  // 拍摄现场以「实拍地」为唯一分组标准；主场景只保留在场次表里展示。
  const group = groups.find((g) => g.id === selectedGroupId);
  const sceneRows = useMemo(() => {
    if (!group) return [];
    const m = new Map(master.rows.map((r) => [r.id, r]));
    return (group.sceneIds || [])
      .map((sid) => m.get(sid))
      .filter((r) => r && !r.discarded);
  }, [group, master.rows]);

  // Auto-segment by 实拍地. Same actual location is one shooting site even
  // when its scenes are not adjacent in the big plan.
  const autoLocations = useMemo(() => {
    const segs = [];
    const byActual = new Map();
    for (const r of sceneRows) {
      const f = r.fields || {};
      const actual = (f.location || "").trim();
      const scene = (f.scene || "").trim();
      const key = actual || "__missing_actual_location__";
      let cur = byActual.get(key);
      if (!cur) {
        cur = {
          _key: key,
          mainName: actual || "(未填写实拍地)",
          actualAddress: actual,
          sceneIds: [],
          sceneNames: [],
        };
        byActual.set(key, cur);
        segs.push(cur);
      }
      cur.sceneIds.push(r.id);
      if (scene && !cur.sceneNames.includes(scene)) cur.sceneNames.push(scene);
    }
    segs.forEach((s) => delete s._key);
    return segs;
  }, [sceneRows]);

  // The list the user actually edits. Old saved locations were grouped by
  // 主场景+实拍地, so ignore them unless they carry the new marker.
  const savedActualLocations = (cs.locationGroupingMode === "actual" && cs.locations && cs.locations.length > 0)
    ? cs.locations
    : null;
  const locations = useMemo(() => {
    if (!savedActualLocations) return autoLocations;
    const autoByActual = new Map(autoLocations.map((l) => [l.actualAddress, { sceneIds: l.sceneIds, sceneNames: l.sceneNames }]));
    const claimed = new Set(savedActualLocations.flatMap((l) => l.sceneIds || []));
    return savedActualLocations.map((loc) => {
      const auto = autoByActual.get(loc.actualAddress);
      const hasIds = (loc.sceneIds || []).length > 0;
      const fallback = hasIds ? null : (auto?.sceneIds || []).filter((id) => !claimed.has(id));
      if (fallback) fallback.forEach((id) => claimed.add(id));
      return {
        ...loc,
        sceneIds: hasIds ? loc.sceneIds : (fallback || []),
        sceneNames: (loc.sceneNames && loc.sceneNames.length > 0) ? loc.sceneNames : (auto?.sceneNames || []),
      };
    });
  }, [savedActualLocations, autoLocations]);
  const setLocations = (next) => {
    const autoByActual = new Map(autoLocations.map((l) => [l.actualAddress, { sceneIds: l.sceneIds, sceneNames: l.sceneNames }]));
    const claimed = new Set(next.flatMap((l) => l.sceneIds || []));
    const synced = next.map((loc) => {
      const auto = autoByActual.get(loc.actualAddress);
      const needIds = (loc.sceneIds || []).length === 0;
      const fallbackIds = needIds ? (auto?.sceneIds || []).filter((id) => !claimed.has(id)) : null;
      if (fallbackIds) fallbackIds.forEach((id) => claimed.add(id));
      return {
        ...loc,
        sceneIds: needIds ? (fallbackIds || []) : loc.sceneIds,
        sceneNames: (loc.sceneNames && loc.sceneNames.length > 0) ? loc.sceneNames : (auto?.sceneNames || []),
      };
    });
    patchCallSheet({ locations: synced, locationGroupingMode: "actual" });
  };

  // ----- Calculate driving distances --------------------------------
  // Per the user's reference screenshot: for EACH location, compute every
  // lodging's distance. For locations after the first, also compute the
  // 第一现场 → 此现场 transition.
  const recomputeDistances = async (locs = locations) => {
    if (locs.length === 0) {
      onToast({ message: "尚未识别到任何拍摄地", action: null });
      return;
    }
    if (!lodgingsView.length) {
      onToast({ message: "尚未配置驻地 — 请先添加", action: null });
      return;
    }
    const targetOf = (loc) => (loc.actualAddress || loc.mainName || "").trim();
    if (!targetOf(locs[0])) {
      onToast({ message: "第一拍摄地无效 — 请填写", action: null });
      return;
    }
    setCalcBusy(true);
    const ratio = profile.carRatio || 1.4;

    const callDir = async (origin, dest) => {
      try {
        const r = await fetch("/api/directions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ originVenue: origin, destVenue: dest, carRatio: ratio }),
        });
        const text = await r.text();
        let data;
        try { data = JSON.parse(text); } catch { return { error: `服务器返回非JSON (HTTP ${r.status})` }; }
        if (r.ok && data.ok) return { distance_km: data.distance_km, duration_minutes: data.adjusted_minutes, raw_minutes: data.duration_minutes, car_ratio: data.car_ratio };
        return { error: data.reason || `HTTP ${r.status}` };
      } catch (err) {
        return { error: String(err) };
      }
    };

    const hasValidLodging = (loc) => (loc.lodgingDistances || []).some((d) => d && !d.error);
    const hasValidTransition = (loc) => loc.transitionFromPrev && !loc.transitionFromPrev.error;

    const enriched = [];
    for (let i = 0; i < locs.length; i++) {
      const loc = locs[i];
      const dest = targetOf(loc);

      if (i === 0) {
        // 第1现场：驻地 → 第1现场；跳过已有有效数据的驻地
        const existingLdg = loc.lodgingDistances || [];
        const needsLodging = !hasValidLodging(loc);
        if (!needsLodging) {
          enriched.push(loc);
          continue;
        }
        const ldgDists = [];
        for (const ldg of lodgingsView) {
          const origin = (ldg.address || "").trim();
          if (!dest || !origin) { ldgDists.push(null); continue; }
          ldgDists.push(await callDir(origin, dest));
        }
        enriched.push({ ...loc, lodgingDistances: ldgDists, transitionFromPrev: null });
      } else {
        // 第N现场（N>1）：上一现场 → 此现场；跳过已有有效转场数据
        const prevTarget = targetOf(locs[i - 1]);
        const destChanged = loc.transitionFromPrev?.fromName !== locs[i - 1].mainName;
        if (hasValidTransition(loc) && !destChanged) {
          enriched.push(loc);
          continue;
        }
        let transition = null;
        if (dest && prevTarget && dest !== prevTarget) {
          const t = await callDir(prevTarget, dest);
          transition = { fromName: locs[i - 1].mainName, ...t };
        }
        enriched.push({ ...loc, lodgingDistances: [], transitionFromPrev: transition });
      }
    }
    setLocations(enriched);

    // Generate locationText from computed distances
    const zhOrdLocal = (n) => "一二三四五六七八九十".charAt(n) || String(n + 1);
    const lines = enriched.map((loc, i) => {
      const names = loc.sceneNames || (loc.sceneName ? [loc.sceneName] : []);
      const addr = loc.mainName || loc.actualAddress || "";
      const label = `第${zhOrdLocal(i)}拍摄现场`;
      let head = names.length
        ? `${label}: ${names.join(" / ")}（${addr}）`
        : `${label}: ${addr}`;
      const parts = [];
      if (i > 0 && loc.transitionFromPrev && !loc.transitionFromPrev.error) {
        const tr = loc.transitionFromPrev;
        const d = [];
        if (tr.distance_km != null) d.push(`${tr.distance_km}km`);
        if (tr.duration_minutes != null) d.push(`车程${tr.duration_minutes}分钟`);
        if (d.length) parts.push(`第${zhOrdLocal(i - 1)}现场转场${d.join(", ")}`);
      }
      (loc.lodgingDistances || []).forEach((ld, di) => {
        const ldg = lodgingsView[di];
        if (!ldg || !ld || ld.error) return;
        const d = [];
        if (ld.distance_km != null) d.push(`${ld.distance_km}km`);
        if (ld.duration_minutes != null) d.push(`车程${ld.duration_minutes}分钟`);
        const display = ldg.alias || ldg.name || "驻地";
        if (d.length) parts.push(`${display}距离拍摄现场${d.join(", ")}`);
      });
      if (parts.length) head += `（${parts.join("；")}）`;
      return head;
    });
    setCsField("locationText", lines.join("\n"));

    // Report failures
    const failedLocs = enriched.filter((loc) =>
      (loc.lodgingDistances || []).some((d) => d && d.error) ||
      (loc.transitionFromPrev && loc.transitionFromPrev.error)
    );
    if (failedLocs.length > 0) {
      const names = failedLocs.map((l) => l.mainName || l.actualAddress || "未知地址").join("、");
      onToast({ message: `⚠ 以下现场路程计算失败：${names}。地址过于模糊或无法定位，请在「编辑」中填写更精确的地址。`, action: null });
    } else {
      onToast({ message: "路程计算完成", action: null });
    }

    setCalcBusy(false);
  };

  // ----- Live preview from backend -----------------------------------
  const [preview, setPreview] = useState(null);
  const refreshPreview = async () => {
    if (!selectedGroupId) return;
    setPreviewBusy(true);
    try {
      const r = await fetch("/api/callsheet/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: selectedGroupId,
          subGroup: cs.subGroup || group?.subGroup || "",
          lodgings: lodgingsView,
          carRatio: profile.carRatio || 1.4,
          callSheet: cs,
          locations,
          day2GroupId: autoDay2GroupId || "",
        }),
      });
      const data = await r.json();
      if (r.ok && data.ok) setPreview(data);
      else onToast({ message: `预览失败: ${data.reason || ""}`, action: null });
    } catch (err) {
      onToast({ message: `预览失败: ${err}`, action: null });
    } finally {
      setPreviewBusy(false);
    }
  };

  // ----- Export ------------------------------------------------------
  const onExport = async () => {
    if (!selectedGroupId) {
      onToast({ message: "请先选择拍摄日", action: null });
      return;
    }
    setExporting(true);
    try {
      await fetch("/api/production_reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(productionReports || {}),
      });
      const r = await fetch("/api/callsheet/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: selectedGroupId,
          subGroup: cs.subGroup || group?.subGroup || "",
          lodgings: lodgingsView,
          carRatio: profile.carRatio || 1.4,
          callSheet: cs,
          locations,
          day2GroupId: autoDay2GroupId || "",
        }),
      });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
      await triggerDownload(data.filename);
      onToast({
        message: `已导出通告 → ${data.filename}`,
        action: {
          label: "打开所在文件夹",
          onClick: () => fetch("/api/open-folder", { method: "POST" }).catch(() => {}),
        },
      });
    } catch (err) {
      onToast({ message: `导出失败: ${err.message || err}`, action: null });
    } finally {
      setExporting(false);
    }
  };

  // ----- helpers for the lodging list rows ---------------------------
  const moveLodging = (i, dir) => {
    const next = [...lodgingsView];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    persistLodgings(next);
  };
  const updateLodging = (i, patch) => {
    const next = lodgingsView.map((l, idx) => idx === i ? { ...l, ...patch } : l);
    persistLodgings(next);
  };
  const removeLodging = (i) => persistLodgings(lodgingsView.filter((_, idx) => idx !== i));
  const addLodging = () => persistLodgings([...lodgingsView, { alias: "", address: "" }]);

  // ----- helpers for the location list rows --------------------------
  const updateLoc = (i, patch) => {
    setLocations(locations.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  };
  const removeLoc = (i) => setLocations(locations.filter((_, idx) => idx !== i));
  const addLoc = () => setLocations([...(locations || []), { mainName: "", actualAddress: "", sceneIds: [] }]);
  const resetLocs = () => patchCallSheet({ locations: null, locationGroupingMode: "actual" });  // back to auto
  const moveLoc = (fromIdx, toIdx) => {
    if (fromIdx === toIdx) return;
    const next = [...locations];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setLocations(next);
  };
  const [locDragIdx, setLocDragIdx] = useState(null);
  const [locDragOverIdx, setLocDragOverIdx] = useState(null);

  const zhOrd = (n) => "一二三四五六七八九十".charAt(n) || String(n + 1);
  const fmtDrive = (d) => {
    if (!d || d.error) return null;
    const base = `${d.distance_km != null ? d.distance_km + "km / " : ""}车程${d.duration_minutes}分钟`;
    if (d.raw_minutes != null && d.car_ratio != null && d.raw_minutes !== d.duration_minutes) {
      return `${base}（${d.raw_minutes}min × ${d.car_ratio} = ${d.duration_minutes}min）`;
    }
    return base;
  };

  const RouteVisual = () => {
    if (!locations.length) return null;
    const fmtLocName = (loc) => {
      const names = loc.sceneNames || (loc.sceneName ? [loc.sceneName] : []);
      const addr = loc.mainName || loc.actualAddress || "—";
      if (!names.length) return addr;
      return `${names.join(" / ")}（${addr}）`;
    };
    return (
      <div className="cs-dist-blocks">
        {locations.map((loc, i) => {
          const transition = loc.transitionFromPrev;
          const ldists = loc.lodgingDistances || [];
          return (
            <div key={i} className="cs-dist-block">
              <div className="cs-dist-title">
                <span className="ord">第{zhOrd(i)}现场</span>
                <span>{fmtLocName(loc)}</span>
              </div>
              <div className="cs-dist-tags">
                {i > 0 && transition && !transition.error && (
                  <span className="cs-dist-tag transition">
                    🚙 第{zhOrd(i - 1)}现场转场 {fmtDrive(transition)}
                  </span>
                )}
                {i > 0 && transition && transition.error && (
                  <span className="cs-dist-tag err">转场: {transition.error}</span>
                )}
                {ldists.map((d, di) => {
                  const ldg = lodgingsView[di];
                  if (!ldg) return null;
                  if (!d || d.error) return (
                    <span key={di} className="cs-dist-tag err">
                      {ldg.alias || ldg.name || "驻地"}: 失败
                    </span>
                  );
                  return (
                    <span key={di} className="cs-dist-tag ok">
                      {ldg.alias || ldg.name || "驻地"} {fmtDrive(d)}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="view-root cs-view">
      {/* ───── TOP BAR ───── */}
      <div className="cs-top-bar">
        <div className="cs-top-bar-group">
          <label>📅 拍摄日期</label>
          <div style={{display:"flex",alignItems:"center",gap:6}}>
            <input
              type="date"
              value={selectedDate || ""}
              onChange={(e) => setSelectedDate(e.target.value)}
              style={{height:30,padding:"0 8px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,background:"var(--surface)",color:"var(--ink)"}}
            />
            {selectedDate && (() => {
              const WD = ["日","一","二","三","四","五","六"];
              const d = new Date(selectedDate + "T00:00:00");
              const wd = WD[d.getDay()];
              return <span style={{fontSize:12,color:"var(--ink-3)",whiteSpace:"nowrap"}}>
                周{wd}{dayNum != null ? `  第${dayNum}天` : ""}
              </span>;
            })()}
          </div>
        </div>
        {selectedDate && groupsForDate.length > 1 && (
          <div className="cs-top-bar-group">
            <label>🎬 组别</label>
            <select value={selectedGroupId} onChange={(e) => setSelectedGroupId(e.target.value)}>
              {groupsForDate.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.subGroup || "(未分组)"} · {(g.sceneIds || []).length} 场
                  {g.note ? ` · ${g.note}` : ""}
                </option>
              ))}
            </select>
          </div>
        )}
        {selectedDate && groupsForDate.length === 1 && (
          <div className="cs-top-bar-group">
            <label>🎬 组别</label>
            <span className="cs-group-badge">{groupsForDate[0].subGroup || "全组"} · {(groupsForDate[0].sceneIds || []).length} 场</span>
          </div>
        )}
        <div className="cs-top-bar-group">
          <label>系数 ×{(profile.carRatio || 1.4)}</label>
          <input
            type="number"
            step="0.1"
            min="1"
            max="3"
            value={profile.carRatio || 1.4}
            onChange={(e) => persistCarRatio(e.target.value)}
          />
        </div>
        <div className="cs-top-bar-actions">
          <button className="icon-btn" onClick={() => setShowLodgingMgr(true)}>
            🏨 驻地管理
          </button>
          <button className="icon-btn" onClick={() => setShowSettings(true)}>
            ⚙ 项目设置
          </button>
          <button className="icon-btn" onClick={() => { refreshPreview(); setShowPreview(true); }} disabled={previewBusy || !selectedGroupId}>
            {previewBusy ? "加载中…" : "👁 预览通告"}
          </button>
          <button className="icon-btn primary" onClick={onExport} disabled={exporting || !selectedGroupId}>
            {exporting ? "导出中…" : "📥 导出通告 xlsx"}
          </button>
        </div>
      </div>

      <div className="cs-grid">
        {/* ───── LEFT: form ───── */}
        <div className="cs-col-left">
          {/* 1. 拍摄预告（明日） */}
          <div className="cs-section">
            <div className="cs-section-title">
              <span className="cs-section-num">1</span>拍摄预告（明日）
              <span className="cs-section-hint-inline">
                {autoDay2GroupId
                  ? (() => {
                      const g = sortedGroups.find((x) => x.id === autoDay2GroupId);
                      return g ? `${formatDateCN(g.date)} · ${g.subGroup || "全组"}` : "下一拍摄日";
                    })()
                  : nextDayInfo
                    ? `${formatDateCN(nextDayInfo.date)} 无同组排期`
                    : "无后续排期"}
              </span>
            </div>
            {autoDay2GroupId ? (() => {
              const day2Group = sortedGroups.find((g) => g.id === autoDay2GroupId);
              if (!day2Group) return <div className="cs-section-hint">未找到下一天排期。</div>;
              const day2Rows = (day2Group.sceneIds || [])
                .map((sid) => master.rows.find((r) => r.id === sid))
                .filter((r) => r && !r.discarded);
              const day2Scenes = day2Rows.map((r) => {
                const f = r.fields || {};
                return `${f.ji || ""}-${f.chang || ""} ${f.scene || ""} ${f.tod || ""} ${f.io || ""}`;
              });
              const day2Locations = [...new Set(day2Rows.map((r) => (r.fields || {}).location).filter(Boolean))];
              return (
                <div className="cs-day2-preview">
                  <div className="cs-day2-meta">
                    <span className="cs-day2-date">{formatDateCN(day2Group.date)}</span>
                    <span className="cs-day2-sub">{day2Group.subGroup || "全组"}</span>
                    <span className="cs-day2-count">{day2Rows.length} 场</span>
                    {day2Locations.length > 0 && (
                      <span className="cs-day2-locs">📍 {day2Locations.join("、")}</span>
                    )}
                  </div>
                  <div className="cs-day2-scenes">
                    {day2Scenes.slice(0, 10).map((s, i) => (
                      <div key={i} className="cs-day2-scene-row">{s}</div>
                    ))}
                    {day2Scenes.length > 10 && <div className="cs-day2-scene-row cs-muted">…共 {day2Scenes.length} 场</div>}
                  </div>
                </div>
              );
            })() : (
              <div className="cs-section-hint">
                {nextDayInfo
                  ? `${formatDateCN(nextDayInfo.date)} 有排期（${nextDayInfo.groups.map((g) => g.subGroup || "全组").join("、")}），但无当前组别的排期，预告不生成。`
                  : "当前日期之后没有更多排期。"}
              </div>
            )}
          </div>
          {/* 2. 驻地信息 — 简要展示，详细编辑在弹窗 */}
          <div className="cs-section">
            <div className="cs-section-title">
              <span className="cs-section-num">2</span>驻地信息
              <span className="cs-section-hint-inline">
                {lodgingsView.length} 个驻地已配置
              </span>
              <button className="cs-link" onClick={() => setShowLodgingMgr(true)}>编辑驻地</button>
            </div>
            {lodgingsView.length === 0 && (
              <div className="cs-section-hint">尚未配置驻地。点击上方「驻地管理」添加。</div>
            )}
            {lodgingsView.length > 0 && (
              <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
                {lodgingsView.map((ldg, i) => (
                  <span key={i} className="route-calc-tag lodging">
                    {ldg.alias || `驻地${i+1}`}
                    <span style={{opacity:0.6,fontSize:11,marginLeft:4}}>{(ldg.address || "").slice(0, 20)}</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* 3. 拍摄现场 + 行程预览（左右布局） */}
          <div className="cs-section cs-section-locations-panel">
            {/* 左栏：现场管理 */}
            <div className="cs-locations-left">
              <div className="cs-section-title" style={{marginBottom: 10}}>
                <span className="cs-section-num">3</span>拍摄现场
                <span className="cs-section-hint-inline">拖拽可调整顺序</span>
                <button className="cs-link" onClick={resetLocs} title="按当前大计划重新自动识别">↻ 重新识别</button>
              </div>
              {locations.length === 0 && (
                <div className="cs-section-hint">尚无拍摄现场。点击下方按钮添加。</div>
              )}
              <div className="cs-location-cards">
                {locations.map((loc, i) => {
                  const ldists = loc.lodgingDistances || [];
                  const transition = loc.transitionFromPrev;
                  const isDragging = locDragIdx === i;
                  const isDragOver = locDragOverIdx === i && locDragIdx !== i;
                  return (
                    <div
                      key={i}
                      className={`cs-loc-card${isDragging ? " cs-loc-card--dragging" : ""}${isDragOver ? " cs-loc-card--dragover" : ""}`}
                      draggable
                      onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; setLocDragIdx(i); }}
                      onDragEnd={() => { setLocDragIdx(null); setLocDragOverIdx(null); }}
                      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setLocDragOverIdx(i); }}
                      onDragLeave={() => setLocDragOverIdx(null)}
                      onDrop={(e) => { e.preventDefault(); if (locDragIdx != null) moveLoc(locDragIdx, i); setLocDragIdx(null); setLocDragOverIdx(null); }}
                    >
                      <div className="cs-loc-card-header">
                        <span className="cs-loc-drag-handle" title="拖拽排序">⠿</span>
                        <span className="cs-loc-ordinal">第{i + 1}现场</span>
                        <span className="name">
                          {(() => {
                            const names = loc.sceneNames || (loc.sceneName ? [loc.sceneName] : []);
                            const addr = loc.mainName || loc.actualAddress || "(未命名)";
                            if (!names.length) return addr;
                            return `${names.join(" / ")}（${addr}）`;
                          })()}
                        </span>
                        <div className="card-actions">
                          <button onClick={() => { setEditingLocIdx(i); setShowRouteCalc(true); }}>编辑</button>
                          <button onClick={() => removeLoc(i)}>✕</button>
                        </div>
                      </div>
                      <div className="cs-loc-card-dists">
                        {i > 0 && transition && !transition.error && (
                          <span className="cs-dist-tag transition">
                            {transition.fromName || `第${i}现场`}转场 {fmtDrive(transition)}
                          </span>
                        )}
                        {i > 0 && transition && transition.error && (
                          <span className="cs-dist-tag err" title={transition.error}>
                            转场失败 ⚠ {_distErrHint(transition.error)}
                          </span>
                        )}
                        {ldists.map((d, di) => {
                          const ldg = lodgingsView[di];
                          if (!ldg || !d) return null;
                          if (d.error) return (
                            <span key={di} className="cs-dist-tag err" title={d.error}>
                              {ldg.alias || "驻地"}: 失败 ⚠ {_distErrHint(d.error)}
                            </span>
                          );
                          return (
                            <span key={di} className="cs-dist-tag ok">
                              {ldg.alias || "驻地"} → {fmtDrive(d)}
                            </span>
                          );
                        })}
                        {ldists.length === 0 && !transition && (
                          <span className="cs-dist-tag warn">未计算距离 — 点击「刷新行程」</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <button
                className="icon-btn"
                style={{marginTop: 8}}
                onClick={() => { setEditingLocIdx(null); setShowRouteCalc(true); }}
              >
                + 添加现场
              </button>
            </div>

            {/* 右栏：行程预览 */}
            <div className="cs-locations-right">
              <div className="cs-section-title" style={{marginBottom: 10}}>
                <span className="cs-section-num">4</span>行程预览
                <button className="cs-link"
                  onClick={recomputeDistances}
                  disabled={calcBusy || !lodgingsView.length || !locations.length}>
                  {calcBusy ? "计算中…" : "🔄 刷新行程"}
                </button>
              </div>
              <RouteVisual />
              <textarea
                className="cs-route-text"
                rows={Math.max(4, locations.length * 2 + 1)}
                placeholder="点「🔄 刷新行程」自动生成 / 也可直接手动编辑"
                value={cs.locationText != null ? cs.locationText : (preview?.day1?.routeText || "")}
                onChange={(e) => setCsField("locationText", e.target.value)}
              />
            </div>
          </div>

          {/* 5. 当天信息 */}
          <div className="cs-section">
            <div className="cs-section-title">
              <span className="cs-section-num">5</span>当天信息
              {(() => {
                const WD = ["日","一","二","三","四","五","六"];
                const curGrp = sortedGroups.find((g) => g.id === selectedGroupId);
                const parts = [];
                if (selectedDate) {
                  const d = new Date(selectedDate + "T00:00:00");
                  parts.push(formatDateCN(selectedDate));
                  parts.push("周" + WD[d.getDay()]);
                }
                if (dayNum != null) parts.push(`第${dayNum}天`);
                if (curGrp?.subGroup) parts.push(`[${curGrp.subGroup}]`);
                return parts.length > 0
                  ? <span className="cs-section-hint-inline">{parts.join("  ·  ")}</span>
                  : null;
              })()}
            </div>
            <div className="cs-form">
              <div className="cs-field cs-field-wide">
                <label>项目名称</label>
                <input
                  type="text"
                  placeholder="项目名称"
                  value={profile?.projectName || ""}
                  onChange={async (e) => {
                    const v = e.target.value;
                    try { await fetch("/api/profile", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({projectName:v})}); } catch(_) {}
                    setProfile((p) => ({...(p||{}), projectName: v}));
                  }}
                />
              </div>
              <div className="cs-field cs-field-wide">
                <label>通告单标题</label>
                {(() => {
                  const WD = ["日","一","二","三","四","五","六"];
                  const autoTitle = [
                    profile?.projectName || "",
                    selectedDate ? (() => { const d = new Date(selectedDate+"T00:00:00"); return `${formatDateCN(selectedDate)} 周${WD[d.getDay()]}`; })() : "",
                    dayNum != null ? `第${dayNum}天` : "",
                  ].filter(Boolean).join("   ");
                  const locked = !!cs.noticeTitleLocked;
                  const displayVal = cs.noticeTitle || autoTitle;
                  return (
                    <div>
                      <div style={{display:"flex",gap:6,alignItems:"center"}}>
                        <input
                          type="text"
                          placeholder={autoTitle}
                          value={cs.noticeTitle || ""}
                          readOnly={locked}
                          style={{flex:1, background: locked ? "var(--bg-shade)" : undefined, color: locked ? "var(--ink-3)" : undefined}}
                          onChange={(e) => setCsField("noticeTitle", e.target.value)}
                        />
                        <button
                          className={"cs-lock-btn" + (locked ? " locked" : "")}
                          title={locked ? "点击解锁标题" : "点击锁定标题（防止自动覆盖）"}
                          onClick={() => setCsField("noticeTitleLocked", !locked)}
                        >{locked ? "🔒" : "🔓"}</button>
                      </div>
                      <div className="cs-title-preview">{displayVal}</div>
                    </div>
                  );
                })()}
              </div>
              <div className="cs-field cs-field-wide">
                <label>出发时间（覆盖项目默认）</label>
                <input
                  type="text"
                  placeholder="导演09:00 大队08:15 视效08:15 ..."
                  value={cs.departure || ""}
                  onChange={(e) => setCsField("departure", e.target.value)}
                />
              </div>
              <div className="cs-field cs-field-wide">
                <label>天气 / 日出日落</label>
                <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}>
                  <input type="text" placeholder="天气预报" value={cs.weather || ""} onChange={(e) => setCsField("weather", e.target.value)} style={{flex:"2 1 160px",minWidth:120}} />
                  <div style={{display:"flex",alignItems:"center",gap:4,flex:"0 0 auto"}}>
                    <span style={{fontSize:12,color:"var(--ink-3)",whiteSpace:"nowrap"}}>🌅 日出</span>
                    <input type="text" placeholder="06:00" value={cs.sunrise || ""} onChange={(e) => setCsField("sunrise", e.target.value)} style={{width:68}} />
                  </div>
                  <div style={{display:"flex",alignItems:"center",gap:4,flex:"0 0 auto"}}>
                    <span style={{fontSize:12,color:"var(--ink-3)",whiteSpace:"nowrap"}}>🌇 日落</span>
                    <input type="text" placeholder="18:30" value={cs.sunset || ""} onChange={(e) => setCsField("sunset", e.target.value)} style={{width:68}} />
                  </div>
                  <button className="icon-btn" onClick={async () => {
                    const loc = (locations[0]?.actualAddress || locations[0]?.mainName || "").trim();
                    if (!loc) { onToast({message:"请先添加拍摄现场",action:null}); return; }
                    try {
                      const r = await fetch("/api/weather", {
                        method: "POST",
                        headers: {"Content-Type": "application/json"},
                        body: JSON.stringify({venue: loc, date: selectedDate}),
                      });
                      const data = await r.json();
                      if (data.ok) {
                        const toHHMM = (s) => { if (!s) return ""; const m = String(s).match(/(\d{1,2}:\d{2})/); return m ? m[1].padStart(5,"0") : s; };
                        patchCallSheet({
                          weather: data.summary || "",
                          sunrise: toHHMM(data.sunrise),
                          sunset: toHHMM(data.sunset),
                        });
                        onToast({message:`天气已加载: ${data.summary || ""}`,action:null});
                      } else {
                        onToast({message:`天气加载失败: ${data.reason || ""}`,action:null});
                      }
                    } catch(err) { onToast({message:`天气加载失败: ${err}`,action:null}); }
                  }} disabled={!selectedDate || !locations.length}>
                    🌤 加载天气
                  </button>
                </div>
              </div>
              <div className="cs-field cs-field-wide">
                <label>特约及群演服化时间</label>
                <textarea
                  rows={2}
                  placeholder="特约13人：丛警姐妹8人、男客5人…&#10;群众12人：前景5人KTV服务员…"
                  value={cs.extras || ""}
                  onChange={(e) => setCsField("extras", e.target.value)}
                  style={{resize:"vertical",minHeight:40}}
                />
              </div>
              <div className="cs-field">
                <label>道具车时间/提示</label>
                <input
                  type="text"
                  placeholder="如：道具车07:00出发"
                  value={cs.props || ""}
                  onChange={(e) => setCsField("props", e.target.value)}
                />
              </div>
              <div className="cs-field">
                <label>其他提示（覆盖默认）</label>
                <input
                  type="text"
                  value={cs.otherHints || ""}
                  onChange={(e) => setCsField("otherHints", e.target.value)}
                />
              </div>
              <div className="cs-field">
                <label>特殊提示（覆盖默认）</label>
                <input
                  type="text"
                  value={cs.specialHints || ""}
                  onChange={(e) => setCsField("specialHints", e.target.value)}
                />
              </div>
              <div className="cs-field">
                <label>制表时间</label>
                <input
                  type="date"
                  value={cs.tableDate || new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setCsField("tableDate", e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

      </div>

      {showPreview && (
        <div className="modal-backdrop" onClick={() => setShowPreview(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{minWidth:"80vw",maxWidth:"95vw",maxHeight:"92vh",overflow:"hidden",display:"flex",flexDirection:"column",padding:0}}>
            <div className="cs-preview-head" style={{padding:"12px 16px",borderBottom:"1px solid var(--border)",flexShrink:0}}>
              <span>通告预览</span>
              <div className="cs-preview-tools">
                <button className="cs-link" onClick={() => bumpPreviewScale(-0.08)} disabled={previewScale <= 0.5}>-</button>
                <span className="cs-preview-scale">{Math.round(previewScale * 100)}%</span>
                <button className="cs-link" onClick={() => bumpPreviewScale(0.08)} disabled={previewScale >= 1}>+</button>
                <button className="cs-link" onClick={() => setPreviewScale(1)} disabled={previewScale === 1}>100%</button>
                <button className="cs-link" onClick={refreshPreview} disabled={previewBusy}>
                  {previewBusy ? "刷新中…" : "↻ 刷新"}
                </button>
              </div>
              <button className="icon-btn" onClick={() => setShowPreview(false)} style={{marginLeft:8,fontSize:16,padding:"2px 6px"}}>✕</button>
            </div>
            <div style={{flex:1,overflow:"auto",padding:"16px"}}>
              {!preview && <div className="cs-preview-empty">— 加载中 —</div>}
              {preview && (
                <div
                  className={`cs-preview-pages ${supportsPreviewZoom ? "cs-preview-pages-zoom" : "cs-preview-pages-scale"}`.trim()}
                  style={supportsPreviewZoom ? { zoom: previewScale } : { "--cs-preview-scale": previewScale }}
                >
                  <CallSheetPreviewBlock
                    day={preview.day1}
                    title={preview.day1?.date}
                    profile={profile}
                    roleSchedule={roleSchedule}
                    rowsById={rowsById}
                    callSheet={cs}
                    productionReport={{...dayPR, dayNum}}
                    pageKind="day1"
                  />
                  {preview.day2 && (
                    <div style={{marginTop:16,borderTop:"2px dashed #93c5fd",paddingTop:12}}>
                      <CallSheetPreviewBlock
                        day={preview.day2}
                        title={preview.day2?.date ? `${preview.day2.date} 拍摄预告` : "拍摄预告"}
                        profile={profile}
                        roleSchedule={roleSchedule}
                        rowsById={rowsById}
                        callSheet={{}}
                        productionReport={{}}
                        pageKind="day2"
                        minimal
                      />
                    </div>
                  )}
                  <CallSheetFooterBlock
                    profile={profile}
                    totalCols={6 + 1 + ((profile?.columns || []).filter(c => c.type === "role").length) + 8}
                    tableDate={cs.tableDate || null}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showSettings && (
        <CallSheetSettings
          profile={profile}
          onClose={() => setShowSettings(false)}
          onSave={async (patch) => {
            try {
              const r = await fetch("/api/profile", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(patch),
              });
              const data = await r.json();
              if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
              setProfile({ ...profile, ...patch });
              onToast({ message: "项目设置已保存", action: null });
              setShowSettings(false);
            } catch (err) {
              onToast({ message: `保存失败: ${err.message || err}`, action: null });
            }
          }}
        />
      )}

      {showRouteCalc && (
        <RouteCalculatorModal
          locationIndex={editingLocIdx != null ? editingLocIdx : locations.length}
          lodgings={lodgingsView}
          sceneLocationMap={sceneLocationMap}
          dayLocations={locations}
          carRatio={profile.carRatio || 1.4}
          initialOrigins={editingLocIdx != null ? (() => {
            const loc = locations[editingLocIdx];
            if (!loc) return [];
            if (editingLocIdx === 0) {
              return lodgingsView.map((l, i) => ({ id: `lodging::${i}`, type: "lodging", name: l.alias || `驻地${i+1}`, address: l.address }));
            } else {
              const prevLoc = locations[editingLocIdx - 1];
              if (!prevLoc) return [];
              return [{ id: `loc::${prevLoc.actualAddress || prevLoc.mainName}`, type: "location", name: prevLoc.mainName || prevLoc.actualAddress, address: prevLoc.actualAddress || prevLoc.mainName }];
            }
          })() : lodgingsView.map((l, i) => ({ id: `lodging::${i}`, type: "lodging", name: l.alias || `驻地${i+1}`, address: l.address }))}
          initialDest={editingLocIdx != null ? (() => {
            const loc = locations[editingLocIdx];
            if (!loc) return null;
            return { id: `loc::${loc.actualAddress || loc.mainName}`, type: "location", name: loc.mainName || loc.actualAddress, address: loc.actualAddress || loc.mainName };
          })() : null}
          onSave={(newLoc) => {
            let next;
            if (editingLocIdx != null) {
              next = locations.map((l, i) => i === editingLocIdx ? { ...l, ...newLoc } : l);
            } else {
              next = [...(locations || []), newLoc];
            }
            setLocations(next);
            setShowRouteCalc(false);
            setEditingLocIdx(null);
            // Auto-recompute distances with the updated list
            if (lodgingsView.length > 0) recomputeDistances(next);
          }}
          onClose={() => { setShowRouteCalc(false); setEditingLocIdx(null); }}
        />
      )}

      {showLodgingMgr && (
        <div className="modal-backdrop" onClick={() => setShowLodgingMgr(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{minWidth: 480, maxWidth: 600}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
              <h3 style={{margin:0,fontSize:15}}>驻地管理</h3>
              <button className="icon-btn" onClick={() => setShowLodgingMgr(false)} style={{fontSize:16,padding:"2px 6px"}}>✕</button>
            </div>
            <div className="cs-card-list">
              {lodgingsView.map((ldg, i) => (
                <div key={i} className="cs-lodging-card">
                  <div className="cs-card-num">{i + 1}</div>
                  <div className="cs-card-body">
                    <div className="cs-card-body-row">
                      <input
                        type="text"
                        placeholder="别名（如：演员驻地）"
                        value={ldg.alias || ""}
                        onChange={(e) => updateLodging(i, { alias: e.target.value })}
                        style={{ flex: "0 0 180px" }}
                      />
                      <LodgingAddressInput
                        value={ldg.address || ""}
                        confirmed={!!ldg.confirmed}
                        onCommit={(addr, isConfirmed) => updateLodging(i, { address: addr, confirmed: isConfirmed })}
                      />
                    </div>
                  </div>
                  <div className="cs-card-actions">
                    <button className="cs-card-move" onClick={() => moveLodging(i, -1)} disabled={i === 0}>▲</button>
                    <button className="cs-card-move" onClick={() => moveLodging(i, +1)} disabled={i === lodgingsView.length - 1}>▼</button>
                    <button className="cs-card-del" onClick={() => removeLodging(i)} title="删除">✕</button>
                  </div>
                </div>
              ))}
            </div>
            <button className="icon-btn" style={{marginTop:10}} onClick={addLodging}>+ 添加驻地</button>
          </div>
        </div>
      )}
    </div>
  );
}

function CallSheetPreviewBlock({ day, title, profile, roleSchedule, rowsById, callSheet, productionReport, pageKind, minimal }) {
  if (!day) return null;
  const crew = day.crewMembers || [];
  const deps = day.departures || [];
  const segments = day.segments || [];
  const zhOrd = (n) => "一二三四五六七八九十".charAt(n) || String(n + 1);
  const roleEntries = (roleSchedule?.roles || []);
  const roleMap = new Map(roleEntries.map((r) => [r.label, r]));
  const allRoleColumns = (profile?.columns || []).filter((c) => c.type === "role");
  const roleColumns = useMemo(() => {
    const usedRoleIds = new Set();
    for (const seg of segments) {
      for (const sid of (seg.sceneIds || [])) {
        const row = rowsById?.get(sid);
        if (!row) continue;
        const f = row.fields || {};
        for (const col of allRoleColumns) {
          if (f[col.id]) usedRoleIds.add(col.id);
        }
      }
    }
    return allRoleColumns.filter((c) => usedRoleIds.has(c.id));
  }, [segments, rowsById, allRoleColumns]);
  const totalPages = segments.reduce((acc, seg) => acc + ((seg.pages || 0)), 0);
  const dayNum = productionReport?.dayNum || null;
  const weekday = (() => {
    if (!day?.date) return "";
    const d = new Date(day.date.replace(/-/g, "/"));
    if (Number.isNaN(d.getTime())) return "";
    return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getDay()];
  })();
  const weatherText = callSheet?.weather || productionReport?.forecastWeather || productionReport?.actualWeather || "";
  const departureText = callSheet?.departure || deps.map((d) => `${(d.group || "").trim()} ${(d.time || "").trim()}`.trim()).filter(Boolean).join("  ");
  const totalCols = 6 + (minimal ? 0 : 1) + roleColumns.length + 8;

  return (
    <div className={`cs-xls-page ${pageKind || ""}`.trim()}>
      <table className="cs-xls-tbl" cellSpacing="0" cellPadding="0">
        <colgroup>
          <col className="cs-col-a" />
          <col className="cs-col-b" />
          <col className="cs-col-c" />
          <col className="cs-col-d" />
          <col className="cs-col-e" />
          <col className="cs-col-f" />
          {!minimal && <col className="cs-col-g" />}
          {roleColumns.map((_, i) => <col key={i} className="cs-col-role" />)}
          <col className="cs-col-al" />
          <col className="cs-col-am" />
          <col className="cs-col-an" />
          <col className="cs-col-ao" />
          <col className="cs-col-ap" />
          <col className="cs-col-aq" />
          <col className="cs-col-ar" />
          <col className="cs-col-as" />
        </colgroup>
        <tbody>
          {!minimal && (<Fragment>
          {/* Row 2: Title — centered */}
          <tr className="cs-xls-r-title">
            <td colSpan={totalCols}>
              {(() => {
                if (callSheet?.noticeTitle) return callSheet.noticeTitle;
                const raw = day.projectName || "—";
                const name = raw.startsWith("《") && raw.endsWith("》") ? raw.slice(1, -1) : raw;
                return `《${name}》 预备通告单  ${title || day.date || ""}  ${weekday}  ${dayNum != null ? `第${dayNum}天` : ""}`;
              })()}
            </td>
          </tr>
          {/* Row 3: Director line */}
          <tr className="cs-xls-r-crew">
            <td colSpan={totalCols}>
              {profile?.crew?.crewLine || (() => {
                const parts = [];
                if (profile?.crew?.director) parts.push(`导演：${profile.crew.director}`);
                if (profile?.crew?.dop) parts.push(`摄影指导：${profile.crew.dop}`);
                if (profile?.crew?.artDirector) parts.push(`美术指导：${profile.crew.artDirector}`);
                if (profile?.crew?.stylingDirector) parts.push(`造型指导：${profile.crew.stylingDirector}`);
                return parts.join("    ") || "";
              })()}
            </td>
          </tr>
          {/* Row 4: Departure + stats + weather */}
          <tr className="cs-xls-r-dep">
            <td colSpan={totalCols}>
              出发时间：【{departureText || ""}】 &nbsp; 拍摄内容：{day.sceneCount || 0}场/{pageDisp(totalPages)}页{weatherText ? <Fragment> &nbsp; 天气预报：{weatherText}</Fragment> : null}{callSheet?.sunrise ? <Fragment> &nbsp; 日出：{callSheet.sunrise}</Fragment> : null}{callSheet?.sunset ? <Fragment> &nbsp; 日落：{callSheet.sunset}</Fragment> : null}
            </td>
          </tr>
          {/* Row 5: scheduleNote (A-F) + 角色 label + role names (vertical) + crew phones (AB-AI) */}
          <tr className="cs-xls-r-roles">
            <td colSpan={6} rowSpan={2} className="cs-xls-td-schedule-note">
              {callSheet?.scheduleNote || profile?.crew?.scheduleNote || ""}
            </td>
            <td className="cs-xls-td-g-label">角色</td>
            {roleColumns.map((col, i) => (
              <td key={i} className="cs-xls-td-role-v">{col.label}</td>
            ))}
            <td colSpan={8} rowSpan={3} className="cs-xls-td-crew-phones">
              {profile?.crew?.crewPhones
                ? profile.crew.crewPhones.split("\n").map((line, i) => <div key={i}>{line}</div>)
                : crew.map((m, i) => (
                    <span key={i} className="cs-xls-crew-item">{m.role}：{m.name}{m.phone ? ` ${m.phone}` : ""}</span>
                  ))
              }
            </td>
          </tr>
          {/* Row 6: 演员 label + actor names (vertical) */}
          <tr className="cs-xls-r-roles">
            <td className="cs-xls-td-g-label">演员</td>
            {roleColumns.map((col, i) => {
              const actor = roleMap.get(col.label)?.actor || "";
              return <td key={i} className="cs-xls-td-role-v">{actor}</td>;
            })}
          </tr>
          {/* Row 7: 特约及群演 + 化妆地点 + per-role empty */}
          <tr className="cs-xls-r-info">
            <td className="cs-xls-td-info-label">特约及群演<br/>服化时间</td>
            <td colSpan={5}>{callSheet?.extras || ""}</td>
            <td className="cs-xls-td-g-label">化妆<br/>地点</td>
            {roleColumns.map((_, i) => <td key={i} className="cs-xls-td-role-cell"></td>)}
          </tr>
          {/* Row 8: 道具车时间 + 化妆时间 + per-role empty + tail空 */}
          <tr className="cs-xls-r-info">
            <td className="cs-xls-td-info-label">道具车时间<br/>提示</td>
            <td colSpan={5}>{callSheet?.props || ""}</td>
            <td className="cs-xls-td-g-label">化妆<br/>时间</td>
            {roleColumns.map((_, i) => <td key={i} className="cs-xls-td-role-cell"></td>)}
            <td colSpan={8}></td>
          </tr>
          </Fragment>)}
          {minimal && (
            <tr className="cs-xls-r-title">
              <td colSpan={totalCols}>明日拍摄预告  {day?.date || title || ""}</td>
            </tr>
          )}
          {/* Row 9: Column headers */}
          <tr className="cs-xls-r-colhead">
            <td>集-场</td>
            <td>场景名称</td>
            <td>光景</td>
            <td>内外</td>
            <td>页数</td>
            <td>主要内容</td>
            {!minimal && <td className="cs-xls-td-g-label">交妆<br/>时间</td>}
            {roleColumns.map((col, i) => (
              <td key={i} className="cs-xls-td-role-v">{col.abbrev || col.label.charAt(0)}</td>
            ))}
            <td>特约</td>
            <td>群演</td>
            <td>服装提示</td>
            <td>化妆提示</td>
            <td>道具提示</td>
            <td>特殊部门</td>
            <td>特拍提示</td>
            <td>备注</td>
          </tr>
          {/* Scene rows grouped by location */}
          {segments.map((seg, segIdx) => {
            const sceneRows = (seg.sceneIds || []).map((sid) => rowsById?.get(sid)).filter(Boolean);
            return (
              <Fragment key={segIdx}>
                {!minimal && (
                  <tr className="cs-xls-r-loc-banner">
                    <td colSpan={totalCols}>{seg.text || `第${zhOrd(segIdx)}拍摄现场：${seg.mainName || "—"}`}</td>
                  </tr>
                )}
                {sceneRows.map((row, ri) => {
                  const f = row.fields || {};
                  const ji = f.ji;
                  const chang = f.chang;
                  const label = (ji != null && ji !== "" && ji !== 0) ? `${ji}-${chang || ""}` : (chang != null ? String(chang) : "");
                  return (
                    <tr key={row.id || ri} className="cs-xls-r-scene">
                      <td>{label}</td>
                      <td>{f.scene || ""}</td>
                      <td>{f.tod || ""}</td>
                      <td>{f.io || ""}</td>
                      <td>{f.pages ? pageDisp(f.pages) : ""}</td>
                      <td>{f.summary || ""}</td>
                      {!minimal && <td></td>}
                      {roleColumns.map((col, ci) => (
                        <td key={ci} className="cs-xls-td-role-cell">{f[col.id] || ""}</td>
                      ))}
                      <td>{f.extra_cast || ""}</td>
                      <td>{f.background || ""}</td>
                      <td>{f.costume_notes || ""}</td>
                      <td>{f.makeup_notes || ""}</td>
                      <td>{f.props_notes || ""}</td>
                      <td>{f.special_dept || ""}</td>
                      <td>{f.special_shoot || ""}</td>
                      <td>{f.shoot_notes || ""}</td>
                    </tr>
                  );
                })}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const DEFAULT_NOTICE_NOTES = [
  "★ 如有问题请务必前一晚与导演部门沟通，杜绝将问题拖延至现场，以免影响拍摄进度；另：各部门请做好通告工作准备齐全所需物品！",
  "★ 制片部门安排好演员休息区，梳化服工作区！各部门注意拍摄环境卫生，控制音量，切勿到处吸烟，注意剧组公众形象，佩戴好工作证及口罩 ！",
  "★ 遇内景及路程较远的场景，大型箱车、灯光部门、制片部门自行安排提前出发；如遇新的场景，请外联老师提前告知现场制片及车管行车路线 ！",
  "★ 演员出发时间若有调整以现场进度为准,拍摄顺序根据现场拍摄情况调配及通知 ！",
  "★请制片部门准备好防雨用具及黑布，绿布，风扇，如需吊车请与现场制片联系 ！",
];

function CallSheetFooterBlock({ profile, totalCols, tableDate }) {
  const walkie = profile?.walkieChannels ||
    "对讲机频道：导演组01  摄影组02  移动组03  灯光组04  录音组05  梳化组06  服装组07  道具组08  动作组09  视效组10  飞车特组11  烟火组12  备用13  备用14  备用15  制片组16";
  const notes = (Array.isArray(profile?.crew?.noticeNotes) && profile.crew.noticeNotes.some(Boolean))
    ? profile.crew.noticeNotes
    : DEFAULT_NOTICE_NOTES;
  const tabtime = tableDate
    ? tableDate.replace(/-/g, "/")
    : new Date().toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
  const noteBodyCols = Math.max(1, totalCols - 4); // 1 (备注label) + noteBody + 3 (制表时间)
  return (
    <div className="cs-xls-page cs-xls-footer">
      <table className="cs-xls-tbl" cellSpacing="0" cellPadding="0">
        <tbody>
          <tr className="cs-xls-r-walkie">
            <td colSpan={totalCols} className="cs-xls-td-walkie">{walkie}</td>
          </tr>
          {notes.map((line, i) => (
            <tr key={i} className="cs-xls-r-note">
              {i === 0 && <td rowSpan={notes.length} className="cs-xls-td-note-label">备注</td>}
              <td colSpan={noteBodyCols} className="cs-xls-td-note-body">{line}</td>
              {i === 0 && (
                <td rowSpan={notes.length} colSpan={3} className="cs-xls-td-tabtime">
                  制表时间<br/>{tabtime}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function CallSheetSettings({ profile, onClose, onSave }) {
  const [crew, setCrew] = useState(() => {
    const c = { ...(profile.crew || {}) };
    if (!Array.isArray(c.noticeNotes) || !c.noticeNotes.some(Boolean)) {
      c.noticeNotes = [...DEFAULT_NOTICE_NOTES];
    }
    return c;
  });
  const [lodgings, setLodgings] = useState([...(profile.lodgings || [])]);
  const [carRatio, setCarRatio] = useState(profile.carRatio || 1.4);
  const [departures, setDepartures] = useState([...(profile.departures || [])]);
  const [walkieChannels, setWalkieChannels] = useState(
    profile.walkieChannels ?? "对讲机频道：导演组01  摄影组02  移动组03  灯光组04  录音组05  梳化组06  服装组07  道具组08  动作组09  视效组10  飞车特组11  烟火组12  备用13  备用14  备用15  制片组16"
  );
  const setCrewField = (k, v) => setCrew((c) => ({ ...c, [k]: v }));
  const addLodging = () => setLodgings((arr) => [...arr, { name: "", address: "" }]);
  const updateLodging = (i, patch) =>
    setLodgings((arr) => arr.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  const removeLodging = (i) => setLodgings((arr) => arr.filter((_, idx) => idx !== i));

  const addDeparture = () => setDepartures((arr) => [...arr, { group: "", time: "" }]);
  const updateDeparture = (i, patch) =>
    setDepartures((arr) => arr.map((d, idx) => idx === i ? { ...d, ...patch } : d));
  const removeDeparture = (i) => setDepartures((arr) => arr.filter((_, idx) => idx !== i));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-wide cs-settings" onClick={(e) => e.stopPropagation()}>
        <h3>⚙ 项目级通告设置</h3>
        <p className="cs-hint">
          这里维护的人员、驻地、车程系数会用在通告导出时。每天的"出发时间"等可在通告页单独覆盖。
        </p>

        <div className="cs-section">
          <div className="cs-section-title">
            出发时间（组别 / 时间）
            <button className="icon-btn" onClick={addDeparture} style={{marginLeft: 12}}>
              + 添加
            </button>
          </div>
          {departures.length === 0 && (
            <div className="cs-section-hint">例：导演 09:00 · 大队 08:15 · 视效 08:15。</div>
          )}
          {departures.map((d, i) => (
            <div className="cs-lodging-row" key={i}>
              <input
                placeholder="组别（如：大队）"
                value={d.group || ""}
                onChange={(e) => updateDeparture(i, { group: e.target.value })}
                style={{flex: "0 0 180px"}}
              />
              <input
                placeholder="HH:MM"
                value={d.time || ""}
                onChange={(e) => updateDeparture(i, { time: e.target.value })}
                style={{flex: "0 0 100px"}}
              />
              <button className="icon-btn" onClick={() => removeDeparture(i)}
                style={{color: "#b91c1c"}}>× 删除</button>
            </div>
          ))}
        </div>

        <div className="cs-section">
          <div className="cs-section-title">通告表头文案（直接编辑，导出时原样写入）</div>
          <div className="cs-form">
            <div className="cs-field cs-field-wide">
              <label>导演行</label>
              <input
                type="text"
                placeholder="导演：蔡岳勋  摄影指导：陈莹  美术指导：傅英彰  造型指导：李璇"
                value={crew.crewLine || ""}
                onChange={(e) => setCrewField("crewLine", e.target.value)}
              />
            </div>
            <div className="cs-field cs-field-wide">
              <label>联系人电话（多行，写入通告 A5 大框）</label>
              <textarea
                rows={10}
                placeholder={"执行导演：陈晨 15515887603；现场副导演：刘宇 18211209797；\n摄影师：黄光庆 18600705808；移动组长：吕保锋 13691302936；"}
                value={crew.crewPhones || ""}
                onChange={(e) => setCrewField("crewPhones", e.target.value)}
                style={{fontFamily:"var(--font-mono)",fontSize:11,lineHeight:1.6}}
              />
            </div>
            <div className="cs-field cs-field-wide">
              <label>★ 备注提示（写入通告右上角）</label>
              <input
                type="text"
                placeholder="★13:00准时开拍第一镜  ★角色排序：按剧本角色出场顺序进行排序"
                value={crew.scheduleNote || ""}
                onChange={(e) => setCrewField("scheduleNote", e.target.value)}
              />
            </div>
            <div className="cs-field cs-field-wide">
              <label>对讲机频道（写入通告底部频道行）</label>
              <input
                type="text"
                placeholder="对讲机频道：导演组01  摄影组02  移动组03  灯光组04  ..."
                value={walkieChannels}
                onChange={(e) => setWalkieChannels(e.target.value)}
              />
            </div>
            <div className="cs-field cs-field-wide">
              <label>备注（通告底部备注行，每行一条，共5行）</label>
              {[0,1,2,3,4].map((i) => (
                <input
                  key={i}
                  type="text"
                  placeholder={`备注第${i+1}行`}
                  value={(crew.noticeNotes || [])[i] || ""}
                  onChange={(e) => {
                    const arr = [...(crew.noticeNotes || ["","","","",""])];
                    arr[i] = e.target.value;
                    setCrewField("noticeNotes", arr);
                  }}
                  style={{marginBottom: 4}}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="cs-section">
          <div className="cs-section-title">
            驻地（生成"第一拍摄现场..."文字时使用）
            <button className="icon-btn" onClick={addLodging} style={{marginLeft: 12}}>
              + 添加驻地
            </button>
          </div>
          {lodgings.length === 0 && (
            <div className="cs-section-hint">尚未配置任何驻地。</div>
          )}
          {lodgings.map((ldg, i) => (
            <div className="cs-lodging-row" key={i}>
              <input
                placeholder="名称（如：盛捷服务公寓）"
                value={ldg.name || ""}
                onChange={(e) => updateLodging(i, { name: e.target.value })}
                style={{flex: "0 0 200px"}}
              />
              <LodgingAddressInput
                value={ldg.address || ""}
                confirmed={!!ldg.confirmed}
                onCommit={(addr, isConfirmed) => updateLodging(i, { address: addr, confirmed: isConfirmed })}
              />
              <button className="icon-btn" onClick={() => removeLodging(i)}
                style={{color: "#b91c1c"}}>× 删除</button>
            </div>
          ))}
        </div>

        <div className="cs-section">
          <div className="cs-section-title">车程系数</div>
          <div className="cs-form">
            <div className="cs-field">
              <label>系数（高德返回 × 此值 = 实际车程）</label>
              <input
                type="number"
                step="0.1"
                min="1"
                max="3"
                value={carRatio}
                onChange={(e) => setCarRatio(parseFloat(e.target.value) || 1.4)}
              />
              <span className="cs-muted">推荐 1.3–1.5（给堵车 / 红绿灯留余量）</span>
            </div>
          </div>
        </div>

        <div className="modal-actions">
          <button className="icon-btn" onClick={onClose}>取消</button>
          <button
            className="icon-btn primary"
            onClick={() => onSave({ crew, lodgings, carRatio, departures, walkieChannels })}
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// MapModal — full-screen interactive map (Amap JS API)
// ---------------------------------------------------------------------------
// Renders every (主场景, 实拍地) pair from master.rows as a marker. Lets the
// user pick two points via search / marker / candidate popup, then computes
// driving distance + time via the AMap.Driving plugin.

function loadAmapJs(key, secret) {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.__amapJsPromise) return window.__amapJsPromise;
  if (!key) return Promise.reject(new Error("缺少 amap_js_key"));
  window.__amapJsPromise = new Promise((resolve, reject) => {
    if (secret) window._AMapSecurityConfig = { securityJsCode: secret };
    const cb = `__amapInitCb_${Date.now()}`;
    window[cb] = () => {
      try { delete window[cb]; } catch {}
      if (window.AMap) resolve(window.AMap);
      else reject(new Error("AMap 加载完成但 window.AMap 不存在"));
    };
    const s = document.createElement("script");
    s.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}&plugin=AMap.PlaceSearch,AMap.AutoComplete,AMap.Driving,AMap.Geocoder&callback=${cb}`;
    s.async = true;
    s.onerror = () => reject(new Error("AMap 脚本加载失败 — 检查 key / 网络"));
    document.head.appendChild(s);
  });
  return window.__amapJsPromise;
}
