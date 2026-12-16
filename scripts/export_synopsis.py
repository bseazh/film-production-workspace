"""导出"剧本概述"为单独的 xlsx,含两个 sheet:
  1. 数据分析 — 剧本总数据 / (生产进度均量分析占位) / 主场景戏份分析 / 演员戏份分析
  2. 分场概述 — 每个主场景的简要统计行 (一行一场景)

输出永远另存为 workspace/exports/<项目名>_剧本概述_<时间戳>.xlsx
原文件不动。
"""
from __future__ import annotations

import argparse
from collections import defaultdict
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from workspace_common import load_json, page_from_int


# 区块色 — 与 PDF 模板一致的浅色头
COLOR_TITLE_BG = "FF000000"   # 项目大标题黑
COLOR_TITLE_FG = "FFFFFFFF"
COLOR_BLUE_BG  = "FFD9E2F3"
COLOR_ORANGE_BG = "FFFCE4D6"
COLOR_GREEN_BG = "FFE2EFDA"
COLOR_PINK_BG  = "FFFCE4EC"
COLOR_HEADER_FG = "FF1F1F1F"
COLOR_BORDER   = "FF7F7F7F"


def _is_action(row):
    v = row.get("fields", {}).get("special_dept", "")
    return isinstance(v, str) and "动作" in v


def _is_density(row):
    v = row.get("fields", {}).get("tod", "")
    return v in ("晨", "昏")


def _sum_pages(rows):
    return sum(int(r["fields"].get("pages", 0) or 0) for r in rows)


def _compute_version_stats(snapshot, master_rows):
    """按 tag 维度统计某版本的均量数据.返回 list[dict].
    snapshot: {groups, sceneState, tags}
    """
    groups = snapshot.get("groups") or []
    tags = snapshot.get("tags") or []
    tags_by_id = {t.get("id"): t for t in tags if t.get("id")}
    rows_by_id = {r["id"]: r for r in master_rows}

    buckets = {}
    order = []
    seen = set()
    for g in groups:
        k = g.get("tagId") or ""
        if k not in seen:
            seen.add(k)
            order.append(k)
        if k not in buckets:
            buckets[k] = {"days": 0, "scene_ids": set()}
        b = buckets[k]
        b["days"] += 1
        for sid in g.get("sceneIds") or []:
            b["scene_ids"].add(sid)

    sorted_keys = [k for k in order if k != ""] + ([""] if "" in order else [])

    out = []
    for k in sorted_keys:
        b = buckets[k]
        scene_rows = [rows_by_id[sid] for sid in b["scene_ids"] if sid in rows_by_id]
        count = len(scene_rows)
        pages_int = _sum_pages(scene_rows)
        days = b["days"]
        out.append({
            "tagKey": k,
            "groupLabel": tags_by_id.get(k, {}).get("name") if k else "未分组",
            "count": count,
            "pages": pages_int,
            "pagesDisplay": page_from_int(pages_int),
            "days": days,
            "avgScenes": (count / days) if days > 0 else 0,
            "avgPages": (page_from_int(pages_int) / days) if days > 0 else 0,
        })
    return out


def _scene_summary_line(scene_name, rows):
    """生成「磨山风景区  3场0页 (日3场0.3页 外3场0.3页)」这样的一行文本。"""
    n = len(rows)
    total_p = page_from_int(_sum_pages(rows))

    # 按 tod 分组
    by_tod = defaultdict(list)
    by_io = defaultdict(list)
    for r in rows:
        by_tod[r["fields"].get("tod") or "?"].append(int(r["fields"].get("pages", 0) or 0))
        io = r["fields"].get("io") or "?"
        by_io[io].append(int(r["fields"].get("pages", 0) or 0))

    def fmt(d):
        parts = []
        for k in sorted(d.keys()):
            ps = page_from_int(sum(d[k]))
            parts.append(f"{k}{len(d[k])}场{ps}页")
        return "/".join(parts)

    return f"{scene_name}\t{n}场{total_p}页\t({fmt(by_tod)}\t{fmt(by_io)})"


def _make_border():
    side = Side(style="thin", color=COLOR_BORDER)
    return Border(top=side, bottom=side, left=side, right=side)


def _set_widths(ws, widths):
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w


def _apply_section_header(cell, color):
    cell.fill = PatternFill(start_color=color, end_color=color, fill_type="solid")
    cell.font = Font(bold=True, size=12, color=COLOR_HEADER_FG)
    cell.alignment = Alignment(horizontal="center", vertical="center")
    cell.border = _make_border()


def _apply_data_cell(cell):
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    cell.border = _make_border()


# ---------------------------------------------------------------------------
# Sheet 1: 数据分析
# ---------------------------------------------------------------------------

def write_analysis_sheet(wb, profile, master, role_schedule):
    ws = wb.create_sheet("数据分析")
    project_name = profile.get("projectName", "项目")
    rows = [r for r in master["rows"] if not r.get("discarded")]

    border = _make_border()

    # --- 大标题 (跨 5 列) ---
    ws.cell(1, 1).value = f"《{project_name}》剧本数据分析(调整剧本至通用格式)"
    ws.cell(1, 1).fill = PatternFill(start_color=COLOR_TITLE_BG, end_color=COLOR_TITLE_BG, fill_type="solid")
    ws.cell(1, 1).font = Font(bold=True, size=14, color=COLOR_TITLE_FG)
    ws.cell(1, 1).alignment = Alignment(horizontal="center", vertical="center")
    ws.cell(1, 1).border = border
    for c in range(2, 6):
        ws.cell(1, c).border = border
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=5)
    ws.row_dimensions[1].height = 28

    cur = 2

    # === 区块 1: 剧本总数据 ===
    ws.cell(cur, 1).value = "剧本总数据"
    _apply_section_header(ws.cell(cur, 1), COLOR_BLUE_BG)
    for c in range(2, 6):
        ws.cell(cur, c).fill = PatternFill(start_color=COLOR_BLUE_BG, end_color=COLOR_BLUE_BG, fill_type="solid")
        ws.cell(cur, c).border = border
    ws.merge_cells(start_row=cur, start_column=1, end_row=cur, end_column=5)
    cur += 1

    # 表头 序号 / 类目 / 场数 / 页数 / 备注
    headers_b1 = ["序号", "类目", "场数", "页数", "备注"]
    for i, h in enumerate(headers_b1, start=1):
        c = ws.cell(cur, i)
        c.value = h
        c.font = Font(bold=True)
        c.fill = PatternFill(start_color="FFF2F2F2", end_color="FFF2F2F2", fill_type="solid")
        _apply_data_cell(c)
    cur += 1

    def tally(filt):
        sel = [r for r in rows if filt(r)]
        return len(sel), _sum_pages(sel)

    total_n, total_p = len(rows), _sum_pages(rows)
    day_n, day_p = tally(lambda r: r["fields"].get("tod") == "日")
    night_n, night_p = tally(lambda r: r["fields"].get("tod") == "夜")
    dens_n, dens_p = tally(_is_density)
    in_n, in_p = tally(lambda r: (r["fields"].get("io") or "").startswith("内"))
    ext_n, ext_p = tally(lambda r: (r["fields"].get("io") or "").startswith("外"))
    act_n, act_p = tally(_is_action)

    overview = [
        ("总场数", f"{total_n}#", "", ""),
        ("总页数", "", f"{page_from_int(total_p)}页", ""),
        ("日戏",   f"{day_n}#",   f"{page_from_int(day_p)}页", ""),
        ("夜戏",   f"{night_n}#", f"{page_from_int(night_p)}页", ""),
        ("密度戏", f"{dens_n}#",  f"{page_from_int(dens_p)}页", "光景为「晨」「昏」"),
        ("内景",   f"{in_n}#",    f"{page_from_int(in_p)}页", ""),
        ("外景",   f"{ext_n}#",   f"{page_from_int(ext_p)}页", ""),
        ("动作戏", f"{act_n}#",   f"{page_from_int(act_p)}页", "特拍提示含「动作」"),
    ]
    for i, (name, n, p, note) in enumerate(overview, start=1):
        ws.cell(cur, 1).value = i
        ws.cell(cur, 2).value = name
        ws.cell(cur, 3).value = n
        ws.cell(cur, 4).value = p
        ws.cell(cur, 5).value = note
        for c in range(1, 6):
            _apply_data_cell(ws.cell(cur, c))
        cur += 1

    # === 区块 2: 生产进度均量分析 — 当前 schedule 按 tag 维度统计 ===
    ws.cell(cur, 1).value = "生产进度均量分析"
    _apply_section_header(ws.cell(cur, 1), COLOR_ORANGE_BG)
    for c in range(2, 6):
        ws.cell(cur, c).fill = PatternFill(start_color=COLOR_ORANGE_BG, end_color=COLOR_ORANGE_BG, fill_type="solid")
        ws.cell(cur, c).border = border
    ws.merge_cells(start_row=cur, start_column=1, end_row=cur, end_column=5)
    cur += 1

    headers_b2 = ["组别", "每天场数", "每天页数", "天数", "合计场×页"]
    for i, h in enumerate(headers_b2, start=1):
        c = ws.cell(cur, i)
        c.value = h
        c.font = Font(bold=True)
        c.fill = PatternFill(start_color="FFF2F2F2", end_color="FFF2F2F2", fill_type="solid")
        _apply_data_cell(c)
    cur += 1

    # 当前 schedule (由 export_synopsis 入口注入到 master.__schedule__)
    cur_schedule = master.pop("__schedule__", {"groups": [], "tags": []})
    schedule_stats = _compute_version_stats(cur_schedule, [r for r in master["rows"] if not r.get("discarded")])
    if not schedule_stats:
        ws.cell(cur, 1).value = "—"
        ws.cell(cur, 2).value = "(尚未排期)"
        ws.cell(cur, 3).value = "—"
        ws.cell(cur, 4).value = "—"
        ws.cell(cur, 5).value = "—"
        for c in range(1, 6):
            _apply_data_cell(ws.cell(cur, c))
        cur += 1
    else:
        for s in schedule_stats:
            ws.cell(cur, 1).value = s["groupLabel"]
            ws.cell(cur, 2).value = f"{s['avgScenes']:.2f}#/天"
            ws.cell(cur, 3).value = f"{s['avgPages']:.2f}页/天"
            ws.cell(cur, 4).value = f"{s['days']}天"
            ws.cell(cur, 5).value = f"{s['count']}场 / {s['pagesDisplay']}页"
            for c in range(1, 6):
                _apply_data_cell(ws.cell(cur, c))
            cur += 1

    # === 区块 3: 主场景戏份分析 ===
    ws.cell(cur, 1).value = "主场景戏份分析"
    _apply_section_header(ws.cell(cur, 1), COLOR_GREEN_BG)
    for c in range(2, 6):
        ws.cell(cur, c).fill = PatternFill(start_color=COLOR_GREEN_BG, end_color=COLOR_GREEN_BG, fill_type="solid")
        ws.cell(cur, c).border = border
    ws.merge_cells(start_row=cur, start_column=1, end_row=cur, end_column=5)
    cur += 1

    headers_b3 = ["序号", "主场景名称", "场数", "页数", "备注"]
    for i, h in enumerate(headers_b3, start=1):
        c = ws.cell(cur, i)
        c.value = h
        c.font = Font(bold=True)
        c.fill = PatternFill(start_color="FFF2F2F2", end_color="FFF2F2F2", fill_type="solid")
        _apply_data_cell(c)
    cur += 1

    # 按场数倒序;OS 和删场不参与
    OS_KEY = "OS"
    DISCARD_SCENE_KEYS = {"删", "删场", "删戏", "废场", "废", "已删"}
    scene_buckets = defaultdict(list)
    for r in rows:
        scene = r["fields"].get("scene") or "(未填写场景)"
        if scene == OS_KEY or scene in DISCARD_SCENE_KEYS:
            continue
        scene_buckets[scene].append(r)
    scene_sorted = sorted(scene_buckets.items(), key=lambda kv: (-len(kv[1]), -_sum_pages(kv[1])))
    for i, (name, srows) in enumerate(scene_sorted, start=1):
        ws.cell(cur, 1).value = i
        ws.cell(cur, 2).value = name
        ws.cell(cur, 3).value = f"{len(srows)}#"
        ws.cell(cur, 4).value = f"{page_from_int(_sum_pages(srows))}页"
        ws.cell(cur, 5).value = ""
        for c in range(1, 6):
            _apply_data_cell(ws.cell(cur, c))
        cur += 1

    # === 区块 4: 演员戏份分析 ===
    ws.cell(cur, 1).value = "演员戏份分析"
    _apply_section_header(ws.cell(cur, 1), COLOR_PINK_BG)
    for c in range(2, 6):
        ws.cell(cur, c).fill = PatternFill(start_color=COLOR_PINK_BG, end_color=COLOR_PINK_BG, fill_type="solid")
        ws.cell(cur, c).border = border
    ws.merge_cells(start_row=cur, start_column=1, end_row=cur, end_column=5)
    cur += 1

    headers_b4 = ["序号", "角色名称", "场数", "页数", "性别"]
    for i, h in enumerate(headers_b4, start=1):
        c = ws.cell(cur, i)
        c.value = h
        c.font = Font(bold=True)
        c.fill = PatternFill(start_color="FFF2F2F2", end_color="FFF2F2F2", fill_type="solid")
        _apply_data_cell(c)
    cur += 1

    role_columns = [c for c in profile["columns"] if c.get("type") == "role"]
    role_meta_by_label = {}
    for entry in (role_schedule or {}).get("roles", []) or []:
        if isinstance(entry, dict) and entry.get("label"):
            role_meta_by_label[entry["label"]] = entry

    role_stats = []
    for col in role_columns:
        in_role = [r for r in rows if r["fields"].get(col["id"])]
        if not in_role:
            continue
        meta = role_meta_by_label.get(col["label"], {})
        role_stats.append({
            "label": col["label"],
            "count": len(in_role),
            "pages": _sum_pages(in_role),
            "gender": meta.get("gender", ""),
        })
    role_stats.sort(key=lambda s: (-s["count"], -s["pages"]))
    for i, s in enumerate(role_stats, start=1):
        ws.cell(cur, 1).value = i
        ws.cell(cur, 2).value = s["label"]
        ws.cell(cur, 3).value = f"{s['count']}#"
        ws.cell(cur, 4).value = f"{page_from_int(s['pages'])}页"
        ws.cell(cur, 5).value = s["gender"] or ""
        for c in range(1, 6):
            _apply_data_cell(ws.cell(cur, c))
        cur += 1

    _set_widths(ws, [10, 22, 16, 16, 28])


# ---------------------------------------------------------------------------
# Sheet 2: 分场概述 (一场景一行 plain text 风格)
# ---------------------------------------------------------------------------

def write_synopsis_sheet(wb, profile, master):
    ws = wb.create_sheet("分场概述")
    project_name = profile.get("projectName", "项目")
    rows = [r for r in master["rows"] if not r.get("discarded")]

    # 标题
    ws.cell(1, 1).value = f"《{project_name}》分场概述"
    ws.cell(1, 1).font = Font(bold=True, size=14)
    ws.cell(1, 1).alignment = Alignment(horizontal="center", vertical="center")
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=4)
    ws.row_dimensions[1].height = 26

    OS_KEY = "OS"
    DISCARD_SCENE_KEYS = {"删", "删场", "删戏", "废场", "废", "已删"}
    scene_buckets = defaultdict(list)
    for r in rows:
        scene = r["fields"].get("scene") or "(未填写场景)"
        if scene == OS_KEY or scene in DISCARD_SCENE_KEYS:
            continue
        scene_buckets[scene].append(r)
    scene_sorted = sorted(scene_buckets.items(), key=lambda kv: (-len(kv[1]), -_sum_pages(kv[1])))

    # 表头: 场景名 / 场页统计 / 光景分布 / 内外分布
    headers = ["主场景", "场×页", "光景分布", "内外分布"]
    for i, h in enumerate(headers, start=1):
        c = ws.cell(2, i)
        c.value = h
        c.font = Font(bold=True)
        c.fill = PatternFill(start_color="FFF2F2F2", end_color="FFF2F2F2", fill_type="solid")
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = _make_border()

    cur = 3
    for name, srows in scene_sorted:
        n = len(srows)
        total_p = page_from_int(_sum_pages(srows))

        by_tod = defaultdict(list)
        by_io = defaultdict(list)
        for r in srows:
            by_tod[r["fields"].get("tod") or "?"].append(int(r["fields"].get("pages", 0) or 0))
            by_io[r["fields"].get("io") or "?"].append(int(r["fields"].get("pages", 0) or 0))

        def fmt(d):
            return "/".join(f"{k}{len(d[k])}场{page_from_int(sum(d[k]))}页" for k in sorted(d))

        ws.cell(cur, 1).value = name
        ws.cell(cur, 2).value = f"{n}场{total_p}页"
        ws.cell(cur, 3).value = fmt(by_tod)
        ws.cell(cur, 4).value = fmt(by_io)
        for c in range(1, 5):
            cell = ws.cell(cur, c)
            cell.alignment = Alignment(horizontal="left", vertical="center")
            cell.border = _make_border()
        cur += 1

    _set_widths(ws, [22, 16, 32, 32])


# ---------------------------------------------------------------------------
# Main entry
# ---------------------------------------------------------------------------

def export_synopsis(workspace_dir: Path, out_path: Path) -> Path:
    workspace_dir = Path(workspace_dir)
    profile = load_json(workspace_dir / "profile.json")
    master = load_json(workspace_dir / "master.json")
    schedule = load_json(workspace_dir / "schedule.json") if (workspace_dir / "schedule.json").exists() else {"groups": [], "tags": []}
    rs_path = workspace_dir / "role_schedule.json"
    role_schedule = load_json(rs_path) if rs_path.exists() else {"roles": []}

    # 把当前 schedule 临时挂到 master 上,write_analysis_sheet 会消费它
    master["__schedule__"] = schedule

    wb = Workbook()
    default = wb.active
    wb.remove(default)

    write_analysis_sheet(wb, profile, master, role_schedule)
    write_synopsis_sheet(wb, profile, master)

    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_path)
    return out_path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--workspace", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    out = export_synopsis(Path(args.workspace), Path(args.output))
    print(f"[synopsis] wrote {out}")


if __name__ == "__main__":
    main()
