"""Shared utilities for the film production workspace."""
from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path
from typing import Any


def load_json(path: Path) -> Any:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write_json(path: Path, data: Any) -> None:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(
        json.dumps(data, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def normalize_value(value: Any) -> Any:
    """Normalize an Excel cell value for JSON storage."""
    if value is None:
        return ""
    if isinstance(value, str):
        return value.strip()
    return value


def page_to_int(value: Any) -> int:
    """Convert a page number (e.g. 0.3) to integer hundredths (30).

    Storing pages as integer hundredths avoids floating-point drift when
    summing 800+ rows of 0.1 / 0.2 / 0.3 values.
    """
    if value is None or value == "":
        return 0
    try:
        return int(round(float(value) * 100))
    except (TypeError, ValueError):
        return 0


def page_from_int(hundredths: int) -> float:
    """Convert integer hundredths back to a float (display value)."""
    return round(hundredths / 100, 2)


# ---------------------------------------------------------------------------
# Scene / label formatting — single source of truth used by all export scripts
# and run_viewer.py
# ---------------------------------------------------------------------------

def scene_label(row: dict) -> str:
    """Render '集-场' label for a scene row, e.g. '1-3' or just '5'."""
    f = (row or {}).get("fields") or {}
    ji = f.get("ji")
    chang = f.get("chang", "")
    if ji not in (None, "", 0):
        return f"{ji}-{chang}"
    return str(chang) if chang not in (None, "") else ""


def chinese_ordinal(n: int) -> str:
    """1→一, 2→二, … 10→十, 11+→str(n)."""
    if 1 <= n <= 10:
        return "一二三四五六七八九十"[n - 1]
    return str(n)


def weekday_cn(iso: str) -> str:
    """Return Chinese weekday string for a YYYY-MM-DD date, e.g. '周三'."""
    if not iso:
        return ""
    try:
        d = datetime.strptime(iso, "%Y-%m-%d")
        return ["周一", "周二", "周三", "周四", "周五", "周六", "周日"][d.weekday()]
    except Exception:
        return ""


def iso_weekday(iso_date: str) -> int:
    """Return ISO weekday (Mon=1..Sun=7) for a YYYY-MM-DD string."""
    from datetime import date as _date
    y, m, d = iso_date.split("-")
    return _date(int(y), int(m), int(d)).isoweekday()


# ---------------------------------------------------------------------------
# Text normalisation helpers used by search / Excel import
# ---------------------------------------------------------------------------

def normalize_search_text(text: str) -> str:
    return " ".join(str(text or "").split()).strip()


def normalize_header_text(text: str) -> str:
    return re.sub(r"\s+", "", str(text or "")).strip()


def excel_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return normalize_search_text(value)


def split_search_query(text: str) -> str:
    raw = normalize_search_text(text)
    if not raw:
        return ""
    return re.split(r"[、，,；;]", raw, maxsplit=1)[0].strip()
