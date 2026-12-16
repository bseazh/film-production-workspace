"""Export 拍摄通告 (call sheet) xlsx — template-driven, delete-only approach.

Template: 00_扩展模板_20角色_12+6+10场_对讲机.xlsx
Layout:
  Rows 1-8:   header (title, crew, roles, col headers)
  Row 9:      block1 banner
  Rows 10-21: block1 scenes (12 reserved)
  Row 22:     block2 banner
  Rows 23-28: block2 scenes (6 reserved)
  Row 29:     preview banner
  Row 30:     preview col header
  Rows 31-39: preview scenes (9 reserved)
  Row 40:     对讲机频道
  Rows 41-45: 备注 + 温馨提示

  Cols H..AA (8-27): 20 role slots
  Cols AB..AI (28-35): tail (特约演员..备注)
"""
from __future__ import annotations

import json
from copy import copy
from datetime import datetime
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.styles import Font, PatternFill, Color, Alignment
from openpyxl.utils import get_column_letter, column_index_from_string

from workspace_common import (
    load_json, page_from_int,
    scene_label as _scene_label,
    chinese_ordinal as _chinese_ordinal,
    weekday_cn as _weekday_cn,
)
from export_styles import red_font as _red_font

TEMPLATE_PATH = Path(__file__).parent.parent / "template" / "模板" / "template_output.xlsx"

# Template geometry (00_扩展模板_20角色_12+6+10场_对讲机.xlsx)
ROLE_START = 8       # H
ROLE_RESERVED = 20   # H..AA (cols 8-27)
TAIL_COUNT = 8       # AB..AI (cols 28-35) — DO NOT TOUCH
TMPL_LAST_COL = 35   # AI

B1_BANNER = 9
B1_FIRST = 10
B1_RESERVED = 12     # rows 10-21

B2_BANNER = 22
B2_FIRST = 23
B2_RESERVED = 6      # rows 23-28

PREV_BANNER = 29
PREV_HEADER = 30
PREV_FIRST = 31
PREV_RESERVED = 9    # rows 31-39


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _stacked(s: str) -> str:
    return "\n".join(s or "")


def _strip_title(name: str) -> str:
    if not name:
        return name
    start = name.find("《")
    end = name.find("》", start + 1) if start >= 0 else -1
    if start >= 0 and end > start:
        return name[start + 1:end]
    return name


def _build_banner(idx, name, lodgings, dists, transition, scene_names=None):
    label = f"第{_chinese_ordinal(idx + 1)}拍摄现场"
    if scene_names:
        scenes_str = " / ".join(scene_names)
        head = f"{label}: {scenes_str}（{name}）" if name else f"{label}: {scenes_str}"
    else:
        head = f"{label}: {name or '(未填写)'}"
    parts = []
    if idx > 0 and transition and not transition.get("error"):
        d = []
        if transition.get("distance_km") is not None:
            d.append(f"{transition['distance_km']}km")
        if transition.get("duration_minutes") is not None:
            d.append(f"车程{transition['duration_minutes']}分钟")
        if d:
            prev_label = f"第{_chinese_ordinal(idx)}现场"
            parts.append(f"{prev_label}转场{', '.join(d)}")
    for ldg, ld in zip(lodgings or [], dists or []):
        if not ld or ld.get("error"):
            continue
        d = []
        if ld.get("distance_km") is not None:
            d.append(f"{ld['distance_km']}km")
        if ld.get("duration_minutes") is not None:
            d.append(f"车程{ld['duration_minutes']}分钟")
        if d and (ldg.get("alias") or ldg.get("name")):
            display = ldg.get("alias") or ldg.get("name") or ""
            parts.append(f"{display}距离拍摄现场{', '.join(d)}")
    if parts:
        head += f"（{'; '.join(parts)}）"
    return head


def _collect_active_role_labels(segments, profile):
    role_label_by_id = {
        c["id"]: c["label"]
        for c in profile.get("columns", [])
        if c.get("type") == "role"
    }
    active = set()
    for seg in segments:
        for sr in seg.get("sceneRows", []):
            f = sr.get("fields", {}) or {}
            for fid, label in role_label_by_id.items():
                if f.get(fid):
                    active.add(label)
    return active


def _segments_from_payload(payload_for_day, group, rows_by_id, *, prefix=""):
    locations = (payload_for_day or {}).get("locations")
    scene_ids = group.get("sceneIds") or []
    scene_rows = []
    for sid in scene_ids:
        r = rows_by_id.get(sid)
        if r and not r.get("discarded"):
            scene_rows.append(r)
    if locations:
        # Build a fallback map: actualAddress → [scene_rows] from group.sceneIds
        # Used to fill in saved locations whose sceneIds were never populated.
        auto_by_actual: dict = {}
        for sr in scene_rows:
            f = sr.get("fields") or {}
            actual = (f.get("location") or "").strip()
            key = actual or "__missing__"
            auto_by_actual.setdefault(key, []).append(sr)

        # Track which scene IDs are already claimed by saved locations
        claimed: set = set()
        for loc in locations:
            for sid in (loc.get("sceneIds") or []):
                claimed.add(sid)

        out = []
        for loc in locations:
            seg_rows = []
            saved_ids = loc.get("sceneIds") or []
            if saved_ids:
                for sid in saved_ids:
                    r = rows_by_id.get(sid)
                    if r and not r.get("discarded"):
                        seg_rows.append(r)
            else:
                # sceneIds empty — fill from auto-grouping by actualAddress
                actual_key = (loc.get("actualAddress") or "").strip() or "__missing__"
                for sr in auto_by_actual.get(actual_key, []):
                    if sr["id"] not in claimed:
                        seg_rows.append(sr)
                        claimed.add(sr["id"])
            out.append({
                "mainName": loc.get("mainName") or loc.get("name") or "",
                "actualAddress": loc.get("actualAddress") or "",
                "sceneRows": seg_rows,
                "lodgingDistances": loc.get("lodgingDistances") or [],
                "transitionFromPrev": loc.get("transitionFromPrev"),
            })
        # Append any scenes not covered by any saved location
        unclaimed = [sr for sr in scene_rows if sr["id"] not in claimed]
        if unclaimed:
            out.append({
                "mainName": "(其他场景)",
                "actualAddress": "",
                "sceneRows": unclaimed,
                "lodgingDistances": [],
                "transitionFromPrev": None,
            })
        return out
    segments = []
    by_actual = {}
    for sr in scene_rows:
        f = sr.get("fields") or {}
        actual = (f.get("location") or "").strip()
        key = actual or "__missing__"
        current = by_actual.get(key)
        if not current:
            current = {"mainName": actual or "(未填写实拍地)", "actualAddress": actual,
                       "sceneRows": [], "lodgingDistances": [], "transitionFromPrev": None}
            by_actual[key] = current
            segments.append(current)
        current["sceneRows"].append(sr)
    return segments


def compute_segment_distances(segments, lodgings, amap_key, car_ratio=1.0):
    try:
        from weather import resolve_venue
        from amap_directions import drive
    except ImportError:
        return segments
    if not amap_key:
        return segments
    import time
    cache = {}
    _last_call = [0.0]  # mutable container so inner functions can update it

    def _throttled_call(fn, *args):
        """Ensure at least 250ms between consecutive Amap API calls."""
        elapsed = time.time() - _last_call[0]
        if elapsed < 0.25:
            time.sleep(0.25 - elapsed)
        result = fn(*args)
        _last_call[0] = time.time()
        return result

    def coord(addr):
        s = (addr or "").strip()
        if not s: return None
        if s in cache: return cache[s]
        try:
            v = _throttled_call(resolve_venue, amap_key, s)
            loc = v.get("location") if v.get("ok") else None
        except: loc = None
        cache[s] = loc
        return loc

    def dist(o, d):
        if not o or not d: return {"error": "坐标解析失败"}
        try: r = _throttled_call(drive, amap_key, o, d)
        except Exception as exc: return {"error": str(exc)}
        if not r.get("ok"): return {"error": r.get("reason") or "失败"}
        return {"distance_km": r.get("distance_km"),
                "duration_minutes": r.get("duration_minutes"),
                "adjusted_minutes": round((r.get("duration_minutes") or 0) * car_ratio)}

    for i, seg in enumerate(segments):
        sc = coord(seg.get("actualAddress") or seg.get("mainName") or "")
        if i == 0:
            # 第1现场：驻地 → 第1现场
            seg["lodgingDistances"] = [dist(coord((l.get("address") or "").strip()), sc) for l in (lodgings or [])]
            seg["transitionFromPrev"] = None
        else:
            # 第N现场：上一现场 → 此现场，不再重复计算驻地
            prev = segments[i - 1]
            pc = coord(prev.get("actualAddress") or prev.get("mainName") or "")
            seg["lodgingDistances"] = []
            seg["transitionFromPrev"] = dist(pc, sc)
    return segments


# ---------------------------------------------------------------------------
# Template rendering
# ---------------------------------------------------------------------------

def _safe_delete_rows(ws, first_row, count):
    """Delete rows and fix all merge coordinates + row_dimensions keys.

    delete_rows shifts cell content up but does NOT update:
      - merged_cells range coordinates
      - row_dimensions letter keys
    We fix both manually.
    """
    if count <= 0:
        return
    last_row = first_row + count - 1

    # Snapshot merges
    all_merges = [(m.min_row, m.min_col, m.max_row, m.max_col)
                  for m in list(ws.merged_cells.ranges)]
    for m in list(ws.merged_cells.ranges):
        ws.merged_cells.ranges.discard(m)

    # Snapshot row heights for rows that will shift up
    old_heights = {}
    for r, dim in ws.row_dimensions.items():
        if isinstance(r, int) and r > last_row and dim.height:
            old_heights[r] = dim.height

    ws.delete_rows(first_row, count)

    # Fix row_dimensions: clear stale keys, write at shifted positions
    for r in list(ws.row_dimensions.keys()):
        if isinstance(r, int) and first_row <= r <= last_row + count:
            del ws.row_dimensions[r]
    for old_r, h in old_heights.items():
        new_r = old_r - count
        ws.row_dimensions[new_r].height = h

    # Rebuild merge coordinates
    def shift_row(r):
        if r < first_row:
            return r
        if r <= last_row:
            return None
        return r - count

    for (r1, c1, r2, c2) in all_merges:
        new_r1 = shift_row(r1)
        new_r2 = shift_row(r2)
        if new_r1 is None:
            continue
        if new_r2 is None:
            new_r2 = first_row - 1
        if new_r1 > new_r2:
            continue
        try:
            ws.merge_cells(start_row=new_r1, start_column=c1,
                           end_row=new_r2, end_column=c2)
        except Exception:
            pass


def _delete_unused_roles(ws, n_roles):
    """Delete unused role columns and fix all merge coordinates + column widths.

    delete_cols shifts cell content left but does NOT update:
      - merged_cells range coordinates
      - column_dimensions letter keys
    We fix both manually.

    Layout after deletion:
      cols 1..7        : fixed (A-G)
      cols 8..8+n-1    : active role cols
      cols 8+n..8+n+7  : tail cols (特约演员..备注), shifted left by `unused`
      new_last = TMPL_LAST_COL - unused
    """
    unused = ROLE_RESERVED - n_roles
    if unused <= 0:
        return TMPL_LAST_COL

    new_last = TMPL_LAST_COL - unused
    first_unused = ROLE_START + n_roles  # first col to delete (1-based)

    # --- Step 1: snapshot ALL merges, then remove them all ---
    all_merges = [(m.min_row, m.min_col, m.max_row, m.max_col)
                  for m in list(ws.merged_cells.ranges)]
    for m in list(ws.merged_cells.ranges):
        ws.merged_cells.ranges.discard(m)

    # --- Step 2: snapshot column_dimensions for tail cols (pre-deletion) ---
    tail_col_start = first_unused + unused  # pre-deletion index of first tail col
    old_widths = {}
    for offset in range(TAIL_COUNT):
        ltr = get_column_letter(tail_col_start + offset)
        dim = ws.column_dimensions.get(ltr)
        if dim and dim.width:
            old_widths[offset] = dim.width

    # --- Step 3: delete the unused role columns ---
    ws.delete_cols(first_unused, unused)

    # --- Step 4: rebuild all merges with corrected coordinates ---
    def shift_col(c):
        """Shift a column index after deletion of first_unused..first_unused+unused-1."""
        if c < first_unused:
            return c           # left of deletion zone: unchanged
        if c < first_unused + unused:
            return None        # inside deletion zone: discard
        return c - unused      # right of deletion zone: shift left

    for (r1, c1, r2, c2) in all_merges:
        new_c1 = shift_col(c1)
        new_c2 = shift_col(c2)
        if new_c1 is None:
            continue  # merge started inside deleted zone — discard
        if new_c2 is None:
            new_c2 = first_unused - 1  # merge ended inside deleted zone — clip to left edge
        if new_c1 > new_c2:
            continue
        try:
            ws.merge_cells(start_row=r1, start_column=new_c1,
                           end_row=r2, end_column=new_c2)
        except Exception:
            pass

    # --- Step 5: fix column_dimensions for tail cols ---
    # Clear stale entries (old letters and any role-col ghosts at new positions)
    for offset in range(TAIL_COUNT):
        for ltr in (get_column_letter(tail_col_start + offset),
                    get_column_letter(first_unused + offset)):
            if ltr in ws.column_dimensions:
                del ws.column_dimensions[ltr]
    # Write at new positions
    for offset, width in old_widths.items():
        ws.column_dimensions[get_column_letter(first_unused + offset)].width = width

    return new_last


def _safe_set(ws, row, col, value, *, red=False):
    """Set cell value, skipping MergedCell subcells. Optionally apply red font."""
    cell = ws.cell(row, col)
    if cell.__class__.__name__ == 'MergedCell':
        return
    cell.value = value
    if red and value not in (None, ""):
        cell.font = _red_font(cell.font)


def _build_special_dept(f: dict) -> str:
    """Combine action_dept / stunt_dept / sfx_notes into a 2-char-per-tag string."""
    parts = []
    if f.get("action_dept"):
        parts.append("动作")
    if f.get("stunt_dept"):
        parts.append("车技")
    if f.get("sfx_notes"):
        parts.append("物理")
    if f.get("vfx_notes"):
        parts.append("视效")
    # Also keep any manually entered special_dept value
    manual = (f.get("special_dept") or "").strip()
    if manual:
        for tag in manual.replace("，", ",").split(","):
            tag = tag.strip()
            if tag and tag not in parts:
                parts.append(tag)
    return " ".join(parts)


def _fill_scene_row(ws, row, sr, col_map, profile):
    """Write one scene row's values into the worksheet, all in red (from master)."""
    f = sr.get("fields", {}) or {}
    _safe_set(ws, row, 1, _scene_label(sr), red=True)
    _safe_set(ws, row, 2, f.get("scene", "") or "", red=True)
    _safe_set(ws, row, 3, f.get("tod", "") or "", red=True)
    _safe_set(ws, row, 4, f.get("io", "") or "", red=True)
    p = f.get("pages") or 0
    _safe_set(ws, row, 5, page_from_int(int(p)) if p else "", red=True)
    _safe_set(ws, row, 6, f.get("summary", "") or "", red=True)
    _safe_set(ws, row, 7, "")  # 交妆时间 — user fills manually, no red

    role_label_by_id = {
        c["id"]: c["label"]
        for c in profile.get("columns", [])
        if c.get("type") == "role"
    }
    for fid, label in role_label_by_id.items():
        col = col_map.get(label)
        if col:
            v = f.get(fid)
            if v:
                _safe_set(ws, row, col, v, red=True)

    special = _build_special_dept(f)
    tail_map = {"特约演员": "extra_cast", "群众演员": "background",
                "服装提示": "costume_notes", "化妆提示": "makeup_notes",
                "道具提示": "props_notes", "特拍提示": "special_shoot",
                "备注": "shoot_notes"}
    for key, field in tail_map.items():
        col = col_map.get(key)
        if col:
            _safe_set(ws, row, col, f.get(field, "") or "", red=True)
    col = col_map.get("特殊部门")
    if col:
        _safe_set(ws, row, col, special, red=True)


# ---------------------------------------------------------------------------
# Public entry
# ---------------------------------------------------------------------------

def export_callsheet(workspace_dir: Path, out_path: Path,
                      *, payload: dict | None = None,
                      group_id: str | None = None,
                      day2_group_id: str | None = None) -> dict:
    workspace_dir = Path(workspace_dir)
    profile = load_json(workspace_dir / "profile.json")
    master = load_json(workspace_dir / "master.json")
    schedule = load_json(workspace_dir / "schedule.json")
    pr_path = workspace_dir / "production_reports.json"
    pr = load_json(pr_path) if pr_path.exists() else {}

    if payload and payload.get("groupId"):
        group_id = payload["groupId"]
    if not group_id:
        return {"ok": False, "reason": "未指定 groupId"}
    if payload and payload.get("day2GroupId") and not day2_group_id:
        day2_group_id = payload["day2GroupId"] or None

    groups = schedule.get("groups", []) or []
    group = next((g for g in groups if g.get("id") == group_id), None)
    if not group:
        return {"ok": False, "reason": f"找不到大计划日 id={group_id}"}

    rows_by_id = {r["id"]: r for r in master.get("rows", [])}
    day1_segments = _segments_from_payload(payload, group, rows_by_id, prefix="day1")
    day2_segments = []
    day2_group = None
    if day2_group_id:
        day2_group = next((g for g in groups if g.get("id") == day2_group_id), None)
        if day2_group:
            day2_segments = _segments_from_payload(
                payload.get("day2") if payload else None,
                day2_group, rows_by_id, prefix="day2")

    all_segments = day1_segments + day2_segments
    active_roles = _collect_active_role_labels(all_segments, profile)
    ordered = [c["label"] for c in profile.get("columns", [])
               if c.get("type") == "role" and c["label"] in active_roles]
    for r in sorted(active_roles):
        if r not in ordered:
            ordered.append(r)
    role_labels = ordered

    # Load template
    wb = load_workbook(TEMPLATE_PATH)
    ws = wb.active

    # Build col_map BEFORE deleting cols (based on template positions)
    n_roles = len(role_labels)
    col_map = {}
    for i, label in enumerate(role_labels):
        col_map[label] = ROLE_START + i
    # Tail cols are at AB..AI (28..35) in template
    tail_keys = ["特约演员", "群众演员", "服装提示", "化妆提示",
                 "道具提示", "特殊部门", "特拍提示", "备注"]
    for i, k in enumerate(tail_keys):
        col_map[k] = 28 + i  # AB=28, AC=29, ...

    # ---- Fill header ----
    cs = (payload or {}).get("callSheet") or (pr.get(group_id, {}) or {}).get("callSheet") or {}
    crew = profile.get("crew") or {}
    iso_date = group.get("date") or ""
    weekday = _weekday_cn(iso_date)
    day_num = (pr.get(group_id, {}) or {}).get("dayNum") or 1
    project_name = _strip_title(profile.get("projectName") or "项目名")

    notice_title = (cs.get("noticeTitle") or "").strip()
    ws["A1"] = notice_title or f"《{project_name}》预备通告单   {iso_date}   {weekday}   第{day_num}天"

    if crew.get("crewLine"):
        ws["A2"] = crew["crewLine"]
    else:
        parts = []
        if crew.get("director"): parts.append(f"导演:{crew['director']}")
        if crew.get("dop"): parts.append(f"摄影指导:{crew['dop']}")
        if crew.get("artDirector"): parts.append(f"美术指导:{crew['artDirector']}")
        ws["A2"] = "    ".join(parts)

    departure = cs.get("departure") or crew.get("departure") or ""
    scene_count = sum(len(s.get("sceneRows", [])) for s in day1_segments)
    total_pages = sum(int((sr.get("fields") or {}).get("pages") or 0)
                      for seg in day1_segments for sr in seg.get("sceneRows", []))
    pages_str = page_from_int(total_pages) if total_pages else "0"
    weather = cs.get("weather") or ""
    sunrise = cs.get("sunrise") or ""
    sunset = cs.get("sunset") or ""
    a3_parts = [f"出发时间：【{departure}】", f"拍摄内容：{scene_count}场/{pages_str}页"]
    if weather:
        a3_parts.append(f"天气预报：{weather}")
    if sunrise:
        a3_parts.append(f"日出：{sunrise}")
    if sunset:
        a3_parts.append(f"日落：{sunset}")
    ws["A3"] = "  ".join(a3_parts)

    # ---- Fill scheduleNote (row 4, cols A-F area) ----
    schedule_note = cs.get("scheduleNote") or crew.get("scheduleNote") or ""
    if schedule_note:
        _safe_set(ws, 4, 1, schedule_note)

    # ---- Fill roles (row 4) and actors (row 5) ----
    rs_raw = (payload or {}).get("roleSchedule") or {}
    if not rs_raw:
        try: rs_raw = load_json(workspace_dir / "role_schedule.json")
        except: rs_raw = {}
    rs_roles = rs_raw.get("roles", []) if isinstance(rs_raw, dict) else []
    actor_map = {r["label"]: r.get("actor", "") for r in rs_roles if r.get("label")}

    for i in range(ROLE_RESERVED):
        col = ROLE_START + i
        if i < n_roles:
            _safe_set(ws, 4, col, _stacked(role_labels[i]))
            actor = actor_map.get(role_labels[i], "")
            _safe_set(ws, 5, col, _stacked(actor) if actor else "")
        else:
            _safe_set(ws, 4, col, None)
            _safe_set(ws, 5, col, None)

    # ---- Fill extras/props (row 6-7) ----
    _safe_set(ws, 6, 2, cs.get("extras") or crew.get("extras") or "")
    _safe_set(ws, 7, 2, cs.get("props") or crew.get("props") or "")

    # ---- Fill crew phones (row 8, A5大框) ----
    # 智能分组：把文本拆成"头衔+姓名+电话"三元组，每组一个条目，3条一行
    raw_phones = (crew.get("crewPhones") or "").strip()
    if raw_phones:
        import re as _re
        # 先按换行或中文分号切成粗粒度段落
        segments = [s.strip() for s in _re.split(r'[\n；;]+', raw_phones) if s.strip()]
        items = []
        for seg in segments:
            # 每段内再按"头衔：姓名 电话"模式提取条目
            # 匹配形如 "执行导演：陈晨15515887603" 或 "执行导演：陈晨 15515887603"
            found = _re.findall(
                r'[一-龥A-Za-z]+[：:][^一-龥：:，,、\n；;]+',
                seg
            )
            if found:
                items.extend(f.strip() for f in found)
            else:
                items.append(seg)
        lines = ["    ".join(items[i:i+3]) for i in range(0, len(items), 3)]
        phones_text = "\n".join(lines)
        cell8 = ws.cell(8, 1)
        if cell8.__class__.__name__ != 'MergedCell':
            cell8.value = phones_text
            cell8.font = Font(name=cell8.font.name or "宋体", size=11)
            cell8.alignment = Alignment(wrap_text=True, vertical="center")

    # ---- Fill scene blocks ----
    lodgings = (payload or {}).get("lodgings") or profile.get("lodgings") or []

    # Block 1
    b1_rows = []
    for seg in day1_segments[:1]:
        b1_rows.extend(seg.get("sceneRows", []))
    if day1_segments:
        seg0 = day1_segments[0]
        sn0 = list(dict.fromkeys(
            ((sr.get("fields") or {}).get("scene") or "").strip()
            for sr in seg0.get("sceneRows", [])
            if ((sr.get("fields") or {}).get("scene") or "").strip()
        ))
        _safe_set(ws, B1_BANNER, 1, _build_banner(
            0, seg0.get("mainName", ""), lodgings,
            seg0.get("lodgingDistances", []),
            seg0.get("transitionFromPrev"), sn0))
    for i, sr in enumerate(b1_rows):
        _fill_scene_row(ws, B1_FIRST + i, sr, col_map, profile)

    # Block 2
    b2_rows = []
    for seg in day1_segments[1:2]:
        b2_rows.extend(seg.get("sceneRows", []))
    if len(day1_segments) >= 2:
        seg1 = day1_segments[1]
        sn1 = list(dict.fromkeys(
            ((sr.get("fields") or {}).get("scene") or "").strip()
            for sr in seg1.get("sceneRows", [])
            if ((sr.get("fields") or {}).get("scene") or "").strip()
        ))
        _safe_set(ws, B2_BANNER, 1, _build_banner(
            1, seg1.get("mainName", ""), lodgings,
            seg1.get("lodgingDistances", []),
            seg1.get("transitionFromPrev"), sn1))
    for i, sr in enumerate(b2_rows):
        _fill_scene_row(ws, B2_FIRST + i, sr, col_map, profile)

    # Preview (day 2)
    prev_rows = []
    for seg in day2_segments:
        prev_rows.extend(seg.get("sceneRows", []))
    if day2_segments:
        day2_iso = day2_group.get("date") or ""
        day2_sub = (payload or {}).get("day2", {}).get("subGroup") or day2_group.get("subGroup") or ""
        _safe_set(ws, PREV_BANNER, 1, f"明日拍摄预告  {day2_iso}" + (f"  {day2_sub}" if day2_sub else ""))
        for i, label in enumerate(role_labels):
            _safe_set(ws, PREV_HEADER, ROLE_START + i, _stacked(label))
    for i, sr in enumerate(prev_rows):
        _fill_scene_row(ws, PREV_FIRST + i, sr, col_map, profile)

    # ---- Delete unused rows (bottom-up) ----
    unused_prev = PREV_RESERVED - len(prev_rows)
    if unused_prev > 0:
        _safe_delete_rows(ws, PREV_FIRST + len(prev_rows), unused_prev)
    if not day2_segments:
        _safe_delete_rows(ws, PREV_BANNER, 2)  # banner + header
        unused_prev += 2

    unused_b2 = B2_RESERVED - len(b2_rows)
    if unused_b2 > 0:
        _safe_delete_rows(ws, B2_FIRST + len(b2_rows), unused_b2)
    if len(day1_segments) < 2:
        _safe_delete_rows(ws, B2_BANNER, 1)
        unused_b2 += 1

    unused_b1 = B1_RESERVED - len(b1_rows)
    if unused_b1 > 0:
        _safe_delete_rows(ws, B1_FIRST + len(b1_rows), unused_b1)

    # ---- Delete unused role columns ----
    new_last = _delete_unused_roles(ws, n_roles)

    # ---- Fix row heights for header rows 4-8 (71pt) ----
    # These can get reset by delete_rows; enforce explicitly.
    for r in range(4, 9):
        ws.row_dimensions[r].height = 71

    # ---- Fix tail column widths (特约..备注 = last 8 cols) ----
    # Each tail col should be 12 characters wide.
    TAIL_WIDTH = 12
    for offset in range(TAIL_COUNT):
        ltr = get_column_letter(new_last - TAIL_COUNT + 1 + offset)
        ws.column_dimensions[ltr].width = TAIL_WIDTH

    # ---- Write walkie-talkie channel row (Row 40 in template, shifts after row deletions) ----
    walkie_text = profile.get("walkieChannels")
    if walkie_text:
        # Find the row by scanning for the anchor cell that starts with "对讲机频道"
        for r in range(1, ws.max_row + 1):
            cell = ws.cell(r, 1)
            if cell.__class__.__name__ != 'MergedCell' and cell.value and str(cell.value).startswith("对讲机频道"):
                _safe_set(ws, r, 1, walkie_text)
                break

    # ---- Write 制表时间 (bottom-right area, scan for anchor) ----
    # payload may carry a user-specified date; otherwise use today
    table_date = (cs.get("tableDate") or "").strip() or datetime.now().strftime("%Y-%m-%d")
    for r in range(ws.max_row, max(1, ws.max_row - 10), -1):
        for c in range(ws.max_column, max(1, ws.max_column - 5), -1):
            cell = ws.cell(r, c)
            if cell.__class__.__name__ != 'MergedCell' and cell.value and "制表时间" in str(cell.value):
                cell.value = f"制表时间\n{table_date}"
                break

    # ---- Save ----
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_path)

    return {
        "ok": True,
        "path": str(out_path),
        "filename": out_path.name,
        "day1Date": iso_date,
        "day1SegmentCount": len(day1_segments),
        "day1SceneCount": sum(len(s.get("sceneRows", [])) for s in day1_segments),
        "day2Date": (day2_group.get("date") if day2_group else None),
        "day2SegmentCount": len(day2_segments),
        "day2SceneCount": sum(len(s.get("sceneRows", [])) for s in day2_segments),
    }


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main():
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--workspace", required=True)
    parser.add_argument("--group-id", required=True)
    parser.add_argument("--day2-group-id", default=None)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    result = export_callsheet(Path(args.workspace), Path(args.out),
                                group_id=args.group_id,
                                day2_group_id=args.day2_group_id)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
