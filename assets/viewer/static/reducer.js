const { useState, useReducer, useMemo, useEffect, useRef, useCallback, Fragment } = React;
function clientLog(event, detail) {
  try {
    if (window.__clientLog) window.__clientLog(event, detail || {});
  } catch (_) {
  }
}
clientLog("app-jsx-executing", {
  hasReact: !!window.React,
  hasReactDOM: !!window.ReactDOM
});
const TABS = [
  { id: "master", label: "\u987A\u573A\u8868" },
  { id: "byScene", label: "\u5206\u573A\u8868" },
  { id: "byRole", label: "\u89D2\u8272\u620F\u4EFD" },
  { id: "roles", label: "\u89D2\u8272" },
  { id: "bigPlan", label: "\u5927\u8BA1\u5212" },
  { id: "screenplay", label: "\u9500\u573A" },
  { id: "production", label: "\u751F\u4EA7\u8FDB\u5EA6" },
  { id: "callSheet", label: "\u62CD\u6444\u901A\u544A" },
  { id: "synopsis", label: "\u5267\u672C\u6982\u8FF0" },
  { id: "dashboard", label: "\u8FDB\u5EA6\u4EEA\u8868\u76D8" }
];
const STATUS_OPTIONS = [
  { value: "\u672A\u62CD", label: "\u672A\u62CD", en: "TODO", className: "untaken" },
  { value: "\u5DF2\u62CD", label: "\u5DF2\u62CD", en: "SHOT", className: "shot" },
  { value: "\u589E\u62CD", label: "\u589E\u62CD", en: "ADDED", className: "added" },
  { value: "\u8865\u62CD", label: "\u8865\u62CD", en: "RETAKE", className: "retake" },
  { value: "\u91CD\u62CD", label: "\u91CD\u62CD", en: "REDO", className: "redo" },
  { value: "\u7529\u620F", label: "\u7529\u620F", en: "SKIP", className: "shuai" },
  { value: "\u5220\u573A", label: "\u5220\u573A", en: "CUT", className: "discarded-status", divider: true }
];
const DEFAULT_TAGS = [
  { id: "tag_main_a", name: "A\u7EC4", color: "#2563eb" },
  // 蓝
  { id: "tag_main_b", name: "B\u7EC4", color: "#9333ea" },
  // 紫
  { id: "tag_squad", name: "\u5C0F\u5206\u961F", color: "#0284c7" }
  // 蓝
];
const TAG_COLOR_PALETTE = [
  "#2563eb",
  "#9333ea",
  "#0284c7",
  "#16a34a",
  "#0891b2",
  "#db2777",
  "#f97316",
  "#dc2626",
  "#475569",
  "#7c3aed",
  "#0e7490",
  "#15803d"
];
const STATUS_VALUES = STATUS_OPTIONS.map((s) => s.value);
const AUTO_UNSCHEDULE_STATUSES = /* @__PURE__ */ new Set(["\u8865\u62CD", "\u91CD\u62CD", "\u7529\u620F"]);
const STATUS_LABEL_SUFFIX = { "\u8865\u62CD": "(\u8865)", "\u91CD\u62CD": "(\u91CD)", "\u5DF2\u8865\u62CD": "(\u8865)", "\u5DF2\u91CD\u62CD": "(\u91CD)", "\u589E\u62CD": "(\u52A0)", "\u7529\u620F": "(\u7529)", "\u5220\u573A": "(\u5220)" };
const SHOT_DONE_STATUSES = /* @__PURE__ */ new Set(["\u5DF2\u62CD", "\u589E\u62CD", "\u5220\u573A", "\u5DF2\u8865\u62CD", "\u5DF2\u91CD\u62CD"]);
const UNDO_STACK_LIMIT = 50;
const SAVE_DEBOUNCE_MS = 300;
const HIDE_IN_DERIVED = /* @__PURE__ */ new Set(["shoot_notes"]);
const pageDisp = (intHundredths) => ((intHundredths || 0) / 100).toFixed(intHundredths % 10 === 0 ? 1 : 2).replace(/\.?0+$/, "") || "0";
const sumPages = (rows) => rows.reduce((acc, r) => acc + (r.fields.pages || 0), 0);
const sortByJiChang = (rows) => [...rows].sort((a, b) => {
  const ja = String(a.fields.ji ?? "");
  const jb = String(b.fields.ji ?? "");
  if (ja !== jb) {
    const na2 = parseInt(ja, 10), nb2 = parseInt(jb, 10);
    if (!isNaN(na2) && !isNaN(nb2)) return na2 - nb2;
    return ja.localeCompare(jb);
  }
  const ca = a.fields.chang, cb = b.fields.chang;
  const na = parseInt(ca, 10), nb = parseInt(cb, 10);
  if (!isNaN(na) && !isNaN(nb)) return na - nb;
  return String(ca).localeCompare(String(cb));
});
function roleAliasFromCellValue(value) {
  const s = String(value ?? "").trim();
  if (!s) return "";
  const m = s.match(/^[^\d\s,，、;；/／\\|()（）\[\]【】\-—→]+/);
  return (m ? m[0] : s[0] || "").trim();
}
function inferRoleAbbreviationFromRows(rows, roleId, label, fallback = "") {
  for (const row of rows || []) {
    const raw = row && row.fields ? row.fields[roleId] : "";
    const alias = roleAliasFromCellValue(raw);
    if (alias) return alias;
  }
  return fallback || String(label || "").trim()[0] || "";
}
function roleAliasCandidatesFromRows(rows, roleId) {
  const out = [];
  for (const row of rows || []) {
    const raw = row && row.fields ? row.fields[roleId] : "";
    const alias = roleAliasFromCellValue(raw);
    if (alias && !out.includes(alias)) out.push(alias);
  }
  return out;
}
function pickRoleAbbreviation(label, candidates, fallback = "") {
  const labelText = String(label || "");
  const ordered = (candidates || []).filter(Boolean);
  const push = (value) => {
    if (value && !ordered.includes(value)) ordered.push(value);
  };
  const genericTail = /(老师|律师|哥)$/.test(labelText) ? labelText.slice(-1) : "";
  const inName = ordered.filter((a) => a && labelText.includes(a) && a !== genericTail);
  const fromName = inName.sort((a, b) => {
    const ia = labelText.indexOf(a);
    const ib = labelText.indexOf(b);
    if (ia !== ib) return ia - ib;
    return a.length - b.length;
  })[0];
  if (fromName) return fromName;
  push(fallback);
  return ordered.find((a) => /[\u4e00-\u9fff]/.test(a) && a !== genericTail) || ordered[0] || labelText.trim()[0] || "";
}
function buildRoleAbbreviations(profile, rows) {
  const existing = profile && profile.roleAbbreviations || {};
  const out = { ...existing };
  const roleCols = (profile && profile.columns || []).filter((col) => col.type === "role");
  const candidatesByLabel = {};
  for (const col of roleCols) {
    const candidates = roleAliasCandidatesFromRows(rows, col.id);
    candidatesByLabel[col.label] = candidates;
    out[col.label] = pickRoleAbbreviation(col.label, candidates, col.abbrev || existing[col.label] || "");
  }
  const counts = {};
  for (const col of roleCols) {
    const a = out[col.label];
    if (a) counts[a] = (counts[a] || 0) + 1;
  }
  const used = /* @__PURE__ */ new Set();
  for (const col of roleCols) {
    const current = out[col.label];
    if (current && counts[current] <= 1 && !used.has(current)) {
      used.add(current);
    }
  }
  for (const col of roleCols) {
    const current = out[col.label];
    if (!current || counts[current] <= 1) continue;
    const replacement = (candidatesByLabel[col.label] || []).find((a) => a && counts[a] <= 1 && !used.has(a));
    if (replacement) {
      out[col.label] = replacement;
      used.add(replacement);
    }
  }
  return out;
}
const nextDate = (iso) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + 1);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
};
const formatDateCN = (iso) => {
  if (!iso) return "(\u672A\u5B9A\u65E5\u671F)";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${parseInt(m[2], 10)}\u6708${parseInt(m[3], 10)}\u65E5`;
};
const newDraftId = () => `_draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
const isoWeekday = (d) => (d.getDay() + 6) % 7 + 1;
const newSegmentId = () => `seg_${Math.random().toString(36).slice(2, 10)}`;
const STATUS_OUT = "out";
const STATUS_PENDING = "pending";
const STATUS_APPROVED = "approved";
const STATUS_IN = "in";
const STATUS_SYMBOL = {
  [STATUS_IN]: "\u2713",
  [STATUS_APPROVED]: "\u25CF",
  [STATUS_PENDING]: "\u25CB",
  [STATUS_OUT]: "\u2717"
};
const STATUS_CLASS = {
  [STATUS_IN]: "rs-in",
  [STATUS_APPROVED]: "rs-approved",
  [STATUS_PENDING]: "rs-pending",
  [STATUS_OUT]: "rs-out"
};
const STATUS_LABEL_CN = {
  [STATUS_IN]: "\u6B63\u5E38",
  [STATUS_APPROVED]: "\u5DF2\u6279\u8BF7\u5047",
  [STATUS_PENDING]: "\u5F85\u6279\u8BF7\u5047",
  [STATUS_OUT]: "\u65E0\u6863\u671F"
};
function segmentCovers(seg, isoDate) {
  if (!seg || !isoDate) return false;
  if (isoDate < seg.start || isoDate > seg.end) return false;
  if (seg.kind === "weekly") {
    const d = /* @__PURE__ */ new Date(isoDate + "T00:00:00");
    if (isNaN(d.getTime())) return false;
    return (seg.weekdays || []).includes(isoWeekday(d));
  }
  return true;
}
function roleStatusOnDate(roleEntry, isoDate) {
  if (!isoDate) return STATUS_IN;
  const segs = roleEntry && roleEntry.segments || [];
  if (segs.length === 0) return STATUS_IN;
  const inHit = segs.some((s) => s.type === "in" && segmentCovers(s, isoDate));
  if (!inHit) return STATUS_OUT;
  const pendingHit = segs.some((s) => s.type === "leave_pending" && segmentCovers(s, isoDate));
  if (pendingHit) return STATUS_PENDING;
  const approvedHit = segs.some((s) => s.type === "leave_approved" && segmentCovers(s, isoDate));
  if (approvedHit) return STATUS_APPROVED;
  return STATUS_IN;
}
function explainStatus(roleEntry, isoDate) {
  const segs = roleEntry && roleEntry.segments || [];
  const hits = segs.filter((s) => segmentCovers(s, isoDate));
  return hits;
}
const ISO_WEEKDAY_CN = ["", "\u5468\u4E00", "\u5468\u4E8C", "\u5468\u4E09", "\u5468\u56DB", "\u5468\u4E94", "\u5468\u516D", "\u5468\u65E5"];
function countInGroupRuns(segments) {
  if (!segments || segments.length === 0) return 0;
  const inSegs = segments.filter((s) => s.type === "in");
  if (inSegs.length === 0) return 0;
  const leaveSegs = segments.filter((s) => s.type === "leave_approved" || s.type === "leave_pending");
  const pad = (n) => String(n).padStart(2, "0");
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const inDates = /* @__PURE__ */ new Set();
  for (const seg of inSegs) {
    if (!seg.start || !seg.end) continue;
    const cur = /* @__PURE__ */ new Date(seg.start + "T12:00:00");
    const end = /* @__PURE__ */ new Date(seg.end + "T12:00:00");
    if (isNaN(cur.getTime()) || isNaN(end.getTime())) continue;
    let guard = 0;
    while (cur <= end && guard < 1e3) {
      inDates.add(toISO(cur));
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
  }
  for (const seg of leaveSegs) {
    if (!seg.start || !seg.end) continue;
    const cur = /* @__PURE__ */ new Date(seg.start + "T12:00:00");
    const end = /* @__PURE__ */ new Date(seg.end + "T12:00:00");
    if (isNaN(cur.getTime()) || isNaN(end.getTime())) continue;
    let guard = 0;
    while (cur <= end && guard < 1e3) {
      inDates.delete(toISO(cur));
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
  }
  if (inDates.size === 0) return 0;
  const sorted = [...inDates].sort();
  let runs = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = /* @__PURE__ */ new Date(sorted[i - 1] + "T12:00:00");
    prev.setDate(prev.getDate() + 1);
    if (toISO(prev) !== sorted[i]) runs++;
  }
  return runs;
}
function formatSegment(seg) {
  if (!seg) return "";
  if (seg.kind === "weekly") {
    const days = (seg.weekdays || []).map((w) => ISO_WEEKDAY_CN[w]).join("\u3001");
    return `${days} (${seg.start} \u2192 ${seg.end})`;
  }
  return seg.start === seg.end ? seg.start : `${seg.start} \u2192 ${seg.end}`;
}
const SEGMENT_TYPE_LABEL = {
  in: "\u5728\u7EC4\u6863\u671F",
  leave_approved: "\u5DF2\u6279\u8BF7\u5047",
  leave_pending: "\u5F85\u6279\u8BF7\u5047"
};
const SEGMENT_TYPE_CLASS = {
  in: "seg-in",
  leave_approved: "seg-approved",
  leave_pending: "seg-pending"
};
const DISCARD_SCENE_KEYS = /* @__PURE__ */ new Set(["\u5220", "\u5220\u573A", "\u5220\u620F", "\u5E9F\u573A", "\u5E9F", "\u5DF2\u5220", "\u274C", "\u2717"]);
function isDiscardSceneKey(key) {
  if (!key) return false;
  const s = String(key).trim();
  return DISCARD_SCENE_KEYS.has(s);
}
const OS_KEYS = /* @__PURE__ */ new Set(["OS", "os"]);
const INVALID_SCENE_KEYS = /* @__PURE__ */ new Set([...DISCARD_SCENE_KEYS, "OS", "os"]);
function migrateToSceneGroups(master) {
  if (master.sceneGroups && Array.isArray(master.sceneGroups) && master.sceneGroups.length > 0) {
    const rows2 = master.rows || [];
    const allGroupedKeys = new Set(master.sceneGroups.flatMap((g) => g.scenes || []));
    const extraInvalid2 = [];
    for (const r of rows2) {
      const k = r.fields && (r.fields.scene || "");
      if (!k) continue;
      if (!allGroupedKeys.has(k) && (OS_KEYS.has(k) || isDiscardSceneKey(k))) {
        extraInvalid2.push(k);
        allGroupedKeys.add(k);
      }
    }
    const extraValid2 = [];
    for (const r of rows2) {
      const k = r.fields && (r.fields.scene || "");
      if (!k || allGroupedKeys.has(k)) continue;
      if (!OS_KEYS.has(k) && !isDiscardSceneKey(k) && !r.discarded) {
        extraValid2.push(k);
        allGroupedKeys.add(k);
      }
    }
    if (extraInvalid2.length === 0 && extraValid2.length === 0) return master.sceneGroups;
    const validGroup = master.sceneGroups.find((g) => g.id === "g_valid") || master.sceneGroups.find((g) => g.name === "\u6709\u6548\u573A\u6B21");
    const invalidGroup = master.sceneGroups.find((g) => g.id === "g_invalid") || master.sceneGroups.find((g) => g.name === "\u65E0\u6548\u573A\u6B21");
    return master.sceneGroups.map((g) => {
      let extra = [];
      if (validGroup && g.id === validGroup.id && extraValid2.length > 0) extra = [...extra, ...extraValid2];
      if (invalidGroup && g.id === invalidGroup.id && extraInvalid2.length > 0) extra = [...extra, ...extraInvalid2];
      return extra.length > 0 ? { ...g, scenes: [...g.scenes, ...extra] } : g;
    });
  }
  const order = master.sceneOrder || [];
  const rows = master.rows || [];
  const orderSet = new Set(order);
  const extraInvalid = [];
  const extraValid = [];
  for (const r of rows) {
    const k = r.fields && (r.fields.scene || "");
    if (!k || orderSet.has(k)) continue;
    if (OS_KEYS.has(k) || isDiscardSceneKey(k) || r.discarded) {
      extraInvalid.push(k);
      orderSet.add(k);
    } else {
      extraValid.push(k);
      orderSet.add(k);
    }
  }
  const validScenes = [...order.filter((k) => !INVALID_SCENE_KEYS.has(k)), ...extraValid];
  const invalidScenes = [...order.filter((k) => INVALID_SCENE_KEYS.has(k)), ...extraInvalid];
  return [
    { id: "g_valid", name: "\u6709\u6548\u573A\u6B21", color: "green", scenes: validScenes },
    { id: "g_invalid", name: "\u65E0\u6548\u573A\u6B21", color: "red", scenes: invalidScenes }
  ];
}
function flattenSceneOrder(sceneGroups) {
  if (!sceneGroups) return [];
  return sceneGroups.flatMap((g) => g.scenes || []);
}
function sortBySubsceneThenJiChang(rs) {
  const baseSorted = sortByJiChang(rs);
  return [...baseSorted].sort((a, b) => {
    const sa = String(a.fields.subscene || "").trim();
    const sb = String(b.fields.subscene || "").trim();
    if (sa !== sb) {
      if (!sa) return 1;
      if (!sb) return -1;
      return sa.localeCompare(sb, "zh");
    }
    return 0;
  });
}
function sortSceneGroupRows(rs, customOrderIds) {
  const baseSorted = sortBySubsceneThenJiChang(rs);
  if (!Array.isArray(customOrderIds) || customOrderIds.length === 0) return baseSorted;
  const idxMap = new Map(customOrderIds.map((id, i) => [id, i]));
  return [...baseSorted].sort((a, b) => {
    const ia = idxMap.has(a.id) ? idxMap.get(a.id) : Infinity;
    const ib = idxMap.has(b.id) ? idxMap.get(b.id) : Infinity;
    if (ia !== ib) return ia - ib;
    return 0;
  });
}
function groupByScene(rows, sceneGroups, sceneRowOrder = null) {
  const sceneOrder = flattenSceneOrder(sceneGroups);
  const sceneToGroup = /* @__PURE__ */ new Map();
  if (sceneGroups) {
    for (const sg of sceneGroups) {
      for (const s of sg.scenes || []) sceneToGroup.set(s, sg.id);
    }
  }
  const map = /* @__PURE__ */ new Map();
  let osRows = [];
  let discardedRows = [];
  for (const r of rows) {
    if (r.discarded || isDiscardSceneKey(r.fields.scene)) {
      discardedRows.push(r);
      continue;
    }
    const key = r.fields.scene || "(\u672A\u586B\u5199\u573A\u666F)";
    if (OS_KEYS.has(key)) {
      osRows.push(r);
      continue;
    }
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(r);
  }
  const groups = [...map.entries()].map(([key, rs]) => ({
    key,
    rows: sortSceneGroupRows(rs, sceneRowOrder && sceneRowOrder[key]),
    pagesInt: sumPages(rs),
    isOS: false,
    isDiscarded: false,
    superGroupId: sceneToGroup.get(key) || null
  }));
  if (sceneOrder.length > 0) {
    const orderMap = new Map(sceneOrder.map((k, i) => [k, i]));
    groups.sort((a, b) => {
      const ia = orderMap.has(a.key) ? orderMap.get(a.key) : Infinity;
      const ib = orderMap.has(b.key) ? orderMap.get(b.key) : Infinity;
      if (ia !== ib) return ia - ib;
      if (b.rows.length !== a.rows.length) return b.rows.length - a.rows.length;
      return a.key.localeCompare(b.key, "zh");
    });
  } else {
    groups.sort((a, b) => {
      if (b.rows.length !== a.rows.length) return b.rows.length - a.rows.length;
      if (b.pagesInt !== a.pagesInt) return b.pagesInt - a.pagesInt;
      return a.key.localeCompare(b.key, "zh");
    });
  }
  if (osRows.length > 0) {
    groups.push({ key: "OS", rows: sortByJiChang(osRows), pagesInt: sumPages(osRows), isOS: true, isDiscarded: false, superGroupId: sceneToGroup.get("OS") || null });
  }
  if (discardedRows.length > 0) {
    groups.push({ key: "\u5220\u573A", rows: sortByJiChang(discardedRows), pagesInt: sumPages(discardedRows), isOS: false, isDiscarded: true, superGroupId: sceneToGroup.get("\u5220\u573A") || null });
  }
  return groups;
}
function groupByRole(rows, roleColumns) {
  const active = rows.filter((r) => !r.discarded);
  const totalScenes = active.length;
  const totalPages = sumPages(active);
  return roleColumns.map((col) => {
    const inRole = active.filter((r) => !!r.fields[col.id]);
    return {
      key: col.label,
      column: col,
      rows: sortByJiChang(inRole),
      totalScenes,
      totalPages
    };
  }).filter((g) => g.rows.length > 0);
}
function sceneBannerStats(rows) {
  const byTod = {}, byIo = {};
  for (const r of rows) {
    const tod = r.fields.tod || "?";
    const io = r.fields.io || "?";
    (byTod[tod] = byTod[tod] || []).push(r.fields.pages || 0);
    (byIo[io] = byIo[io] || []).push(r.fields.pages || 0);
  }
  const fmt = (d) => Object.keys(d).sort().map(
    (k) => `${k}${d[k].length}\u573A${pageDisp(d[k].reduce((a, b) => a + b, 0))}\u9875`
  ).join(" / ");
  return { byTodStr: fmt(byTod), byIoStr: fmt(byIo) };
}
const groupStats = (rows) => ({
  count: rows.length,
  pagesInt: sumPages(rows)
});
const statusClass = (s) => {
  if (s === "\u5DF2\u62CD") return "shot";
  if (s === "\u589E\u62CD") return "added";
  if (s === "\u8865\u62CD") return "retake";
  if (s === "\u91CD\u62CD") return "redo";
  if (s === "\u7529\u620F") return "shuai";
  if (s === "\u5220\u573A" || s === "\u5220\u620F") return "discarded-status";
  return "untaken";
};
async function apiGet(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`GET ${path} failed: ${r.status}`);
  return r.json();
}
async function apiPost(path, body) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body == null ? null : JSON.stringify(body)
  });
  if (!r.ok) throw new Error(`POST ${path} failed: ${r.status}`);
  return r.json();
}
async function triggerDownload(filename) {
  try {
    const resp = await fetch(`/api/download/${encodeURIComponent(filename)}`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2e3);
  } catch (e) {
    console.error("triggerDownload failed:", e);
  }
}
const initialState = {
  master: { rows: [], sceneOrder: [], sceneGroups: null },
  schedule: { groups: [], sceneState: {} },
  roleSchedule: { roles: [] },
  locationStatus: {},
  productionReports: {},
  viewStyles: { byScene: {}, byRole: {}, bigPlan: {}, production: {}, hideStatusSuffix: false },
  past: [],
  future: []
};
function snapshot(state) {
  return {
    master: JSON.parse(JSON.stringify(state.master)),
    schedule: JSON.parse(JSON.stringify(state.schedule)),
    roleSchedule: JSON.parse(JSON.stringify(state.roleSchedule)),
    locationStatus: JSON.parse(JSON.stringify(state.locationStatus || {})),
    productionReports: JSON.parse(JSON.stringify(state.productionReports || {})),
    viewStyles: JSON.parse(JSON.stringify(state.viewStyles || { byScene: {}, byRole: {}, bigPlan: {}, production: {}, hideStatusSuffix: false }))
  };
}
function pushUndo(state) {
  const past = [...state.past, snapshot(state)].slice(-UNDO_STACK_LIMIT);
  return { ...state, past, future: [] };
}
function _rsUpsert(roles, label, updater) {
  const idx = roles.findIndex((r) => r.label === label);
  if (idx >= 0) {
    const copy = [...roles];
    copy[idx] = updater(copy[idx]);
    return copy;
  }
  const newRole = updater({
    id: "r_" + Math.random().toString(16).slice(2, 10),
    label,
    actor: "",
    contractDays: null,
    contractStart: null,
    contractEnd: null,
    workHours: null,
    restHours: null,
    rawInput: "",
    segments: [],
    castStatus: "\u672A\u5B9A",
    castScheduleNotes: "",
    requestedSegments: []
  });
  return [...roles, newRole];
}
const _rsFind = (roles, label) => roles.find((r) => r.label === label) || null;
function reducer(state, action) {
  switch (action.type) {
    case "BOOTSTRAP": {
      const migratedSchedule = (() => {
        const sch = action.schedule || { groups: [], sceneState: {} };
        const map = { "\u5F85\u8865\u62CD": "\u8865\u62CD", "\u5220\u620F": "\u5220\u573A" };
        let changed = false;
        const newState = {};
        for (const [id, st] of Object.entries(sch.sceneState || {})) {
          const newStatus = map[st?.status];
          if (newStatus) {
            newState[id] = { ...st, status: newStatus };
            changed = true;
          } else if (st?.status === "\u5DF2\u8865\u62CD") {
            newState[id] = { ...st, status: "\u5DF2\u62CD", reshootKind: "reshoot" };
            changed = true;
          } else if (st?.status === "\u5DF2\u91CD\u62CD") {
            newState[id] = { ...st, status: "\u5DF2\u62CD", reshootKind: "retake" };
            changed = true;
          } else {
            newState[id] = st;
          }
        }
        let next = changed ? { ...sch, sceneState: newState } : sch;
        if (!Array.isArray(next.tags)) {
          next = { ...next, tags: DEFAULT_TAGS.map((t) => ({ ...t })) };
        }
        const tagsByName = new Map((next.tags || []).map((t) => [t.name, t]));
        const tagsById = new Map((next.tags || []).map((t) => [t.id, t]));
        const groups = (next.groups || []).map((g) => {
          const patch = {};
          if (g.tagId === void 0) patch.tagId = null;
          const curTagId = "tagId" in patch ? patch.tagId : g.tagId;
          if (curTagId) {
            const tag = tagsById.get(curTagId);
            if (tag) patch.subGroup = tag.name;
          } else if (g.subGroup && tagsByName.has(g.subGroup)) {
            patch.tagId = tagsByName.get(g.subGroup).id;
          }
          return Object.keys(patch).length ? { ...g, ...patch } : g;
        });
        return { ...next, groups };
      })();
      const migratedReports = (() => {
        const rawReports = action.productionReports || {};
        const sIds = new Set((migratedSchedule.groups || []).map((g) => g.id));
        const stableTail = (gid) => {
          const m = String(gid || "").match(/(_draft_\d+_\w+|tag_[\w-]+)$/);
          return m ? m[1] : null;
        };
        const tailToCurrent = /* @__PURE__ */ new Map();
        for (const sid of sIds) {
          const t = stableTail(sid);
          if (t && !tailToCurrent.has(t)) tailToCurrent.set(t, sid);
        }
        const out = {};
        for (const [k, v] of Object.entries(rawReports)) {
          if (sIds.has(k)) out[k] = v;
        }
        for (const [k, v] of Object.entries(rawReports)) {
          if (sIds.has(k)) continue;
          const t = stableTail(k);
          const target = t ? tailToCurrent.get(t) : null;
          if (!target) continue;
          const existing = out[target] || {};
          const merged = { ...v, ...existing };
          if (!existing.lastParsedAt && v.lastParsedAt) {
            for (const f of ["callTime", "firstShot", "wrapTime", "workHours", "shootHours", "siteNote", "lastParsedAt", "sourceFile", "previewUrl", "fileExt"]) {
              if (v[f] !== void 0) merged[f] = v[f];
            }
          }
          out[target] = merged;
        }
        return out;
      })();
      return {
        ...initialState,
        master: {
          rows: action.master.rows || [],
          sceneOrder: action.master.sceneOrder || [],
          sceneGroups: migrateToSceneGroups(action.master)
        },
        schedule: migratedSchedule,
        roleSchedule: action.roleSchedule || { roles: [] },
        locationStatus: action.locationStatus || {},
        productionReports: migratedReports,
        viewStyles: { byScene: {}, byRole: {}, bigPlan: {}, production: {}, hideStatusSuffix: false, ...action.viewStyles || {} }
      };
    }
    case "REPLACE_STATE":
      return {
        ...state,
        master: {
          rows: action.master.rows || [],
          sceneOrder: action.master.sceneOrder || state.master.sceneOrder || [],
          sceneGroups: migrateToSceneGroups(action.master) || state.master.sceneGroups
        },
        schedule: action.schedule,
        roleSchedule: action.roleSchedule ?? state.roleSchedule,
        locationStatus: action.locationStatus ?? state.locationStatus
      };
    case "SET_LOCATION_STATUS": {
      const next = pushUndo(state);
      const ls = { ...next.locationStatus };
      if (action.value === "\u672A\u5B9A") {
        delete ls[action.key];
      } else {
        ls[action.key] = action.value;
      }
      return { ...next, locationStatus: ls };
    }
    case "SET_SCENE_GROUPS": {
      const next = pushUndo(state);
      const sg = action.sceneGroups;
      return { ...next, master: { ...next.master, sceneGroups: sg, sceneOrder: flattenSceneOrder(sg) } };
    }
    case "SET_SCENE_ORDER": {
      const next = pushUndo(state);
      const newOrder = action.sceneOrder;
      const existing = next.master.sceneGroups;
      let newGroups;
      if (existing && existing.length > 0) {
        const sceneToGroup = /* @__PURE__ */ new Map();
        for (const sg of existing) for (const s of sg.scenes || []) sceneToGroup.set(s, sg.id);
        const groupScenes = new Map(existing.map((sg) => [sg.id, []]));
        const ungrouped = [];
        for (const s of newOrder) {
          const gid = sceneToGroup.get(s);
          if (gid && groupScenes.has(gid)) groupScenes.get(gid).push(s);
          else ungrouped.push(s);
        }
        if (ungrouped.length > 0 && existing.length > 0) {
          groupScenes.get(existing[0].id).push(...ungrouped);
        }
        newGroups = existing.map((sg) => ({ ...sg, scenes: groupScenes.get(sg.id) || [] }));
      } else {
        newGroups = migrateToSceneGroups({ sceneOrder: newOrder });
      }
      return { ...next, master: { ...next.master, sceneOrder: newOrder, sceneGroups: newGroups } };
    }
    case "SET_FIELD": {
      const { rowId, fieldId, value } = action;
      const next = pushUndo(state);
      const rows = next.master.rows.map(
        (r) => r.id === rowId ? { ...r, fields: { ...r.fields, [fieldId]: value } } : r
      );
      return { ...next, master: { ...next.master, rows } };
    }
    case "FILL_CELLS": {
      const { patches } = action;
      if (!patches || patches.size === 0) return state;
      const next = pushUndo(state);
      const rows = next.master.rows.map((r) => {
        const p = patches.get(r.id);
        if (!p) return r;
        return { ...r, fields: { ...r.fields, ...p } };
      });
      return { ...next, master: { ...next.master, rows } };
    }
    case "TOGGLE_DISCARDED": {
      const { rowId, discarded } = action;
      const next = pushUndo(state);
      const rows = next.master.rows.map(
        (r) => r.id === rowId ? { ...r, discarded } : r
      );
      const sceneState = { ...next.schedule.sceneState };
      const cur = sceneState[rowId] || { status: "\u672A\u62CD", actualDate: null };
      if (discarded) {
        sceneState[rowId] = { ...cur, status: "\u5220\u573A" };
      } else if (cur.status === "\u5220\u573A" || cur.status === "\u5220\u620F") {
        sceneState[rowId] = { ...cur, status: "\u672A\u62CD" };
      }
      return {
        ...next,
        master: { ...next.master, rows },
        schedule: { ...next.schedule, sceneState }
      };
    }
    case "INSERT_ROW": {
      const { afterId, where = "below", inherit = {} } = action;
      const next = pushUndo(state);
      const rows = next.master.rows;
      const idx = rows.findIndex((r) => r.id === afterId);
      const newRow = makeBlankRow(inherit);
      const insertAt = idx < 0 ? rows.length : where === "above" ? idx : idx + 1;
      const newRows = [...rows.slice(0, insertAt), newRow, ...rows.slice(insertAt)];
      return { ...next, master: { ...next.master, rows: newRows } };
    }
    case "DELETE_ROW": {
      const { rowId } = action;
      const next = pushUndo(state);
      const rows = next.master.rows.filter((r) => r.id !== rowId);
      const groups = next.schedule.groups.map((g) => ({
        ...g,
        sceneIds: g.sceneIds.filter((sid) => sid !== rowId)
      }));
      const sceneState = { ...next.schedule.sceneState };
      delete sceneState[rowId];
      return {
        ...next,
        master: { ...next.master, rows },
        schedule: { ...next.schedule, groups, sceneState }
      };
    }
    case "REORDER_MASTER_ROW": {
      const { fromId, targetId } = action;
      if (!fromId || !targetId || fromId === targetId) return state;
      const rows = [...state.master.rows];
      const fromIdx = rows.findIndex((r) => r.id === fromId);
      const toIdx = rows.findIndex((r) => r.id === targetId);
      if (fromIdx < 0 || toIdx < 0) return state;
      const next = pushUndo(state);
      const nextRows = [...next.master.rows];
      const [moved] = nextRows.splice(fromIdx, 1);
      nextRows.splice(toIdx, 0, moved);
      return { ...next, master: { ...next.master, rows: nextRows } };
    }
    case "REORDER_SCENE_ROW": {
      const { sceneKey, fromId, targetId, orderedIds } = action;
      if (!sceneKey || !fromId || !targetId || fromId === targetId) return state;
      const base = Array.isArray(orderedIds) && orderedIds.length > 0 ? [...orderedIds] : [...(state.master.sceneRowOrder || {})[sceneKey] || []];
      const fromIdx = base.indexOf(fromId);
      const toIdx = base.indexOf(targetId);
      if (fromIdx < 0 || toIdx < 0) return state;
      const next = pushUndo(state);
      base.splice(fromIdx, 1);
      base.splice(toIdx, 0, fromId);
      const sceneRowOrder = { ...next.master.sceneRowOrder || {}, [sceneKey]: base };
      return { ...next, master: { ...next.master, sceneRowOrder } };
    }
    case "RESET_SCENE_ROW_ORDER": {
      const { sceneKey } = action;
      if (!sceneKey || !(state.master.sceneRowOrder && state.master.sceneRowOrder[sceneKey])) return state;
      const next = pushUndo(state);
      const sceneRowOrder = { ...next.master.sceneRowOrder || {} };
      delete sceneRowOrder[sceneKey];
      return { ...next, master: { ...next.master, sceneRowOrder } };
    }
    case "INSERT_SCENE_INTO_GROUP": {
      const { groupId, beforeSceneId = null, inherit = {} } = action;
      const next = pushUndo(state);
      const newRow = makeBlankRow(inherit);
      const masterRows = [...next.master.rows, newRow];
      const groups = next.schedule.groups.map((g) => {
        if (g.id !== groupId) return g;
        const arr = [...g.sceneIds];
        if (beforeSceneId) {
          const at = arr.indexOf(beforeSceneId);
          if (at < 0) arr.push(newRow.id);
          else arr.splice(at + 1, 0, newRow.id);
        } else {
          arr.push(newRow.id);
        }
        return { ...g, sceneIds: arr };
      });
      return {
        ...next,
        master: { ...next.master, rows: masterRows },
        schedule: { ...next.schedule, groups }
      };
    }
    case "TOGGLE_ROLE_CELL": {
      const { rowId, roleId, abbrev } = action;
      const next = pushUndo(state);
      const rows = next.master.rows.map((r) => {
        if (r.id !== rowId) return r;
        const cur = r.fields[roleId];
        return { ...r, fields: { ...r.fields, [roleId]: cur ? "" : abbrev } };
      });
      return { ...next, master: { ...next.master, rows } };
    }
    case "GROUP_INSERT": {
      const { afterIndex } = action;
      const next = pushUndo(state);
      const groups = [...next.schedule.groups];
      const at = afterIndex == null ? groups.length : afterIndex + 1;
      const prevDate = at > 0 ? groups[at - 1]?.date : null;
      const newGroup = {
        id: newDraftId(),
        date: prevDate ? nextDate(prevDate) : null,
        note: "",
        tagId: null,
        subGroup: "",
        sceneIds: []
      };
      groups.splice(at, 0, newGroup);
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_INSERT_BATCH": {
      const { count, anchorDate } = action;
      const n = Math.max(1, Math.min(60, parseInt(count, 10) || 1));
      const next = pushUndo(state);
      const groups = [...next.schedule.groups];
      let lastDate = null;
      for (let i = groups.length - 1; i >= 0; i--) {
        if (groups[i].date) {
          lastDate = groups[i].date;
          break;
        }
      }
      if (!lastDate) lastDate = anchorDate || null;
      for (let i = 0; i < n; i++) {
        lastDate = lastDate ? nextDate(lastDate) : null;
        groups.push({
          id: newDraftId(),
          date: lastDate,
          note: "",
          tagId: null,
          subGroup: "",
          sceneIds: []
        });
      }
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_CASCADE_DATES": {
      const next = pushUndo(state);
      const groups = [...next.schedule.groups];
      let anchor = null;
      let anchorIdx = -1;
      for (let i = 0; i < groups.length; i++) {
        if (groups[i].date) {
          anchor = groups[i].date;
          anchorIdx = i;
          break;
        }
      }
      if (anchor === null) return state;
      for (let i = anchorIdx + 1; i < groups.length; i++) {
        anchor = nextDate(anchor);
        groups[i] = { ...groups[i], date: anchor };
      }
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_CASCADE_FROM": {
      const { groupId } = action;
      const next = pushUndo(state);
      const groups = [...next.schedule.groups];
      const anchorIdx = groups.findIndex((g) => g.id === groupId);
      if (anchorIdx < 0) return state;
      let anchor = groups[anchorIdx].date;
      if (!anchor) return state;
      for (let i = anchorIdx + 1; i < groups.length; i++) {
        anchor = nextDate(anchor);
        groups[i] = { ...groups[i], date: anchor };
      }
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_INSERT_BATCH_AT": {
      const { insertIdx, count } = action;
      const n = Math.max(1, Math.min(60, parseInt(count, 10) || 1));
      const next = pushUndo(state);
      const groups = [...next.schedule.groups];
      const at = Math.max(0, Math.min(insertIdx, groups.length));
      let lastDate = at > 0 ? groups[at - 1]?.date : null;
      const newGroups = [];
      for (let i = 0; i < n; i++) {
        lastDate = lastDate ? nextDate(lastDate) : null;
        newGroups.push({
          id: newDraftId(),
          date: lastDate,
          note: "",
          tagId: null,
          subGroup: "",
          sceneIds: []
        });
      }
      groups.splice(at, 0, ...newGroups);
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_INSERT_WITH_SCENES": {
      const { insertIdx, sceneIds, date: insertDate } = action;
      const next = pushUndo(state);
      const groups = next.schedule.groups.map((g) => ({
        ...g,
        sceneIds: g.sceneIds.filter((sid) => !sceneIds.includes(sid))
      }));
      const newGroup = {
        id: newDraftId(),
        date: insertDate || null,
        note: "",
        tagId: null,
        subGroup: "",
        sceneIds: [...sceneIds]
      };
      const at = Math.max(0, Math.min(insertIdx, groups.length));
      groups.splice(at, 0, newGroup);
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_DELETE_MERGE_UP": {
      const { groupId } = action;
      const next = pushUndo(state);
      const groups = [...next.schedule.groups];
      const idx = groups.findIndex((g) => g.id === groupId);
      if (idx <= 0) {
        const removed2 = groups[idx];
        groups.splice(idx, 1);
        return { ...next, schedule: { ...next.schedule, groups } };
      }
      const removed = groups[idx];
      groups[idx - 1] = {
        ...groups[idx - 1],
        sceneIds: [...groups[idx - 1].sceneIds, ...removed.sceneIds]
      };
      groups.splice(idx, 1);
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_DELETE_UNSCHEDULE": {
      const { groupId } = action;
      const next = pushUndo(state);
      const groups = next.schedule.groups.filter((g) => g.id !== groupId);
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_UPDATE": {
      const { groupId, patch } = action;
      const next = pushUndo(state);
      const tagMap = new Map((next.schedule.tags || []).map((t) => [t.id, t]));
      const groups = next.schedule.groups.map((g) => {
        if (g.id !== groupId) return g;
        const updated = { ...g, ...patch };
        if ("date" in patch && patch.date) {
          const baseId = String(g.id || "").replace(/^(\d{4}-\d{2}-\d{2}::)+/, "");
          updated.id = patch.date + "::" + baseId;
        }
        if ("tagId" in patch) {
          const tag = patch.tagId ? tagMap.get(patch.tagId) : null;
          updated.subGroup = tag?.name || "";
        }
        return updated;
      });
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_ARCHIVE": {
      const { groupId } = action;
      const next = pushUndo(state);
      const groups = next.schedule.groups.map(
        (g) => g.id === groupId ? { ...g, archived: true, archivedAt: (/* @__PURE__ */ new Date()).toISOString() } : g
      );
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_UNARCHIVE": {
      const { groupId } = action;
      const next = pushUndo(state);
      const groups = next.schedule.groups.map(
        (g) => g.id === groupId ? { ...g, archived: false, archivedAt: null } : g
      );
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_COMPLETE": {
      const { groupId } = action;
      const next = pushUndo(state);
      const groups = next.schedule.groups.map(
        (g) => g.id === groupId ? { ...g, completed: true, completedAt: (/* @__PURE__ */ new Date()).toISOString() } : g
      );
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_UNCOMPLETE": {
      const { groupId } = action;
      const next = pushUndo(state);
      const groups = next.schedule.groups.map(
        (g) => g.id === groupId ? { ...g, completed: false, completedAt: null } : g
      );
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_REORDER": {
      const { fromId, toIndex } = action;
      const next = pushUndo(state);
      const groups = [...next.schedule.groups];
      const fromIdx = groups.findIndex((g) => g.id === fromId);
      if (fromIdx < 0) return state;
      const [moved] = groups.splice(fromIdx, 1);
      const insertAt = toIndex > fromIdx ? toIndex - 1 : toIndex;
      groups.splice(insertAt, 0, moved);
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_MERGE_INTO": {
      const { fromId, targetId } = action;
      if (!fromId || !targetId || fromId === targetId) return state;
      const groups = state.schedule.groups;
      const fromGroup = groups.find((g) => g.id === fromId);
      const targetGroup = groups.find((g) => g.id === targetId);
      if (!fromGroup || !targetGroup) return state;
      const next = pushUndo(state);
      const existing = new Set(targetGroup.sceneIds || []);
      const mergedIds = [...targetGroup.sceneIds || []];
      for (const sid of fromGroup.sceneIds || []) {
        if (!existing.has(sid)) {
          existing.add(sid);
          mergedIds.push(sid);
        }
      }
      const nextGroups = next.schedule.groups.map((g) => g.id === targetId ? { ...g, sceneIds: mergedIds } : g).filter((g) => g.id !== fromId);
      return { ...next, schedule: { ...next.schedule, groups: nextGroups } };
    }
    case "TAG_ADD": {
      const { name, color } = action;
      const next = pushUndo(state);
      const newTag = {
        id: `tag_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: (name || "\u65B0\u6807\u7B7E").trim(),
        color: color || TAG_COLOR_PALETTE[0]
      };
      const tags = [...next.schedule.tags || [], newTag];
      return { ...next, schedule: { ...next.schedule, tags } };
    }
    case "TAG_UPDATE": {
      const { tagId, patch } = action;
      const next = pushUndo(state);
      const tags = (next.schedule.tags || []).map(
        (t) => t.id === tagId ? { ...t, ...patch } : t
      );
      let groups = next.schedule.groups;
      if ("name" in patch) {
        groups = groups.map(
          (g) => g.tagId === tagId ? { ...g, subGroup: patch.name || "" } : g
        );
      }
      return { ...next, schedule: { ...next.schedule, tags, groups } };
    }
    case "TAG_DELETE": {
      const { tagId } = action;
      const next = pushUndo(state);
      const tags = (next.schedule.tags || []).filter((t) => t.id !== tagId);
      const groups = next.schedule.groups.map(
        (g) => g.tagId === tagId ? { ...g, tagId: null, subGroup: "" } : g
      );
      return { ...next, schedule: { ...next.schedule, tags, groups } };
    }
    case "MOVE_SCENES_TO_GROUP": {
      const { sceneIds, targetGroupId, beforeSceneId = null } = action;
      const next = pushUndo(state);
      const prevGroupOfScene = /* @__PURE__ */ new Map();
      for (const g of next.schedule.groups) {
        for (const sid of g.sceneIds) {
          if (sceneIds.includes(sid)) prevGroupOfScene.set(sid, g);
        }
      }
      const groups = next.schedule.groups.map((g) => ({
        ...g,
        sceneIds: g.sceneIds.filter((sid) => !sceneIds.includes(sid))
      }));
      let sceneState = { ...next.schedule.sceneState };
      if (targetGroupId === null) {
        for (const sid of sceneIds) {
          const prev = prevGroupOfScene.get(sid);
          const cur = sceneState[sid] || { status: "\u672A\u62CD", actualDate: null };
          const isShuai = !prev?.date ? false : !["\u5DF2\u62CD", "\u8865\u62CD", "\u91CD\u62CD", "\u5220\u573A"].includes(cur.status);
          if (isShuai && prev?.date) {
            sceneState[sid] = { ...cur, status: "\u7529\u620F", shuaiFromDate: prev.date, shuaiFromGroupId: prev.id, actualDate: null };
          }
        }
      } else {
        for (const sid of sceneIds) {
          const cur = sceneState[sid];
          if (!cur) continue;
          const patch = { ...cur };
          if (patch.shuaiFromDate) delete patch.shuaiFromDate;
          if (patch.shuaiFromGroupId) delete patch.shuaiFromGroupId;
          if (patch.status === "\u7529\u620F") patch.status = "\u672A\u62CD";
          sceneState[sid] = patch;
        }
        const tgt = groups.find((g) => g.id === targetGroupId);
        if (tgt) {
          if (beforeSceneId) {
            const at = tgt.sceneIds.findIndex((s) => s === beforeSceneId);
            if (at < 0) tgt.sceneIds = [...tgt.sceneIds, ...sceneIds];
            else tgt.sceneIds = [
              ...tgt.sceneIds.slice(0, at),
              ...sceneIds,
              ...tgt.sceneIds.slice(at)
            ];
          } else {
            tgt.sceneIds = [...tgt.sceneIds, ...sceneIds];
          }
        }
      }
      return { ...next, schedule: { groups, sceneState } };
    }
    case "REORDER_SCENES_IN_GROUP": {
      const { groupId, fromSceneId, fromSceneIds, beforeSceneId } = action;
      const ids = fromSceneIds || (fromSceneId ? [fromSceneId] : []);
      if (!ids.length) return state;
      const next = pushUndo(state);
      const groups = next.schedule.groups.map((g) => {
        if (g.id !== groupId) return g;
        const idSet = new Set(ids);
        const remaining = g.sceneIds.filter((s) => !idSet.has(s));
        const tgtIdx = beforeSceneId ? remaining.indexOf(beforeSceneId) : remaining.length;
        const insertAt = tgtIdx < 0 ? remaining.length : tgtIdx;
        remaining.splice(insertAt, 0, ...ids);
        return { ...g, sceneIds: remaining };
      });
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "SET_SCENE_STATUS": {
      const { sceneId, status, defaultActualDate } = action;
      const next = pushUndo(state);
      const sceneState = { ...next.schedule.sceneState };
      const cur = sceneState[sceneId] || { status: "\u672A\u62CD", actualDate: null };
      let effectiveStatus = status;
      let reshootKind = cur.reshootKind || null;
      if (status === "\u5DF2\u62CD") {
        if (cur.status === "\u8865\u62CD") reshootKind = "reshoot";
        else if (cur.status === "\u91CD\u62CD") reshootKind = "retake";
      } else if (status === "\u8865\u62CD" || status === "\u91CD\u62CD") {
        reshootKind = null;
      } else if (status !== "\u5DF2\u62CD") {
        reshootKind = null;
      }
      if (effectiveStatus === "\u5DF2\u8865\u62CD") {
        effectiveStatus = "\u5DF2\u62CD";
        reshootKind = "reshoot";
      }
      if (effectiveStatus === "\u5DF2\u91CD\u62CD") {
        effectiveStatus = "\u5DF2\u62CD";
        reshootKind = "retake";
      }
      const becomesShot = effectiveStatus === "\u5DF2\u62CD" || effectiveStatus === "\u589E\u62CD";
      const wasShot = cur.status === "\u5DF2\u62CD" || cur.status === "\u589E\u62CD" || cur.status === "\u5DF2\u8865\u62CD" || cur.status === "\u5DF2\u91CD\u62CD";
      let shuaiFromDate = cur.shuaiFromDate;
      let shuaiFromGroupId = cur.shuaiFromGroupId;
      if (status === "\u7529\u620F" || status === "\u8865\u62CD" || status === "\u91CD\u62CD") {
        const fromGroup = next.schedule.groups.find((g) => g.sceneIds.includes(sceneId));
        if (fromGroup && fromGroup.date) shuaiFromDate = fromGroup.date;
        if (fromGroup) shuaiFromGroupId = fromGroup.id;
      } else if (AUTO_UNSCHEDULE_STATUSES.has(cur.status) && !AUTO_UNSCHEDULE_STATUSES.has(effectiveStatus)) {
        shuaiFromDate = null;
        shuaiFromGroupId = null;
      }
      sceneState[sceneId] = {
        ...cur,
        status: effectiveStatus,
        reshootKind,
        actualDate: becomesShot && !wasShot && !cur.actualDate ? defaultActualDate || null : cur.actualDate,
        shuaiFromDate,
        shuaiFromGroupId
      };
      let groups = next.schedule.groups;
      if (AUTO_UNSCHEDULE_STATUSES.has(effectiveStatus)) {
        groups = groups.map((g) => ({
          ...g,
          sceneIds: g.sceneIds.filter((sid) => sid !== sceneId)
        }));
        sceneState[sceneId] = { ...sceneState[sceneId], actualDate: null };
      }
      let rows = next.master.rows;
      const shouldDiscard = status === "\u5220\u573A";
      const row = rows.find((r) => r.id === sceneId);
      if (row && !!row.discarded !== shouldDiscard) {
        rows = rows.map((r) => r.id === sceneId ? { ...r, discarded: shouldDiscard } : r);
      }
      return {
        ...next,
        master: { ...next.master, rows },
        schedule: { ...next.schedule, groups, sceneState }
      };
    }
    case "SET_RESHOOT_KIND": {
      const { sceneId, reshootKind } = action;
      const next = pushUndo(state);
      const sceneState = { ...next.schedule.sceneState };
      const cur = sceneState[sceneId] || { status: "\u672A\u62CD", actualDate: null };
      sceneState[sceneId] = { ...cur, reshootKind: reshootKind || null };
      return { ...next, schedule: { ...next.schedule, sceneState } };
    }
    case "SET_ACTUAL_DATE": {
      const { sceneId, date } = action;
      const next = pushUndo(state);
      const sceneState = { ...next.schedule.sceneState };
      const cur = sceneState[sceneId] || { status: "\u672A\u62CD", actualDate: null };
      sceneState[sceneId] = { ...cur, actualDate: date || null };
      return { ...next, schedule: { ...next.schedule, sceneState } };
    }
    case "SET_SCENE_NOTE": {
      const { sceneId, note } = action;
      const next = pushUndo(state);
      const sceneState = { ...next.schedule.sceneState };
      const cur = sceneState[sceneId] || { status: "\u672A\u62CD", actualDate: null };
      sceneState[sceneId] = { ...cur, note: note || "" };
      return { ...next, schedule: { ...next.schedule, sceneState } };
    }
    case "PR_PATCH": {
      const { groupId, patch } = action;
      const next = pushUndo(state);
      const cur = next.productionReports[groupId] || {};
      const productionReports = { ...next.productionReports, [groupId]: { ...cur, ...patch } };
      return { ...next, productionReports };
    }
    case "PR_APPLY_PARSED": {
      const { groupId, parsed } = action;
      const next = pushUndo(state);
      const cur = next.productionReports[groupId] || {};
      const productionReports = {
        ...next.productionReports,
        [groupId]: { ...cur, ...parsed, lastParsedAt: (/* @__PURE__ */ new Date()).toISOString() }
      };
      const sceneState = { ...next.schedule.sceneState };
      const grp = next.schedule.groups.find((g) => g.id === groupId);
      const actualDate = parsed.shootDate || (grp ? grp.date : null);
      const fullMap = /* @__PURE__ */ new Map();
      const changMap = /* @__PURE__ */ new Map();
      for (const r of next.master.rows) {
        const ji = r.fields?.ji;
        const chang = r.fields?.chang;
        if (chang != null && chang !== "") {
          changMap.set(String(chang).trim(), r.id);
        }
        if (ji != null && ji !== "" && chang != null && chang !== "") {
          fullMap.set(`${String(ji).trim()}-${String(chang).trim()}`, r.id);
        }
      }
      const resolve = (lbl) => {
        const s = String(lbl).trim();
        return fullMap.get(s) || changMap.get(s) || changMap.get(s.split("-").slice(-1)[0] || s) || null;
      };
      const addedIds = /* @__PURE__ */ new Set();
      for (const lbl of parsed.addedScenes || []) {
        const id = resolve(lbl);
        if (id) addedIds.add(id);
      }
      let groups = next.schedule.groups;
      if (addedIds.size > 0 && grp) {
        const toMove = /* @__PURE__ */ new Set();
        for (const g of groups) {
          if (g.id === grp.id) continue;
          for (const sid of g.sceneIds) {
            if (addedIds.has(sid)) toMove.add(sid);
          }
        }
        const alreadyInTarget = new Set(grp.sceneIds);
        const missingAdds = [...addedIds].filter((sid) => !alreadyInTarget.has(sid));
        if (toMove.size > 0 || missingAdds.length > 0) {
          groups = groups.map((g) => {
            if (g.id === grp.id) {
              return { ...g, sceneIds: [...g.sceneIds, ...missingAdds] };
            }
            return { ...g, sceneIds: g.sceneIds.filter((sid) => !toMove.has(sid)) };
          });
        }
      }
      for (const lbl of parsed.completedScenes || []) {
        const id = resolve(lbl);
        if (!id) continue;
        const prev = sceneState[id] || { status: "\u672A\u62CD", actualDate: null };
        sceneState[id] = {
          ...prev,
          status: addedIds.has(id) ? "\u589E\u62CD" : "\u5DF2\u62CD",
          actualDate: prev.actualDate || actualDate || null
        };
      }
      for (const id of addedIds) {
        if (!sceneState[id] || sceneState[id].status !== "\u589E\u62CD" && sceneState[id].status !== "\u5DF2\u62CD") {
          const prev = sceneState[id] || { status: "\u672A\u62CD", actualDate: null };
          sceneState[id] = { ...prev, status: "\u589E\u62CD", actualDate: prev.actualDate || actualDate || null };
        }
      }
      return { ...next, productionReports, schedule: { ...next.schedule, groups, sceneState } };
    }
    case "PR_APPLY_META": {
      const { groupId, meta } = action;
      const next = pushUndo(state);
      const cur = next.productionReports[groupId] || {};
      const replaceParsed = !!action.replaceParsed;
      const PR_PARSED_FIELDS = [
        "shootDate",
        "dayNum",
        "callTime",
        "firstShot",
        "wrapTime",
        "workHours",
        "shootHours",
        "location",
        "sceneSlug",
        "completedScenes",
        "uncompletedScenes",
        "uncompletedReasons",
        "addedScenes",
        "removedScenes",
        "plannedScenes",
        "plannedPages",
        "completedScenesCount",
        "completedPages",
        "siteNote",
        "sourceFile",
        "previewUrl",
        "fileExt"
      ];
      const META_FIELDS = [
        "callTime",
        "firstShot",
        "wrapTime",
        "workHours",
        "shootHours",
        "siteNote",
        "sourceFile",
        "previewUrl",
        "fileExt",
        "editingMinutes"
      ];
      const base = { ...cur };
      if (replaceParsed) {
        for (const k of PR_PARSED_FIELDS) delete base[k];
      }
      const patch = {};
      for (const k of replaceParsed ? PR_PARSED_FIELDS : META_FIELDS) {
        if (meta[k] !== void 0) patch[k] = meta[k];
      }
      patch.lastParsedAt = (/* @__PURE__ */ new Date()).toISOString();
      console.log("[PR_APPLY_META] groupId:", groupId, "patch:", patch, "cur:", cur);
      const productionReports = {
        ...next.productionReports,
        [groupId]: { ...base, ...patch }
      };
      return { ...next, productionReports };
    }
    case "PR_APPLY_STATE_DIFF": {
      const { groupId, decisions = [], moves = [], shuaiFromDate, shuaiFromGroupId, replaceDayState = false } = action;
      const next = pushUndo(state);
      const sceneState = { ...next.schedule.sceneState };
      const targetGroup = next.schedule.groups.find((g) => g.id === groupId);
      const targetDate = shuaiFromDate || targetGroup?.date || null;
      let rows = next.master.rows;
      const discardBySceneId = /* @__PURE__ */ new Map();
      if (replaceDayState && targetGroup) {
        const currentDayIds = new Set(targetGroup.sceneIds || []);
        rows = rows.map((r) => {
          const st = sceneState[r.id] || {};
          const wasInThisDay = currentDayIds.has(r.id);
          const wasShuaiFromThisDay = targetDate && st.shuaiFromDate === targetDate;
          if (!wasInThisDay && !wasShuaiFromThisDay) return r;
          if (wasInThisDay) {
            const shouldResetStatus = ["\u5DF2\u62CD", "\u589E\u62CD", "\u7529\u620F", "\u5220\u573A"].includes(st.status) || r.discarded;
            sceneState[r.id] = {
              ...st,
              status: shouldResetStatus ? "\u672A\u62CD" : st.status || "\u672A\u62CD",
              actualDate: null
            };
            delete sceneState[r.id].shuaiFromDate;
            delete sceneState[r.id].reason;
            return r.discarded ? { ...r, discarded: false } : r;
          }
          if (wasShuaiFromThisDay) {
            sceneState[r.id] = { ...st, status: "\u672A\u62CD", actualDate: null };
            delete sceneState[r.id].shuaiFromDate;
            delete sceneState[r.id].reason;
          }
          return r;
        });
      }
      for (const d of decisions) {
        if (!d.sceneId) continue;
        const prev = sceneState[d.sceneId] || { status: "\u672A\u62CD", actualDate: null };
        const patch = { ...prev };
        if (d.to !== void 0) patch.status = d.to;
        if (d.actualDate !== void 0) patch.actualDate = d.actualDate;
        if (d.reason !== void 0) patch.reason = d.reason;
        if (d.to === "\u5DF2\u62CD" || d.to === "\u589E\u62CD") {
          const prevStatus = prev.status || "";
          if (d.to === "\u5DF2\u62CD" && prevStatus === "\u8865\u62CD") patch.reshootKind = "reshoot";
          else if (d.to === "\u5DF2\u62CD" && prevStatus === "\u91CD\u62CD") patch.reshootKind = "retake";
          if (!patch.actualDate) patch.actualDate = d.actualDate || null;
          delete patch.shuaiFromDate;
          delete patch.shuaiFromGroupId;
          delete patch.reason;
        } else if (d.to === "\u7529\u620F") {
          patch.actualDate = null;
          if (shuaiFromDate) patch.shuaiFromDate = shuaiFromDate;
          if (shuaiFromGroupId) patch.shuaiFromGroupId = shuaiFromGroupId;
        } else if (d.to === "\u5220\u573A") {
          patch.actualDate = null;
          delete patch.shuaiFromDate;
          delete patch.shuaiFromGroupId;
        } else if (d.to === "\u8865\u62CD" || d.to === "\u91CD\u62CD") {
          patch.actualDate = null;
          if (shuaiFromDate) patch.shuaiFromDate = shuaiFromDate;
          if (shuaiFromGroupId) patch.shuaiFromGroupId = shuaiFromGroupId;
          delete patch.reason;
        }
        sceneState[d.sceneId] = patch;
        if (d.to !== void 0) {
          discardBySceneId.set(d.sceneId, d.to === "\u5220\u573A");
        }
      }
      if (discardBySceneId.size > 0) {
        rows = rows.map(
          (r) => discardBySceneId.has(r.id) ? { ...r, discarded: discardBySceneId.get(r.id) } : r
        );
      }
      let groups = next.schedule.groups;
      const unscheduleIds = new Set(decisions.filter((d) => d.unschedule).map((d) => d.sceneId));
      if (moves.length > 0 || unscheduleIds.size > 0) {
        const addIntoByGroup = /* @__PURE__ */ new Map();
        const removeByGroup = /* @__PURE__ */ new Map();
        for (const m of moves) {
          if (!m.sceneId) continue;
          if (m.fromGroupId) {
            const arr = removeByGroup.get(m.fromGroupId) || /* @__PURE__ */ new Set();
            arr.add(m.sceneId);
            removeByGroup.set(m.fromGroupId, arr);
          }
          if (m.toGroupId) {
            const arr = addIntoByGroup.get(m.toGroupId) || [];
            arr.push(m.sceneId);
            addIntoByGroup.set(m.toGroupId, arr);
          }
        }
        groups = groups.map((g) => {
          const remove = removeByGroup.get(g.id);
          const add = addIntoByGroup.get(g.id);
          const hasUnschedule = unscheduleIds.size > 0 && g.sceneIds.some((sid) => unscheduleIds.has(sid));
          if (!remove && !add && !hasUnschedule) return g;
          let sceneIds = g.sceneIds;
          if (remove) sceneIds = sceneIds.filter((sid) => !remove.has(sid));
          if (hasUnschedule) sceneIds = sceneIds.filter((sid) => !unscheduleIds.has(sid));
          if (add) {
            const existing = new Set(sceneIds);
            sceneIds = [...sceneIds, ...add.filter((sid) => !existing.has(sid))];
          }
          return { ...g, sceneIds };
        });
      }
      return { ...next, master: { ...next.master, rows }, schedule: { ...next.schedule, groups, sceneState } };
    }
    case "UNDO": {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const past = state.past.slice(0, -1);
      const future = [snapshot(state), ...state.future].slice(0, UNDO_STACK_LIMIT);
      return { ...state, ...previous, past, future };
    }
    case "REDO": {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const future = state.future.slice(1);
      const past = [...state.past, snapshot(state)].slice(-UNDO_STACK_LIMIT);
      return { ...state, ...next, past, future };
    }
    case "RS_SET_RAW": {
      const { roleLabel, rawInput } = action;
      const next = pushUndo(state);
      const roles = _rsUpsert(next.roleSchedule.roles, roleLabel, (r) => ({ ...r, rawInput }));
      return { ...next, roleSchedule: { ...next.roleSchedule, roles } };
    }
    case "RS_REPLACE_SEGMENTS": {
      const { roleLabel, segments, rawInput } = action;
      const next = pushUndo(state);
      const roles = _rsUpsert(next.roleSchedule.roles, roleLabel, (r) => {
        const updated = { ...r, segments: segments || [] };
        if (typeof rawInput === "string") updated.rawInput = rawInput;
        return updated;
      });
      return { ...next, roleSchedule: { ...next.roleSchedule, roles } };
    }
    case "RS_UPDATE_META": {
      const { roleLabel, patch } = action;
      const next = pushUndo(state);
      const roles = _rsUpsert(next.roleSchedule.roles, roleLabel, (r) => ({ ...r, ...patch }));
      return { ...next, roleSchedule: { ...next.roleSchedule, roles } };
    }
    case "RS_REMOVE_SEGMENT": {
      const { roleLabel, segmentId } = action;
      const next = pushUndo(state);
      const roles = _rsUpsert(next.roleSchedule.roles, roleLabel, (r) => ({
        ...r,
        segments: r.segments.filter((s) => s.id !== segmentId)
      }));
      return { ...next, roleSchedule: { ...next.roleSchedule, roles } };
    }
    case "RS_UPDATE_SEGMENT": {
      const { roleLabel, segmentId, patch } = action;
      const next = pushUndo(state);
      const roles = _rsUpsert(next.roleSchedule.roles, roleLabel, (r) => ({
        ...r,
        segments: r.segments.map((s) => s.id === segmentId ? { ...s, ...patch } : s)
      }));
      return { ...next, roleSchedule: { ...next.roleSchedule, roles } };
    }
    case "RS_ADD_SEGMENT": {
      const { roleLabel, segment } = action;
      const next = pushUndo(state);
      const roles = _rsUpsert(next.roleSchedule.roles, roleLabel, (r) => ({
        ...r,
        segments: [...r.segments, { ...segment, id: segment.id || newSegmentId() }]
      }));
      return { ...next, roleSchedule: { ...next.roleSchedule, roles } };
    }
    case "STYLE_APPLY": {
      const { view, targets, patch } = action;
      if (!targets || targets.length === 0) return state;
      const next = pushUndo(state);
      if (view === "master") {
        const byRow = /* @__PURE__ */ new Map();
        for (const t of targets) {
          if (!byRow.has(t.rowId)) byRow.set(t.rowId, /* @__PURE__ */ new Set());
          byRow.get(t.rowId).add(t.fieldId);
        }
        const rows = next.master.rows.map((r) => {
          const fields = byRow.get(r.id);
          if (!fields) return r;
          const cellStyles = { ...r.cellStyles || {} };
          for (const fid of fields) {
            const cur = cellStyles[fid] || {};
            const merged = { ...cur };
            if ("bg" in patch) {
              if (patch.bg === null) delete merged.bg;
              else merged.bg = patch.bg;
            }
            if ("fg" in patch) {
              if (patch.fg === null) delete merged.fg;
              else merged.fg = patch.fg;
            }
            if (Object.keys(merged).length === 0) {
              delete cellStyles[fid];
            } else {
              cellStyles[fid] = merged;
            }
          }
          return { ...r, cellStyles };
        });
        return { ...next, master: { ...next.master, rows } };
      } else {
        const buckets = { ...next.viewStyles || {} };
        const bucket = { ...buckets[view] || {} };
        for (const t of targets) {
          const rowMap = { ...bucket[t.rowId] || {} };
          const cur = rowMap[t.fieldId] || {};
          const merged = { ...cur };
          if ("bg" in patch) {
            if (patch.bg === null) delete merged.bg;
            else merged.bg = patch.bg;
          }
          if ("fg" in patch) {
            if (patch.fg === null) delete merged.fg;
            else merged.fg = patch.fg;
          }
          if (Object.keys(merged).length === 0) {
            delete rowMap[t.fieldId];
          } else {
            rowMap[t.fieldId] = merged;
          }
          if (Object.keys(rowMap).length === 0) {
            delete bucket[t.rowId];
          } else {
            bucket[t.rowId] = rowMap;
          }
        }
        buckets[view] = bucket;
        return { ...next, viewStyles: buckets };
      }
    }
    case "STYLE_CLEAR": {
      const { view, targets } = action;
      if (!targets || targets.length === 0) return state;
      const next = pushUndo(state);
      if (view === "master") {
        const byRow = /* @__PURE__ */ new Map();
        for (const t of targets) {
          if (!byRow.has(t.rowId)) byRow.set(t.rowId, /* @__PURE__ */ new Set());
          byRow.get(t.rowId).add(t.fieldId);
        }
        const rows = next.master.rows.map((r) => {
          const fields = byRow.get(r.id);
          if (!fields || !r.cellStyles) return r;
          const cellStyles = { ...r.cellStyles };
          for (const fid of fields) delete cellStyles[fid];
          return { ...r, cellStyles };
        });
        return { ...next, master: { ...next.master, rows } };
      } else {
        const buckets = { ...next.viewStyles || {} };
        const bucket = { ...buckets[view] || {} };
        for (const t of targets) {
          if (!bucket[t.rowId]) continue;
          const rowMap = { ...bucket[t.rowId] };
          delete rowMap[t.fieldId];
          if (Object.keys(rowMap).length === 0) delete bucket[t.rowId];
          else bucket[t.rowId] = rowMap;
        }
        buckets[view] = bucket;
        return { ...next, viewStyles: buckets };
      }
    }
    case "PATCH_VIEW_STYLES": {
      return { ...state, viewStyles: { ...state.viewStyles, ...action.patch } };
    }
    default:
      return state;
  }
}
