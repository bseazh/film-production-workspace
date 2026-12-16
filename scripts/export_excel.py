"""Export the workspace to a 4-sheet xlsx, using template.xlsx for styles.

Strategy
--------
1. Open template.xlsx (a copy of the original source xlsx) as the base.
2. 顺场表 sheet — patch in place: only update cells that changed; preserve
   all original styling, merged ranges, column widths.
   - Mark discarded rows with strikethrough font & gray fill.
   - Regenerate the project summary cell at row 3 (col A).
3. 分场表 / 角色戏份表 / 大计划 sheets — clear existing data rows and
   write fresh content using the original sheet's styling for header and
   data formats.
4. Drop sheets that aren't part of the 4-sheet output.
5. Save to a new path (never overwrites the source).
"""
from __future__ import annotations

import argparse
from collections import defaultdict
from copy import copy
from pathlib import Path
from typing import Any

from openpyxl import load_workbook
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.utils import get_column_letter, column_index_from_string

from workspace_common import (
    load_json, page_from_int,
    iso_weekday as _iso_weekday,
)
from export_styles import (
    STATUS_SUFFIX, STATUS_FILL_MAP, STATUS_FILL,
    RS_IN, RS_APPROVED, RS_PENDING, RS_OUT,
    RS_SYMBOL, RS_FILL, RS_FONT_COLOR,
    DATA_ALIGN,
    hex_to_argb as _hex_to_argb,
    apply_cell_style as _apply_cell_style,
)


# ---------------------------------------------------------------------------
# Sheet name conventions in the output
# ---------------------------------------------------------------------------
SHEET_MASTER = "顺场表"
SHEET_BY_SCENE = "分场表"
SHEET_BY_ROLE = "角色戏份表"
SHEET_BIG_PLAN = "大计划"
SHEET_SCREENPLAY = "销场"
SHEET_PRODUCTION = "生产进度"
SHEET_CAST_SCHEDULE = "主演档期统计说明"

KEEP_SHEETS = {SHEET_MASTER, SHEET_BY_SCENE, SHEET_BY_ROLE, SHEET_BIG_PLAN, SHEET_SCREENPLAY, SHEET_PRODUCTION, SHEET_CAST_SCHEDULE}

STATUS_LABELS = {
    "未拍": "未拍",
    "已拍": "已拍",
    "待补拍": "待补拍",
}


def _segment_covers(seg: dict, iso_date: str) -> bool:
    if not seg or not iso_date:
        return False
    if iso_date < seg.get("start", "") or iso_date > seg.get("end", ""):
        return False
    if seg.get("kind") == "weekly":
        return _iso_weekday(iso_date) in (seg.get("weekdays") or [])
    return True


def _role_status_on_date(role_entry: dict | None, iso_date: str | None) -> str:
    if not iso_date:
        return RS_IN
    segs = (role_entry or {}).get("segments") or []
    if not segs:
        return RS_IN
    in_hit = any(s.get("type") == "in" and _segment_covers(s, iso_date) for s in segs)
    if not in_hit:
        return RS_OUT
    if any(s.get("type") == "leave_pending" and _segment_covers(s, iso_date) for s in segs):
        return RS_PENDING
    if any(s.get("type") == "leave_approved" and _segment_covers(s, iso_date) for s in segs):
        return RS_APPROVED
    return RS_IN


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def find_sheet(wb, candidates: list[str]):
    """Find first sheet whose name contains any of the candidate substrings."""
    for name in wb.sheetnames:
        for c in candidates:
            if c in name:
                return wb[name]
    return None


def col_index_by_label(ws, header_row: int, target_labels: dict[str, str]) -> dict[str, int]:
    """Map column id → excel column index by matching header labels.

    target_labels: {column_id: header_label_in_excel}
    """
    label_map: dict[str, int] = {}
    label_to_id = {v: k for k, v in target_labels.items()}
    for col_idx in range(1, ws.max_column + 1):
        v = ws.cell(header_row, col_idx).value
        if v is None:
            continue
        clean = str(v).replace("\n", "").strip()
        if clean in label_to_id:
            label_map[label_to_id[clean]] = col_idx
    return label_map


def page_sum(rows: list[dict], page_field: str = "pages") -> int:
    return sum(int(r["fields"].get(page_field, 0) or 0) for r in rows)


def project_summary_text(rows: list[dict]) -> str:
    """Produce the row-3 banner like '828场208页 (日478场113.0页/夜342场93.3页/...)'.

    rows: non-discarded master rows.
    """
    total_pages = page_sum(rows)
    by_tod: dict[str, list[int]] = defaultdict(list)  # tod → [pages_int...]
    by_io: dict[str, list[int]] = defaultdict(list)
    for r in rows:
        f = r["fields"]
        tod = f.get("tod", "") or "?"
        io = f.get("io", "") or "?"
        p = int(f.get("pages", 0) or 0)
        by_tod[tod].append(p)
        by_io[io].append(p)

    def fmt_part(d: dict[str, list[int]]) -> str:
        parts = []
        for k in sorted(d.keys()):
            n = len(d[k])
            ps = page_from_int(sum(d[k]))
            parts.append(f"{k}{n}场{ps}页")
        return "/".join(parts)

    return (f"        {len(rows)}场{page_from_int(total_pages)}页 "
            f"({fmt_part(by_tod)}    {fmt_part(by_io)})")


def scene_summary_text(scene_name: str, rows: list[dict]) -> str:
    """Banner for a scene group: '远郊农舍   81场30页 (日.../夜...   内.../外...)'."""
    by_tod: dict[str, list[int]] = defaultdict(list)
    by_io: dict[str, list[int]] = defaultdict(list)
    for r in rows:
        f = r["fields"]
        by_tod[f.get("tod", "") or "?"].append(int(f.get("pages", 0) or 0))
        by_io[f.get("io", "") or "?"].append(int(f.get("pages", 0) or 0))

    def fmt(d):
        return "/".join(f"{k}{len(v)}场{page_from_int(sum(v))}页" for k, v in sorted(d.items()))

    return (f"        {scene_name}    {len(rows)}场{page_from_int(page_sum(rows))}页 "
            f"({fmt(by_tod)}    {fmt(by_io)})")


def role_summary_text(role_label: str, rows: list[dict], total_scenes: int, total_pages_int: int) -> str:
    """Banner for a role group: '唐勇   181场54.5页(场次比重22.6% 页数比重10.5%) (日.../夜... 内.../外...)'."""
    n = len(rows)
    p_int = page_sum(rows)
    pct_scene = (n / total_scenes * 100) if total_scenes else 0
    pct_page = (p_int / total_pages_int * 100) if total_pages_int else 0
    by_tod: dict[str, list[int]] = defaultdict(list)
    by_io: dict[str, list[int]] = defaultdict(list)
    for r in rows:
        f = r["fields"]
        by_tod[f.get("tod", "") or "?"].append(int(f.get("pages", 0) or 0))
        by_io[f.get("io", "") or "?"].append(int(f.get("pages", 0) or 0))

    def fmt(d):
        return "/".join(f"{k}{len(v)}场{page_from_int(sum(v))}页" for k, v in sorted(d.items()))

    return (f"        {role_label}    {n}场{page_from_int(p_int)}页"
            f"(场次比重{pct_scene:.2f}% 页数比重{pct_page:.2f}%)  "
            f"({fmt(by_tod)}    {fmt(by_io)})")


# ---------------------------------------------------------------------------
# Sheet writers
# ---------------------------------------------------------------------------

def patch_master_sheet(ws, profile: dict, master: dict) -> None:
    """Update the existing 顺场表 sheet in place — preserve all styling.

    Strategy:
    - Build a map: original excelRow → row data
    - For any row whose excelRow no longer exists in master.rows, blank the
      data cells (the row had been deleted in the workspace).
    - For rows still present, write any changed values.
    - Regenerate row 3 banner.
    - Mark discarded rows with strikethrough font.
    """
    rows = master["rows"]
    columns = profile["columns"]
    header_row = profile["headerRow"]
    data_start = profile["dataStartRow"]
    has_summary_banner = profile.get("hasProjectSummaryRow",
                                      data_start == header_row + 2)

    # We'll rewrite the body completely (keeping styles).
    # First: clear all body rows from data_start onward.
    # Only touch cells that already exist: some templates carry formatting out
    # to column XFD (16384), and walking the full rows × max_column grid both
    # recomputes max_column per row and materialises millions of empty cells.
    for (r, _c), cell in list(ws._cells.items()):
        if r >= data_start:
            cell.value = None

    active_rows = [r for r in rows if not r.get("discarded")]
    if has_summary_banner:
        # Regenerate the project-summary banner (sits between header and data).
        banner_row = data_start - 1
        ws.cell(banner_row, 1).value = project_summary_text(active_rows)

    # Write each row at sequential excel rows starting from data_start
    strike_font = None  # lazy init
    discarded_fill = PatternFill(start_color="FFF5F5F4", end_color="FFF5F5F4", fill_type="solid")

    for i, row in enumerate(rows):
        excel_row = data_start + i
        row_cell_styles = row.get("cellStyles") or {}
        for col in columns:
            field_id = col["id"]
            v = row["fields"].get(field_id, "")
            if col["type"] == "page":
                v = page_from_int(int(v or 0)) if v not in (None, "") else None
            elif v == "":
                v = None
            cell = ws.cell(excel_row, col["excelColumn"])
            cell.value = v
            cell.alignment = DATA_ALIGN
            # User-picked cell colors (row.cellStyles). Applied before the
            # discarded overwrite so that discarded styling still wins when
            # present.
            user_style = row_cell_styles.get(field_id)
            if user_style and not row.get("discarded"):
                _apply_cell_style(cell, user_style)
            if row.get("discarded"):
                # apply strikethrough + light gray fill
                if strike_font is None:
                    strike_font = Font(strike=True, color="FF888888")
                cell.font = Font(
                    name=cell.font.name,
                    size=cell.font.size,
                    bold=cell.font.bold,
                    italic=cell.font.italic,
                    strike=True,
                    color="FF888888",
                )
                cell.fill = discarded_fill

    # Lighten header row and auto-fit column widths
    light_fill = PatternFill(start_color="FF1E3A5F", end_color="FF1E3A5F", fill_type="solid")
    for col in columns:
        cell = ws.cell(header_row, col["excelColumn"])
        cell.fill = light_fill
        cell.font = Font(bold=True, color="FFFFFFFF", size=cell.font.size, name=cell.font.name)

    for col in columns:
        ci = col["excelColumn"]
        col_letter = get_column_letter(ci)
        if col.get("type") == "role":
            ws.column_dimensions[col_letter].width = 3.5
            continue
        max_len = sum(2 if ord(c) > 127 else 1 for c in str(col.get("label", "")))
        for row_idx in range(data_start, min(data_start + 200, ws.max_row + 1)):
            cell = ws.cell(row_idx, ci)
            if cell.value is not None:
                val = str(cell.value)
                char_len = sum(2 if ord(c) > 127 else 1 for c in val)
                max_len = max(max_len, char_len)
        w = min(max_len * 1.1 + 2, 40)
        ws.column_dimensions[col_letter].width = max(w, 4)


def write_by_scene_sheet(wb, profile: dict, master: dict, template_master_ws, view_styles: dict | None = None) -> None:
    """Create or replace the 分场表 sheet using master rows grouped by scene."""
    if SHEET_BY_SCENE in wb.sheetnames:
        ws = wb[SHEET_BY_SCENE]
        # clear it
        ws.delete_rows(1, ws.max_row)
    else:
        ws = wb.create_sheet(SHEET_BY_SCENE)

    columns = profile["columns"]
    # Column order matches master, but skip 拍摄备注 (shoot_notes) per design
    cols_for_view = [c for c in columns if c["id"] != "shoot_notes"]

    # Title row
    ws.cell(1, 1).value = f"《{profile['projectName']}》分场表"
    ws.cell(1, 1).font = Font(bold=True, size=14)
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(cols_for_view))

    # Header row at row 2
    header_font = Font(bold=True, color="FFFFFFFF")
    header_fill = PatternFill(start_color="FF1E3A5F", end_color="FF1E3A5F", fill_type="solid")
    for ci, col in enumerate(cols_for_view, start=1):
        cell = ws.cell(2, ci)
        cell.value = col["label"]
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    # Group rows by scene
    active = [r for r in master["rows"] if not r.get("discarded")]
    grouped: dict[str, list[dict]] = defaultdict(list)
    scene_order: list[str] = []
    for r in active:
        s = r["fields"].get("scene", "") or "(未填写场景)"
        if s not in grouped:
            scene_order.append(s)
        grouped[s].append(r)

    banner_fill = PatternFill(start_color="FFDCFCE7", end_color="FFDCFCE7", fill_type="solid")
    banner_font = Font(bold=True, color="FF166534")

    by_scene_styles = (view_styles or {}).get("byScene", {}) if isinstance(view_styles, dict) else {}
    scene_row_order = master.get("sceneRowOrder") if isinstance(master.get("sceneRowOrder"), dict) else {}

    cur = 3
    for scene in scene_order:
        scene_rows = grouped[scene]
        # banner row
        ws.cell(cur, 1).value = scene_summary_text(scene, scene_rows)
        ws.cell(cur, 1).font = banner_font
        ws.cell(cur, 1).fill = banner_fill
        ws.merge_cells(start_row=cur, start_column=1, end_row=cur, end_column=len(cols_for_view))
        cur += 1
        # Sort within group: custom sceneRowOrder first, then subscene dict order → 集→场
        custom_ids = scene_row_order.get(scene) or []
        custom_idx = {rid: i for i, rid in enumerate(custom_ids)}
        def _row_sort_key(r):
            rid = r.get("id")
            sub = str(r["fields"].get("subscene", "") or "").strip()
            return (
                0 if rid in custom_idx else 1,
                custom_idx.get(rid, 0),
                1 if not sub else 0,
                sub,
                _safe_str(r["fields"].get("ji", "")),
                _safe_int(r["fields"].get("chang", "")),
            )
        scene_rows_sorted = sorted(scene_rows, key=_row_sort_key)
        for r in scene_rows_sorted:
            row_styles = by_scene_styles.get(r.get("id"), {})
            for ci, col in enumerate(cols_for_view, start=1):
                v = r["fields"].get(col["id"], "")
                if col["type"] == "page":
                    v = page_from_int(int(v or 0))
                cell = ws.cell(cur, ci)
                cell.value = v if v != "" else None
                cell.alignment = DATA_ALIGN
                _apply_cell_style(cell, row_styles.get(col["id"]))
            cur += 1

    _set_column_widths(ws, cols_for_view)


def write_by_role_sheet(wb, profile: dict, master: dict, view_styles: dict | None = None) -> None:
    """Create or replace the 角色戏份表 sheet — one section per role."""
    if SHEET_BY_ROLE in wb.sheetnames:
        ws = wb[SHEET_BY_ROLE]
        ws.delete_rows(1, ws.max_row)
    else:
        ws = wb.create_sheet(SHEET_BY_ROLE)

    columns = profile["columns"]
    cols_for_view = [c for c in columns if c["id"] != "shoot_notes"]
    role_cols = [c for c in columns if c["type"] == "role"]
    active = [r for r in master["rows"] if not r.get("discarded")]
    total_scenes = len(active)
    total_pages = page_sum(active)

    ws.cell(1, 1).value = f"《{profile['projectName']}》角色戏份表"
    ws.cell(1, 1).font = Font(bold=True, size=14)
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(cols_for_view))

    header_font = Font(bold=True, color="FFFFFFFF")
    header_fill = PatternFill(start_color="FF1E3A5F", end_color="FF1E3A5F", fill_type="solid")
    for ci, col in enumerate(cols_for_view, start=1):
        cell = ws.cell(2, ci)
        cell.value = col["label"]
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    banner_fill = PatternFill(start_color="FFFEF3C7", end_color="FFFEF3C7", fill_type="solid")
    banner_font = Font(bold=True, color="FF92400E")

    cur = 3
    by_role_styles = (view_styles or {}).get("byRole", {}) if isinstance(view_styles, dict) else {}
    for role_col in role_cols:
        role_rows = [r for r in active if r["fields"].get(role_col["id"], "")]
        if not role_rows:
            continue
        ws.cell(cur, 1).value = role_summary_text(role_col["label"], role_rows, total_scenes, total_pages)
        ws.cell(cur, 1).font = banner_font
        ws.cell(cur, 1).fill = banner_fill
        ws.merge_cells(start_row=cur, start_column=1, end_row=cur, end_column=len(cols_for_view))
        cur += 1
        role_rows_sorted = sorted(role_rows, key=lambda r: (
            _safe_str(r["fields"].get("ji", "")),
            _safe_int(r["fields"].get("chang", "")),
        ))
        for r in role_rows_sorted:
            row_styles = by_role_styles.get(r.get("id"), {})
            for ci, col in enumerate(cols_for_view, start=1):
                v = r["fields"].get(col["id"], "")
                if col["type"] == "page":
                    v = page_from_int(int(v or 0))
                cell = ws.cell(cur, ci)
                cell.value = v if v != "" else None
                cell.alignment = DATA_ALIGN
                _apply_cell_style(cell, row_styles.get(col["id"]))
            cur += 1

    _set_column_widths(ws, cols_for_view)


def write_big_plan_sheet(wb, profile: dict, master: dict, schedule: dict, role_schedule: dict | None = None, view_styles: dict | None = None) -> None:
    """Create or replace the 大计划 sheet — by group, with scheduled scenes only."""
    if SHEET_BIG_PLAN in wb.sheetnames:
        ws = wb[SHEET_BIG_PLAN]
        ws.delete_rows(1, ws.max_row)
    else:
        ws = wb.create_sheet(SHEET_BIG_PLAN)

    columns = profile["columns"]
    cols_for_view = [c for c in columns if c["id"] != "shoot_notes"]
    all_cols = cols_for_view

    ws.cell(1, 1).value = f"《{profile['projectName']}》大计划"
    ws.cell(1, 1).font = Font(bold=True, size=14)
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(all_cols))

    header_font = Font(bold=True, color="FFFFFFFF")
    header_fill = PatternFill(start_color="FF1E3A5F", end_color="FF1E3A5F", fill_type="solid")
    for ci, col in enumerate(all_cols, start=1):
        cell = ws.cell(2, ci)
        cell.value = col["label"]
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    rows_by_id = {r["id"]: r for r in master["rows"] if not r.get("discarded")}
    scene_state = schedule.get("sceneState", {})
    tags_by_id = {t.get("id"): t for t in (schedule.get("tags") or []) if t.get("id")}

    # 大计划日 banner: 暖奶油底 + 深赭红字,与分场表/角色戏份表保持视觉一致
    banner_fill = PatternFill(start_color="FFFFEDD5", end_color="FFFFEDD5", fill_type="solid")
    banner_font = Font(bold=True, color="FF9A3412", size=12)
    thin_top = Side(style="thin", color="FFE7E4DD")
    banner_border = Border(top=thin_top, bottom=thin_top)

    cur = 3
    day_counter = 0
    bp_styles = (view_styles or {}).get("bigPlan", {}) if isinstance(view_styles, dict) else {}
    for grp in schedule.get("groups", []):
        scene_ids = [sid for sid in grp.get("sceneIds", []) if sid in rows_by_id]
        if not scene_ids and not grp.get("date"):
            continue
        day_counter += 1
        scene_rows = [rows_by_id[sid] for sid in scene_ids]
        n = len(scene_rows)
        p = page_from_int(page_sum(scene_rows))
        date_label = grp.get("date") or "(草稿)"
        note = grp.get("note") or ""
        tag_obj = tags_by_id.get(grp.get("tagId")) if grp.get("tagId") else None
        tag_label = f"[{tag_obj['name']}]" if tag_obj and tag_obj.get("name") else ""
        head = f"{date_label}    第{day_counter}天"
        if tag_label:
            head += f"    {tag_label}"
        banner_text = f"{head}    {n}场    {p}页"
        if note:
            banner_text += f"   备注:{note}"
        ws.cell(cur, 1).value = banner_text
        ws.cell(cur, 1).font = banner_font
        ws.cell(cur, 1).fill = banner_fill
        ws.cell(cur, 1).border = banner_border
        ws.cell(cur, 1).alignment = Alignment(horizontal="left", vertical="center", indent=1)
        ws.row_dimensions[cur].height = 22
        ws.merge_cells(start_row=cur, start_column=1, end_row=cur, end_column=len(all_cols))
        cur += 1

        for r in scene_rows:
            row_styles = bp_styles.get(r.get("id"), {})
            for ci, col in enumerate(cols_for_view, start=1):
                v = r["fields"].get(col["id"], "")
                if col["type"] == "page":
                    v = page_from_int(int(v or 0))
                cell = ws.cell(cur, ci)
                cell.value = v if v != "" else None
                cell.alignment = DATA_ALIGN
                _apply_cell_style(cell, row_styles.get(col["id"]))
            cur += 1

    # Unscheduled section at the bottom
    scheduled_ids = set()
    for grp in schedule.get("groups", []):
        for sid in grp.get("sceneIds", []):
            scheduled_ids.add(sid)
    unscheduled = [r for r in master["rows"] if not r.get("discarded") and r["id"] not in scheduled_ids]
    if unscheduled:
        ws.cell(cur, 1).value = f"        未排期    {len(unscheduled)}场    {page_from_int(page_sum(unscheduled))}页"
        ws.cell(cur, 1).font = Font(bold=True, color="FF57534E", size=11)
        ws.cell(cur, 1).fill = PatternFill(start_color="FFF5F4F1", end_color="FFF5F4F1", fill_type="solid")
        ws.cell(cur, 1).border = banner_border
        ws.cell(cur, 1).alignment = Alignment(horizontal="left", vertical="center", indent=1)
        ws.row_dimensions[cur].height = 22
        ws.merge_cells(start_row=cur, start_column=1, end_row=cur, end_column=len(all_cols))
        cur += 1
        unscheduled_sorted = sorted(unscheduled, key=lambda r: (
            _safe_str(r["fields"].get("ji", "")),
            _safe_int(r["fields"].get("chang", "")),
        ))
        for r in unscheduled_sorted:
            row_styles = bp_styles.get(r.get("id"), {})
            for ci, col in enumerate(cols_for_view, start=1):
                v = r["fields"].get(col["id"], "")
                if col["type"] == "page":
                    v = page_from_int(int(v or 0))
                cell = ws.cell(cur, ci)
                cell.value = v if v != "" else None
                cell.alignment = DATA_ALIGN
                _apply_cell_style(cell, row_styles.get(col["id"]))
            cur += 1

    _set_column_widths(ws, all_cols)


# ---------------------------------------------------------------------------
# Misc helpers
# ---------------------------------------------------------------------------

def _safe_int(v: Any) -> tuple:
    """Sort key for 场号: try integer comparison then string."""
    try:
        return (0, int(v))
    except (TypeError, ValueError):
        return (1, str(v) if v is not None else "")


def _safe_str(v: Any) -> str:
    return str(v) if v is not None else ""


def _set_column_widths(ws, cols: list[dict]) -> None:
    """Auto-fit column widths based on content. Role columns are narrow (1 char)."""
    ROLE_WIDTH = 3.5
    MAX_WIDTH = 40
    NOTE_COLS = {"summary", "props_notes", "os_notes", "extra_cast", "background", "special_dept"}

    # Build a set of cells that are the top-left of a multi-column merge
    merged_origins = set()
    for rng in ws.merged_cells.ranges:
        if rng.min_col != rng.max_col:
            merged_origins.add((rng.min_row, rng.min_col))

    for ci, col in enumerate(cols, start=1):
        col_letter = get_column_letter(ci)
        if col.get("type") == "role":
            ws.column_dimensions[col_letter].width = ROLE_WIDTH
            continue
        if col["id"] in NOTE_COLS:
            ws.column_dimensions[col_letter].width = 28
            continue
        # Auto-fit: scan cells in this column, skip merged banner rows
        label = col.get("label", "") or ""
        max_len = sum(2 if ord(c) > 127 else 1 for c in label)
        for row in ws.iter_rows(min_col=ci, max_col=ci, min_row=1, max_row=min(ws.max_row, 200)):
            cell = row[0]
            if (cell.row, ci) in merged_origins:
                continue
            if cell.value is not None:
                val = str(cell.value)
                char_len = sum(2 if ord(c) > 127 else 1 for c in val)
                max_len = max(max_len, char_len)
        w = min(max_len * 1.1 + 2, MAX_WIDTH)
        ws.column_dimensions[col_letter].width = max(w, 4)


# ---------------------------------------------------------------------------
# Screenplay (销场) sheet — master 镜像 + 状态/计划日/实拍日 3 列
# ---------------------------------------------------------------------------

def write_screenplay_sheet(wb, profile: dict, master: dict, schedule: dict) -> None:
    if SHEET_SCREENPLAY in wb.sheetnames:
        ws = wb[SHEET_SCREENPLAY]
        ws.delete_rows(1, ws.max_row)
    else:
        ws = wb.create_sheet(SHEET_SCREENPLAY)

    cols = profile["columns"]
    sceneState = (schedule or {}).get("sceneState", {})
    plannedDateById = {}
    for g in (schedule or {}).get("groups", []):
        for sid in g.get("sceneIds", []):
            plannedDateById[sid] = g.get("date") or ""

    # Header row: profile.columns + 状态 + 计划日 + 实际拍摄日
    headers = [c["label"] for c in cols] + ["状态", "计划日", "实际拍摄日"]
    for ci, label in enumerate(headers, start=1):
        cell = ws.cell(1, ci)
        cell.value = label
        cell.font = Font(bold=True, size=11)
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.fill = PatternFill(start_color="FFFEF3C7", end_color="FFFEF3C7", fill_type="solid")

    # Data rows
    cur = 2
    for r in master.get("rows", []):
        st = sceneState.get(r["id"], {}) or {}
        status = "删场" if r.get("discarded") else (st.get("status") or "未拍")
        for ci, col in enumerate(cols, start=1):
            v = r["fields"].get(col["id"], "")
            if col["id"] == "chang" and STATUS_SUFFIX.get(status):
                v = f"{v}{STATUS_SUFFIX[status]}"
            if col["type"] == "page":
                v = page_from_int(int(v or 0)) if v != "" else None
            ws.cell(cur, ci).value = v if v != "" else None
            ws.cell(cur, ci).alignment = DATA_ALIGN
        ws.cell(cur, len(cols) + 1).value = status
        ws.cell(cur, len(cols) + 1).alignment = DATA_ALIGN
        ws.cell(cur, len(cols) + 2).value = plannedDateById.get(r["id"], "") or ""
        ws.cell(cur, len(cols) + 2).alignment = DATA_ALIGN
        ws.cell(cur, len(cols) + 3).value = st.get("actualDate") or ""
        # 状态着色
        bg = STATUS_FILL_MAP.get(status)
        if bg:
            for ci in range(1, len(headers) + 1):
                ws.cell(cur, ci).fill = PatternFill(start_color=bg, end_color=bg, fill_type="solid")
        if r.get("discarded"):
            for ci in range(1, len(headers) + 1):
                cell = ws.cell(cur, ci)
                cell.font = Font(strike=True, color="FF888888")
        cur += 1

    # Auto-fit column widths
    for ci in range(1, len(headers) + 1):
        col_letter = get_column_letter(ci)
        is_role = ci <= len(cols) and cols[ci - 1].get("type") == "role"
        if is_role:
            ws.column_dimensions[col_letter].width = 3.5
            continue
        max_len = len(headers[ci - 1]) if ci <= len(headers) else 4
        max_len = sum(2 if ord(c) > 127 else 1 for c in str(headers[ci - 1])) if ci <= len(headers) else 4
        for row in ws.iter_rows(min_col=ci, max_col=ci, min_row=1, max_row=min(ws.max_row, 200)):
            cell = row[0]
            if cell.value is not None:
                val = str(cell.value)
                char_len = sum(2 if ord(c) > 127 else 1 for c in val)
                max_len = max(max_len, char_len)
        w = min(max_len * 1.1 + 2, 40)
        ws.column_dimensions[col_letter].width = max(w, 4)


# ---------------------------------------------------------------------------
# Production (生产进度) sheet — 一行一天
# ---------------------------------------------------------------------------

def write_production_sheet(wb, profile: dict, master: dict, schedule: dict, production_reports: dict | None) -> None:
    if SHEET_PRODUCTION in wb.sheetnames:
        ws = wb[SHEET_PRODUCTION]
        ws.delete_rows(1, ws.max_row)
    else:
        ws = wb.create_sheet(SHEET_PRODUCTION)
    production_reports = production_reports or {}

    rows_by_id = {r["id"]: r for r in master.get("rows", [])}
    sceneState = (schedule or {}).get("sceneState", {})
    groups = (schedule or {}).get("groups", [])

    def label_of(r: dict) -> str:
        ji = r["fields"].get("ji")
        chang = r["fields"].get("chang") or ""
        return f"{ji}-{chang}" if ji else str(chang)

    # Header
    project_title = (profile or {}).get("projectName", "") + " 生产进度表"
    ws.cell(1, 1).value = project_title
    ws.cell(1, 1).font = Font(bold=True, size=14)

    headers = [
        "拍摄日期", "天数", "出工", "第一镜", "收工", "工时", "拍摄h", "拍摄地",
        "销场场号", "甩戏场号", "增删场号",
        "计划场数", "计划页数", "完成场数", "完成页数",
        "计划总场数", "计划总页数", "完成总场数", "完成总页数",
        "场地备注", "个人备注",
    ]
    for ci, h in enumerate(headers, start=1):
        cell = ws.cell(3, ci)
        cell.value = h
        cell.font = Font(bold=True, size=10)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.fill = PatternFill(start_color="FFFEF3C7", end_color="FFFEF3C7", fill_type="solid")

    cur = 4
    plan_cum = 0; plan_pages_cum = 0; done_cum = 0; done_pages_cum = 0
    for idx, g in enumerate(groups, start=1):
        rpt = production_reports.get(g["id"], {}) or {}
        scene_rows = [rows_by_id[sid] for sid in g.get("sceneIds", []) if sid in rows_by_id]
        active = [r for r in scene_rows if not r.get("discarded")]
        discarded_in_grp = [r for r in scene_rows if r.get("discarded")]
        plan_scenes = len(active)
        plan_pages = sum(int(r["fields"].get("pages", 0) or 0) for r in active)
        shot = [r for r in active if (sceneState.get(r["id"], {}) or {}).get("status") in ("已拍", "增拍")]
        done_scenes = len(shot)
        done_pages = sum(int(r["fields"].get("pages", 0) or 0) for r in shot)

        plan_cum += plan_scenes; plan_pages_cum += plan_pages
        done_cum += done_scenes; done_pages_cum += done_pages

        xs_changhao_parts = []
        for r in shot:
            lbl = label_of(r)
            s = (sceneState.get(r["id"], {}) or {}).get("status")
            xs_changhao_parts.append(f"(加){lbl}" if s == "增拍" else lbl)
        addDel_parts = (
            [f"(加){label_of(r)}" for r in shot if (sceneState.get(r["id"], {}) or {}).get("status") == "增拍"]
            + [f"(删){label_of(r)}" for r in discarded_in_grp]
        )
        # 甩戏 from sceneState shuaiFromDate == g.date
        shuai_parts = [
            label_of(rows_by_id[sid])
            for sid, st in sceneState.items()
            if (st or {}).get("shuaiFromDate") == g.get("date") and sid in rows_by_id
        ]
        locations = sorted(set(
            (r["fields"].get("location") or "")
            for r in scene_rows
            if r["fields"].get("location")
        ))

        row_vals = [
            g.get("date") or "",
            idx,
            rpt.get("callTime", ""),
            rpt.get("firstShot", ""),
            rpt.get("wrapTime", ""),
            rpt.get("workHours", ""),
            rpt.get("shootHours", ""),
            "、".join(locations),
            " / ".join(xs_changhao_parts),
            " / ".join(shuai_parts),
            " / ".join(addDel_parts),
            plan_scenes, page_from_int(plan_pages),
            done_scenes, page_from_int(done_pages),
            plan_cum, page_from_int(plan_pages_cum),
            done_cum, page_from_int(done_pages_cum),
            rpt.get("siteNote", ""),
            rpt.get("personalNote", ""),
        ]
        for ci, v in enumerate(row_vals, start=1):
            ws.cell(cur, ci).value = v if v != "" else None
            ws.cell(cur, ci).alignment = DATA_ALIGN
        cur += 1

    # Column widths — auto-fit based on content
    for ci in range(1, ws.max_column + 1):
        col_letter = get_column_letter(ci)
        max_len = 4
        for row in ws.iter_rows(min_col=ci, max_col=ci, min_row=1, max_row=min(ws.max_row, 200)):
            cell = row[0]
            if cell.value is not None:
                val = str(cell.value)
                char_len = sum(2 if ord(c) > 127 else 1 for c in val)
                max_len = max(max_len, char_len)
        w = min(max_len * 1.1 + 2, 40)
        ws.column_dimensions[col_letter].width = max(w, 5)


# ---------------------------------------------------------------------------
# Main entry
# ---------------------------------------------------------------------------

def _merge_date_ranges(sorted_dates: list[str]) -> list[str]:
    """Merge consecutive ISO dates into range strings like '3/1~3/5'."""
    if not sorted_dates:
        return []
    def fmt(iso: str) -> str:
        _, m, d = iso.split("-")
        return f"{int(m)}/{int(d)}"
    from datetime import date as _date
    ranges = []
    start = prev = sorted_dates[0]
    for cur in sorted_dates[1:]:
        prev_d = _date.fromisoformat(prev)
        cur_d  = _date.fromisoformat(cur)
        if (cur_d - prev_d).days <= 1:
            prev = cur
        else:
            ranges.append(fmt(start) if start == prev else f"{fmt(start)}~{fmt(prev)}")
            start = prev = cur
    ranges.append(fmt(start) if start == prev else f"{fmt(start)}~{fmt(prev)}")
    return ranges


def write_cast_schedule_sheet(wb, profile: dict, master: dict, schedule: dict, role_schedule: dict | None) -> None:
    """Create or replace the 主演档期统计说明 sheet."""
    if SHEET_CAST_SCHEDULE in wb.sheetnames:
        ws = wb[SHEET_CAST_SCHEDULE]
        ws.delete_rows(1, ws.max_row)
    else:
        ws = wb.create_sheet(SHEET_CAST_SCHEDULE)

    project_name = profile.get("projectName", "")
    role_cols = [c for c in profile["columns"] if c["type"] == "role"]
    active_rows = [r for r in master["rows"] if not r.get("discarded")]
    rs_roles = {r["label"]: r for r in (role_schedule or {}).get("roles", [])}

    # Build scene-id → row map for period calculation
    rows_by_id = {r["id"]: r for r in active_rows}

    # Title row
    title_font = Font(bold=True, size=13)
    title_fill = PatternFill(start_color="FF1E3A5F", end_color="FF1E3A5F", fill_type="solid")
    title_cell = ws.cell(1, 1)
    title_cell.value = f"《{project_name}》主演档期统计说明"
    title_cell.font = Font(bold=True, size=13, color="FFFFFFFF")
    title_cell.fill = title_fill
    title_cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=9)
    ws.row_dimensions[1].height = 24

    # Header row
    HEADERS = ["序号", "角色", "演员 / 签约状态", "计划拍摄天数", "计划拍摄日（段）", "索要档期", "总场", "总页", "备注"]
    hdr_font  = Font(bold=True, color="FFFFFFFF")
    hdr_fill  = PatternFill(start_color="FF2D5986", end_color="FF2D5986", fill_type="solid")
    hdr_align = Alignment(horizontal="center", vertical="center", wrap_text=True)
    for ci, h in enumerate(HEADERS, start=1):
        cell = ws.cell(2, ci)
        cell.value = h
        cell.font = hdr_font
        cell.fill = hdr_fill
        cell.alignment = hdr_align
    ws.row_dimensions[2].height = 20

    # Status fill colours
    STATUS_FILLS = {
        "未定":          PatternFill(start_color="FFE5E7EB", end_color="FFE5E7EB", fill_type="solid"),
        "已提报·沟通中": PatternFill(start_color="FFFEF3C7", end_color="FFFEF3C7", fill_type="solid"),
        "已提报·有意向": PatternFill(start_color="FFDBEAFE", end_color="FFDBEAFE", fill_type="solid"),
        "已定已签":      PatternFill(start_color="FFD1FAE5", end_color="FFD1FAE5", fill_type="solid"),
        "已定未签":      PatternFill(start_color="FFFDE68A", end_color="FFFDE68A", fill_type="solid"),
    }
    data_align_c = Alignment(horizontal="center", vertical="center")
    data_align_l = Alignment(horizontal="left",   vertical="center", wrap_text=True)

    cur = 3
    for idx, role_col in enumerate(role_cols, start=1):
        col_id = role_col["id"]
        role_label = role_col["label"]
        role_rows = [r for r in active_rows if r["fields"].get(col_id, "")]

        rs_entry = rs_roles.get(role_label, {})
        cast_status = rs_entry.get("castStatus", "未定")
        cast_notes  = rs_entry.get("castScheduleNotes", "")
        actor_name  = rs_entry.get("actor", "")

        # Actor / status cell text
        if cast_status == "未定":
            status_text = "未定"
        else:
            status_text = f"{cast_status}  {actor_name}".strip() if actor_name else cast_status

        # Planned shoot days from schedule
        planned_days = 0
        period_dates: list[str] = []
        for g in (schedule.get("groups") or []):
            if not g.get("date"):
                continue
            has_role = any(
                rows_by_id.get(sid, {}).get("fields", {}).get(col_id, "")
                for sid in (g.get("sceneIds") or [])
            )
            if has_role:
                planned_days += 1
                period_dates.append(g["date"])
        period_dates.sort()
        periods_str = "、".join(_merge_date_ranges(period_dates)) if period_dates else ""

        # Requested segments
        req_segs = sorted(
            [s for s in (rs_entry.get("requestedSegments") or []) if s.get("start")],
            key=lambda s: s.get("start", "")
        )
        def _seg_fmt(iso: str) -> str:
            parts = iso.split("-") if iso else []
            return f"{int(parts[1])}/{int(parts[2])}" if len(parts) == 3 else (iso or "?")
        req_segs_str = "\n".join(
            f"第{i+1}段：{_seg_fmt(s.get('start',''))}～{_seg_fmt(s.get('end',''))}"
            for i, s in enumerate(req_segs)
        ) if req_segs else ""

        total_scenes = len(role_rows)
        total_pages  = page_sum(role_rows)

        row_fill = STATUS_FILLS.get(cast_status, STATUS_FILLS["未定"])
        values = [idx, role_label, status_text,
                  f"{planned_days} 天" if planned_days else "",
                  periods_str,
                  req_segs_str,
                  total_scenes,
                  page_from_int(total_pages),
                  cast_notes]
        aligns = [data_align_c, data_align_c, data_align_l,
                  data_align_c, data_align_l,
                  data_align_l,
                  data_align_c, data_align_c, data_align_l]
        for ci, (v, al) in enumerate(zip(values, aligns), start=1):
            cell = ws.cell(cur, ci)
            cell.value = v if v != "" else None
            cell.alignment = al
            cell.fill = row_fill
        ws.row_dimensions[cur].height = 18
        cur += 1

    # Column widths (9 cols now)
    COL_WIDTHS = [6, 10, 22, 14, 28, 28, 8, 8, 30]
    for ci, w in enumerate(COL_WIDTHS, start=1):
        ws.column_dimensions[get_column_letter(ci)].width = w



def export_workspace(workspace_dir: Path, out_path: Path) -> Path:
    """Export the workspace to a new xlsx at out_path."""
    workspace_dir = Path(workspace_dir)
    template_path = workspace_dir / "template.xlsx"
    if not template_path.exists():
        raise FileNotFoundError(f"template.xlsx missing in {workspace_dir}")

    profile = load_json(workspace_dir / "profile.json")
    master = load_json(workspace_dir / "master.json")
    schedule = load_json(workspace_dir / "schedule.json")
    rs_path = workspace_dir / "role_schedule.json"
    role_schedule = load_json(rs_path) if rs_path.exists() else None
    vs_path = workspace_dir / "view_styles.json"
    view_styles = load_json(vs_path) if vs_path.exists() else {}
    pr_path = workspace_dir / "production_reports.json"
    production_reports = load_json(pr_path) if pr_path.exists() else {}

    wb = load_workbook(template_path)

    # 1. Patch the 顺场表 sheet
    master_sheet = None
    for name in wb.sheetnames:
        if "顺场表" in name and "动作" not in name:
            master_sheet = wb[name]
            break
    if master_sheet is None:
        master_sheet = wb[wb.sheetnames[0]]
    # rename to standard if needed
    if master_sheet.title != SHEET_MASTER:
        master_sheet.title = SHEET_MASTER
    patch_master_sheet(master_sheet, profile, master)

    # 2. Drop sheets we don't want in output, except keep master
    for name in list(wb.sheetnames):
        if name in KEEP_SHEETS:
            continue
        del wb[name]

    # 3. Write fresh views
    write_by_scene_sheet(wb, profile, master, master_sheet, view_styles=view_styles)
    write_by_role_sheet(wb, profile, master, view_styles=view_styles)
    write_big_plan_sheet(wb, profile, master, schedule, role_schedule, view_styles=view_styles)
    write_screenplay_sheet(wb, profile, master, schedule)
    write_production_sheet(wb, profile, master, schedule, production_reports)
    write_cast_schedule_sheet(wb, profile, master, schedule, role_schedule)

    # 4. Reorder sheets
    desired_order = [SHEET_MASTER, SHEET_BY_SCENE, SHEET_BY_ROLE, SHEET_BIG_PLAN, SHEET_SCREENPLAY, SHEET_PRODUCTION, SHEET_CAST_SCHEDULE]
    sheet_objs = {ws.title: ws for ws in wb.worksheets}
    new_order = [sheet_objs[n] for n in desired_order if n in sheet_objs]
    wb._sheets = new_order

    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_path)
    return out_path


def export_cast_schedule_only(workspace_dir: Path, out_path: Path) -> Path:
    """Export only the 主演档期统计说明 sheet as a standalone xlsx."""
    from openpyxl import Workbook
    workspace_dir = Path(workspace_dir)
    profile       = load_json(workspace_dir / "profile.json")
    master        = load_json(workspace_dir / "master.json")
    schedule      = load_json(workspace_dir / "schedule.json")
    rs_path       = workspace_dir / "role_schedule.json"
    role_schedule = load_json(rs_path) if rs_path.exists() else None

    wb = Workbook()
    # Remove default sheet
    if "Sheet" in wb.sheetnames:
        del wb["Sheet"]

    write_cast_schedule_sheet(wb, profile, master, schedule, role_schedule)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_path)
    return out_path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--workspace", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    out = export_workspace(Path(args.workspace), Path(args.output))
    print(f"[export] wrote {out}")


if __name__ == "__main__":
    main()
