"""Standalone BigPlan export — single sheet, day banners + unscheduled sub-sections.

Supports three modes:
  all        — all scheduled groups + unscheduled sub-sections at bottom
  range      — groups whose date falls within [start_date, start_date + days - 1]
               + unscheduled sub-sections at bottom
"""
from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.utils import get_column_letter

from workspace_common import load_json, page_from_int


# ---------------------------------------------------------------------------
# Style constants (mirrors export_excel.py)
# ---------------------------------------------------------------------------

DATA_ALIGN = Alignment(horizontal="left", vertical="center")

HEADER_FONT  = Font(bold=True, color="FFFFFFFF")
HEADER_FILL  = PatternFill(start_color="FF1E3A5F", end_color="FF1E3A5F", fill_type="solid")

# Day banner default (no tag): warm cream + deep rust
DAY_BANNER_FILL = PatternFill(start_color="FFFFEDD5", end_color="FFFFEDD5", fill_type="solid")
DAY_BANNER_FONT = Font(bold=True, color="FF9A3412", size=12)

_thin = Side(style="thin", color="FFE7E4DD")
BANNER_BORDER = Border(top=_thin, bottom=_thin)

# Unscheduled sub-section banners
UNSCHED_BANNERS = {
    "重拍": {"fill": "FFF3E8FF", "font_color": "FF6D28D9"},
    "补拍": {"fill": "FFFEF3C7", "font_color": "FF92400E"},
    "甩戏": {"fill": "FFE0F2FE", "font_color": "FF0369A1"},
    "未排期": {"fill": "FFF5F4F1", "font_color": "FF57534E"},
    "删场": {"fill": "FFFEE2E2", "font_color": "FFB91C1C"},
}

def _hex_to_argb(hex_str: str) -> str | None:
    """Convert '#RRGGBB' to openpyxl 8-char 'FFRRGGBB'."""
    if not hex_str:
        return None
    s = hex_str.strip().lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    if len(s) != 6:
        return None
    return ("FF" + s).upper()


def _mix_hex(hex_color: str, alpha: float = 0.15, bg: tuple = (255, 255, 255)) -> str:
    """Blend hex_color onto bg at given alpha, return 'FFRRGGBB'."""
    s = hex_color.strip().lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    r = int(s[0:2], 16)
    g = int(s[2:4], 16)
    b = int(s[4:6], 16)
    r2 = int(r * alpha + bg[0] * (1 - alpha))
    g2 = int(g * alpha + bg[1] * (1 - alpha))
    b2 = int(b * alpha + bg[2] * (1 - alpha))
    return f"FF{r2:02X}{g2:02X}{b2:02X}"


def _tag_banner_styles(tag_color: str | None):
    """Return (fill, font) for a day banner, using tag color if provided."""
    if not tag_color:
        return DAY_BANNER_FILL, DAY_BANNER_FONT
    argb = _hex_to_argb(tag_color)
    if not argb:
        return DAY_BANNER_FILL, DAY_BANNER_FONT
    bg_argb = _mix_hex(tag_color, alpha=0.12)
    fill = PatternFill(start_color=bg_argb, end_color=bg_argb, fill_type="solid")
    font = Font(bold=True, color=argb, size=12)
    return fill, font


def _tag_row_fill(tag_color: str | None) -> PatternFill | None:
    """Return a very light tinted fill for data rows under a tagged day group."""
    if not tag_color:
        return None
    bg_argb = _mix_hex(tag_color, alpha=0.06)
    return PatternFill(start_color=bg_argb, end_color=bg_argb, fill_type="solid")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _safe_int(v: Any) -> tuple:
    try:
        return (0, int(v))
    except (TypeError, ValueError):
        return (1, str(v) if v is not None else "")


def _safe_str(v: Any) -> str:
    return str(v) if v is not None else ""


def _page_sum(rows: list[dict]) -> int:
    return sum(int(r["fields"].get("pages", 0) or 0) for r in rows)


def _sort_by_ji_chang(rows: list[dict]) -> list[dict]:
    return sorted(rows, key=lambda r: (
        _safe_str(r["fields"].get("ji", "")),
        _safe_int(r["fields"].get("chang", "")),
    ))


def _set_column_widths(ws, cols: list[dict]) -> None:
    ROLE_WIDTH = 3.5
    MAX_WIDTH  = 40
    NOTE_COLS  = {"summary", "props_notes", "os_notes", "extra_cast", "background", "special_dept", "_notes"}

    merged_origins: set[tuple[int, int]] = set()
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
        label = col.get("label", "") or ""
        max_len = sum(2 if ord(c) > 127 else 1 for c in label)
        for row in ws.iter_rows(min_col=ci, max_col=ci, min_row=1, max_row=min(ws.max_row, 300)):
            cell = row[0]
            if (cell.row, ci) in merged_origins:
                continue
            if cell.value is not None:
                val = str(cell.value)
                char_len = sum(2 if ord(c) > 127 else 1 for c in val)
                max_len = max(max_len, char_len)
        ws.column_dimensions[col_letter].width = max(min(max_len * 1.1 + 2, MAX_WIDTH), 4)


# ---------------------------------------------------------------------------
# Core writer
# ---------------------------------------------------------------------------

def _write_data_row(ws, cur: int, row: dict, cols_for_view: list[dict],
                    planned_date: str | None, scene_state: dict,
                    row_fill: PatternFill | None = None) -> None:
    n_view = len(cols_for_view)
    for ci, col in enumerate(cols_for_view, start=1):
        v = row["fields"].get(col["id"], "")
        if col["type"] == "page":
            v = page_from_int(int(v or 0))
        cell = ws.cell(cur, ci)
        cell.value = v if v != "" else None
        cell.alignment = DATA_ALIGN
        if row_fill:
            cell.fill = row_fill

    ws.cell(cur, n_view + 1).value = planned_date or ""
    ws.cell(cur, n_view + 1).alignment = DATA_ALIGN
    if row_fill:
        ws.cell(cur, n_view + 1).fill = row_fill

    state = scene_state.get(row["id"], {})
    ws.cell(cur, n_view + 2).value = state.get("note", "") or ""
    ws.cell(cur, n_view + 2).alignment = DATA_ALIGN
    if row_fill:
        ws.cell(cur, n_view + 2).fill = row_fill


def _write_unsched_section(ws, cur: int, label: str, rows: list[dict],
                           cols_for_view: list[dict], all_cols: list[dict],
                           scene_state: dict) -> int:
    if not rows:
        return cur
    cfg = UNSCHED_BANNERS.get(label, UNSCHED_BANNERS["未排期"])
    fill  = PatternFill(start_color=cfg["fill"], end_color=cfg["fill"], fill_type="solid")
    font  = Font(bold=True, color=cfg["font_color"], size=11)
    p     = page_from_int(_page_sum(rows))
    text  = f"        {label}    {len(rows)}场    {p}页"
    ws.cell(cur, 1).value     = text
    ws.cell(cur, 1).font      = font
    ws.cell(cur, 1).fill      = fill
    ws.cell(cur, 1).border    = BANNER_BORDER
    ws.cell(cur, 1).alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[cur].height = 22
    ws.merge_cells(start_row=cur, start_column=1, end_row=cur, end_column=len(all_cols))
    cur += 1
    for r in _sort_by_ji_chang(rows):
        _write_data_row(ws, cur, r, cols_for_view, None, scene_state)
        cur += 1
    return cur


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def export_bigplan_sheet(workspace_dir: Path, out_path: Path,
                         mode: str = "all",
                         start_date: str | None = None,
                         days: int = 7) -> Path:
    """Write a standalone BigPlan Excel file.

    mode:
      "all"   — all scheduled groups + unscheduled sub-sections
      "range" — groups in [start_date, start_date + days - 1] + unscheduled sub-sections
    """
    master   = load_json(workspace_dir / "master.json")
    schedule = load_json(workspace_dir / "schedule.json")
    profile  = load_json(workspace_dir / "profile.json")

    columns       = profile["columns"]
    cols_for_view = [c for c in columns if c["id"] != "shoot_notes"]
    extra_cols    = [
        {"id": "_planned", "label": "计划拍摄日期", "type": "text"},
        {"id": "_notes",   "label": "备注",         "type": "text"},
    ]
    all_cols = cols_for_view + extra_cols

    rows_by_id  = {r["id"]: r for r in master["rows"] if not r.get("discarded")}
    scene_state = schedule.get("sceneState", {})
    tags_by_id  = {t.get("id"): t for t in (schedule.get("tags") or []) if t.get("id")}

    # Determine date range for "range" mode
    range_start: date | None = None
    range_end:   date | None = None
    if mode == "range" and start_date:
        y, m, d = start_date.split("-")
        range_start = date(int(y), int(m), int(d))
        range_end   = range_start + timedelta(days=int(days) - 1)

    # Filter and sort groups
    all_groups = sorted(
        [g for g in schedule.get("groups", []) if g.get("sceneIds")],
        key=lambda g: g.get("date") or "",
    )
    if mode == "range" and range_start:
        def _in_range(g: dict) -> bool:
            d_str = g.get("date") or ""
            if not d_str:
                return False
            try:
                y2, m2, d2 = d_str.split("-")
                gd = date(int(y2), int(m2), int(d2))
                return range_start <= gd <= range_end
            except Exception:
                return False
        selected_groups = [g for g in all_groups if _in_range(g)]
    else:
        selected_groups = all_groups

    # Build scheduled id set (for unscheduled detection)
    scheduled_ids: set[str] = set()
    for g in all_groups:
        for sid in g.get("sceneIds", []):
            scheduled_ids.add(sid)

    # Categorise unscheduled rows
    unsched_buckets: dict[str, list[dict]] = {"重拍": [], "补拍": [], "甩戏": [], "未排期": [], "删场": []}
    for r in master["rows"]:
        if r["id"] in scheduled_ids:
            continue
        if r.get("discarded"):
            unsched_buckets["删场"].append(r)
            continue
        st = (scene_state.get(r["id"]) or {}).get("status", "未拍")
        if st == "重拍":
            unsched_buckets["重拍"].append(r)
        elif st == "补拍":
            unsched_buckets["补拍"].append(r)
        elif st == "甩戏":
            unsched_buckets["甩戏"].append(r)
        else:
            unsched_buckets["未排期"].append(r)

    # ---------------------------------------------------------------------------
    # Build workbook
    # ---------------------------------------------------------------------------
    wb = Workbook()
    ws = wb.active
    ws.title = "大计划"

    project_name = profile.get("projectName", "项目")
    range_label  = ""
    if mode == "range" and range_start:
        range_label = f"  {range_start}～{range_end}"
    ws.cell(1, 1).value = f"《{project_name}》大计划{range_label}"
    ws.cell(1, 1).font  = Font(bold=True, size=14)
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(all_cols))

    for ci, col in enumerate(all_cols, start=1):
        cell = ws.cell(2, ci)
        cell.value     = col["label"]
        cell.font      = HEADER_FONT
        cell.fill      = HEADER_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    cur = 3
    day_counter = 0

    for grp in selected_groups:
        scene_ids  = [sid for sid in grp.get("sceneIds", []) if sid in rows_by_id]
        if not scene_ids:
            continue
        day_counter += 1
        scene_rows = [rows_by_id[sid] for sid in scene_ids]
        n          = len(scene_rows)
        p          = page_from_int(_page_sum(scene_rows))
        date_label = grp.get("date") or "(草稿)"
        note       = grp.get("note") or ""
        tag_obj    = tags_by_id.get(grp.get("tagId")) if grp.get("tagId") else None
        tag_label  = f"[{tag_obj['name']}]" if tag_obj and tag_obj.get("name") else ""
        tag_color  = tag_obj.get("color") if tag_obj else None

        head = f"{date_label}    第{day_counter}天"
        if tag_label:
            head += f"    {tag_label}"
        banner_text = f"{head}    {n}场    {p}页"
        if note:
            banner_text += f"   备注:{note}"

        b_fill, b_font = _tag_banner_styles(tag_color)
        row_fill = _tag_row_fill(tag_color)
        ws.cell(cur, 1).value     = banner_text
        ws.cell(cur, 1).font      = b_font
        ws.cell(cur, 1).fill      = b_fill
        ws.cell(cur, 1).border    = BANNER_BORDER
        ws.cell(cur, 1).alignment = Alignment(horizontal="left", vertical="center", indent=1)
        ws.row_dimensions[cur].height = 22
        ws.merge_cells(start_row=cur, start_column=1, end_row=cur, end_column=len(all_cols))
        cur += 1

        for r in scene_rows:
            _write_data_row(ws, cur, r, cols_for_view, grp.get("date"), scene_state, row_fill)
            cur += 1

    # Unscheduled sub-sections
    for label in ("重拍", "补拍", "甩戏", "未排期", "删场"):
        cur = _write_unsched_section(
            ws, cur, label, unsched_buckets[label],
            cols_for_view, all_cols, scene_state,
        )

    _set_column_widths(ws, all_cols)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_path)
    return out_path
