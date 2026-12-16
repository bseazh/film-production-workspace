"""Import the source xlsx into master.json + schedule.json + profile.json.

Generic, label-driven import:
- Core columns are matched by header label (with aliases), not by Excel letter.
- Any column sitting BETWEEN 场次梗概 and 特约 (or after 场次梗概 if no 特约
  is present) is treated as a role column — its label IS the character name.
- dataStartRow is auto-detected: row 3 is treated as a project-summary banner
  only when col-A is a long string AND col-B is empty.
- Role single-character abbreviations are learned from existing data.

A copy of the source xlsx is written to workspace/template.xlsx and used
as the style template for exports. The original xlsx is never modified.
"""
from __future__ import annotations

import argparse
import re
import shutil
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

from workspace_common import normalize_value, page_to_int, write_json


# ---------------------------------------------------------------------------
# Core column dictionary — each entry maps a stable id to a list of
# acceptable header labels (first match wins). Order in this list also
# determines the column order in the output profile.
# ---------------------------------------------------------------------------

CORE_COLUMNS: list[dict] = [
    # meta — 集/场 are single-char; exact-only to avoid false matches
    {"id": "ji",            "labels": ["集"],                              "type": "string", "group": "meta"},
    {"id": "chang",         "labels": ["场"],                              "type": "string", "group": "meta"},
    # scene
    {"id": "scene",         "labels": ["场景", "主场景"],                   "keywords": ["场景"],              "type": "string", "group": "scene"},
    {"id": "subscene",      "labels": ["次场景", "子场景"],                 "keywords": ["次场景", "子场景"],   "type": "string", "group": "scene"},
    {"id": "location",      "labels": ["实景地", "实拍地"],                 "keywords": ["实景", "拍摄地", "取景地", "外景地"], "type": "string", "group": "scene"},
    {"id": "tod",           "labels": ["光景"],                            "keywords": ["光景", "日夜", "昼夜", "时间段"],    "type": "string", "group": "scene"},
    {"id": "io",            "labels": ["内/外", "内外"],                    "keywords": ["内外", "内/外", "室内外"],           "type": "string", "group": "scene"},
    # page
    {"id": "pages",         "labels": ["页数"],                            "keywords": ["页数", "剧本页"],     "type": "page",   "group": "page"},
    # summary — boundary marker for role band
    {"id": "summary",       "labels": ["场次梗概", "梗概"],                 "keywords": ["梗概", "内容简介", "剧情"],          "type": "string", "group": "summary"},
    # cast
    {"id": "extra_cast",    "labels": ["特约"],                            "keywords": ["特约"],               "type": "string", "group": "extras"},
    {"id": "background",    "labels": ["群演"],                            "keywords": ["群演", "群众"],        "type": "string", "group": "extras"},
    # notes
    {"id": "costume_notes", "labels": ["服装提示", "服装"],                 "keywords": ["服装"],               "type": "string", "group": "extras"},
    {"id": "makeup_notes",  "labels": ["化妆提示", "化妆"],                 "keywords": ["化妆"],               "type": "string", "group": "extras"},
    {"id": "props_notes",   "labels": ["道具提示", "服化道提示", "服化道"], "keywords": ["道具", "服化道"],      "type": "string", "group": "extras"},
    {"id": "set_notes",     "labels": ["置景提示", "置景"],                 "keywords": ["置景"],               "type": "string", "group": "extras"},
    {"id": "special_dept",  "labels": ["特拍提示", "特殊部门"],             "keywords": ["特拍", "特殊部门"],    "type": "string", "group": "extras"},
    {"id": "action_dept",   "labels": ["动作组"],                          "keywords": ["动作组"],              "type": "string", "group": "extras"},
    {"id": "stunt_dept",    "labels": ["车技组"],                          "keywords": ["车技"],               "type": "string", "group": "extras"},
    {"id": "vfx_notes",     "labels": ["视效", "视觉特效"],                 "keywords": ["视效", "视觉特效"],    "type": "string", "group": "extras"},
    {"id": "sfx_notes",     "labels": ["物理特效"],                        "keywords": ["物理特效"],            "type": "string", "group": "extras"},
    {"id": "os_notes",      "labels": ["OS/VO", "OS", "VO"],              "keywords": ["os", "vo"],           "type": "string", "group": "extras"},
    {"id": "pickup_notes",  "labels": ["接戏"],                            "keywords": ["接戏"],               "type": "string", "group": "extras"},
    {"id": "shoot_notes",   "labels": ["拍摄备注", "备注"],                 "keywords": ["备注", "拍摄备注"],    "type": "string", "group": "extras"},
    {"id": "script_error",  "labels": ["剧本有误"],                        "keywords": ["剧本有误"],            "type": "string", "group": "extras"},
    {"id": "spare1",        "labels": ["备用1", "备用 1"],                  "type": "string", "group": "extras"},
    {"id": "spare2",        "labels": ["备用2", "备用 2"],                  "type": "string", "group": "extras"},
    {"id": "spare3",        "labels": ["备用3", "备用 3"],                  "type": "string", "group": "extras"},
]

ROLE_BAND_START_ID = "summary"     # role columns start AFTER this column
ROLE_BAND_END_ID   = "extra_cast"  # role columns end BEFORE this column

# All recognized core labels (any header matching one of these is NOT a role).
RESERVED_LABELS: set[str] = set()
for c in CORE_COLUMNS:
    for lbl in c["labels"]:
        RESERVED_LABELS.add(lbl)
    for kw in c.get("keywords", []):
        RESERVED_LABELS.add(kw)

# Header suffixes / keywords that indicate a functional column, not a role.
_NON_ROLE_KEYWORDS = (
    "提示", "备注", "笔记", "梗概", "说明", "内容",
    "特殊", "特拍", "特效", "视效", "物理",
    "道具", "置景", "服装", "化妆", "服化",
    "动作", "车技", "组", "部门",
    "OS", "VO", "接戏", "剧本", "备用",
)


def _is_likely_role_column(label: str, ws, col_idx: int, data_start: int) -> bool:
    """Return True if this column looks like a character (role) column.

    Heuristics (all must pass):
    1. Label doesn't contain any functional keyword.
    2. Label is not purely numeric/symbolic.
    3. At least one data cell exists, AND the majority of non-empty cells
       are short (≤ 4 chars) — role abbreviations are always brief.
    """
    lbl = label.strip()
    if not lbl:
        return False
    # Rule 1: no functional keyword in the label
    for kw in _NON_ROLE_KEYWORDS:
        if kw in lbl:
            return False
    # Rule 2: label must contain at least one CJK character or letter
    if not re.search(r"[一-鿿㐀-䶿\w]", lbl):
        return False
    # Rule 3: scan data cells — most non-empty values must be short
    short, total = 0, 0
    for r in range(data_start, min(data_start + 60, ws.max_row + 1)):
        v = ws.cell(r, col_idx).value
        if v is None:
            continue
        s = str(v).strip()
        if not s:
            continue
        total += 1
        if len(s) <= 4:
            short += 1
    if total == 0:
        # Empty column — still accept if label looks like a name (≤4 chars, CJK)
        return bool(re.search(r"[一-鿿]", lbl)) and len(lbl) <= 6
    return (short / total) >= 0.7


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Import source xlsx into the workspace")
    parser.add_argument("--workbook", required=True, help="Path to source xlsx")
    parser.add_argument("--out-dir", required=True, help="workspace/ directory")
    parser.add_argument("--sheet-name", default=None, help="Sheet to read (default: first matching '顺场')")
    parser.add_argument("--header-row", type=int, default=2)
    parser.add_argument("--data-start-row", type=int, default=0,
                        help="0 = auto-detect (3 if no project-summary row, else 4)")
    parser.add_argument("--dry-run", action="store_true",
                        help="Analyze only and emit a diagnostic JSON to stdout — don't write workspace files")
    return parser.parse_args()


def analyze_workbook(workbook_path: Path, sheet_name: str | None = None,
                     header_row: int = 2, data_start_row: int = 0) -> dict:
    """Inspect a source xlsx and return a structured diagnostic.

    Used by:
      - the CLI `--dry-run` mode (prints to stdout)
      - the Flask /api/import/preview endpoint (returns to the client)

    The shape:
        {
          "ok": True,
          "workbook": "<filename>",
          "sheetName": "...",
          "sheetCandidates": ["顺场表", "分场表", ...],
          "headerRow": 2,
          "dataStartRow": 4,
          "hasProjectSummaryRow": true,
          "rowCount": 800,
          "discardedCount": 12,
          "core": {
            "matched":   [{"id":"chang", "label":"场", "matchedHeader":"场",
                           "excelColumn": 1, "excelColumnLetter":"A"}],
            "missing":   [{"id":"ji",   "labels":["集"]}],
          },
          "roles":      [{"label":"唐勇", "abbrev":"勇",
                          "excelColumn": 11, "excelColumnLetter":"K"}],
          "skipped":    [{"label":"...", "excelColumn":..., "reason":"..."}],
          "warnings":   ["..."],
        }
    On error returns {"ok": False, "reason": "..."}.
    """
    if not workbook_path.exists():
        return {"ok": False, "reason": f"找不到文件: {workbook_path}"}
    try:
        wb = load_workbook(workbook_path, data_only=True)
    except Exception as exc:
        return {"ok": False, "reason": f"无法打开 xlsx: {exc}"}

    sheet_candidates = list(wb.sheetnames)
    chosen_sheet = find_master_sheet(wb, sheet_name)
    ws = wb[chosen_sheet]

    # Auto-detect header row: scan rows 1~5, pick the one that matches the
    # most core columns. This handles files where headers may be in any of
    # the first few rows (title rows, merged banners, etc. above the header).
    def _try_parse(hr: int, dsr: int) -> tuple:
        ds = dsr or detect_data_start_row(ws, hr)
        cols = build_columns(ws, hr, ds)
        return hr, ds, cols

    def _core_score(cols: list) -> int:
        by_id = {c["id"]: c for c in cols}
        return sum(1 for entry in CORE_COLUMNS if entry["id"] in by_id)

    try:
        if data_start_row == 0:
            best_hr, best_ds, best_cols, best_score = header_row, 0, [], -1
            for candidate_row in range(1, min(6, ws.max_row + 1)):
                try:
                    hr_c, ds_c, cols_c = _try_parse(candidate_row, 0)
                    score = _core_score(cols_c)
                    if score > best_score:
                        best_hr, best_ds, best_cols, best_score = hr_c, ds_c, cols_c, score
                except Exception:
                    continue
            h_row, data_start, columns = best_hr, best_ds, best_cols
            header_row = best_hr
        else:
            h_row, data_start, columns = _try_parse(header_row, data_start_row)
        has_summary_banner = data_start == header_row + 2
    except Exception as exc:
        return {"ok": False, "reason": f"解析表头失败: {exc}"}

    # Build "matched / missing / roles" categorization
    matched: list[dict] = []
    role_descs: list[dict] = []
    by_id = {c["id"]: c for c in columns}
    for entry in CORE_COLUMNS:
        if entry["id"] in by_id:
            c = by_id[entry["id"]]
            matched.append({
                "id": c["id"],
                "label": entry["labels"][0],
                "matchedHeader": c["label"],
                "excelColumn": c["excelColumn"],
                "excelColumnLetter": c["excelColumnLetter"],
            })

    missing = [
        {"id": entry["id"], "labels": entry["labels"]}
        for entry in CORE_COLUMNS
        if entry["id"] not in by_id
    ]

    for c in columns:
        if c["type"] == "role":
            role_descs.append({
                "label": c["label"],
                "abbrev": c.get("abbrev", ""),
                "excelColumn": c["excelColumn"],
                "excelColumnLetter": c["excelColumnLetter"],
            })

    # Extra columns — preserved as generic string columns (group="extras").
    # skipped is now always empty since build_columns captures everything,
    # but we keep the field for backward compatibility.
    extras: list[dict] = [
        {"label": c["label"], "id": c["id"],
         "excelColumn": c["excelColumn"], "excelColumnLetter": c["excelColumnLetter"]}
        for c in columns if c.get("group") == "extras"
    ]
    skipped: list[dict] = []

    # Quick row scan for diagnostics (rowCount + discarded count)
    rows = extract_rows(ws, columns, data_start, chosen_sheet)
    discarded = sum(1 for r in rows if r.get("discarded"))

    warnings: list[str] = []
    # If 集 is missing but 场 is present, that's normal for single-season
    # films — quiet warning.
    if "ji" in {m["id"] for m in missing} and "chang" in by_id:
        warnings.append("未识别『集』列 — 单部电影项目通常不需要，将自动隐藏。")
    if "scene" not in by_id:
        warnings.append("未识别『场景』列 — 分场表/角色戏份按"
                          "(未填写场景)归类。")
    if "chang" not in by_id:
        warnings.append("未识别『场』列 — 派生视图与 sticky 列将受影响。")

    return {
        "ok": True,
        "workbook": workbook_path.name,
        "sheetName": chosen_sheet,
        "sheetCandidates": sheet_candidates,
        "headerRow": header_row,
        "dataStartRow": data_start,
        "hasProjectSummaryRow": has_summary_banner,
        "rowCount": len(rows),
        "discardedCount": discarded,
        "projectName": workbook_path.stem,
        "core": {"matched": matched, "missing": missing},
        "roles": role_descs,
        "extras": extras,
        "skipped": skipped,
        "warnings": warnings,
    }


def write_workspace(workbook_path: Path, out_dir: Path,
                     sheet_name: str | None = None,
                     header_row: int = 2,
                     data_start_row: int = 0,
                     hidden_column_ids: list | None = None) -> dict:
    """Actually write the workspace from a source xlsx. Returns a small
    summary including row counts and column counts."""
    out_dir.mkdir(parents=True, exist_ok=True)
    wb = load_workbook(workbook_path, data_only=True)
    chosen_sheet = find_master_sheet(wb, sheet_name)
    ws = wb[chosen_sheet]

    # Auto-detect header row: scan rows 1~5, pick the best match
    if data_start_row == 0:
        best_hr, best_score = header_row, -1
        for candidate_row in range(1, min(6, ws.max_row + 1)):
            try:
                ds = detect_data_start_row(ws, candidate_row)
                cols = build_columns(ws, candidate_row, ds)
                score = sum(1 for entry in CORE_COLUMNS
                            if entry["id"] in {c["id"]: c for c in cols})
                if score > best_score:
                    best_hr, best_score = candidate_row, score
            except Exception:
                continue
        header_row = best_hr

    data_start = data_start_row or detect_data_start_row(ws, header_row)
    columns = build_columns(ws, header_row, data_start)
    has_summary_banner = data_start == header_row + 2
    rows = extract_rows(ws, columns, data_start, chosen_sheet)

    hidden = set(hidden_column_ids or [])
    for col in columns:
        if col["id"] in hidden:
            col["hidden"] = True

    template_path = out_dir / "template.xlsx"
    if workbook_path.resolve() != template_path.resolve():
        shutil.copy2(workbook_path, template_path)

    profile = {
        "projectName": workbook_path.stem,
        "sourceWorkbook": workbook_path.name,
        "sheetName": chosen_sheet,
        "headerRow": header_row,
        "dataStartRow": data_start,
        "hasProjectSummaryRow": has_summary_banner,
        "columns": columns,
        "roleAbbreviations": {
            c["label"]: c.get("abbrev", "")
            for c in columns if c["type"] == "role"
        },
        # ----- Call-sheet (拍摄通告) project-level data ----------------
        # crew is rendered into the call-sheet header row.
        "crew": {
            "director":          "",
            "dop":               "",
            "artDirector":       "",
            "executiveDirector": "",
            "fieldAssistant":    "",
            "production":        "",
            "extras":            "",  # 特约及群演 / 服化时间
            "props":             "",  # 道具车时间 / 提示
            "departure":         "",  # 出发时间 (项目默认; 每天可覆盖)
            "scheduleNote":      "",  # 13:00 准时开拍第一镜 / 角色排序…
            "otherHints":        "",  # 其他提示
            "specialHints":      "",  # 特殊提示
        },
        # Lodgings the call-sheet computes driving distances from.
        # Each lodging may have either pre-filled lon,lat OR an address that
        # gets resolved via Amap on demand.
        "lodgings": [],   # [{name, address, location?: "lon,lat"}]
        # Driving-time multiplier — Amap returns optimistic ETAs; producers
        # tend to pad them. Final minutes = round(amap_minutes * carRatio).
        "carRatio": 1.4,
    }
    write_json(out_dir / "profile.json", profile)
    write_json(out_dir / "master.json", {"rows": rows})
    # Reset the user-state files so we never inherit stale references
    write_json(out_dir / "schedule.json", {"groups": [], "sceneState": {}})
    write_json(out_dir / "role_schedule.json", {"roles": []})
    write_json(out_dir / "view_styles.json",
                {"byScene": {}, "byRole": {}, "bigPlan": {}})
    write_json(out_dir / "production_reports.json", {})

    role_cols = [c for c in columns if c["type"] == "role"]
    return {
        "ok": True,
        "projectName": profile["projectName"],
        "sheetName": chosen_sheet,
        "rowCount": len(rows),
        "coreColumnCount": len(columns) - len(role_cols),
        "roleColumnCount": len(role_cols),
    }



def find_master_sheet(wb, requested: str | None) -> str:
    if requested and requested in wb.sheetnames:
        return requested
    # Prefer sheets whose name contains 顺场 (excluding action variants).
    for name in wb.sheetnames:
        if "顺场" in name and "动作" not in name:
            return name
    # No obvious name match — score each sheet by how many core column headers
    # it contains in rows 1~5. Pick the sheet with the highest score.
    best_name, best_score = wb.sheetnames[0], 0
    for name in wb.sheetnames:
        ws = wb[name]
        if ws.max_row < 2 or ws.max_column < 3:
            continue
        score = _score_sheet_headers(ws)
        if score > best_score:
            best_name, best_score = name, score
    return best_name


def _score_sheet_headers(ws) -> int:
    """Score a sheet by how many core column labels match in rows 1~5."""
    best = 0
    for row in range(1, min(6, ws.max_row + 1)):
        labels = []
        for col in range(1, min(ws.max_column + 1, 60)):
            v = ws.cell(row, col).value
            if v is not None:
                labels.append(str(v).replace("\n", "").replace(" ", "").strip())
        score = 0
        for entry in CORE_COLUMNS:
            for lbl in entry["labels"]:
                if lbl in labels:
                    score += 1
                    break
            else:
                for kw in entry.get("keywords", []):
                    if any(kw.lower() in l.lower() for l in labels):
                        score += 1
                        break
        if score > best:
            best = score
    return best


def header_label_at(ws, header_row: int, col_idx: int) -> str:
    v = ws.cell(header_row, col_idx).value
    if v is None:
        return ""
    return str(v).replace("\n", "").replace(" ", "").strip()


def detect_data_start_row(ws, header_row: int) -> int:
    """Row right after the header is data unless it's a project-summary banner.

    Heuristic: if (header_row+1)'s col-A is a string of length > 6 AND
    col-B is empty, treat (header_row+1) as a banner and start at +2.
    """
    candidate = header_row + 1
    a = ws.cell(candidate, 1).value
    b = ws.cell(candidate, 2).value
    if isinstance(a, str) and len(a.strip()) > 6 and (b is None or str(b).strip() == ""):
        return candidate + 1
    return candidate


def detect_role_abbreviation(ws, col_idx: int, data_start: int, label: str = "") -> str:
    """Detect the single-char abbreviation the user chose for this role column.

    Priority:
    1. The column header itself is a single character → use it directly.
    2. Scan data cells in row order and use the first alias the user wrote.
       A plain one-character cell is already the alias; values like "佑5"
       are split to their leading non-number part ("佑").
    3. Nothing found → return "".
    """
    # Rule 1: header is already a single char
    if label and len(label.strip()) == 1:
        return label.strip()

    for r in range(data_start, ws.max_row + 1):
        v = ws.cell(r, col_idx).value
        if v is None:
            continue
        s = str(v).strip()
        if not s:
            continue
        m = re.match(r"^[^\d\s,，、;；/／\\|()（）\[\]【】\-—→]+", s)
        alias = (m.group(0) if m else s[0]).strip()
        if not alias:
            continue
        return alias
    return ""


def role_abbreviation_candidates(ws, col_idx: int, data_start: int) -> list[str]:
    candidates: list[str] = []
    for r in range(data_start, ws.max_row + 1):
        v = ws.cell(r, col_idx).value
        if v is None:
            continue
        s = str(v).strip()
        if not s:
            continue
        m = re.match(r"^[^\d\s,，、;；/／\\|()（）\[\]【】\-—→]+", s)
        alias = (m.group(0) if m else s[0]).strip()
        if alias and alias not in candidates:
            candidates.append(alias)
    return candidates


def pick_role_abbreviation(label: str, candidates: list[str], fallback: str = "") -> str:
    label_text = str(label or "")
    ordered: list[str] = [a for a in (candidates or []) if a]
    generic_tail = label_text[-1:] if re.search(r"(老师|律师|哥)$", label_text) else ""
    from_name = [
        a for a in ordered
        if a and a in label_text and a != generic_tail
    ]
    if from_name:
        from_name.sort(key=lambda a: (label_text.index(a), len(a)))
        return from_name[0]
    if fallback and fallback not in ordered:
        ordered.append(fallback)
    for a in ordered:
        if re.search(r"[\u4e00-\u9fff]", a) and a != generic_tail:
            return a
    return ordered[0] if ordered else label_text.strip()[:1]


def resolve_role_abbreviations(ws, role_col_indices: list[int], header: dict[int, str], data_start: int) -> dict[int, str]:
    candidates_by_col = {
        col_idx: role_abbreviation_candidates(ws, col_idx, data_start)
        for col_idx in role_col_indices
    }
    resolved: dict[int, str] = {}
    counts: Counter = Counter()
    for col_idx in role_col_indices:
        label = header.get(col_idx, "")
        first = pick_role_abbreviation(label, candidates_by_col.get(col_idx, []))
        resolved[col_idx] = first
        if first:
            counts[first] += 1

    used: set[str] = set()
    for col_idx in role_col_indices:
        current = resolved.get(col_idx, "")
        if current and counts[current] <= 1 and current not in used:
            used.add(current)
    for col_idx in role_col_indices:
        current = resolved.get(col_idx, "")
        if not current or counts[current] <= 1:
            continue
        replacement = next((a for a in candidates_by_col.get(col_idx, []) if a and counts[a] <= 1 and a not in used), "")
        if replacement:
            resolved[col_idx] = replacement
            used.add(replacement)
    return resolved


def build_columns(ws, header_row: int, data_start: int) -> list[dict]:
    """Map header labels to column descriptors.

    1. Scan header_row to build {col_idx: label}.
    2. For each CORE_COLUMNS entry, find the first label match → assign id.
    3. Remaining columns between summary and extra_cast → role columns.
    """
    # Read header labels in column order
    header: dict[int, str] = {}
    for col_idx in range(1, ws.max_column + 1):
        lbl = header_label_at(ws, header_row, col_idx)
        if lbl:
            header[col_idx] = lbl

    # Resolve each core column id to an Excel column index
    core_idx: dict[str, int] = {}
    used_cols: set[int] = set()

    # Pass 1: exact label match
    for entry in CORE_COLUMNS:
        for lbl in entry["labels"]:
            for col_idx, real_lbl in header.items():
                if col_idx in used_cols:
                    continue
                if real_lbl == lbl:
                    core_idx[entry["id"]] = col_idx
                    used_cols.add(col_idx)
                    break
            if entry["id"] in core_idx:
                break

    # Pass 2: keyword substring fallback for unmatched entries
    for entry in CORE_COLUMNS:
        if entry["id"] in core_idx:
            continue
        keywords = entry.get("keywords", [])
        if not keywords:
            continue
        for col_idx, real_lbl in header.items():
            if col_idx in used_cols:
                continue
            lbl_lower = real_lbl.lower()
            if any(kw.lower() in lbl_lower for kw in keywords):
                core_idx[entry["id"]] = col_idx
                used_cols.add(col_idx)
                break

    # Identify the role band:
    #   start = column AFTER summary (or after the last recognized core column
    #           that sits BEFORE extra_cast — role columns are character names)
    #   end   = column BEFORE extra_cast (or last header col if extra_cast missing)
    summary_col = core_idx.get(ROLE_BAND_START_ID)
    extras_col  = core_idx.get(ROLE_BAND_END_ID)
    role_hi = (extras_col - 1) if extras_col else max(header.keys(), default=0)
    if summary_col:
        role_lo = summary_col + 1
    elif core_idx:
        # No summary column — use the last recognized core column that sits
        # strictly before the role band end as the left boundary.
        pre_role_cols = [v for v in core_idx.values() if v <= role_hi]
        role_lo = (max(pre_role_cols) + 1) if pre_role_cols else 1
    else:
        role_lo = None

    role_col_indices: list[int] = []
    if role_lo is not None and role_lo <= role_hi:
        for col_idx in range(role_lo, role_hi + 1):
            if col_idx in used_cols:
                continue
            lbl = header.get(col_idx, "")
            if not lbl:
                continue
            if lbl in RESERVED_LABELS:
                continue
            if not _is_likely_role_column(lbl, ws, col_idx, data_start):
                continue
            role_col_indices.append(col_idx)
    role_abbrevs = resolve_role_abbreviations(ws, role_col_indices, header, data_start) if role_col_indices else {}

    # Build the columns list — order: core columns in CORE_COLUMNS order,
    # with role columns inserted right before extra_cast (or after summary).
    columns: list[dict] = []
    insert_role_after_id = ROLE_BAND_START_ID
    role_inserted = False

    for entry in CORE_COLUMNS:
        if entry["id"] in core_idx:
            idx = core_idx[entry["id"]]
            columns.append({
                "id": entry["id"],
                "label": header.get(idx, entry["labels"][0]),
                "excelColumn": idx,
                "excelColumnLetter": get_column_letter(idx),
                "type": entry["type"],
                "group": entry["group"],
            })
            if entry["id"] == insert_role_after_id and role_col_indices and not role_inserted:
                for r_idx in role_col_indices:
                    label = header[r_idx]
                    abbrev = role_abbrevs.get(r_idx, "")
                    columns.append({
                        "id": f"role_{label}",
                        "label": label,
                        "excelColumn": r_idx,
                        "excelColumnLetter": get_column_letter(r_idx),
                        "type": "role",
                        "group": "role",
                        "abbrev": abbrev,
                    })
                role_inserted = True

    # If summary was missing but we still have role columns, append them at the end
    if role_col_indices and not role_inserted:
        for r_idx in role_col_indices:
            label = header[r_idx]
            abbrev = role_abbrevs.get(r_idx, "")
            columns.append({
                "id": f"role_{label}",
                "label": label,
                "excelColumn": r_idx,
                "excelColumnLetter": get_column_letter(r_idx),
                "type": "role",
                "group": "role",
                "abbrev": abbrev,
            })

    # Append any remaining columns that were not matched as core or role.
    # These are preserved as generic string columns so no user data is lost.
    used_cols.update(c["excelColumn"] for c in columns)
    for col_idx in sorted(header.keys()):
        if col_idx in used_cols:
            continue
        lbl = header[col_idx]
        safe_id = f"extra_{lbl}"
        columns.append({
            "id": safe_id,
            "label": lbl,
            "excelColumn": col_idx,
            "excelColumnLetter": get_column_letter(col_idx),
            "type": "string",
            "group": "extras",
        })

    return columns


def is_blank_row(ws, row_idx: int, columns: list[dict]) -> bool:
    for col in columns:
        v = ws.cell(row_idx, col["excelColumn"]).value
        if v not in (None, ""):
            return False
    return True


def extract_rows(ws, columns: list[dict], data_start: int, sheet_name: str) -> list[dict]:
    rows = []
    page_col_id = "pages"
    role_ids = {c["id"] for c in columns if c["type"] == "role"}

    # 删场识别用的字段(关键字命中):
    #   - 拍摄备注 / 备注列 (shoot_notes)
    #   - 场次梗概 (summary)
    #   - 场号 / 场景列 (chang / scene) — 有些剧组直接在场号上写"删"
    discard_check_ids = {"shoot_notes", "summary", "scene", "subscene", "chang"}
    DISCARD_KEYWORDS = ("删戏", "删场", "废场", "删除", "❌", "✗", "已删", "[删]", "(删)", "<删>")
    # 场景 / 次场景字段的值整个就是"删"/"删场"等 → 视为删场
    DISCARD_EXACT_IN_SCENE = {"删", "删场", "删戏", "废场", "废", "已删", "❌", "✗"}

    order = 0
    for r in range(data_start, ws.max_row + 1):
        if is_blank_row(ws, r, columns):
            continue

        fields: dict[str, Any] = {}
        # A. 样式识别:统计有内容单元格中有 strike-through 字体的占比
        styled_cells = 0
        struck_cells = 0
        # B. 关键字识别:扫指定字段
        keyword_hit = False

        for col in columns:
            cell = ws.cell(r, col["excelColumn"])
            v = cell.value
            v = normalize_value(v)
            if col["id"] == page_col_id:
                fields[col["id"]] = page_to_int(v)
            elif col["id"] in role_ids:
                fields[col["id"]] = "" if v in (None, "") else str(v)
            else:
                if v is None:
                    fields[col["id"]] = ""
                elif isinstance(v, (int, float)):
                    fields[col["id"]] = v
                else:
                    fields[col["id"]] = str(v)

            # ---- 删场探测 ----
            if v not in (None, ""):
                # A. 样式
                try:
                    if cell.font is not None and bool(cell.font.strike):
                        struck_cells += 1
                    styled_cells += 1
                except Exception:
                    pass
                # B. 关键字
                if col["id"] in discard_check_ids and isinstance(v, str):
                    sv = v.strip()
                    if any(kw in sv for kw in DISCARD_KEYWORDS):
                        keyword_hit = True
                # B.2 场景/次场景字段整个就是"删"等 → 强命中
                if col["id"] in {"scene", "subscene"} and isinstance(v, str):
                    if v.strip() in DISCARD_EXACT_IN_SCENE:
                        keyword_hit = True

        # 综合判定:样式命中(过半单元格被划掉) OR 关键字命中
        style_hit = styled_cells > 0 and (struck_cells / max(styled_cells, 1)) >= 0.5
        is_discarded = bool(style_hit or keyword_hit)

        rows.append({
            "id": f"{sheet_name}:{r}",
            "excelRow": r,
            "sourceOrder": order,
            "discarded": is_discarded,
            "fields": fields,
        })
        order += 1
    return rows


def main() -> None:
    args = parse_args()
    workbook_path = Path(args.workbook).resolve()
    out_dir = Path(args.out_dir).resolve()

    if not workbook_path.exists():
        print(f"[error] source xlsx not found: {workbook_path}", file=sys.stderr)
        sys.exit(2)

    if args.dry_run:
        diag = analyze_workbook(workbook_path,
                                 sheet_name=args.sheet_name,
                                 header_row=args.header_row,
                                 data_start_row=args.data_start_row)
        import json as _json
        print(_json.dumps(diag, ensure_ascii=False, indent=2))
        sys.exit(0 if diag.get("ok") else 1)

    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"[import] reading {workbook_path.name}")
    summary = write_workspace(workbook_path, out_dir,
                               sheet_name=args.sheet_name,
                               header_row=args.header_row,
                               data_start_row=args.data_start_row)
    print(f"[import] sheet: {summary['sheetName']}")
    print(f"[import] {summary['rowCount']} rows, "
          f"{summary['coreColumnCount']} core columns, "
          f"{summary['roleColumnCount']} role columns")
    print(f"\n[import] done. workspace at: {out_dir}")


if __name__ == "__main__":
    main()
