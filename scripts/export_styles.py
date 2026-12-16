"""Shared openpyxl style constants and helpers for all export scripts."""
from __future__ import annotations

from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.styles import Color

# ---------------------------------------------------------------------------
# Scene status — fill colors (aRGB, openpyxl 8-char with alpha prefix)
# ---------------------------------------------------------------------------
STATUS_SUFFIX = {"补拍": "(补)", "重拍": "(重)", "增拍": "(加)", "删场": "(删)"}

STATUS_FILL_MAP = {
    "已拍": "FFD1FAE5",   # light green
    "增拍": "FFECFEFF",   # cyan
    "补拍": "FFFEF3C7",   # amber
    "重拍": "FFF3E8FF",   # purple
    "删场": "FFFEE2E2",   # red
    "未拍": None,
}

STATUS_FILL = {
    "未拍":   None,
    "已拍":   "FFD1FAE5",
    "待补拍": "FFFEF3C7",
}

# ---------------------------------------------------------------------------
# Role availability status — mirrors app.jsx RS_* constants
# ---------------------------------------------------------------------------
RS_IN = "in"
RS_APPROVED = "leave_approved"
RS_PENDING = "leave_pending"
RS_OUT = "out"

RS_SYMBOL = {RS_IN: "✓", RS_APPROVED: "●", RS_PENDING: "○", RS_OUT: "✗"}

RS_FILL = {
    RS_IN:       "FFD1FAE5",  # green
    RS_APPROVED: "FFDBEAFE",  # purple
    RS_PENDING:  "FFFEF3C7",  # amber
    RS_OUT:      "FFFEE2E2",  # red
}

RS_FONT_COLOR = {
    RS_IN:       "FF166534",
    RS_APPROVED: "FF6B21A8",
    RS_PENDING:  "FF92400E",
    RS_OUT:      "FFB91C1C",
}

# ---------------------------------------------------------------------------
# Common alignment
# ---------------------------------------------------------------------------
DATA_ALIGN = Alignment(horizontal="left", vertical="center")
CENTER_ALIGN = Alignment(horizontal="center", vertical="center")

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def hex_to_argb(hex_str: str) -> str | None:
    """Convert '#RRGGBB' (or '#RGB') to openpyxl's 8-char 'AARRGGBB'."""
    if not hex_str or not isinstance(hex_str, str):
        return None
    s = hex_str.strip().lstrip("#")
    if len(s) == 3:
        s = "".join(ch * 2 for ch in s)
    if len(s) != 6:
        return None
    try:
        int(s, 16)
    except ValueError:
        return None
    return ("FF" + s).upper()


def apply_cell_style(cell, style: dict | None) -> None:
    """Apply {bg, fg} style dict to an openpyxl cell (no-op if style empty)."""
    if not style or not isinstance(style, dict):
        return
    bg = hex_to_argb(style.get("bg"))
    fg = hex_to_argb(style.get("fg"))
    if bg:
        cell.fill = PatternFill(start_color=bg, end_color=bg, fill_type="solid")
    if fg:
        cur = cell.font
        cell.font = Font(
            name=cur.name, size=cur.size, bold=cur.bold,
            italic=cur.italic, strike=cur.strike, color=fg,
        )


_RED_FONT_CACHE: dict = {}

def red_font(base_font) -> Font:
    """Return a copy of base_font with red color, cached by font identity."""
    key = id(base_font)
    if key not in _RED_FONT_CACHE:
        kw = {
            "name": base_font.name, "size": base_font.size,
            "bold": base_font.bold, "italic": base_font.italic,
            "underline": base_font.underline, "strike": base_font.strike,
            "color": Color(rgb="FFFF0000"),
        }
        _RED_FONT_CACHE[key] = Font(**{k: v for k, v in kw.items() if v is not None})
    return _RED_FONT_CACHE[key]
