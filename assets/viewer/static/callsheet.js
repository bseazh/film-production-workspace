function CallSheetView({ master, schedule, profile, roleSchedule, productionReports, dispatch, setProfile, onToast }) {
  const groups = (schedule.groups || []).filter((g) => (g.sceneIds || []).length > 0);
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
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
  const supportsPreviewZoom = typeof document !== "undefined" && !!document.body && "zoom" in document.body.style;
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
    const nextDate = sortedGroups.map((g) => g.date).filter((d) => d > curDate).sort()[0];
    if (!nextDate) return "";
    const match = sortedGroups.find(
      (g) => g.date === nextDate && (g.subGroup || "") === curSub
    );
    return match?.id || "";
  }, [sortedGroups, selectedGroupId]);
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
  const day2PR = autoDay2GroupId ? (productionReports || {})[autoDay2GroupId] || {} : {};
  const clampPreviewScale = (n) => Math.max(0.5, Math.min(1, Math.round(n * 100) / 100));
  const resetPreviewScale = () => setPreviewScale(0.72);
  const bumpPreviewScale = (delta) => setPreviewScale((prev) => clampPreviewScale(prev + delta));
  const patchCallSheet = useCallback((patch) => {
    if (!selectedGroupId) return;
    dispatch({
      type: "PR_PATCH",
      groupId: selectedGroupId,
      patch: { callSheet: { ...((productionReports || {})[selectedGroupId] || {}).callSheet, ...patch || {} } }
    });
  }, [selectedGroupId, productionReports, dispatch]);
  const setCsField = useCallback((field, value) => {
    patchCallSheet({ [field]: value });
  }, [patchCallSheet]);
  const lodgings = profile.lodgings || [];
  const lodgingsView = useMemo(() => (lodgings || []).map((l) => ({
    alias: l.alias || l.name || "",
    address: l.address || ""
  })), [lodgings]);
  const sceneLocationMap = useMemo(() => {
    const map = /* @__PURE__ */ new Map();
    (master.rows || []).filter((r) => !r.discarded).forEach((r) => {
      const loc = ((r.fields || {}).location || "").trim();
      const scene = ((r.fields || {}).scene || "").trim();
      if (loc) {
        if (!map.has(loc)) map.set(loc, /* @__PURE__ */ new Set());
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
        body: JSON.stringify({ lodgings: next })
      });
    } catch {
    }
  };
  const persistCarRatio = async (n) => {
    const r = parseFloat(n);
    if (!isFinite(r) || r <= 0) return;
    setProfile({ ...profile, carRatio: r });
    try {
      await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ carRatio: r })
      });
    } catch {
    }
  };
  const group = groups.find((g) => g.id === selectedGroupId);
  const sceneRows = useMemo(() => {
    if (!group) return [];
    const m = new Map(master.rows.map((r) => [r.id, r]));
    return (group.sceneIds || []).map((sid) => m.get(sid)).filter((r) => r && !r.discarded);
  }, [group, master.rows]);
  const autoLocations = useMemo(() => {
    const segs = [];
    const byActual = /* @__PURE__ */ new Map();
    for (const r of sceneRows) {
      const f = r.fields || {};
      const actual = (f.location || "").trim();
      const scene = (f.scene || "").trim();
      const key = actual || "__missing_actual_location__";
      let cur = byActual.get(key);
      if (!cur) {
        cur = {
          _key: key,
          mainName: actual || "(\u672A\u586B\u5199\u5B9E\u62CD\u5730)",
          actualAddress: actual,
          sceneIds: [],
          sceneNames: []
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
  const savedActualLocations = cs.locationGroupingMode === "actual" && cs.locations && cs.locations.length > 0 ? cs.locations : null;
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
        sceneIds: hasIds ? loc.sceneIds : fallback || [],
        sceneNames: loc.sceneNames && loc.sceneNames.length > 0 ? loc.sceneNames : auto?.sceneNames || []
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
        sceneIds: needIds ? fallbackIds || [] : loc.sceneIds,
        sceneNames: loc.sceneNames && loc.sceneNames.length > 0 ? loc.sceneNames : auto?.sceneNames || []
      };
    });
    patchCallSheet({ locations: synced, locationGroupingMode: "actual" });
  };
  const recomputeDistances = async (locs = locations) => {
    if (locs.length === 0) {
      onToast({ message: "\u5C1A\u672A\u8BC6\u522B\u5230\u4EFB\u4F55\u62CD\u6444\u5730", action: null });
      return;
    }
    if (!lodgingsView.length) {
      onToast({ message: "\u5C1A\u672A\u914D\u7F6E\u9A7B\u5730 \u2014 \u8BF7\u5148\u6DFB\u52A0", action: null });
      return;
    }
    const targetOf = (loc) => (loc.actualAddress || loc.mainName || "").trim();
    if (!targetOf(locs[0])) {
      onToast({ message: "\u7B2C\u4E00\u62CD\u6444\u5730\u65E0\u6548 \u2014 \u8BF7\u586B\u5199", action: null });
      return;
    }
    setCalcBusy(true);
    const ratio = profile.carRatio || 1.4;
    const callDir = async (origin, dest) => {
      try {
        const r = await fetch("/api/directions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ originVenue: origin, destVenue: dest, carRatio: ratio })
        });
        const text = await r.text();
        let data;
        try {
          data = JSON.parse(text);
        } catch {
          return { error: `\u670D\u52A1\u5668\u8FD4\u56DE\u975EJSON (HTTP ${r.status})` };
        }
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
        const existingLdg = loc.lodgingDistances || [];
        const needsLodging = !hasValidLodging(loc);
        if (!needsLodging) {
          enriched.push(loc);
          continue;
        }
        const ldgDists = [];
        for (const ldg of lodgingsView) {
          const origin = (ldg.address || "").trim();
          if (!dest || !origin) {
            ldgDists.push(null);
            continue;
          }
          ldgDists.push(await callDir(origin, dest));
        }
        enriched.push({ ...loc, lodgingDistances: ldgDists, transitionFromPrev: null });
      } else {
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
    const zhOrdLocal = (n) => "\u4E00\u4E8C\u4E09\u56DB\u4E94\u516D\u4E03\u516B\u4E5D\u5341".charAt(n) || String(n + 1);
    const lines = enriched.map((loc, i) => {
      const names = loc.sceneNames || (loc.sceneName ? [loc.sceneName] : []);
      const addr = loc.mainName || loc.actualAddress || "";
      const label = `\u7B2C${zhOrdLocal(i)}\u62CD\u6444\u73B0\u573A`;
      let head = names.length ? `${label}: ${names.join(" / ")}\uFF08${addr}\uFF09` : `${label}: ${addr}`;
      const parts = [];
      if (i > 0 && loc.transitionFromPrev && !loc.transitionFromPrev.error) {
        const tr = loc.transitionFromPrev;
        const d = [];
        if (tr.distance_km != null) d.push(`${tr.distance_km}km`);
        if (tr.duration_minutes != null) d.push(`\u8F66\u7A0B${tr.duration_minutes}\u5206\u949F`);
        if (d.length) parts.push(`\u7B2C${zhOrdLocal(i - 1)}\u73B0\u573A\u8F6C\u573A${d.join(", ")}`);
      }
      (loc.lodgingDistances || []).forEach((ld, di) => {
        const ldg = lodgingsView[di];
        if (!ldg || !ld || ld.error) return;
        const d = [];
        if (ld.distance_km != null) d.push(`${ld.distance_km}km`);
        if (ld.duration_minutes != null) d.push(`\u8F66\u7A0B${ld.duration_minutes}\u5206\u949F`);
        const display = ldg.alias || ldg.name || "\u9A7B\u5730";
        if (d.length) parts.push(`${display}\u8DDD\u79BB\u62CD\u6444\u73B0\u573A${d.join(", ")}`);
      });
      if (parts.length) head += `\uFF08${parts.join("\uFF1B")}\uFF09`;
      return head;
    });
    setCsField("locationText", lines.join("\n"));
    const failedLocs = enriched.filter(
      (loc) => (loc.lodgingDistances || []).some((d) => d && d.error) || loc.transitionFromPrev && loc.transitionFromPrev.error
    );
    if (failedLocs.length > 0) {
      const names = failedLocs.map((l) => l.mainName || l.actualAddress || "\u672A\u77E5\u5730\u5740").join("\u3001");
      onToast({ message: `\u26A0 \u4EE5\u4E0B\u73B0\u573A\u8DEF\u7A0B\u8BA1\u7B97\u5931\u8D25\uFF1A${names}\u3002\u5730\u5740\u8FC7\u4E8E\u6A21\u7CCA\u6216\u65E0\u6CD5\u5B9A\u4F4D\uFF0C\u8BF7\u5728\u300C\u7F16\u8F91\u300D\u4E2D\u586B\u5199\u66F4\u7CBE\u786E\u7684\u5730\u5740\u3002`, action: null });
    } else {
      onToast({ message: "\u8DEF\u7A0B\u8BA1\u7B97\u5B8C\u6210", action: null });
    }
    setCalcBusy(false);
  };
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
          day2GroupId: autoDay2GroupId || ""
        })
      });
      const data = await r.json();
      if (r.ok && data.ok) setPreview(data);
      else onToast({ message: `\u9884\u89C8\u5931\u8D25: ${data.reason || ""}`, action: null });
    } catch (err) {
      onToast({ message: `\u9884\u89C8\u5931\u8D25: ${err}`, action: null });
    } finally {
      setPreviewBusy(false);
    }
  };
  const onExport = async () => {
    if (!selectedGroupId) {
      onToast({ message: "\u8BF7\u5148\u9009\u62E9\u62CD\u6444\u65E5", action: null });
      return;
    }
    setExporting(true);
    try {
      await fetch("/api/production_reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(productionReports || {})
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
          day2GroupId: autoDay2GroupId || ""
        })
      });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
      await triggerDownload(data.filename);
      onToast({
        message: `\u5DF2\u5BFC\u51FA\u901A\u544A \u2192 ${data.filename}`,
        action: {
          label: "\u6253\u5F00\u6240\u5728\u6587\u4EF6\u5939",
          onClick: () => fetch("/api/open-folder", { method: "POST" }).catch(() => {
          })
        }
      });
    } catch (err) {
      onToast({ message: `\u5BFC\u51FA\u5931\u8D25: ${err.message || err}`, action: null });
    } finally {
      setExporting(false);
    }
  };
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
  const updateLoc = (i, patch) => {
    setLocations(locations.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  };
  const removeLoc = (i) => setLocations(locations.filter((_, idx) => idx !== i));
  const addLoc = () => setLocations([...locations || [], { mainName: "", actualAddress: "", sceneIds: [] }]);
  const resetLocs = () => patchCallSheet({ locations: null, locationGroupingMode: "actual" });
  const moveLoc = (fromIdx, toIdx) => {
    if (fromIdx === toIdx) return;
    const next = [...locations];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setLocations(next);
  };
  const [locDragIdx, setLocDragIdx] = useState(null);
  const [locDragOverIdx, setLocDragOverIdx] = useState(null);
  const zhOrd = (n) => "\u4E00\u4E8C\u4E09\u56DB\u4E94\u516D\u4E03\u516B\u4E5D\u5341".charAt(n) || String(n + 1);
  const fmtDrive = (d) => {
    if (!d || d.error) return null;
    const base = `${d.distance_km != null ? d.distance_km + "km / " : ""}\u8F66\u7A0B${d.duration_minutes}\u5206\u949F`;
    if (d.raw_minutes != null && d.car_ratio != null && d.raw_minutes !== d.duration_minutes) {
      return `${base}\uFF08${d.raw_minutes}min \xD7 ${d.car_ratio} = ${d.duration_minutes}min\uFF09`;
    }
    return base;
  };
  const RouteVisual = () => {
    if (!locations.length) return null;
    const fmtLocName = (loc) => {
      const names = loc.sceneNames || (loc.sceneName ? [loc.sceneName] : []);
      const addr = loc.mainName || loc.actualAddress || "\u2014";
      if (!names.length) return addr;
      return `${names.join(" / ")}\uFF08${addr}\uFF09`;
    };
    return /* @__PURE__ */ React.createElement("div", { className: "cs-dist-blocks" }, locations.map((loc, i) => {
      const transition = loc.transitionFromPrev;
      const ldists = loc.lodgingDistances || [];
      return /* @__PURE__ */ React.createElement("div", { key: i, className: "cs-dist-block" }, /* @__PURE__ */ React.createElement("div", { className: "cs-dist-title" }, /* @__PURE__ */ React.createElement("span", { className: "ord" }, "\u7B2C", zhOrd(i), "\u73B0\u573A"), /* @__PURE__ */ React.createElement("span", null, fmtLocName(loc))), /* @__PURE__ */ React.createElement("div", { className: "cs-dist-tags" }, i > 0 && transition && !transition.error && /* @__PURE__ */ React.createElement("span", { className: "cs-dist-tag transition" }, "\u{1F699} \u7B2C", zhOrd(i - 1), "\u73B0\u573A\u8F6C\u573A ", fmtDrive(transition)), i > 0 && transition && transition.error && /* @__PURE__ */ React.createElement("span", { className: "cs-dist-tag err" }, "\u8F6C\u573A: ", transition.error), ldists.map((d, di) => {
        const ldg = lodgingsView[di];
        if (!ldg) return null;
        if (!d || d.error) return /* @__PURE__ */ React.createElement("span", { key: di, className: "cs-dist-tag err" }, ldg.alias || ldg.name || "\u9A7B\u5730", ": \u5931\u8D25");
        return /* @__PURE__ */ React.createElement("span", { key: di, className: "cs-dist-tag ok" }, ldg.alias || ldg.name || "\u9A7B\u5730", " ", fmtDrive(d));
      })));
    }));
  };
  return /* @__PURE__ */ React.createElement("div", { className: "view-root cs-view" }, /* @__PURE__ */ React.createElement("div", { className: "cs-top-bar" }, /* @__PURE__ */ React.createElement("div", { className: "cs-top-bar-group" }, /* @__PURE__ */ React.createElement("label", null, "\u{1F4C5} \u62CD\u6444\u65E5\u671F"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 6 } }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      value: selectedDate || "",
      onChange: (e) => setSelectedDate(e.target.value),
      style: { height: 30, padding: "0 8px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, background: "var(--surface)", color: "var(--ink)" }
    }
  ), selectedDate && (() => {
    const WD = ["\u65E5", "\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D"];
    const d = /* @__PURE__ */ new Date(selectedDate + "T00:00:00");
    const wd = WD[d.getDay()];
    return /* @__PURE__ */ React.createElement("span", { style: { fontSize: 12, color: "var(--ink-3)", whiteSpace: "nowrap" } }, "\u5468", wd, dayNum != null ? `  \u7B2C${dayNum}\u5929` : "");
  })())), selectedDate && groupsForDate.length > 1 && /* @__PURE__ */ React.createElement("div", { className: "cs-top-bar-group" }, /* @__PURE__ */ React.createElement("label", null, "\u{1F3AC} \u7EC4\u522B"), /* @__PURE__ */ React.createElement("select", { value: selectedGroupId, onChange: (e) => setSelectedGroupId(e.target.value) }, groupsForDate.map((g) => /* @__PURE__ */ React.createElement("option", { key: g.id, value: g.id }, g.subGroup || "(\u672A\u5206\u7EC4)", " \xB7 ", (g.sceneIds || []).length, " \u573A", g.note ? ` \xB7 ${g.note}` : "")))), selectedDate && groupsForDate.length === 1 && /* @__PURE__ */ React.createElement("div", { className: "cs-top-bar-group" }, /* @__PURE__ */ React.createElement("label", null, "\u{1F3AC} \u7EC4\u522B"), /* @__PURE__ */ React.createElement("span", { className: "cs-group-badge" }, groupsForDate[0].subGroup || "\u5168\u7EC4", " \xB7 ", (groupsForDate[0].sceneIds || []).length, " \u573A")), /* @__PURE__ */ React.createElement("div", { className: "cs-top-bar-group" }, /* @__PURE__ */ React.createElement("label", null, "\u7CFB\u6570 \xD7", profile.carRatio || 1.4), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "number",
      step: "0.1",
      min: "1",
      max: "3",
      value: profile.carRatio || 1.4,
      onChange: (e) => persistCarRatio(e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "cs-top-bar-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => setShowLodgingMgr(true) }, "\u{1F3E8} \u9A7B\u5730\u7BA1\u7406"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => setShowSettings(true) }, "\u2699 \u9879\u76EE\u8BBE\u7F6E"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => {
    refreshPreview();
    setShowPreview(true);
  }, disabled: previewBusy || !selectedGroupId }, previewBusy ? "\u52A0\u8F7D\u4E2D\u2026" : "\u{1F441} \u9884\u89C8\u901A\u544A"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: onExport, disabled: exporting || !selectedGroupId }, exporting ? "\u5BFC\u51FA\u4E2D\u2026" : "\u{1F4E5} \u5BFC\u51FA\u901A\u544A xlsx"))), /* @__PURE__ */ React.createElement("div", { className: "cs-grid" }, /* @__PURE__ */ React.createElement("div", { className: "cs-col-left" }, /* @__PURE__ */ React.createElement("div", { className: "cs-section" }, /* @__PURE__ */ React.createElement("div", { className: "cs-section-title" }, /* @__PURE__ */ React.createElement("span", { className: "cs-section-num" }, "1"), "\u62CD\u6444\u9884\u544A\uFF08\u660E\u65E5\uFF09", /* @__PURE__ */ React.createElement("span", { className: "cs-section-hint-inline" }, autoDay2GroupId ? (() => {
    const g = sortedGroups.find((x) => x.id === autoDay2GroupId);
    return g ? `${formatDateCN(g.date)} \xB7 ${g.subGroup || "\u5168\u7EC4"}` : "\u4E0B\u4E00\u62CD\u6444\u65E5";
  })() : nextDayInfo ? `${formatDateCN(nextDayInfo.date)} \u65E0\u540C\u7EC4\u6392\u671F` : "\u65E0\u540E\u7EED\u6392\u671F")), autoDay2GroupId ? (() => {
    const day2Group = sortedGroups.find((g) => g.id === autoDay2GroupId);
    if (!day2Group) return /* @__PURE__ */ React.createElement("div", { className: "cs-section-hint" }, "\u672A\u627E\u5230\u4E0B\u4E00\u5929\u6392\u671F\u3002");
    const day2Rows = (day2Group.sceneIds || []).map((sid) => master.rows.find((r) => r.id === sid)).filter((r) => r && !r.discarded);
    const day2Scenes = day2Rows.map((r) => {
      const f = r.fields || {};
      return `${f.ji || ""}-${f.chang || ""} ${f.scene || ""} ${f.tod || ""} ${f.io || ""}`;
    });
    const day2Locations = [...new Set(day2Rows.map((r) => (r.fields || {}).location).filter(Boolean))];
    return /* @__PURE__ */ React.createElement("div", { className: "cs-day2-preview" }, /* @__PURE__ */ React.createElement("div", { className: "cs-day2-meta" }, /* @__PURE__ */ React.createElement("span", { className: "cs-day2-date" }, formatDateCN(day2Group.date)), /* @__PURE__ */ React.createElement("span", { className: "cs-day2-sub" }, day2Group.subGroup || "\u5168\u7EC4"), /* @__PURE__ */ React.createElement("span", { className: "cs-day2-count" }, day2Rows.length, " \u573A"), day2Locations.length > 0 && /* @__PURE__ */ React.createElement("span", { className: "cs-day2-locs" }, "\u{1F4CD} ", day2Locations.join("\u3001"))), /* @__PURE__ */ React.createElement("div", { className: "cs-day2-scenes" }, day2Scenes.slice(0, 10).map((s, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: "cs-day2-scene-row" }, s)), day2Scenes.length > 10 && /* @__PURE__ */ React.createElement("div", { className: "cs-day2-scene-row cs-muted" }, "\u2026\u5171 ", day2Scenes.length, " \u573A")));
  })() : /* @__PURE__ */ React.createElement("div", { className: "cs-section-hint" }, nextDayInfo ? `${formatDateCN(nextDayInfo.date)} \u6709\u6392\u671F\uFF08${nextDayInfo.groups.map((g) => g.subGroup || "\u5168\u7EC4").join("\u3001")}\uFF09\uFF0C\u4F46\u65E0\u5F53\u524D\u7EC4\u522B\u7684\u6392\u671F\uFF0C\u9884\u544A\u4E0D\u751F\u6210\u3002` : "\u5F53\u524D\u65E5\u671F\u4E4B\u540E\u6CA1\u6709\u66F4\u591A\u6392\u671F\u3002")), /* @__PURE__ */ React.createElement("div", { className: "cs-section" }, /* @__PURE__ */ React.createElement("div", { className: "cs-section-title" }, /* @__PURE__ */ React.createElement("span", { className: "cs-section-num" }, "2"), "\u9A7B\u5730\u4FE1\u606F", /* @__PURE__ */ React.createElement("span", { className: "cs-section-hint-inline" }, lodgingsView.length, " \u4E2A\u9A7B\u5730\u5DF2\u914D\u7F6E"), /* @__PURE__ */ React.createElement("button", { className: "cs-link", onClick: () => setShowLodgingMgr(true) }, "\u7F16\u8F91\u9A7B\u5730")), lodgingsView.length === 0 && /* @__PURE__ */ React.createElement("div", { className: "cs-section-hint" }, "\u5C1A\u672A\u914D\u7F6E\u9A7B\u5730\u3002\u70B9\u51FB\u4E0A\u65B9\u300C\u9A7B\u5730\u7BA1\u7406\u300D\u6DFB\u52A0\u3002"), lodgingsView.length > 0 && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: 6 } }, lodgingsView.map((ldg, i) => /* @__PURE__ */ React.createElement("span", { key: i, className: "route-calc-tag lodging" }, ldg.alias || `\u9A7B\u5730${i + 1}`, /* @__PURE__ */ React.createElement("span", { style: { opacity: 0.6, fontSize: 11, marginLeft: 4 } }, (ldg.address || "").slice(0, 20)))))), /* @__PURE__ */ React.createElement("div", { className: "cs-section cs-section-locations-panel" }, /* @__PURE__ */ React.createElement("div", { className: "cs-locations-left" }, /* @__PURE__ */ React.createElement("div", { className: "cs-section-title", style: { marginBottom: 10 } }, /* @__PURE__ */ React.createElement("span", { className: "cs-section-num" }, "3"), "\u62CD\u6444\u73B0\u573A", /* @__PURE__ */ React.createElement("span", { className: "cs-section-hint-inline" }, "\u62D6\u62FD\u53EF\u8C03\u6574\u987A\u5E8F"), /* @__PURE__ */ React.createElement("button", { className: "cs-link", onClick: resetLocs, title: "\u6309\u5F53\u524D\u5927\u8BA1\u5212\u91CD\u65B0\u81EA\u52A8\u8BC6\u522B" }, "\u21BB \u91CD\u65B0\u8BC6\u522B")), locations.length === 0 && /* @__PURE__ */ React.createElement("div", { className: "cs-section-hint" }, "\u5C1A\u65E0\u62CD\u6444\u73B0\u573A\u3002\u70B9\u51FB\u4E0B\u65B9\u6309\u94AE\u6DFB\u52A0\u3002"), /* @__PURE__ */ React.createElement("div", { className: "cs-location-cards" }, locations.map((loc, i) => {
    const ldists = loc.lodgingDistances || [];
    const transition = loc.transitionFromPrev;
    const isDragging = locDragIdx === i;
    const isDragOver = locDragOverIdx === i && locDragIdx !== i;
    return /* @__PURE__ */ React.createElement(
      "div",
      {
        key: i,
        className: `cs-loc-card${isDragging ? " cs-loc-card--dragging" : ""}${isDragOver ? " cs-loc-card--dragover" : ""}`,
        draggable: true,
        onDragStart: (e) => {
          e.dataTransfer.effectAllowed = "move";
          setLocDragIdx(i);
        },
        onDragEnd: () => {
          setLocDragIdx(null);
          setLocDragOverIdx(null);
        },
        onDragOver: (e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setLocDragOverIdx(i);
        },
        onDragLeave: () => setLocDragOverIdx(null),
        onDrop: (e) => {
          e.preventDefault();
          if (locDragIdx != null) moveLoc(locDragIdx, i);
          setLocDragIdx(null);
          setLocDragOverIdx(null);
        }
      },
      /* @__PURE__ */ React.createElement("div", { className: "cs-loc-card-header" }, /* @__PURE__ */ React.createElement("span", { className: "cs-loc-drag-handle", title: "\u62D6\u62FD\u6392\u5E8F" }, "\u283F"), /* @__PURE__ */ React.createElement("span", { className: "cs-loc-ordinal" }, "\u7B2C", i + 1, "\u73B0\u573A"), /* @__PURE__ */ React.createElement("span", { className: "name" }, (() => {
        const names = loc.sceneNames || (loc.sceneName ? [loc.sceneName] : []);
        const addr = loc.mainName || loc.actualAddress || "(\u672A\u547D\u540D)";
        if (!names.length) return addr;
        return `${names.join(" / ")}\uFF08${addr}\uFF09`;
      })()), /* @__PURE__ */ React.createElement("div", { className: "card-actions" }, /* @__PURE__ */ React.createElement("button", { onClick: () => {
        setEditingLocIdx(i);
        setShowRouteCalc(true);
      } }, "\u7F16\u8F91"), /* @__PURE__ */ React.createElement("button", { onClick: () => removeLoc(i) }, "\u2715"))),
      /* @__PURE__ */ React.createElement("div", { className: "cs-loc-card-dists" }, i > 0 && transition && !transition.error && /* @__PURE__ */ React.createElement("span", { className: "cs-dist-tag transition" }, transition.fromName || `\u7B2C${i}\u73B0\u573A`, "\u8F6C\u573A ", fmtDrive(transition)), i > 0 && transition && transition.error && /* @__PURE__ */ React.createElement("span", { className: "cs-dist-tag err", title: transition.error }, "\u8F6C\u573A\u5931\u8D25 \u26A0 ", _distErrHint(transition.error)), ldists.map((d, di) => {
        const ldg = lodgingsView[di];
        if (!ldg || !d) return null;
        if (d.error) return /* @__PURE__ */ React.createElement("span", { key: di, className: "cs-dist-tag err", title: d.error }, ldg.alias || "\u9A7B\u5730", ": \u5931\u8D25 \u26A0 ", _distErrHint(d.error));
        return /* @__PURE__ */ React.createElement("span", { key: di, className: "cs-dist-tag ok" }, ldg.alias || "\u9A7B\u5730", " \u2192 ", fmtDrive(d));
      }), ldists.length === 0 && !transition && /* @__PURE__ */ React.createElement("span", { className: "cs-dist-tag warn" }, "\u672A\u8BA1\u7B97\u8DDD\u79BB \u2014 \u70B9\u51FB\u300C\u5237\u65B0\u884C\u7A0B\u300D"))
    );
  })), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn",
      style: { marginTop: 8 },
      onClick: () => {
        setEditingLocIdx(null);
        setShowRouteCalc(true);
      }
    },
    "+ \u6DFB\u52A0\u73B0\u573A"
  )), /* @__PURE__ */ React.createElement("div", { className: "cs-locations-right" }, /* @__PURE__ */ React.createElement("div", { className: "cs-section-title", style: { marginBottom: 10 } }, /* @__PURE__ */ React.createElement("span", { className: "cs-section-num" }, "4"), "\u884C\u7A0B\u9884\u89C8", /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "cs-link",
      onClick: recomputeDistances,
      disabled: calcBusy || !lodgingsView.length || !locations.length
    },
    calcBusy ? "\u8BA1\u7B97\u4E2D\u2026" : "\u{1F504} \u5237\u65B0\u884C\u7A0B"
  )), /* @__PURE__ */ React.createElement(RouteVisual, null), /* @__PURE__ */ React.createElement(
    "textarea",
    {
      className: "cs-route-text",
      rows: Math.max(4, locations.length * 2 + 1),
      placeholder: "\u70B9\u300C\u{1F504} \u5237\u65B0\u884C\u7A0B\u300D\u81EA\u52A8\u751F\u6210 / \u4E5F\u53EF\u76F4\u63A5\u624B\u52A8\u7F16\u8F91",
      value: cs.locationText != null ? cs.locationText : preview?.day1?.routeText || "",
      onChange: (e) => setCsField("locationText", e.target.value)
    }
  ))), /* @__PURE__ */ React.createElement("div", { className: "cs-section" }, /* @__PURE__ */ React.createElement("div", { className: "cs-section-title" }, /* @__PURE__ */ React.createElement("span", { className: "cs-section-num" }, "5"), "\u5F53\u5929\u4FE1\u606F", (() => {
    const WD = ["\u65E5", "\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D"];
    const curGrp = sortedGroups.find((g) => g.id === selectedGroupId);
    const parts = [];
    if (selectedDate) {
      const d = /* @__PURE__ */ new Date(selectedDate + "T00:00:00");
      parts.push(formatDateCN(selectedDate));
      parts.push("\u5468" + WD[d.getDay()]);
    }
    if (dayNum != null) parts.push(`\u7B2C${dayNum}\u5929`);
    if (curGrp?.subGroup) parts.push(`[${curGrp.subGroup}]`);
    return parts.length > 0 ? /* @__PURE__ */ React.createElement("span", { className: "cs-section-hint-inline" }, parts.join("  \xB7  ")) : null;
  })()), /* @__PURE__ */ React.createElement("div", { className: "cs-form" }, /* @__PURE__ */ React.createElement("div", { className: "cs-field cs-field-wide" }, /* @__PURE__ */ React.createElement("label", null, "\u9879\u76EE\u540D\u79F0"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "\u9879\u76EE\u540D\u79F0",
      value: profile?.projectName || "",
      onChange: async (e) => {
        const v = e.target.value;
        try {
          await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectName: v }) });
        } catch (_) {
        }
        setProfile((p) => ({ ...p || {}, projectName: v }));
      }
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "cs-field cs-field-wide" }, /* @__PURE__ */ React.createElement("label", null, "\u901A\u544A\u5355\u6807\u9898"), (() => {
    const WD = ["\u65E5", "\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D"];
    const autoTitle = [
      profile?.projectName || "",
      selectedDate ? (() => {
        const d = /* @__PURE__ */ new Date(selectedDate + "T00:00:00");
        return `${formatDateCN(selectedDate)} \u5468${WD[d.getDay()]}`;
      })() : "",
      dayNum != null ? `\u7B2C${dayNum}\u5929` : ""
    ].filter(Boolean).join("   ");
    const locked = !!cs.noticeTitleLocked;
    const displayVal = cs.noticeTitle || autoTitle;
    return /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: 6, alignItems: "center" } }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        placeholder: autoTitle,
        value: cs.noticeTitle || "",
        readOnly: locked,
        style: { flex: 1, background: locked ? "var(--bg-shade)" : void 0, color: locked ? "var(--ink-3)" : void 0 },
        onChange: (e) => setCsField("noticeTitle", e.target.value)
      }
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "cs-lock-btn" + (locked ? " locked" : ""),
        title: locked ? "\u70B9\u51FB\u89E3\u9501\u6807\u9898" : "\u70B9\u51FB\u9501\u5B9A\u6807\u9898\uFF08\u9632\u6B62\u81EA\u52A8\u8986\u76D6\uFF09",
        onClick: () => setCsField("noticeTitleLocked", !locked)
      },
      locked ? "\u{1F512}" : "\u{1F513}"
    )), /* @__PURE__ */ React.createElement("div", { className: "cs-title-preview" }, displayVal));
  })()), /* @__PURE__ */ React.createElement("div", { className: "cs-field cs-field-wide" }, /* @__PURE__ */ React.createElement("label", null, "\u51FA\u53D1\u65F6\u95F4\uFF08\u8986\u76D6\u9879\u76EE\u9ED8\u8BA4\uFF09"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "\u5BFC\u6F1409:00 \u5927\u961F08:15 \u89C6\u654808:15 ...",
      value: cs.departure || "",
      onChange: (e) => setCsField("departure", e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "cs-field cs-field-wide" }, /* @__PURE__ */ React.createElement("label", null, "\u5929\u6C14 / \u65E5\u51FA\u65E5\u843D"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement("input", { type: "text", placeholder: "\u5929\u6C14\u9884\u62A5", value: cs.weather || "", onChange: (e) => setCsField("weather", e.target.value), style: { flex: "2 1 160px", minWidth: 120 } }), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 4, flex: "0 0 auto" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: 12, color: "var(--ink-3)", whiteSpace: "nowrap" } }, "\u{1F305} \u65E5\u51FA"), /* @__PURE__ */ React.createElement("input", { type: "text", placeholder: "06:00", value: cs.sunrise || "", onChange: (e) => setCsField("sunrise", e.target.value), style: { width: 68 } })), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 4, flex: "0 0 auto" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: 12, color: "var(--ink-3)", whiteSpace: "nowrap" } }, "\u{1F307} \u65E5\u843D"), /* @__PURE__ */ React.createElement("input", { type: "text", placeholder: "18:30", value: cs.sunset || "", onChange: (e) => setCsField("sunset", e.target.value), style: { width: 68 } })), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: async () => {
    const loc = (locations[0]?.actualAddress || locations[0]?.mainName || "").trim();
    if (!loc) {
      onToast({ message: "\u8BF7\u5148\u6DFB\u52A0\u62CD\u6444\u73B0\u573A", action: null });
      return;
    }
    try {
      const r = await fetch("/api/weather", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ venue: loc, date: selectedDate })
      });
      const data = await r.json();
      if (data.ok) {
        const toHHMM = (s) => {
          if (!s) return "";
          const m = String(s).match(/(\d{1,2}:\d{2})/);
          return m ? m[1].padStart(5, "0") : s;
        };
        patchCallSheet({
          weather: data.summary || "",
          sunrise: toHHMM(data.sunrise),
          sunset: toHHMM(data.sunset)
        });
        onToast({ message: `\u5929\u6C14\u5DF2\u52A0\u8F7D: ${data.summary || ""}`, action: null });
      } else {
        onToast({ message: `\u5929\u6C14\u52A0\u8F7D\u5931\u8D25: ${data.reason || ""}`, action: null });
      }
    } catch (err) {
      onToast({ message: `\u5929\u6C14\u52A0\u8F7D\u5931\u8D25: ${err}`, action: null });
    }
  }, disabled: !selectedDate || !locations.length }, "\u{1F324} \u52A0\u8F7D\u5929\u6C14"))), /* @__PURE__ */ React.createElement("div", { className: "cs-field cs-field-wide" }, /* @__PURE__ */ React.createElement("label", null, "\u7279\u7EA6\u53CA\u7FA4\u6F14\u670D\u5316\u65F6\u95F4"), /* @__PURE__ */ React.createElement(
    "textarea",
    {
      rows: 2,
      placeholder: "\u7279\u7EA613\u4EBA\uFF1A\u4E1B\u8B66\u59D0\u59B98\u4EBA\u3001\u7537\u5BA25\u4EBA\u2026\n\u7FA4\u4F1712\u4EBA\uFF1A\u524D\u666F5\u4EBAKTV\u670D\u52A1\u5458\u2026",
      value: cs.extras || "",
      onChange: (e) => setCsField("extras", e.target.value),
      style: { resize: "vertical", minHeight: 40 }
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "cs-field" }, /* @__PURE__ */ React.createElement("label", null, "\u9053\u5177\u8F66\u65F6\u95F4/\u63D0\u793A"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "\u5982\uFF1A\u9053\u5177\u8F6607:00\u51FA\u53D1",
      value: cs.props || "",
      onChange: (e) => setCsField("props", e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "cs-field" }, /* @__PURE__ */ React.createElement("label", null, "\u5176\u4ED6\u63D0\u793A\uFF08\u8986\u76D6\u9ED8\u8BA4\uFF09"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      value: cs.otherHints || "",
      onChange: (e) => setCsField("otherHints", e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "cs-field" }, /* @__PURE__ */ React.createElement("label", null, "\u7279\u6B8A\u63D0\u793A\uFF08\u8986\u76D6\u9ED8\u8BA4\uFF09"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      value: cs.specialHints || "",
      onChange: (e) => setCsField("specialHints", e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "cs-field" }, /* @__PURE__ */ React.createElement("label", null, "\u5236\u8868\u65F6\u95F4"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      value: cs.tableDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
      onChange: (e) => setCsField("tableDate", e.target.value)
    }
  )))))), showPreview && /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: () => setShowPreview(false) }, /* @__PURE__ */ React.createElement("div", { className: "modal", onClick: (e) => e.stopPropagation(), style: { minWidth: "80vw", maxWidth: "95vw", maxHeight: "92vh", overflow: "hidden", display: "flex", flexDirection: "column", padding: 0 } }, /* @__PURE__ */ React.createElement("div", { className: "cs-preview-head", style: { padding: "12px 16px", borderBottom: "1px solid var(--border)", flexShrink: 0 } }, /* @__PURE__ */ React.createElement("span", null, "\u901A\u544A\u9884\u89C8"), /* @__PURE__ */ React.createElement("div", { className: "cs-preview-tools" }, /* @__PURE__ */ React.createElement("button", { className: "cs-link", onClick: () => bumpPreviewScale(-0.08), disabled: previewScale <= 0.5 }, "-"), /* @__PURE__ */ React.createElement("span", { className: "cs-preview-scale" }, Math.round(previewScale * 100), "%"), /* @__PURE__ */ React.createElement("button", { className: "cs-link", onClick: () => bumpPreviewScale(0.08), disabled: previewScale >= 1 }, "+"), /* @__PURE__ */ React.createElement("button", { className: "cs-link", onClick: () => setPreviewScale(1), disabled: previewScale === 1 }, "100%"), /* @__PURE__ */ React.createElement("button", { className: "cs-link", onClick: refreshPreview, disabled: previewBusy }, previewBusy ? "\u5237\u65B0\u4E2D\u2026" : "\u21BB \u5237\u65B0")), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => setShowPreview(false), style: { marginLeft: 8, fontSize: 16, padding: "2px 6px" } }, "\u2715")), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, overflow: "auto", padding: "16px" } }, !preview && /* @__PURE__ */ React.createElement("div", { className: "cs-preview-empty" }, "\u2014 \u52A0\u8F7D\u4E2D \u2014"), preview && /* @__PURE__ */ React.createElement(
    "div",
    {
      className: `cs-preview-pages ${supportsPreviewZoom ? "cs-preview-pages-zoom" : "cs-preview-pages-scale"}`.trim(),
      style: supportsPreviewZoom ? { zoom: previewScale } : { "--cs-preview-scale": previewScale }
    },
    /* @__PURE__ */ React.createElement(
      CallSheetPreviewBlock,
      {
        day: preview.day1,
        title: preview.day1?.date,
        profile,
        roleSchedule,
        rowsById,
        callSheet: cs,
        productionReport: { ...dayPR, dayNum },
        pageKind: "day1"
      }
    ),
    preview.day2 && /* @__PURE__ */ React.createElement("div", { style: { marginTop: 16, borderTop: "2px dashed #93c5fd", paddingTop: 12 } }, /* @__PURE__ */ React.createElement(
      CallSheetPreviewBlock,
      {
        day: preview.day2,
        title: preview.day2?.date ? `${preview.day2.date} \u62CD\u6444\u9884\u544A` : "\u62CD\u6444\u9884\u544A",
        profile,
        roleSchedule,
        rowsById,
        callSheet: {},
        productionReport: {},
        pageKind: "day2",
        minimal: true
      }
    )),
    /* @__PURE__ */ React.createElement(
      CallSheetFooterBlock,
      {
        profile,
        totalCols: 6 + 1 + (profile?.columns || []).filter((c) => c.type === "role").length + 8,
        tableDate: cs.tableDate || null
      }
    )
  )))), showSettings && /* @__PURE__ */ React.createElement(
    CallSheetSettings,
    {
      profile,
      onClose: () => setShowSettings(false),
      onSave: async (patch) => {
        try {
          const r = await fetch("/api/profile", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch)
          });
          const data = await r.json();
          if (!r.ok || !data.ok) throw new Error(data.reason || `HTTP ${r.status}`);
          setProfile({ ...profile, ...patch });
          onToast({ message: "\u9879\u76EE\u8BBE\u7F6E\u5DF2\u4FDD\u5B58", action: null });
          setShowSettings(false);
        } catch (err) {
          onToast({ message: `\u4FDD\u5B58\u5931\u8D25: ${err.message || err}`, action: null });
        }
      }
    }
  ), showRouteCalc && /* @__PURE__ */ React.createElement(
    RouteCalculatorModal,
    {
      locationIndex: editingLocIdx != null ? editingLocIdx : locations.length,
      lodgings: lodgingsView,
      sceneLocationMap,
      dayLocations: locations,
      carRatio: profile.carRatio || 1.4,
      initialOrigins: editingLocIdx != null ? (() => {
        const loc = locations[editingLocIdx];
        if (!loc) return [];
        if (editingLocIdx === 0) {
          return lodgingsView.map((l, i) => ({ id: `lodging::${i}`, type: "lodging", name: l.alias || `\u9A7B\u5730${i + 1}`, address: l.address }));
        } else {
          const prevLoc = locations[editingLocIdx - 1];
          if (!prevLoc) return [];
          return [{ id: `loc::${prevLoc.actualAddress || prevLoc.mainName}`, type: "location", name: prevLoc.mainName || prevLoc.actualAddress, address: prevLoc.actualAddress || prevLoc.mainName }];
        }
      })() : lodgingsView.map((l, i) => ({ id: `lodging::${i}`, type: "lodging", name: l.alias || `\u9A7B\u5730${i + 1}`, address: l.address })),
      initialDest: editingLocIdx != null ? (() => {
        const loc = locations[editingLocIdx];
        if (!loc) return null;
        return { id: `loc::${loc.actualAddress || loc.mainName}`, type: "location", name: loc.mainName || loc.actualAddress, address: loc.actualAddress || loc.mainName };
      })() : null,
      onSave: (newLoc) => {
        let next;
        if (editingLocIdx != null) {
          next = locations.map((l, i) => i === editingLocIdx ? { ...l, ...newLoc } : l);
        } else {
          next = [...locations || [], newLoc];
        }
        setLocations(next);
        setShowRouteCalc(false);
        setEditingLocIdx(null);
        if (lodgingsView.length > 0) recomputeDistances(next);
      },
      onClose: () => {
        setShowRouteCalc(false);
        setEditingLocIdx(null);
      }
    }
  ), showLodgingMgr && /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: () => setShowLodgingMgr(false) }, /* @__PURE__ */ React.createElement("div", { className: "modal", onClick: (e) => e.stopPropagation(), style: { minWidth: 480, maxWidth: 600 } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 } }, /* @__PURE__ */ React.createElement("h3", { style: { margin: 0, fontSize: 15 } }, "\u9A7B\u5730\u7BA1\u7406"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => setShowLodgingMgr(false), style: { fontSize: 16, padding: "2px 6px" } }, "\u2715")), /* @__PURE__ */ React.createElement("div", { className: "cs-card-list" }, lodgingsView.map((ldg, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: "cs-lodging-card" }, /* @__PURE__ */ React.createElement("div", { className: "cs-card-num" }, i + 1), /* @__PURE__ */ React.createElement("div", { className: "cs-card-body" }, /* @__PURE__ */ React.createElement("div", { className: "cs-card-body-row" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "\u522B\u540D\uFF08\u5982\uFF1A\u6F14\u5458\u9A7B\u5730\uFF09",
      value: ldg.alias || "",
      onChange: (e) => updateLodging(i, { alias: e.target.value }),
      style: { flex: "0 0 180px" }
    }
  ), /* @__PURE__ */ React.createElement(
    LodgingAddressInput,
    {
      value: ldg.address || "",
      confirmed: !!ldg.confirmed,
      onCommit: (addr, isConfirmed) => updateLodging(i, { address: addr, confirmed: isConfirmed })
    }
  ))), /* @__PURE__ */ React.createElement("div", { className: "cs-card-actions" }, /* @__PURE__ */ React.createElement("button", { className: "cs-card-move", onClick: () => moveLodging(i, -1), disabled: i === 0 }, "\u25B2"), /* @__PURE__ */ React.createElement("button", { className: "cs-card-move", onClick: () => moveLodging(i, 1), disabled: i === lodgingsView.length - 1 }, "\u25BC"), /* @__PURE__ */ React.createElement("button", { className: "cs-card-del", onClick: () => removeLodging(i), title: "\u5220\u9664" }, "\u2715"))))), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", style: { marginTop: 10 }, onClick: addLodging }, "+ \u6DFB\u52A0\u9A7B\u5730"))));
}
function CallSheetPreviewBlock({ day, title, profile, roleSchedule, rowsById, callSheet, productionReport, pageKind, minimal }) {
  if (!day) return null;
  const crew = day.crewMembers || [];
  const deps = day.departures || [];
  const segments = day.segments || [];
  const zhOrd = (n) => "\u4E00\u4E8C\u4E09\u56DB\u4E94\u516D\u4E03\u516B\u4E5D\u5341".charAt(n) || String(n + 1);
  const roleEntries = roleSchedule?.roles || [];
  const roleMap = new Map(roleEntries.map((r) => [r.label, r]));
  const allRoleColumns = (profile?.columns || []).filter((c) => c.type === "role");
  const roleColumns = useMemo(() => {
    const usedRoleIds = /* @__PURE__ */ new Set();
    for (const seg of segments) {
      for (const sid of seg.sceneIds || []) {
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
  const totalPages = segments.reduce((acc, seg) => acc + (seg.pages || 0), 0);
  const dayNum = productionReport?.dayNum || null;
  const weekday = (() => {
    if (!day?.date) return "";
    const d = new Date(day.date.replace(/-/g, "/"));
    if (Number.isNaN(d.getTime())) return "";
    return ["\u5468\u65E5", "\u5468\u4E00", "\u5468\u4E8C", "\u5468\u4E09", "\u5468\u56DB", "\u5468\u4E94", "\u5468\u516D"][d.getDay()];
  })();
  const weatherText = callSheet?.weather || productionReport?.forecastWeather || productionReport?.actualWeather || "";
  const departureText = callSheet?.departure || deps.map((d) => `${(d.group || "").trim()} ${(d.time || "").trim()}`.trim()).filter(Boolean).join("  ");
  const totalCols = 6 + (minimal ? 0 : 1) + roleColumns.length + 8;
  return /* @__PURE__ */ React.createElement("div", { className: `cs-xls-page ${pageKind || ""}`.trim() }, /* @__PURE__ */ React.createElement("table", { className: "cs-xls-tbl", cellSpacing: "0", cellPadding: "0" }, /* @__PURE__ */ React.createElement("colgroup", null, /* @__PURE__ */ React.createElement("col", { className: "cs-col-a" }), /* @__PURE__ */ React.createElement("col", { className: "cs-col-b" }), /* @__PURE__ */ React.createElement("col", { className: "cs-col-c" }), /* @__PURE__ */ React.createElement("col", { className: "cs-col-d" }), /* @__PURE__ */ React.createElement("col", { className: "cs-col-e" }), /* @__PURE__ */ React.createElement("col", { className: "cs-col-f" }), !minimal && /* @__PURE__ */ React.createElement("col", { className: "cs-col-g" }), roleColumns.map((_, i) => /* @__PURE__ */ React.createElement("col", { key: i, className: "cs-col-role" })), /* @__PURE__ */ React.createElement("col", { className: "cs-col-al" }), /* @__PURE__ */ React.createElement("col", { className: "cs-col-am" }), /* @__PURE__ */ React.createElement("col", { className: "cs-col-an" }), /* @__PURE__ */ React.createElement("col", { className: "cs-col-ao" }), /* @__PURE__ */ React.createElement("col", { className: "cs-col-ap" }), /* @__PURE__ */ React.createElement("col", { className: "cs-col-aq" }), /* @__PURE__ */ React.createElement("col", { className: "cs-col-ar" }), /* @__PURE__ */ React.createElement("col", { className: "cs-col-as" })), /* @__PURE__ */ React.createElement("tbody", null, !minimal && /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("tr", { className: "cs-xls-r-title" }, /* @__PURE__ */ React.createElement("td", { colSpan: totalCols }, (() => {
    if (callSheet?.noticeTitle) return callSheet.noticeTitle;
    const raw = day.projectName || "\u2014";
    const name = raw.startsWith("\u300A") && raw.endsWith("\u300B") ? raw.slice(1, -1) : raw;
    return `\u300A${name}\u300B \u9884\u5907\u901A\u544A\u5355  ${title || day.date || ""}  ${weekday}  ${dayNum != null ? `\u7B2C${dayNum}\u5929` : ""}`;
  })())), /* @__PURE__ */ React.createElement("tr", { className: "cs-xls-r-crew" }, /* @__PURE__ */ React.createElement("td", { colSpan: totalCols }, profile?.crew?.crewLine || (() => {
    const parts = [];
    if (profile?.crew?.director) parts.push(`\u5BFC\u6F14\uFF1A${profile.crew.director}`);
    if (profile?.crew?.dop) parts.push(`\u6444\u5F71\u6307\u5BFC\uFF1A${profile.crew.dop}`);
    if (profile?.crew?.artDirector) parts.push(`\u7F8E\u672F\u6307\u5BFC\uFF1A${profile.crew.artDirector}`);
    if (profile?.crew?.stylingDirector) parts.push(`\u9020\u578B\u6307\u5BFC\uFF1A${profile.crew.stylingDirector}`);
    return parts.join("    ") || "";
  })())), /* @__PURE__ */ React.createElement("tr", { className: "cs-xls-r-dep" }, /* @__PURE__ */ React.createElement("td", { colSpan: totalCols }, "\u51FA\u53D1\u65F6\u95F4\uFF1A\u3010", departureText || "", "\u3011 \xA0 \u62CD\u6444\u5185\u5BB9\uFF1A", day.sceneCount || 0, "\u573A/", pageDisp(totalPages), "\u9875", weatherText ? /* @__PURE__ */ React.createElement(Fragment, null, " \xA0 \u5929\u6C14\u9884\u62A5\uFF1A", weatherText) : null, callSheet?.sunrise ? /* @__PURE__ */ React.createElement(Fragment, null, " \xA0 \u65E5\u51FA\uFF1A", callSheet.sunrise) : null, callSheet?.sunset ? /* @__PURE__ */ React.createElement(Fragment, null, " \xA0 \u65E5\u843D\uFF1A", callSheet.sunset) : null)), /* @__PURE__ */ React.createElement("tr", { className: "cs-xls-r-roles" }, /* @__PURE__ */ React.createElement("td", { colSpan: 6, rowSpan: 2, className: "cs-xls-td-schedule-note" }, callSheet?.scheduleNote || profile?.crew?.scheduleNote || ""), /* @__PURE__ */ React.createElement("td", { className: "cs-xls-td-g-label" }, "\u89D2\u8272"), roleColumns.map((col, i) => /* @__PURE__ */ React.createElement("td", { key: i, className: "cs-xls-td-role-v" }, col.label)), /* @__PURE__ */ React.createElement("td", { colSpan: 8, rowSpan: 3, className: "cs-xls-td-crew-phones" }, profile?.crew?.crewPhones ? profile.crew.crewPhones.split("\n").map((line, i) => /* @__PURE__ */ React.createElement("div", { key: i }, line)) : crew.map((m, i) => /* @__PURE__ */ React.createElement("span", { key: i, className: "cs-xls-crew-item" }, m.role, "\uFF1A", m.name, m.phone ? ` ${m.phone}` : "")))), /* @__PURE__ */ React.createElement("tr", { className: "cs-xls-r-roles" }, /* @__PURE__ */ React.createElement("td", { className: "cs-xls-td-g-label" }, "\u6F14\u5458"), roleColumns.map((col, i) => {
    const actor = roleMap.get(col.label)?.actor || "";
    return /* @__PURE__ */ React.createElement("td", { key: i, className: "cs-xls-td-role-v" }, actor);
  })), /* @__PURE__ */ React.createElement("tr", { className: "cs-xls-r-info" }, /* @__PURE__ */ React.createElement("td", { className: "cs-xls-td-info-label" }, "\u7279\u7EA6\u53CA\u7FA4\u6F14", /* @__PURE__ */ React.createElement("br", null), "\u670D\u5316\u65F6\u95F4"), /* @__PURE__ */ React.createElement("td", { colSpan: 5 }, callSheet?.extras || ""), /* @__PURE__ */ React.createElement("td", { className: "cs-xls-td-g-label" }, "\u5316\u5986", /* @__PURE__ */ React.createElement("br", null), "\u5730\u70B9"), roleColumns.map((_, i) => /* @__PURE__ */ React.createElement("td", { key: i, className: "cs-xls-td-role-cell" }))), /* @__PURE__ */ React.createElement("tr", { className: "cs-xls-r-info" }, /* @__PURE__ */ React.createElement("td", { className: "cs-xls-td-info-label" }, "\u9053\u5177\u8F66\u65F6\u95F4", /* @__PURE__ */ React.createElement("br", null), "\u63D0\u793A"), /* @__PURE__ */ React.createElement("td", { colSpan: 5 }, callSheet?.props || ""), /* @__PURE__ */ React.createElement("td", { className: "cs-xls-td-g-label" }, "\u5316\u5986", /* @__PURE__ */ React.createElement("br", null), "\u65F6\u95F4"), roleColumns.map((_, i) => /* @__PURE__ */ React.createElement("td", { key: i, className: "cs-xls-td-role-cell" })), /* @__PURE__ */ React.createElement("td", { colSpan: 8 }))), minimal && /* @__PURE__ */ React.createElement("tr", { className: "cs-xls-r-title" }, /* @__PURE__ */ React.createElement("td", { colSpan: totalCols }, "\u660E\u65E5\u62CD\u6444\u9884\u544A  ", day?.date || title || "")), /* @__PURE__ */ React.createElement("tr", { className: "cs-xls-r-colhead" }, /* @__PURE__ */ React.createElement("td", null, "\u96C6-\u573A"), /* @__PURE__ */ React.createElement("td", null, "\u573A\u666F\u540D\u79F0"), /* @__PURE__ */ React.createElement("td", null, "\u5149\u666F"), /* @__PURE__ */ React.createElement("td", null, "\u5185\u5916"), /* @__PURE__ */ React.createElement("td", null, "\u9875\u6570"), /* @__PURE__ */ React.createElement("td", null, "\u4E3B\u8981\u5185\u5BB9"), !minimal && /* @__PURE__ */ React.createElement("td", { className: "cs-xls-td-g-label" }, "\u4EA4\u5986", /* @__PURE__ */ React.createElement("br", null), "\u65F6\u95F4"), roleColumns.map((col, i) => /* @__PURE__ */ React.createElement("td", { key: i, className: "cs-xls-td-role-v" }, col.abbrev || col.label.charAt(0))), /* @__PURE__ */ React.createElement("td", null, "\u7279\u7EA6"), /* @__PURE__ */ React.createElement("td", null, "\u7FA4\u6F14"), /* @__PURE__ */ React.createElement("td", null, "\u670D\u88C5\u63D0\u793A"), /* @__PURE__ */ React.createElement("td", null, "\u5316\u5986\u63D0\u793A"), /* @__PURE__ */ React.createElement("td", null, "\u9053\u5177\u63D0\u793A"), /* @__PURE__ */ React.createElement("td", null, "\u7279\u6B8A\u90E8\u95E8"), /* @__PURE__ */ React.createElement("td", null, "\u7279\u62CD\u63D0\u793A"), /* @__PURE__ */ React.createElement("td", null, "\u5907\u6CE8")), segments.map((seg, segIdx) => {
    const sceneRows = (seg.sceneIds || []).map((sid) => rowsById?.get(sid)).filter(Boolean);
    return /* @__PURE__ */ React.createElement(Fragment, { key: segIdx }, !minimal && /* @__PURE__ */ React.createElement("tr", { className: "cs-xls-r-loc-banner" }, /* @__PURE__ */ React.createElement("td", { colSpan: totalCols }, seg.text || `\u7B2C${zhOrd(segIdx)}\u62CD\u6444\u73B0\u573A\uFF1A${seg.mainName || "\u2014"}`)), sceneRows.map((row, ri) => {
      const f = row.fields || {};
      const ji = f.ji;
      const chang = f.chang;
      const label = ji != null && ji !== "" && ji !== 0 ? `${ji}-${chang || ""}` : chang != null ? String(chang) : "";
      return /* @__PURE__ */ React.createElement("tr", { key: row.id || ri, className: "cs-xls-r-scene" }, /* @__PURE__ */ React.createElement("td", null, label), /* @__PURE__ */ React.createElement("td", null, f.scene || ""), /* @__PURE__ */ React.createElement("td", null, f.tod || ""), /* @__PURE__ */ React.createElement("td", null, f.io || ""), /* @__PURE__ */ React.createElement("td", null, f.pages ? pageDisp(f.pages) : ""), /* @__PURE__ */ React.createElement("td", null, f.summary || ""), !minimal && /* @__PURE__ */ React.createElement("td", null), roleColumns.map((col, ci) => /* @__PURE__ */ React.createElement("td", { key: ci, className: "cs-xls-td-role-cell" }, f[col.id] || "")), /* @__PURE__ */ React.createElement("td", null, f.extra_cast || ""), /* @__PURE__ */ React.createElement("td", null, f.background || ""), /* @__PURE__ */ React.createElement("td", null, f.costume_notes || ""), /* @__PURE__ */ React.createElement("td", null, f.makeup_notes || ""), /* @__PURE__ */ React.createElement("td", null, f.props_notes || ""), /* @__PURE__ */ React.createElement("td", null, f.special_dept || ""), /* @__PURE__ */ React.createElement("td", null, f.special_shoot || ""), /* @__PURE__ */ React.createElement("td", null, f.shoot_notes || ""));
    }));
  }))));
}
const DEFAULT_NOTICE_NOTES = [
  "\u2605 \u5982\u6709\u95EE\u9898\u8BF7\u52A1\u5FC5\u524D\u4E00\u665A\u4E0E\u5BFC\u6F14\u90E8\u95E8\u6C9F\u901A\uFF0C\u675C\u7EDD\u5C06\u95EE\u9898\u62D6\u5EF6\u81F3\u73B0\u573A\uFF0C\u4EE5\u514D\u5F71\u54CD\u62CD\u6444\u8FDB\u5EA6\uFF1B\u53E6\uFF1A\u5404\u90E8\u95E8\u8BF7\u505A\u597D\u901A\u544A\u5DE5\u4F5C\u51C6\u5907\u9F50\u5168\u6240\u9700\u7269\u54C1\uFF01",
  "\u2605 \u5236\u7247\u90E8\u95E8\u5B89\u6392\u597D\u6F14\u5458\u4F11\u606F\u533A\uFF0C\u68B3\u5316\u670D\u5DE5\u4F5C\u533A\uFF01\u5404\u90E8\u95E8\u6CE8\u610F\u62CD\u6444\u73AF\u5883\u536B\u751F\uFF0C\u63A7\u5236\u97F3\u91CF\uFF0C\u5207\u52FF\u5230\u5904\u5438\u70DF\uFF0C\u6CE8\u610F\u5267\u7EC4\u516C\u4F17\u5F62\u8C61\uFF0C\u4F69\u6234\u597D\u5DE5\u4F5C\u8BC1\u53CA\u53E3\u7F69 \uFF01",
  "\u2605 \u9047\u5185\u666F\u53CA\u8DEF\u7A0B\u8F83\u8FDC\u7684\u573A\u666F\uFF0C\u5927\u578B\u7BB1\u8F66\u3001\u706F\u5149\u90E8\u95E8\u3001\u5236\u7247\u90E8\u95E8\u81EA\u884C\u5B89\u6392\u63D0\u524D\u51FA\u53D1\uFF1B\u5982\u9047\u65B0\u7684\u573A\u666F\uFF0C\u8BF7\u5916\u8054\u8001\u5E08\u63D0\u524D\u544A\u77E5\u73B0\u573A\u5236\u7247\u53CA\u8F66\u7BA1\u884C\u8F66\u8DEF\u7EBF \uFF01",
  "\u2605 \u6F14\u5458\u51FA\u53D1\u65F6\u95F4\u82E5\u6709\u8C03\u6574\u4EE5\u73B0\u573A\u8FDB\u5EA6\u4E3A\u51C6,\u62CD\u6444\u987A\u5E8F\u6839\u636E\u73B0\u573A\u62CD\u6444\u60C5\u51B5\u8C03\u914D\u53CA\u901A\u77E5 \uFF01",
  "\u2605\u8BF7\u5236\u7247\u90E8\u95E8\u51C6\u5907\u597D\u9632\u96E8\u7528\u5177\u53CA\u9ED1\u5E03\uFF0C\u7EFF\u5E03\uFF0C\u98CE\u6247\uFF0C\u5982\u9700\u540A\u8F66\u8BF7\u4E0E\u73B0\u573A\u5236\u7247\u8054\u7CFB \uFF01"
];
function CallSheetFooterBlock({ profile, totalCols, tableDate }) {
  const walkie = profile?.walkieChannels || "\u5BF9\u8BB2\u673A\u9891\u9053\uFF1A\u5BFC\u6F14\u7EC401  \u6444\u5F71\u7EC402  \u79FB\u52A8\u7EC403  \u706F\u5149\u7EC404  \u5F55\u97F3\u7EC405  \u68B3\u5316\u7EC406  \u670D\u88C5\u7EC407  \u9053\u5177\u7EC408  \u52A8\u4F5C\u7EC409  \u89C6\u6548\u7EC410  \u98DE\u8F66\u7279\u7EC411  \u70DF\u706B\u7EC412  \u5907\u752813  \u5907\u752814  \u5907\u752815  \u5236\u7247\u7EC416";
  const notes = Array.isArray(profile?.crew?.noticeNotes) && profile.crew.noticeNotes.some(Boolean) ? profile.crew.noticeNotes : DEFAULT_NOTICE_NOTES;
  const tabtime = tableDate ? tableDate.replace(/-/g, "/") : (/* @__PURE__ */ new Date()).toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
  const noteBodyCols = Math.max(1, totalCols - 4);
  return /* @__PURE__ */ React.createElement("div", { className: "cs-xls-page cs-xls-footer" }, /* @__PURE__ */ React.createElement("table", { className: "cs-xls-tbl", cellSpacing: "0", cellPadding: "0" }, /* @__PURE__ */ React.createElement("tbody", null, /* @__PURE__ */ React.createElement("tr", { className: "cs-xls-r-walkie" }, /* @__PURE__ */ React.createElement("td", { colSpan: totalCols, className: "cs-xls-td-walkie" }, walkie)), notes.map((line, i) => /* @__PURE__ */ React.createElement("tr", { key: i, className: "cs-xls-r-note" }, i === 0 && /* @__PURE__ */ React.createElement("td", { rowSpan: notes.length, className: "cs-xls-td-note-label" }, "\u5907\u6CE8"), /* @__PURE__ */ React.createElement("td", { colSpan: noteBodyCols, className: "cs-xls-td-note-body" }, line), i === 0 && /* @__PURE__ */ React.createElement("td", { rowSpan: notes.length, colSpan: 3, className: "cs-xls-td-tabtime" }, "\u5236\u8868\u65F6\u95F4", /* @__PURE__ */ React.createElement("br", null), tabtime))))));
}
function CallSheetSettings({ profile, onClose, onSave }) {
  const [crew, setCrew] = useState(() => {
    const c = { ...profile.crew || {} };
    if (!Array.isArray(c.noticeNotes) || !c.noticeNotes.some(Boolean)) {
      c.noticeNotes = [...DEFAULT_NOTICE_NOTES];
    }
    return c;
  });
  const [lodgings, setLodgings] = useState([...profile.lodgings || []]);
  const [carRatio, setCarRatio] = useState(profile.carRatio || 1.4);
  const [departures, setDepartures] = useState([...profile.departures || []]);
  const [walkieChannels, setWalkieChannels] = useState(
    profile.walkieChannels ?? "\u5BF9\u8BB2\u673A\u9891\u9053\uFF1A\u5BFC\u6F14\u7EC401  \u6444\u5F71\u7EC402  \u79FB\u52A8\u7EC403  \u706F\u5149\u7EC404  \u5F55\u97F3\u7EC405  \u68B3\u5316\u7EC406  \u670D\u88C5\u7EC407  \u9053\u5177\u7EC408  \u52A8\u4F5C\u7EC409  \u89C6\u6548\u7EC410  \u98DE\u8F66\u7279\u7EC411  \u70DF\u706B\u7EC412  \u5907\u752813  \u5907\u752814  \u5907\u752815  \u5236\u7247\u7EC416"
  );
  const setCrewField = (k, v) => setCrew((c) => ({ ...c, [k]: v }));
  const addLodging = () => setLodgings((arr) => [...arr, { name: "", address: "" }]);
  const updateLodging = (i, patch) => setLodgings((arr) => arr.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  const removeLodging = (i) => setLodgings((arr) => arr.filter((_, idx) => idx !== i));
  const addDeparture = () => setDepartures((arr) => [...arr, { group: "", time: "" }]);
  const updateDeparture = (i, patch) => setDepartures((arr) => arr.map((d, idx) => idx === i ? { ...d, ...patch } : d));
  const removeDeparture = (i) => setDepartures((arr) => arr.filter((_, idx) => idx !== i));
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement("div", { className: "modal modal-wide cs-settings", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, "\u2699 \u9879\u76EE\u7EA7\u901A\u544A\u8BBE\u7F6E"), /* @__PURE__ */ React.createElement("p", { className: "cs-hint" }, '\u8FD9\u91CC\u7EF4\u62A4\u7684\u4EBA\u5458\u3001\u9A7B\u5730\u3001\u8F66\u7A0B\u7CFB\u6570\u4F1A\u7528\u5728\u901A\u544A\u5BFC\u51FA\u65F6\u3002\u6BCF\u5929\u7684"\u51FA\u53D1\u65F6\u95F4"\u7B49\u53EF\u5728\u901A\u544A\u9875\u5355\u72EC\u8986\u76D6\u3002'), /* @__PURE__ */ React.createElement("div", { className: "cs-section" }, /* @__PURE__ */ React.createElement("div", { className: "cs-section-title" }, "\u51FA\u53D1\u65F6\u95F4\uFF08\u7EC4\u522B / \u65F6\u95F4\uFF09", /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: addDeparture, style: { marginLeft: 12 } }, "+ \u6DFB\u52A0")), departures.length === 0 && /* @__PURE__ */ React.createElement("div", { className: "cs-section-hint" }, "\u4F8B\uFF1A\u5BFC\u6F14 09:00 \xB7 \u5927\u961F 08:15 \xB7 \u89C6\u6548 08:15\u3002"), departures.map((d, i) => /* @__PURE__ */ React.createElement("div", { className: "cs-lodging-row", key: i }, /* @__PURE__ */ React.createElement(
    "input",
    {
      placeholder: "\u7EC4\u522B\uFF08\u5982\uFF1A\u5927\u961F\uFF09",
      value: d.group || "",
      onChange: (e) => updateDeparture(i, { group: e.target.value }),
      style: { flex: "0 0 180px" }
    }
  ), /* @__PURE__ */ React.createElement(
    "input",
    {
      placeholder: "HH:MM",
      value: d.time || "",
      onChange: (e) => updateDeparture(i, { time: e.target.value }),
      style: { flex: "0 0 100px" }
    }
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn",
      onClick: () => removeDeparture(i),
      style: { color: "#b91c1c" }
    },
    "\xD7 \u5220\u9664"
  )))), /* @__PURE__ */ React.createElement("div", { className: "cs-section" }, /* @__PURE__ */ React.createElement("div", { className: "cs-section-title" }, "\u901A\u544A\u8868\u5934\u6587\u6848\uFF08\u76F4\u63A5\u7F16\u8F91\uFF0C\u5BFC\u51FA\u65F6\u539F\u6837\u5199\u5165\uFF09"), /* @__PURE__ */ React.createElement("div", { className: "cs-form" }, /* @__PURE__ */ React.createElement("div", { className: "cs-field cs-field-wide" }, /* @__PURE__ */ React.createElement("label", null, "\u5BFC\u6F14\u884C"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "\u5BFC\u6F14\uFF1A\u8521\u5CB3\u52CB  \u6444\u5F71\u6307\u5BFC\uFF1A\u9648\u83B9  \u7F8E\u672F\u6307\u5BFC\uFF1A\u5085\u82F1\u5F70  \u9020\u578B\u6307\u5BFC\uFF1A\u674E\u7487",
      value: crew.crewLine || "",
      onChange: (e) => setCrewField("crewLine", e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "cs-field cs-field-wide" }, /* @__PURE__ */ React.createElement("label", null, "\u8054\u7CFB\u4EBA\u7535\u8BDD\uFF08\u591A\u884C\uFF0C\u5199\u5165\u901A\u544A A5 \u5927\u6846\uFF09"), /* @__PURE__ */ React.createElement(
    "textarea",
    {
      rows: 10,
      placeholder: "\u6267\u884C\u5BFC\u6F14\uFF1A\u9648\u6668 15515887603\uFF1B\u73B0\u573A\u526F\u5BFC\u6F14\uFF1A\u5218\u5B87 18211209797\uFF1B\n\u6444\u5F71\u5E08\uFF1A\u9EC4\u5149\u5E86 18600705808\uFF1B\u79FB\u52A8\u7EC4\u957F\uFF1A\u5415\u4FDD\u950B 13691302936\uFF1B",
      value: crew.crewPhones || "",
      onChange: (e) => setCrewField("crewPhones", e.target.value),
      style: { fontFamily: "var(--font-mono)", fontSize: 11, lineHeight: 1.6 }
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "cs-field cs-field-wide" }, /* @__PURE__ */ React.createElement("label", null, "\u2605 \u5907\u6CE8\u63D0\u793A\uFF08\u5199\u5165\u901A\u544A\u53F3\u4E0A\u89D2\uFF09"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "\u260513:00\u51C6\u65F6\u5F00\u62CD\u7B2C\u4E00\u955C  \u2605\u89D2\u8272\u6392\u5E8F\uFF1A\u6309\u5267\u672C\u89D2\u8272\u51FA\u573A\u987A\u5E8F\u8FDB\u884C\u6392\u5E8F",
      value: crew.scheduleNote || "",
      onChange: (e) => setCrewField("scheduleNote", e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "cs-field cs-field-wide" }, /* @__PURE__ */ React.createElement("label", null, "\u5BF9\u8BB2\u673A\u9891\u9053\uFF08\u5199\u5165\u901A\u544A\u5E95\u90E8\u9891\u9053\u884C\uFF09"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "\u5BF9\u8BB2\u673A\u9891\u9053\uFF1A\u5BFC\u6F14\u7EC401  \u6444\u5F71\u7EC402  \u79FB\u52A8\u7EC403  \u706F\u5149\u7EC404  ...",
      value: walkieChannels,
      onChange: (e) => setWalkieChannels(e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "cs-field cs-field-wide" }, /* @__PURE__ */ React.createElement("label", null, "\u5907\u6CE8\uFF08\u901A\u544A\u5E95\u90E8\u5907\u6CE8\u884C\uFF0C\u6BCF\u884C\u4E00\u6761\uFF0C\u51715\u884C\uFF09"), [0, 1, 2, 3, 4].map((i) => /* @__PURE__ */ React.createElement(
    "input",
    {
      key: i,
      type: "text",
      placeholder: `\u5907\u6CE8\u7B2C${i + 1}\u884C`,
      value: (crew.noticeNotes || [])[i] || "",
      onChange: (e) => {
        const arr = [...crew.noticeNotes || ["", "", "", "", ""]];
        arr[i] = e.target.value;
        setCrewField("noticeNotes", arr);
      },
      style: { marginBottom: 4 }
    }
  ))))), /* @__PURE__ */ React.createElement("div", { className: "cs-section" }, /* @__PURE__ */ React.createElement("div", { className: "cs-section-title" }, '\u9A7B\u5730\uFF08\u751F\u6210"\u7B2C\u4E00\u62CD\u6444\u73B0\u573A..."\u6587\u5B57\u65F6\u4F7F\u7528\uFF09', /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: addLodging, style: { marginLeft: 12 } }, "+ \u6DFB\u52A0\u9A7B\u5730")), lodgings.length === 0 && /* @__PURE__ */ React.createElement("div", { className: "cs-section-hint" }, "\u5C1A\u672A\u914D\u7F6E\u4EFB\u4F55\u9A7B\u5730\u3002"), lodgings.map((ldg, i) => /* @__PURE__ */ React.createElement("div", { className: "cs-lodging-row", key: i }, /* @__PURE__ */ React.createElement(
    "input",
    {
      placeholder: "\u540D\u79F0\uFF08\u5982\uFF1A\u76DB\u6377\u670D\u52A1\u516C\u5BD3\uFF09",
      value: ldg.name || "",
      onChange: (e) => updateLodging(i, { name: e.target.value }),
      style: { flex: "0 0 200px" }
    }
  ), /* @__PURE__ */ React.createElement(
    LodgingAddressInput,
    {
      value: ldg.address || "",
      confirmed: !!ldg.confirmed,
      onCommit: (addr, isConfirmed) => updateLodging(i, { address: addr, confirmed: isConfirmed })
    }
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn",
      onClick: () => removeLodging(i),
      style: { color: "#b91c1c" }
    },
    "\xD7 \u5220\u9664"
  )))), /* @__PURE__ */ React.createElement("div", { className: "cs-section" }, /* @__PURE__ */ React.createElement("div", { className: "cs-section-title" }, "\u8F66\u7A0B\u7CFB\u6570"), /* @__PURE__ */ React.createElement("div", { className: "cs-form" }, /* @__PURE__ */ React.createElement("div", { className: "cs-field" }, /* @__PURE__ */ React.createElement("label", null, "\u7CFB\u6570\uFF08\u9AD8\u5FB7\u8FD4\u56DE \xD7 \u6B64\u503C = \u5B9E\u9645\u8F66\u7A0B\uFF09"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "number",
      step: "0.1",
      min: "1",
      max: "3",
      value: carRatio,
      onChange: (e) => setCarRatio(parseFloat(e.target.value) || 1.4)
    }
  ), /* @__PURE__ */ React.createElement("span", { className: "cs-muted" }, "\u63A8\u8350 1.3\u20131.5\uFF08\u7ED9\u5835\u8F66 / \u7EA2\u7EFF\u706F\u7559\u4F59\u91CF\uFF09")))), /* @__PURE__ */ React.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose }, "\u53D6\u6D88"), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn primary",
      onClick: () => onSave({ crew, lodgings, carRatio, departures, walkieChannels })
    },
    "\u4FDD\u5B58"
  ))));
}
function loadAmapJs(key, secret) {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.__amapJsPromise) return window.__amapJsPromise;
  if (!key) return Promise.reject(new Error("\u7F3A\u5C11 amap_js_key"));
  window.__amapJsPromise = new Promise((resolve, reject) => {
    if (secret) window._AMapSecurityConfig = { securityJsCode: secret };
    const cb = `__amapInitCb_${Date.now()}`;
    window[cb] = () => {
      try {
        delete window[cb];
      } catch {
      }
      if (window.AMap) resolve(window.AMap);
      else reject(new Error("AMap \u52A0\u8F7D\u5B8C\u6210\u4F46 window.AMap \u4E0D\u5B58\u5728"));
    };
    const s = document.createElement("script");
    s.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}&plugin=AMap.PlaceSearch,AMap.AutoComplete,AMap.Driving,AMap.Geocoder&callback=${cb}`;
    s.async = true;
    s.onerror = () => reject(new Error("AMap \u811A\u672C\u52A0\u8F7D\u5931\u8D25 \u2014 \u68C0\u67E5 key / \u7F51\u7EDC"));
    document.head.appendChild(s);
  });
  return window.__amapJsPromise;
}
