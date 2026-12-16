/* ==========================================================================
   影视统筹工作台 — Film Production Workspace
   Single-file React app via CDN + Babel-standalone.
   ========================================================================== */

const { useState, useReducer, useMemo, useEffect, useRef, useCallback, Fragment } = React;

function clientLog(event, detail) {
  try {
    if (window.__clientLog) window.__clientLog(event, detail || {});
  } catch (_) {}
}

clientLog("app-jsx-executing", {
  hasReact: !!window.React,
  hasReactDOM: !!window.ReactDOM,
});

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TABS = [
  { id: "master",       label: "顺场表"     },
  { id: "byScene",      label: "分场表"     },
  { id: "byRole",       label: "角色戏份"   },
  { id: "roles",        label: "角色"       },
  { id: "bigPlan",      label: "大计划"     },
  { id: "screenplay",   label: "销场"       },
  { id: "production",   label: "生产进度"   },
  { id: "callSheet",    label: "拍摄通告"   },
  { id: "synopsis",     label: "剧本概述"   },
  { id: "dashboard",    label: "进度仪表盘" },
];

const STATUS_OPTIONS = [
  { value: "未拍", label: "未拍", en: "TODO",   className: "untaken"  },
  { value: "已拍", label: "已拍", en: "SHOT",   className: "shot"     },
  { value: "增拍", label: "增拍", en: "ADDED",  className: "added"    },
  { value: "补拍", label: "补拍", en: "RETAKE", className: "retake"   },
  { value: "重拍", label: "重拍", en: "REDO",   className: "redo"     },
  { value: "甩戏", label: "甩戏", en: "SKIP",   className: "shuai"    },
  { value: "删场", label: "删场", en: "CUT",    className: "discarded-status", divider: true },
];

// 大计划组别标签 — 用于标注 A组 / B组 / 小分队 等。schedule.tags 持久化,
// 缺省时由 BOOTSTRAP 注入。颜色取一组柔和的剧组色板。
const DEFAULT_TAGS = [
  { id: "tag_main_a",      name: "A组",    color: "#2563eb" },  // 蓝
  { id: "tag_main_b",      name: "B组",    color: "#9333ea" },  // 紫
  { id: "tag_squad",       name: "小分队", color: "#0284c7" },  // 蓝
];

// 标签可选颜色板 — 给"管理标签"模态框选色用
const TAG_COLOR_PALETTE = [
  "#2563eb", "#9333ea", "#0284c7", "#16a34a",
  "#0891b2", "#db2777", "#f97316", "#dc2626",
  "#475569", "#7c3aed", "#0e7490", "#15803d",
];

const STATUS_VALUES = STATUS_OPTIONS.map((s) => s.value);
// Status that should auto-move scene out of its planned group (back to unscheduled)
const AUTO_UNSCHEDULE_STATUSES = new Set(["补拍", "重拍", "甩戏"]);
// Status visual suffix in label (e.g. "1-33(补)")
const STATUS_LABEL_SUFFIX = { "补拍": "(补)", "重拍": "(重)", "已补拍": "(补)", "已重拍": "(重)", "增拍": "(加)", "甩戏": "(甩)", "删场": "(删)" };
// Statuses that count as "shot done" for statistics
const SHOT_DONE_STATUSES = new Set(["已拍", "增拍", "删场", "已补拍", "已重拍"]);

const UNDO_STACK_LIMIT = 50;
const SAVE_DEBOUNCE_MS = 300;

// columns excluded from non-master views
// - shoot_notes 作为导演/制片内部备注,不出现在派生视图
//   (chang / 场 之前也在这里被隐藏,但用户需要它在横向滚动时
//   作为 sticky 列出现,所以现在恢复显示并由 useStickyCols 接管。)
const HIDE_IN_DERIVED = new Set(["shoot_notes"]);

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

const pageDisp = (intHundredths) =>
  ((intHundredths || 0) / 100).toFixed(intHundredths % 10 === 0 ? 1 : 2).replace(/\.?0+$/, "") || "0";

const sumPages = (rows) => rows.reduce((acc, r) => acc + (r.fields.pages || 0), 0);

const sortByJiChang = (rows) => [...rows].sort((a, b) => {
  const ja = String(a.fields.ji ?? "");
  const jb = String(b.fields.ji ?? "");
  if (ja !== jb) {
    const na = parseInt(ja, 10), nb = parseInt(jb, 10);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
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
  const inName = ordered
    .filter((a) => a && labelText.includes(a) && a !== genericTail);
  const fromName = inName
    .sort((a, b) => {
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
  const existing = (profile && profile.roleAbbreviations) || {};
  const out = { ...existing };
  const roleCols = ((profile && profile.columns) || []).filter((col) => col.type === "role");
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
  const used = new Set();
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

// Generate next-day ISO date from existing date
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
  if (!iso) return "(未定日期)";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${parseInt(m[2], 10)}月${parseInt(m[3], 10)}日`;
};

const newDraftId = () => `_draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

// ---------------------------------------------------------------------------
// Role-schedule helpers
// ---------------------------------------------------------------------------

// JS Date.getDay(): 0=Sun..6=Sat. ISO weekday: 1=Mon..7=Sun.
const isoWeekday = (d) => ((d.getDay() + 6) % 7) + 1;

const newSegmentId = () => `seg_${Math.random().toString(36).slice(2, 10)}`;

const STATUS_OUT      = "out";       // ✗ 无档期
const STATUS_PENDING  = "pending";   // ○ 待批请假
const STATUS_APPROVED = "approved";  // ● 已批请假
const STATUS_IN       = "in";        // ✅ 正常

const STATUS_SYMBOL = {
  [STATUS_IN]:       "✓",
  [STATUS_APPROVED]: "●",
  [STATUS_PENDING]:  "○",
  [STATUS_OUT]:      "✗",
};
const STATUS_CLASS = {
  [STATUS_IN]:       "rs-in",
  [STATUS_APPROVED]: "rs-approved",
  [STATUS_PENDING]:  "rs-pending",
  [STATUS_OUT]:      "rs-out",
};
const STATUS_LABEL_CN = {
  [STATUS_IN]:       "正常",
  [STATUS_APPROVED]: "已批请假",
  [STATUS_PENDING]:  "待批请假",
  [STATUS_OUT]:      "无档期",
};

// Does a single segment cover the given ISO date string?
function segmentCovers(seg, isoDate) {
  if (!seg || !isoDate) return false;
  if (isoDate < seg.start || isoDate > seg.end) return false;
  if (seg.kind === "weekly") {
    const d = new Date(isoDate + "T00:00:00");
    if (isNaN(d.getTime())) return false;
    return (seg.weekdays || []).includes(isoWeekday(d));
  }
  return true;  // kind === "range"
}

// Resolve a role's status for a given ISO date.
function roleStatusOnDate(roleEntry, isoDate) {
  if (!isoDate) return STATUS_IN;  // unscheduled day → assume in
  const segs = (roleEntry && roleEntry.segments) || [];
  if (segs.length === 0) return STATUS_IN;  // no schedule entered → assume in
  const inHit      = segs.some((s) => s.type === "in" && segmentCovers(s, isoDate));
  if (!inHit) return STATUS_OUT;
  const pendingHit = segs.some((s) => s.type === "leave_pending" && segmentCovers(s, isoDate));
  if (pendingHit) return STATUS_PENDING;
  const approvedHit = segs.some((s) => s.type === "leave_approved" && segmentCovers(s, isoDate));
  if (approvedHit) return STATUS_APPROVED;
  return STATUS_IN;
}

// Find which segment(s) explain the status (for tooltip).
function explainStatus(roleEntry, isoDate) {
  const segs = (roleEntry && roleEntry.segments) || [];
  const hits = segs.filter((s) => segmentCovers(s, isoDate));
  return hits;
}

const ISO_WEEKDAY_CN = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

// Count continuous "in-group" runs: expand all in-segments into dates,
// subtract leave-covered dates, then count how many consecutive-day runs remain.
function countInGroupRuns(segments) {
  if (!segments || segments.length === 0) return 0;
  const inSegs = segments.filter(s => s.type === "in");
  if (inSegs.length === 0) return 0;
  const leaveSegs = segments.filter(s => s.type === "leave_approved" || s.type === "leave_pending");
  const pad = (n) => String(n).padStart(2, "0");
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // Collect all "in" dates
  const inDates = new Set();
  for (const seg of inSegs) {
    if (!seg.start || !seg.end) continue;
    const cur = new Date(seg.start + "T12:00:00");
    const end = new Date(seg.end + "T12:00:00");
    if (isNaN(cur.getTime()) || isNaN(end.getTime())) continue;
    let guard = 0;
    while (cur <= end && guard < 1000) {
      inDates.add(toISO(cur));
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
  }
  // Remove leave dates
  for (const seg of leaveSegs) {
    if (!seg.start || !seg.end) continue;
    const cur = new Date(seg.start + "T12:00:00");
    const end = new Date(seg.end + "T12:00:00");
    if (isNaN(cur.getTime()) || isNaN(end.getTime())) continue;
    let guard = 0;
    while (cur <= end && guard < 1000) {
      inDates.delete(toISO(cur));
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
  }
  if (inDates.size === 0) return 0;
  // Sort remaining dates and count consecutive runs
  const sorted = [...inDates].sort();
  let runs = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(sorted[i - 1] + "T12:00:00");
    prev.setDate(prev.getDate() + 1);
    if (toISO(prev) !== sorted[i]) runs++;
  }
  return runs;
}

function formatSegment(seg) {
  if (!seg) return "";
  if (seg.kind === "weekly") {
    const days = (seg.weekdays || []).map((w) => ISO_WEEKDAY_CN[w]).join("、");
    return `${days} (${seg.start} → ${seg.end})`;
  }
  return seg.start === seg.end ? seg.start : `${seg.start} → ${seg.end}`;
}

const SEGMENT_TYPE_LABEL = {
  in:               "在组档期",
  leave_approved:   "已批请假",
  leave_pending:    "待批请假",
};
const SEGMENT_TYPE_CLASS = {
  in:               "seg-in",
  leave_approved:   "seg-approved",
  leave_pending:    "seg-pending",
};

// ---------------------------------------------------------------------------
// Derived view helpers
// ---------------------------------------------------------------------------

// 场景值本身就是"删"/"删场"/"废场"等关键词,视为删场组(用户手动在 xlsx 里
// 把整行字段都改成"删"作为占位也属于这种情况)
const DISCARD_SCENE_KEYS = new Set(["删", "删场", "删戏", "废场", "废", "已删", "❌", "✗"]);
function isDiscardSceneKey(key) {
  if (!key) return false;
  const s = String(key).trim();
  return DISCARD_SCENE_KEYS.has(s);
}

// ---------------------------------------------------------------------------
// Scene Groups — migrate legacy sceneOrder[] to sceneGroups structure
// ---------------------------------------------------------------------------
const OS_KEYS = new Set(["OS", "os"]);
const INVALID_SCENE_KEYS = new Set([...DISCARD_SCENE_KEYS, "OS", "os"]);

function migrateToSceneGroups(master) {
  if (master.sceneGroups && Array.isArray(master.sceneGroups) && master.sceneGroups.length > 0) {
    // Existing sceneGroups — ensure OS/删场 keys from rows are in some group
    const rows = master.rows || [];
    const allGroupedKeys = new Set(master.sceneGroups.flatMap((g) => g.scenes || []));
    const extraInvalid = [];
    for (const r of rows) {
      const k = r.fields && (r.fields.scene || "");
      if (!k) continue;
      if (!allGroupedKeys.has(k) && (OS_KEYS.has(k) || isDiscardSceneKey(k))) {
        extraInvalid.push(k);
        allGroupedKeys.add(k);
      }
    }
    // Collect any valid scenes from rows that aren't in any group yet
    const extraValid = [];
    for (const r of rows) {
      const k = r.fields && (r.fields.scene || "");
      if (!k || allGroupedKeys.has(k)) continue;
      if (!OS_KEYS.has(k) && !isDiscardSceneKey(k) && !r.discarded) {
        extraValid.push(k);
        allGroupedKeys.add(k);
      }
    }
    if (extraInvalid.length === 0 && extraValid.length === 0) return master.sceneGroups;
    // Find the "valid" group — only by id or exact name, never by position
    const validGroup = master.sceneGroups.find((g) => g.id === "g_valid")
      || master.sceneGroups.find((g) => g.name === "有效场次");
    // Find the "invalid" group — only by id or exact name, never by position
    // Using last-group fallback caused user-added empty groups to absorb invalid scenes
    const invalidGroup = master.sceneGroups.find((g) => g.id === "g_invalid")
      || master.sceneGroups.find((g) => g.name === "无效场次");
    return master.sceneGroups.map((g) => {
      let extra = [];
      if (validGroup && g.id === validGroup.id && extraValid.length > 0) extra = [...extra, ...extraValid];
      if (invalidGroup && g.id === invalidGroup.id && extraInvalid.length > 0) extra = [...extra, ...extraInvalid];
      return extra.length > 0 ? { ...g, scenes: [...g.scenes, ...extra] } : g;
    });
  }
  const order = master.sceneOrder || [];
  // Also collect OS/删场 keys from actual rows that may not be in sceneOrder
  const rows = master.rows || [];
  const orderSet = new Set(order);
  const extraInvalid = [];
  const extraValid = [];
  for (const r of rows) {
    const k = r.fields && (r.fields.scene || "");
    if (!k || orderSet.has(k)) continue;
    if (OS_KEYS.has(k) || isDiscardSceneKey(k) || r.discarded) {
      extraInvalid.push(k); orderSet.add(k);
    } else {
      extraValid.push(k); orderSet.add(k);
    }
  }
  const validScenes   = [...order.filter((k) => !INVALID_SCENE_KEYS.has(k)), ...extraValid];
  const invalidScenes = [...order.filter((k) => INVALID_SCENE_KEYS.has(k)), ...extraInvalid];
  return [
    { id: "g_valid",   name: "有效场次", color: "green", scenes: validScenes   },
    { id: "g_invalid", name: "无效场次", color: "red",   scenes: invalidScenes },
  ];
}

// Derive flat sceneOrder from sceneGroups (for bigplan compatibility)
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

// Derive: rows grouped by 场景, respecting sceneGroups structure.
// Returns groups with extra field: superGroupId (which big-group this scene belongs to).
function groupByScene(rows, sceneGroups, sceneRowOrder = null) {
  const sceneOrder = flattenSceneOrder(sceneGroups);
  // Build scene → superGroupId map
  const sceneToGroup = new Map();
  if (sceneGroups) {
    for (const sg of sceneGroups) {
      for (const s of (sg.scenes || [])) sceneToGroup.set(s, sg.id);
    }
  }

  const map = new Map();
  let osRows = [];
  let discardedRows = [];
  for (const r of rows) {
    if (r.discarded || isDiscardSceneKey(r.fields.scene)) {
      discardedRows.push(r);
      continue;
    }
    const key = r.fields.scene || "(未填写场景)";
    if (OS_KEYS.has(key)) { osRows.push(r); continue; }
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(r);
  }
  const groups = [...map.entries()].map(([key, rs]) => ({
    key,
    rows: sortSceneGroupRows(rs, sceneRowOrder && sceneRowOrder[key]),
    pagesInt: sumPages(rs),
    isOS: false,
    isDiscarded: false,
    superGroupId: sceneToGroup.get(key) || null,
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
    groups.push({ key: "删场", rows: sortByJiChang(discardedRows), pagesInt: sumPages(discardedRows), isOS: false, isDiscarded: true, superGroupId: sceneToGroup.get("删场") || null });
  }
  return groups;
}

// Derive: rows grouped by 角色 (use profile.columns role list as section order)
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
      totalPages,
    };
  }).filter((g) => g.rows.length > 0);
}

// Derive: stats summary string per scene group banner
function sceneBannerStats(rows) {
  const byTod = {}, byIo = {};
  for (const r of rows) {
    const tod = r.fields.tod || "?";
    const io = r.fields.io || "?";
    (byTod[tod] = byTod[tod] || []).push(r.fields.pages || 0);
    (byIo[io] = byIo[io] || []).push(r.fields.pages || 0);
  }
  const fmt = (d) => Object.keys(d).sort().map((k) =>
    `${k}${d[k].length}场${pageDisp(d[k].reduce((a, b) => a + b, 0))}页`
  ).join(" / ");
  return { byTodStr: fmt(byTod), byIoStr: fmt(byIo) };
}

// Compute partial sum for a group of rows
const groupStats = (rows) => ({
  count: rows.length,
  pagesInt: sumPages(rows),
});

// Status pill class
const statusClass = (s) => {
  if (s === "已拍") return "shot";
  if (s === "增拍") return "added";
  if (s === "补拍") return "retake";
  if (s === "重拍") return "redo";
  if (s === "甩戏") return "shuai";
  if (s === "删场" || s === "删戏") return "discarded-status";
  return "untaken";
};

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

async function apiGet(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`GET ${path} failed: ${r.status}`);
  return r.json();
}

async function apiPost(path, body) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body == null ? null : JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`POST ${path} failed: ${r.status}`);
  return r.json();
}

async function triggerDownload(filename) {
  // Safari blocks programmatic <a> clicks for http://localhost — use blob URL instead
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
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (e) {
    console.error("triggerDownload failed:", e);
  }
}

// ---------------------------------------------------------------------------
// Reducer — single source of truth for editable state
// ---------------------------------------------------------------------------

// State shape:
//   master        : { rows: [...] }
//   schedule      : { groups: [...], sceneState: {...} }
//   roleSchedule  : { roles: [ {id, label, actor, contractDays, ...segments} ] }
//   locationStatus: { "scene::subscene": "未定"|"已提报"|"已定" }

const initialState = {
  master:        { rows: [], sceneOrder: [], sceneGroups: null },
  schedule:      { groups: [], sceneState: {} },
  roleSchedule:  { roles: [] },
  locationStatus: {},
  productionReports: {},
  viewStyles:    { byScene: {}, byRole: {}, bigPlan: {}, production: {}, hideStatusSuffix: false },
  past: [],
  future: [],
};

function snapshot(state) {
  return {
    master:            JSON.parse(JSON.stringify(state.master)),
    schedule:          JSON.parse(JSON.stringify(state.schedule)),
    roleSchedule:      JSON.parse(JSON.stringify(state.roleSchedule)),
    locationStatus:    JSON.parse(JSON.stringify(state.locationStatus || {})),
    productionReports: JSON.parse(JSON.stringify(state.productionReports || {})),
    viewStyles:        JSON.parse(JSON.stringify(state.viewStyles || { byScene: {}, byRole: {}, bigPlan: {}, production: {}, hideStatusSuffix: false })),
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
    label, actor: "", contractDays: null, contractStart: null, contractEnd: null,
    workHours: null, restHours: null, rawInput: "", segments: [],
    castStatus: "未定", castScheduleNotes: "", requestedSegments: [],
  });
  return [...roles, newRole];
}

const _rsFind = (roles, label) => roles.find((r) => r.label === label) || null;

function reducer(state, action) {
  switch (action.type) {
    case "BOOTSTRAP": {
      // Migrate legacy status names: 待补拍 → 补拍, 删戏 → 删场, 已补拍/已重拍 → 已拍 + reshootKind
      const migratedSchedule = (() => {
        const sch = action.schedule || { groups: [], sceneState: {} };
        const map = { "待补拍": "补拍", "删戏": "删场" };
        let changed = false;
        const newState = {};
        for (const [id, st] of Object.entries(sch.sceneState || {})) {
          const newStatus = map[st?.status];
          if (newStatus) {
            newState[id] = { ...st, status: newStatus };
            changed = true;
          } else if (st?.status === "已补拍") {
            newState[id] = { ...st, status: "已拍", reshootKind: "reshoot" };
            changed = true;
          } else if (st?.status === "已重拍") {
            newState[id] = { ...st, status: "已拍", reshootKind: "retake" };
            changed = true;
          } else {
            newState[id] = st;
          }
        }
        let next = changed ? { ...sch, sceneState: newState } : sch;
        // 注入默认标签 (A组/B组/小分队) — 仅在 schedule.tags 不存在时
        if (!Array.isArray(next.tags)) {
          next = { ...next, tags: DEFAULT_TAGS.map((t) => ({ ...t })) };
        }
        // 让每个 group 都有 tagId 字段(默认 null)
        // 同时把 subGroup 与 tag.name 对齐:
        //   - 有 tagId → subGroup = tag.name (覆盖旧的手写值,确保新数据源为 tag)
        //   - 无 tagId 但有旧 subGroup 字符串 → 尝试匹配同名 tag, 匹配上就自动挂上 tagId
        const tagsByName = new Map((next.tags || []).map((t) => [t.name, t]));
        const tagsById = new Map((next.tags || []).map((t) => [t.id, t]));
        const groups = (next.groups || []).map((g) => {
          const patch = {};
          if (g.tagId === undefined) patch.tagId = null;
          const curTagId = ("tagId" in patch ? patch.tagId : g.tagId);
          if (curTagId) {
            const tag = tagsById.get(curTagId);
            if (tag) patch.subGroup = tag.name;
          } else if (g.subGroup && tagsByName.has(g.subGroup)) {
            // 旧手写值能对上已有 tag → 自动挂上
            patch.tagId = tagsByName.get(g.subGroup).id;
          }
          return Object.keys(patch).length ? { ...g, ...patch } : g;
        });
        return { ...next, groups };
      })();
      // Migrate orphan productionReports keys to current schedule group IDs.
      // Group IDs are built as a chain of dates + a stable tail (`_draft_xxx_yyyy` or `tag_xxx`).
      // When the user reorders/edits the schedule the chain changes, but the tail is stable —
      // so we re-key any orphan entry whose tail matches a current group's tail.
      const migratedReports = (() => {
        const rawReports = action.productionReports || {};
        const sIds = new Set((migratedSchedule.groups || []).map((g) => g.id));
        const stableTail = (gid) => {
          const m = String(gid || "").match(/(_draft_\d+_\w+|tag_[\w-]+)$/);
          return m ? m[1] : null;
        };
        const tailToCurrent = new Map();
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
          // Existing (current-key) wins; only fill gaps from the orphan.
          const merged = { ...v, ...existing };
          if (!existing.lastParsedAt && v.lastParsedAt) {
            // Orphan has parse data but current key doesn't — promote orphan's parse fields.
            for (const f of ["callTime","firstShot","wrapTime","workHours","shootHours","siteNote","lastParsedAt","sourceFile","previewUrl","fileExt"]) {
              if (v[f] !== undefined) merged[f] = v[f];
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
          sceneGroups: migrateToSceneGroups(action.master),
        },
        schedule:          migratedSchedule,
        roleSchedule:      action.roleSchedule || { roles: [] },
        locationStatus:    action.locationStatus || {},
        productionReports: migratedReports,
        viewStyles:        { byScene: {}, byRole: {}, bigPlan: {}, production: {}, hideStatusSuffix: false, ...(action.viewStyles || {}) },
      };
    }

    case "REPLACE_STATE":
      return {
        ...state,
        master: {
          rows: action.master.rows || [],
          sceneOrder: action.master.sceneOrder || state.master.sceneOrder || [],
          sceneGroups: migrateToSceneGroups(action.master) || state.master.sceneGroups,
        },
        schedule:       action.schedule,
        roleSchedule:   action.roleSchedule ?? state.roleSchedule,
        locationStatus: action.locationStatus ?? state.locationStatus,
      };

    case "SET_LOCATION_STATUS": {
      // action.key: "scene::subscene", action.value: "未定"|"已提报"|"已定"
      const next = pushUndo(state);
      const ls = { ...next.locationStatus };
      if (action.value === "未定") {
        delete ls[action.key];
      } else {
        ls[action.key] = action.value;
      }
      return { ...next, locationStatus: ls };
    }

    // ------------------------------------------------------------------
    // master mutations
    // ------------------------------------------------------------------
    case "SET_SCENE_GROUPS": {
      // action.sceneGroups: SceneGroup[] — full replacement
      const next = pushUndo(state);
      const sg = action.sceneGroups;
      return { ...next, master: { ...next.master, sceneGroups: sg, sceneOrder: flattenSceneOrder(sg) } };
    }
    case "SET_SCENE_ORDER": {
      // Legacy / bigplan compat — derive sceneGroups from new flat order
      const next = pushUndo(state);
      const newOrder = action.sceneOrder;
      const existing = next.master.sceneGroups;
      let newGroups;
      if (existing && existing.length > 0) {
        // Redistribute scenes across existing groups preserving group membership
        const sceneToGroup = new Map();
        for (const sg of existing) for (const s of (sg.scenes || [])) sceneToGroup.set(s, sg.id);
        const groupScenes = new Map(existing.map((sg) => [sg.id, []]));
        const ungrouped = [];
        for (const s of newOrder) {
          const gid = sceneToGroup.get(s);
          if (gid && groupScenes.has(gid)) groupScenes.get(gid).push(s);
          else ungrouped.push(s);
        }
        // Append ungrouped to first group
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
      const rows = next.master.rows.map((r) =>
        r.id === rowId ? { ...r, fields: { ...r.fields, [fieldId]: value } } : r
      );
      return { ...next, master: { ...next.master, rows } };
    }
    case "FILL_CELLS": {
      // Bulk write: patches is a Map<rowId, { [fieldId]: value }>, applied atomically.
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
      const rows = next.master.rows.map((r) =>
        r.id === rowId ? { ...r, discarded } : r
      );
      // 双向同步 master.discarded ↔ sceneState.status === "删场"
      // 删场场次留在 group 中以便可追溯;状态展示带删除线。
      const sceneState = { ...next.schedule.sceneState };
      const cur = sceneState[rowId] || { status: "未拍", actualDate: null };
      if (discarded) {
        sceneState[rowId] = { ...cur, status: "删场" };
      } else if (cur.status === "删场" || cur.status === "删戏") {
        sceneState[rowId] = { ...cur, status: "未拍" };
      }
      return {
        ...next,
        master: { ...next.master, rows },
        schedule: { ...next.schedule, sceneState },
      };
    }
    case "INSERT_ROW": {
      const { afterId, where = "below", inherit = {} } = action;
      const next = pushUndo(state);
      const rows = next.master.rows;
      const idx = rows.findIndex((r) => r.id === afterId);
      const newRow = makeBlankRow(inherit);
      const insertAt = idx < 0 ? rows.length : (where === "above" ? idx : idx + 1);
      const newRows = [...rows.slice(0, insertAt), newRow, ...rows.slice(insertAt)];
      return { ...next, master: { ...next.master, rows: newRows } };
    }
    // 真正删除一行 — 仅对 isVirtual 手工新增行使用。导入行请用 TOGGLE_DISCARDED
    case "DELETE_ROW": {
      const { rowId } = action;
      const next = pushUndo(state);
      const rows = next.master.rows.filter((r) => r.id !== rowId);
      // 同时从所有 group.sceneIds 里移除
      const groups = next.schedule.groups.map((g) => ({
        ...g,
        sceneIds: g.sceneIds.filter((sid) => sid !== rowId),
      }));
      const sceneState = { ...next.schedule.sceneState };
      delete sceneState[rowId];
      return {
        ...next,
        master: { ...next.master, rows },
        schedule: { ...next.schedule, groups, sceneState },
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
      const base = Array.isArray(orderedIds) && orderedIds.length > 0
        ? [...orderedIds]
        : [...((state.master.sceneRowOrder || {})[sceneKey] || [])];
      const fromIdx = base.indexOf(fromId);
      const toIdx = base.indexOf(targetId);
      if (fromIdx < 0 || toIdx < 0) return state;
      const next = pushUndo(state);
      base.splice(fromIdx, 1);
      base.splice(toIdx, 0, fromId);
      const sceneRowOrder = { ...(next.master.sceneRowOrder || {}), [sceneKey]: base };
      return { ...next, master: { ...next.master, sceneRowOrder } };
    }
    case "RESET_SCENE_ROW_ORDER": {
      const { sceneKey } = action;
      if (!sceneKey || !(state.master.sceneRowOrder && state.master.sceneRowOrder[sceneKey])) return state;
      const next = pushUndo(state);
      const sceneRowOrder = { ...(next.master.sceneRowOrder || {}) };
      delete sceneRowOrder[sceneKey];
      return { ...next, master: { ...next.master, sceneRowOrder } };
    }
    case "INSERT_SCENE_INTO_GROUP": {
      // BigPlan right-click: create a new master row AND insert into a group at pos.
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
          else arr.splice(at + 1, 0, newRow.id);  // insert AFTER beforeSceneId
        } else {
          arr.push(newRow.id);
        }
        return { ...g, sceneIds: arr };
      });
      return {
        ...next,
        master: { ...next.master, rows: masterRows },
        schedule: { ...next.schedule, groups },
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

    // ------------------------------------------------------------------
    // schedule mutations
    // ------------------------------------------------------------------
    case "GROUP_INSERT": {
      const { afterIndex } = action;
      const next = pushUndo(state);
      const groups = [...next.schedule.groups];
      const at = afterIndex == null ? groups.length : afterIndex + 1;
      // auto-fill date from previous group +1 if possible
      const prevDate = at > 0 ? groups[at - 1]?.date : null;
      const newGroup = {
        id: newDraftId(),
        date: prevDate ? nextDate(prevDate) : null,
        note: "",
        tagId: null,
        subGroup: "",
        sceneIds: [],
      };
      groups.splice(at, 0, newGroup);
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_INSERT_BATCH": {
      // Append N consecutive days at the end, each with date = previous day +1.
      // If no prior group has a date, leave the first new one blank and fill the
      // rest using the anchor date (if provided) — otherwise all blank.
      const { count, anchorDate } = action;
      const n = Math.max(1, Math.min(60, parseInt(count, 10) || 1));
      const next = pushUndo(state);
      const groups = [...next.schedule.groups];
      let lastDate = null;
      for (let i = groups.length - 1; i >= 0; i--) {
        if (groups[i].date) { lastDate = groups[i].date; break; }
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
          sceneIds: [],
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
        if (groups[i].date) { anchor = groups[i].date; anchorIdx = i; break; }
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
          sceneIds: [],
        });
      }
      groups.splice(at, 0, ...newGroups);
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_INSERT_WITH_SCENES": {
      // Atomic: insert a new draft group at insertIdx, and move sceneIds into it.
      // Single undo step.
      const { insertIdx, sceneIds, date: insertDate } = action;
      const next = pushUndo(state);
      // strip these scenes out of any existing group
      const groups = next.schedule.groups.map((g) => ({
        ...g,
        sceneIds: g.sceneIds.filter((sid) => !sceneIds.includes(sid)),
      }));
      // build the new draft group with the scenes
      const newGroup = {
        id: newDraftId(),
        date: insertDate || null,
        note: "",
        tagId: null,
        subGroup: "",
        sceneIds: [...sceneIds],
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
        // first group → behaves like UNSCHEDULE_ALL
        const removed = groups[idx];
        groups.splice(idx, 1);
        return { ...next, schedule: { ...next.schedule, groups } };
      }
      const removed = groups[idx];
      groups[idx - 1] = {
        ...groups[idx - 1],
        sceneIds: [...groups[idx - 1].sceneIds, ...removed.sceneIds],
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
        // if date is set, sync id to date (without stacking multiple date:: prefixes)
        if ("date" in patch && patch.date) {
          const baseId = String(g.id || "").replace(/^(\d{4}-\d{2}-\d{2}::)+/, "");
          updated.id = patch.date + "::" + baseId;
        }
        // 当改了 tagId 时,把 subGroup 同步为 tag.name (方便通告生成读取)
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
      const groups = next.schedule.groups.map((g) =>
        g.id === groupId ? { ...g, archived: true, archivedAt: new Date().toISOString() } : g
      );
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_UNARCHIVE": {
      const { groupId } = action;
      const next = pushUndo(state);
      const groups = next.schedule.groups.map((g) =>
        g.id === groupId ? { ...g, archived: false, archivedAt: null } : g
      );
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_COMPLETE": {
      const { groupId } = action;
      const next = pushUndo(state);
      const groups = next.schedule.groups.map((g) =>
        g.id === groupId ? { ...g, completed: true, completedAt: new Date().toISOString() } : g
      );
      return { ...next, schedule: { ...next.schedule, groups } };
    }
    case "GROUP_UNCOMPLETE": {
      const { groupId } = action;
      const next = pushUndo(state);
      const groups = next.schedule.groups.map((g) =>
        g.id === groupId ? { ...g, completed: false, completedAt: null } : g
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
      const mergedIds = [...(targetGroup.sceneIds || [])];
      for (const sid of (fromGroup.sceneIds || [])) {
        if (!existing.has(sid)) {
          existing.add(sid);
          mergedIds.push(sid);
        }
      }
      const nextGroups = next.schedule.groups
        .map((g) => (g.id === targetId ? { ...g, sceneIds: mergedIds } : g))
        .filter((g) => g.id !== fromId);
      return { ...next, schedule: { ...next.schedule, groups: nextGroups } };
    }

    case "TAG_ADD": {
      const { name, color } = action;
      const next = pushUndo(state);
      const newTag = {
        id: `tag_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: (name || "新标签").trim(),
        color: color || TAG_COLOR_PALETTE[0],
      };
      const tags = [...(next.schedule.tags || []), newTag];
      return { ...next, schedule: { ...next.schedule, tags } };
    }
    case "TAG_UPDATE": {
      const { tagId, patch } = action;
      const next = pushUndo(state);
      const tags = (next.schedule.tags || []).map((t) =>
        t.id === tagId ? { ...t, ...patch } : t
      );
      // 如果改了 name, 同步所有引用此 tag 的 group.subGroup
      let groups = next.schedule.groups;
      if ("name" in patch) {
        groups = groups.map((g) =>
          g.tagId === tagId ? { ...g, subGroup: patch.name || "" } : g
        );
      }
      return { ...next, schedule: { ...next.schedule, tags, groups } };
    }
    case "TAG_DELETE": {
      const { tagId } = action;
      const next = pushUndo(state);
      const tags = (next.schedule.tags || []).filter((t) => t.id !== tagId);
      // 连带清除所有 group 上的 tagId 引用, 同时清空 subGroup (保持同步)
      const groups = next.schedule.groups.map((g) =>
        g.tagId === tagId ? { ...g, tagId: null, subGroup: "" } : g
      );
      return { ...next, schedule: { ...next.schedule, tags, groups } };
    }

    case "MOVE_SCENES_TO_GROUP": {
      const { sceneIds, targetGroupId, beforeSceneId = null } = action;
      const next = pushUndo(state);
      // Find each scene's previous group (to record shuaiFromDate when sent to unscheduled)
      const prevGroupOfScene = new Map();
      for (const g of next.schedule.groups) {
        for (const sid of g.sceneIds) {
          if (sceneIds.includes(sid)) prevGroupOfScene.set(sid, g);
        }
      }
      const groups = next.schedule.groups.map((g) => ({
        ...g,
        sceneIds: g.sceneIds.filter((sid) => !sceneIds.includes(sid)),
      }));
      let sceneState = { ...next.schedule.sceneState };
      if (targetGroupId === null) {
        // 甩戏: 从某天 group 拖回未排期 → 记录 shuaiFromDate (源 group.date) + 自动切状态为 甩戏
        for (const sid of sceneIds) {
          const prev = prevGroupOfScene.get(sid);
          const cur = sceneState[sid] || { status: "未拍", actualDate: null };
          // 若状态本就是 已拍/补拍/重拍/删场,不算甩戏 (拖动只是整理位置)
          const isShuai = !prev?.date ? false : !["已拍", "补拍", "重拍", "删场"].includes(cur.status);
          if (isShuai && prev?.date) {
            sceneState[sid] = { ...cur, status: "甩戏", shuaiFromDate: prev.date, shuaiFromGroupId: prev.id, actualDate: null };
          }
        }
      } else {
        // 进入新 group: 清掉之前的甩戏标记 (它又被排上了) + 状态若是 甩戏 恢复为 未拍
        for (const sid of sceneIds) {
          const cur = sceneState[sid];
          if (!cur) continue;
          const patch = { ...cur };
          if (patch.shuaiFromDate) delete patch.shuaiFromDate;
          if (patch.shuaiFromGroupId) delete patch.shuaiFromGroupId;
          if (patch.status === "甩戏") patch.status = "未拍";
          sceneState[sid] = patch;
        }
        // Insert into target group
        const tgt = groups.find((g) => g.id === targetGroupId);
        if (tgt) {
          if (beforeSceneId) {
            const at = tgt.sceneIds.findIndex((s) => s === beforeSceneId);
            if (at < 0) tgt.sceneIds = [...tgt.sceneIds, ...sceneIds];
            else tgt.sceneIds = [
              ...tgt.sceneIds.slice(0, at),
              ...sceneIds,
              ...tgt.sceneIds.slice(at),
            ];
          } else {
            tgt.sceneIds = [...tgt.sceneIds, ...sceneIds];
          }
        }
      }
      return { ...next, schedule: { groups, sceneState } };
    }
    case "REORDER_SCENES_IN_GROUP": {
      // supports single id (fromSceneId) or multiple ids (fromSceneIds)
      const { groupId, fromSceneId, fromSceneIds, beforeSceneId } = action;
      const ids = fromSceneIds || (fromSceneId ? [fromSceneId] : []);
      if (!ids.length) return state;
      const next = pushUndo(state);
      const groups = next.schedule.groups.map((g) => {
        if (g.id !== groupId) return g;
        const idSet = new Set(ids);
        // remove all dragged ids, preserving order of remaining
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
      const cur = sceneState[sceneId] || { status: "未拍", actualDate: null };
      // When a pending reshoot/retake is marked 已拍, keep status as 已拍 but record reshootKind
      let effectiveStatus = status;
      let reshootKind = cur.reshootKind || null;
      if (status === "已拍") {
        if (cur.status === "补拍") reshootKind = "reshoot";
        else if (cur.status === "重拍") reshootKind = "retake";
        // also migrate legacy 已补拍/已重拍 to 已拍 + reshootKind
      } else if (status === "补拍" || status === "重拍") {
        reshootKind = null; // clear when going back to pending state
      } else if (status !== "已拍") {
        reshootKind = null; // clear for any non-shot status
      }
      // Migrate legacy 已补拍/已重拍 → 已拍 + reshootKind on read
      if (effectiveStatus === "已补拍") { effectiveStatus = "已拍"; reshootKind = "reshoot"; }
      if (effectiveStatus === "已重拍") { effectiveStatus = "已拍"; reshootKind = "retake"; }
      const becomesShot = effectiveStatus === "已拍" || effectiveStatus === "增拍";
      const wasShot = cur.status === "已拍" || cur.status === "增拍" || cur.status === "已补拍" || cur.status === "已重拍";
      // 甩戏: 记住这一场原本排在哪一天, 生产进度表的"甩戏场号"列靠它定位
      let shuaiFromDate = cur.shuaiFromDate;
      let shuaiFromGroupId = cur.shuaiFromGroupId;
      if (status === "甩戏" || status === "补拍" || status === "重拍") {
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
        actualDate: (becomesShot && !wasShot && !cur.actualDate)
          ? (defaultActualDate || null)
          : cur.actualDate,
        shuaiFromDate,
        shuaiFromGroupId,
      };
      // 补拍 / 重拍 / 甩戏 → 自动从所在 group 移走 (回到未排期)
      let groups = next.schedule.groups;
      if (AUTO_UNSCHEDULE_STATUSES.has(effectiveStatus)) {
        groups = groups.map((g) => ({
          ...g,
          sceneIds: g.sceneIds.filter((sid) => sid !== sceneId),
        }));
        sceneState[sceneId] = { ...sceneState[sceneId], actualDate: null };
      }
      // Sync 删场 ⇔ master.discarded
      let rows = next.master.rows;
      const shouldDiscard = status === "删场";
      const row = rows.find((r) => r.id === sceneId);
      if (row && !!row.discarded !== shouldDiscard) {
        rows = rows.map((r) => r.id === sceneId ? { ...r, discarded: shouldDiscard } : r);
      }
      return {
        ...next,
        master: { ...next.master, rows },
        schedule: { ...next.schedule, groups, sceneState },
      };
    }
    case "SET_RESHOOT_KIND": {
      // Toggle reshootKind on a 已拍 scene: "reshoot" | "retake" | null
      const { sceneId, reshootKind } = action;
      const next = pushUndo(state);
      const sceneState = { ...next.schedule.sceneState };
      const cur = sceneState[sceneId] || { status: "未拍", actualDate: null };
      sceneState[sceneId] = { ...cur, reshootKind: reshootKind || null };
      return { ...next, schedule: { ...next.schedule, sceneState } };
    }
    case "SET_ACTUAL_DATE": {
      const { sceneId, date } = action;
      const next = pushUndo(state);
      const sceneState = { ...next.schedule.sceneState };
      const cur = sceneState[sceneId] || { status: "未拍", actualDate: null };
      sceneState[sceneId] = { ...cur, actualDate: date || null };
      return { ...next, schedule: { ...next.schedule, sceneState } };
    }
    case "SET_SCENE_NOTE": {
      const { sceneId, note } = action;
      const next = pushUndo(state);
      const sceneState = { ...next.schedule.sceneState };
      const cur = sceneState[sceneId] || { status: "未拍", actualDate: null };
      sceneState[sceneId] = { ...cur, note: note || "" };
      return { ...next, schedule: { ...next.schedule, sceneState } };
    }

    // ------------------------------------------------------------------
    // Production reports (one row per shooting day)
    // ------------------------------------------------------------------
    case "PR_PATCH": {
      const { groupId, patch } = action;
      const next = pushUndo(state);
      const cur = next.productionReports[groupId] || {};
      const productionReports = { ...next.productionReports, [groupId]: { ...cur, ...patch } };
      return { ...next, productionReports };
    }
    case "PR_APPLY_PARSED": {
      // Apply LLM-parsed day report:
      //   1. patch productionReports[groupId] with parsed fields
      //   2. completedScenes → status=已拍 (or 增拍 if also in addedScenes)
      //   3. addedScenes → status=增拍, move scene to this day's group if not already there
      const { groupId, parsed } = action;
      const next = pushUndo(state);
      const cur = next.productionReports[groupId] || {};
      const productionReports = {
        ...next.productionReports,
        [groupId]: { ...cur, ...parsed, lastParsedAt: new Date().toISOString() },
      };
      const sceneState = { ...next.schedule.sceneState };
      const grp = next.schedule.groups.find((g) => g.id === groupId);
      const actualDate = parsed.shootDate || (grp ? grp.date : null);

      // Build label → rowId lookup
      const fullMap = new Map();
      const changMap = new Map();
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
        return fullMap.get(s)
            || changMap.get(s)
            || changMap.get(s.split("-").slice(-1)[0] || s)
            || null;
      };

      const addedIds = new Set();
      for (const lbl of (parsed.addedScenes || [])) {
        const id = resolve(lbl);
        if (id) addedIds.add(id);
      }

      // Move addedIds into today's group (if not already there)
      let groups = next.schedule.groups;
      if (addedIds.size > 0 && grp) {
        const toMove = new Set();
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
              // append added scenes not already present
              return { ...g, sceneIds: [...g.sceneIds, ...missingAdds] };
            }
            return { ...g, sceneIds: g.sceneIds.filter((sid) => !toMove.has(sid)) };
          });
        }
      }

      // Set status for completed & added
      for (const lbl of (parsed.completedScenes || [])) {
        const id = resolve(lbl);
        if (!id) continue;
        const prev = sceneState[id] || { status: "未拍", actualDate: null };
        sceneState[id] = {
          ...prev,
          status: addedIds.has(id) ? "增拍" : "已拍",
          actualDate: prev.actualDate || actualDate || null,
        };
      }
      // Any addedScene not in completedScenes (rare) — still mark 增拍
      for (const id of addedIds) {
        if (!sceneState[id] || (sceneState[id].status !== "增拍" && sceneState[id].status !== "已拍")) {
          const prev = sceneState[id] || { status: "未拍", actualDate: null };
          sceneState[id] = { ...prev, status: "增拍", actualDate: prev.actualDate || actualDate || null };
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
        "shootDate", "dayNum", "callTime", "firstShot", "wrapTime",
        "workHours", "shootHours", "location", "sceneSlug",
        "completedScenes", "uncompletedScenes", "uncompletedReasons",
        "addedScenes", "removedScenes", "plannedScenes", "plannedPages",
        "completedScenesCount", "completedPages", "siteNote",
        "sourceFile", "previewUrl", "fileExt",
      ];
      const META_FIELDS = [
        "callTime", "firstShot", "wrapTime", "workHours", "shootHours",
        "siteNote", "sourceFile", "previewUrl", "fileExt", "editingMinutes",
      ];
      const base = { ...cur };
      if (replaceParsed) {
        for (const k of PR_PARSED_FIELDS) delete base[k];
      }
      const patch = {};
      for (const k of (replaceParsed ? PR_PARSED_FIELDS : META_FIELDS)) {
        if (meta[k] !== undefined) patch[k] = meta[k];
      }
      patch.lastParsedAt = new Date().toISOString();
      console.log("[PR_APPLY_META] groupId:", groupId, "patch:", patch, "cur:", cur);
      const productionReports = {
        ...next.productionReports,
        [groupId]: { ...base, ...patch },
      };
      return { ...next, productionReports };
    }
    case "PR_APPLY_STATE_DIFF": {
      // 用户在 diff 弹窗里确认后, 把选定的场次状态变更写入 sceneState + 重新分组。
      // decisions: [{ sceneId, to: "已拍"|"增拍"|"甩戏"|null, actualDate, reason }]
      // moves:    [{ sceneId, fromGroupId, toGroupId }] — 只用于"增拍"要把场挪到当天。
      const { groupId, decisions = [], moves = [], shuaiFromDate, shuaiFromGroupId, replaceDayState = false } = action;
      const next = pushUndo(state);
      const sceneState = { ...next.schedule.sceneState };
      const targetGroup = next.schedule.groups.find((g) => g.id === groupId);
      const targetDate = shuaiFromDate || targetGroup?.date || null;
      let rows = next.master.rows;
      const discardBySceneId = new Map();

      // 重传日报时,"甩戏/增删/销场"应以本次 PDF 为准。生产进度这些列
      // 是从 sceneState/master.discarded 派生的,所以先清掉这一天旧的
      // 日报状态,再写入用户在确认板接受的新状态。
      if (replaceDayState && targetGroup) {
        const currentDayIds = new Set(targetGroup.sceneIds || []);
        rows = rows.map((r) => {
          const st = sceneState[r.id] || {};
          const wasInThisDay = currentDayIds.has(r.id);
          const wasShuaiFromThisDay = targetDate && st.shuaiFromDate === targetDate;
          if (!wasInThisDay && !wasShuaiFromThisDay) return r;

          if (wasInThisDay) {
            const shouldResetStatus = ["已拍", "增拍", "甩戏", "删场"].includes(st.status) || r.discarded;
            sceneState[r.id] = {
              ...st,
              status: shouldResetStatus ? "未拍" : (st.status || "未拍"),
              actualDate: null,
            };
            delete sceneState[r.id].shuaiFromDate;
            delete sceneState[r.id].reason;
            return r.discarded ? { ...r, discarded: false } : r;
          }

          if (wasShuaiFromThisDay) {
            sceneState[r.id] = { ...st, status: "未拍", actualDate: null };
            delete sceneState[r.id].shuaiFromDate;
            delete sceneState[r.id].reason;
          }
          return r;
        });
      }

      for (const d of decisions) {
        if (!d.sceneId) continue;
        const prev = sceneState[d.sceneId] || { status: "未拍", actualDate: null };
        const patch = { ...prev };
        if (d.to !== undefined) patch.status = d.to;
        if (d.actualDate !== undefined) patch.actualDate = d.actualDate;
        if (d.reason !== undefined) patch.reason = d.reason;
        if (d.to === "已拍" || d.to === "增拍") {
          // If scene was pending reshoot/retake, keep 已拍 but record reshootKind
          const prevStatus = prev.status || "";
          if (d.to === "已拍" && prevStatus === "补拍") patch.reshootKind = "reshoot";
          else if (d.to === "已拍" && prevStatus === "重拍") patch.reshootKind = "retake";
          if (!patch.actualDate) patch.actualDate = d.actualDate || null;
          delete patch.shuaiFromDate;
          delete patch.shuaiFromGroupId;
          delete patch.reason;
        } else if (d.to === "甩戏") {
          patch.actualDate = null;
          if (shuaiFromDate) patch.shuaiFromDate = shuaiFromDate;
          if (shuaiFromGroupId) patch.shuaiFromGroupId = shuaiFromGroupId;
        } else if (d.to === "删场") {
          patch.actualDate = null;
          delete patch.shuaiFromDate;
          delete patch.shuaiFromGroupId;
        } else if (d.to === "补拍" || d.to === "重拍") {
          patch.actualDate = null;
          if (shuaiFromDate) patch.shuaiFromDate = shuaiFromDate;
          if (shuaiFromGroupId) patch.shuaiFromGroupId = shuaiFromGroupId;
          delete patch.reason;
        }
        sceneState[d.sceneId] = patch;
        if (d.to !== undefined) {
          discardBySceneId.set(d.sceneId, d.to === "删场");
        }
      }
      if (discardBySceneId.size > 0) {
        rows = rows.map((r) =>
          discardBySceneId.has(r.id)
            ? { ...r, discarded: discardBySceneId.get(r.id) }
            : r
        );
      }
      let groups = next.schedule.groups;
      // Collect scenes that need to be unscheduled (补拍/重拍 auto-remove from their group)
      const unscheduleIds = new Set(decisions.filter((d) => d.unschedule).map((d) => d.sceneId));
      if (moves.length > 0 || unscheduleIds.size > 0) {
        const addIntoByGroup = new Map();
        const removeByGroup = new Map();
        for (const m of moves) {
          if (!m.sceneId) continue;
          if (m.fromGroupId) {
            const arr = removeByGroup.get(m.fromGroupId) || new Set();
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
          // Also remove unschedule scenes from every group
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

    // ------------------------------------------------------------------
    // Undo / Redo
    // ------------------------------------------------------------------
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

    // ------------------------------------------------------------------
    // Role schedule mutations (roles is an array of {id, label, ...})
    // ------------------------------------------------------------------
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
        ...r, segments: r.segments.filter((s) => s.id !== segmentId),
      }));
      return { ...next, roleSchedule: { ...next.roleSchedule, roles } };
    }
    case "RS_UPDATE_SEGMENT": {
      const { roleLabel, segmentId, patch } = action;
      const next = pushUndo(state);
      const roles = _rsUpsert(next.roleSchedule.roles, roleLabel, (r) => ({
        ...r, segments: r.segments.map((s) => s.id === segmentId ? { ...s, ...patch } : s),
      }));
      return { ...next, roleSchedule: { ...next.roleSchedule, roles } };
    }
    case "RS_ADD_SEGMENT": {
      const { roleLabel, segment } = action;
      const next = pushUndo(state);
      const roles = _rsUpsert(next.roleSchedule.roles, roleLabel, (r) => ({
        ...r, segments: [...r.segments, { ...segment, id: segment.id || newSegmentId() }],
      }));
      return { ...next, roleSchedule: { ...next.roleSchedule, roles } };
    }

    // ------------------------------------------------------------------
    // Cell styling — colors (bg / fg)
    // ------------------------------------------------------------------
    // Master sheet styling lives on the row itself (row.cellStyles).
    // Derived views (byScene / byRole / bigPlan) keep an independent
    // override map keyed by rowId → fieldId → {bg, fg}.
    case "STYLE_APPLY": {
      // action: { view, targets: [{rowId, fieldId}], patch: {bg?, fg?} }
      // patch.bg === null → clear bg; patch.fg === null → clear fg
      const { view, targets, patch } = action;
      if (!targets || targets.length === 0) return state;
      const next = pushUndo(state);
      if (view === "master") {
        const byRow = new Map();
        for (const t of targets) {
          if (!byRow.has(t.rowId)) byRow.set(t.rowId, new Set());
          byRow.get(t.rowId).add(t.fieldId);
        }
        const rows = next.master.rows.map((r) => {
          const fields = byRow.get(r.id);
          if (!fields) return r;
          const cellStyles = { ...(r.cellStyles || {}) };
          for (const fid of fields) {
            const cur = cellStyles[fid] || {};
            const merged = { ...cur };
            if ("bg" in patch) {
              if (patch.bg === null) delete merged.bg; else merged.bg = patch.bg;
            }
            if ("fg" in patch) {
              if (patch.fg === null) delete merged.fg; else merged.fg = patch.fg;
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
        // derived view
        const buckets = { ...(next.viewStyles || {}) };
        const bucket = { ...(buckets[view] || {}) };
        for (const t of targets) {
          const rowMap = { ...(bucket[t.rowId] || {}) };
          const cur = rowMap[t.fieldId] || {};
          const merged = { ...cur };
          if ("bg" in patch) {
            if (patch.bg === null) delete merged.bg; else merged.bg = patch.bg;
          }
          if ("fg" in patch) {
            if (patch.fg === null) delete merged.fg; else merged.fg = patch.fg;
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
      // action: { view, targets: [{rowId, fieldId}] }
      const { view, targets } = action;
      if (!targets || targets.length === 0) return state;
      const next = pushUndo(state);
      if (view === "master") {
        const byRow = new Map();
        for (const t of targets) {
          if (!byRow.has(t.rowId)) byRow.set(t.rowId, new Set());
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
        const buckets = { ...(next.viewStyles || {}) };
        const bucket = { ...(buckets[view] || {}) };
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
      // action: { patch } — shallow-merge top-level keys into viewStyles (for boolean flags)
      return { ...state, viewStyles: { ...state.viewStyles, ...action.patch } };
    }

    default:
      return state;
  }
}
