"""Flask viewer: serves the React app + REST API for master / schedule.

Endpoints:
  GET  /                         → index.html (React mounting page)
  GET  /api/workspace            → {profile, master, schedule, roleSchedule, viewStyles}
  POST /api/master               → save full master.json
  POST /api/schedule             → save full schedule.json
  POST /api/role_schedule        → save full role_schedule.json
  POST /api/view_styles          → save full view_styles.json
  POST /api/weather              → resolve a venue + date → forecast|historical
  POST /api/import/preview       → multipart .xlsx → diagnostic JSON (dry-run)
  POST /api/import/commit        → multipart .xlsx (or {tmpId}) → snapshot + reset workspace
  GET  /api/versions             → list all snapshots
  POST /api/versions/save        → snapshot now
  POST /api/versions/<id>/switch → switch live workspace to a version
  POST /api/versions/<id>/delete → drop a version
  POST /api/parse_availability   → LLM-powered NL → segments
  POST /api/export               → trigger export, return relative path of new xlsx
  POST /api/open-folder          → open exports folder in OS file explorer
"""
from __future__ import annotations

import argparse
import json
import os
import platform
import re
import secrets
import subprocess
import sys
from collections import Counter, defaultdict
from datetime import date, datetime
from pathlib import Path

from flask import Flask, jsonify, render_template, request, send_file

from workspace_common import (
    load_json, write_json,
    scene_label as _scene_label_str,
    chinese_ordinal as _zh_ord,
    normalize_search_text as _normalize_search_text,
    normalize_header_text as _normalize_header_text,
    excel_text as _excel_text,
    split_search_query as _split_search_query,
)
from api_config import load_key as _load_api_key, load_config as _load_api_config
from workspace_context import WorkspaceContext, _empty_role_schedule, _empty_view_styles


SKILL_DIR = Path(__file__).resolve().parents[1]
VIEWER_DIR = SKILL_DIR / "assets" / "viewer"
_PLACE_SOURCE_CACHE: dict[tuple[str, int, int], list[dict]] = {}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--workspace", required=True, help="Path to workspace/ directory")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    return parser.parse_args()


def _project_name_tokens(workspace_dir: Path) -> list[str]:
    _profile_path = workspace_dir / "profile.json"
    raw = ""
    if _profile_path.exists():
        try:
            raw = (json.loads(_profile_path.read_text(encoding="utf-8")).get("projectName") or "").strip()
        except Exception:
            raw = ""
    tokens: list[str] = []
    for title in re.findall(r"《([^》]+)》", raw):
        if title and title not in tokens:
            tokens.append(title)
    compact = re.sub(r"[《》（）()\s]", "", raw)
    if compact and compact not in tokens:
        tokens.append(compact)
    return tokens


def _candidate_place_workbooks(workspace_dir: Path) -> list[Path]:
    """Find project workbooks that may contain curated shooting locations."""
    roots = [SKILL_DIR / "template", workspace_dir]
    tokens = _project_name_tokens(workspace_dir)
    ranked: list[tuple[int, str, Path]] = []
    seen: set[Path] = set()
    for root in roots:
        if not root.exists():
            continue
        for path in root.glob("*.xlsx"):
            if path.name.startswith("~$") or path in seen:
                continue
            seen.add(path)
            name = path.name
            if root == workspace_dir and name == "template.xlsx":
                ranked.append((2, name, path))
                continue
            token_match = not tokens or any(token in name for token in tokens)
            if "大计划" in name and token_match:
                rank = 0
            elif "大计划" in name:
                rank = 1
            elif token_match:
                rank = 2
            else:
                continue
            ranked.append((rank, name, path))
    ranked.sort(key=lambda item: (item[0], item[1]))
    return [path for _rank, _name, path in ranked]


def _read_place_rows_from_workbook(path: Path) -> list[dict]:
    try:
        stat = path.stat()
    except OSError:
        return []
    cache_key = (str(path), stat.st_mtime_ns, stat.st_size)
    if cache_key in _PLACE_SOURCE_CACHE:
        return _PLACE_SOURCE_CACHE[cache_key]

    try:
        from openpyxl import load_workbook
        wb = load_workbook(path, read_only=True, data_only=True)
    except Exception:
        _PLACE_SOURCE_CACHE[cache_key] = []
        return []

    rows: list[dict] = []
    for ws in wb.worksheets:
        header_map: dict[str, int] = {}
        header_row_idx = 0
        for idx, row in enumerate(ws.iter_rows(min_row=1, max_row=min(ws.max_row, 12), values_only=True), start=1):
            normalized = [_normalize_header_text(cell) for cell in row]
            if "场景" not in normalized:
                continue
            if not any(name in normalized for name in ("实拍地", "实景地", "地点")):
                continue
            header_row_idx = idx
            for col_idx, header in enumerate(normalized):
                if header == "集":
                    header_map["ji"] = col_idx
                elif header == "场":
                    header_map["chang"] = col_idx
                elif header == "场景":
                    header_map["scene"] = col_idx
                elif header == "次场景":
                    header_map["subscene"] = col_idx
                elif header in ("实拍地", "实景地", "地点"):
                    header_map["location"] = col_idx
            break
        if not header_row_idx or "scene" not in header_map or "location" not in header_map:
            continue

        for row in ws.iter_rows(min_row=header_row_idx + 1, values_only=True):
            def value_at(field: str):
                col_idx = header_map.get(field)
                if col_idx is None or col_idx >= len(row):
                    return ""
                return row[col_idx]

            scene = _excel_text(value_at("scene"))
            location = _excel_text(value_at("location"))
            if not scene or not location:
                continue
            chang = _excel_text(value_at("chang"))
            if chang in ("", "场"):
                continue
            ji = _excel_text(value_at("ji"))
            subscene = _excel_text(value_at("subscene"))
            rows.append({
                "fields": {
                    "ji": ji,
                    "chang": chang,
                    "scene": scene,
                    "subscene": subscene,
                    "location": location,
                },
                "sourceWorkbook": path.name,
                "sourceSheet": ws.title,
            })

    try:
        wb.close()
    except Exception:
        pass
    _PLACE_SOURCE_CACHE[cache_key] = rows
    return rows


def _load_project_place_rows(workspace_dir: Path) -> list[dict]:
    rows: list[dict] = []
    seen: set[tuple[str, str, str, str, str]] = set()
    for path in _candidate_place_workbooks(workspace_dir):
        for row in _read_place_rows_from_workbook(path):
            fields = row.get("fields") or {}
            key = (
                _normalize_search_text(fields.get("ji")),
                _normalize_search_text(fields.get("chang")),
                _normalize_search_text(fields.get("scene")),
                _normalize_search_text(fields.get("subscene")),
                _normalize_search_text(fields.get("location")),
            )
            if key in seen:
                continue
            seen.add(key)
            rows.append(row)
    return rows


def _merge_place_candidates(*groups: list[dict], limit: int = 12) -> list[dict]:
    results: list[dict] = []
    seen_names: set[str] = set()
    for group in groups:
        for item in group or []:
            name = _normalize_search_text(item.get("name"))
            if not name:
                continue
            key = name.lower()
            if key in seen_names:
                continue
            results.append(item)
            seen_names.add(key)
            if len(results) >= limit:
                return results
    return results


def _build_local_place_candidates(rows: list[dict], query: str, scene_hint: str = "", limit: int = 8) -> list[dict]:
    """Derive project-local place candidates from existing master rows.

    The fallback is intentionally conservative: it only pulls locations from
    the same scene inferred from the query / current row, so the popup still
    feels like a "backup location" picker instead of a random global search.
    """
    query = _split_search_query(query)
    scene_hint = _normalize_search_text(scene_hint)

    by_scene: dict[str, list[tuple[str, str]]] = defaultdict(list)
    by_location: dict[str, list[str]] = defaultdict(list)

    for row in rows or []:
        if row.get("discarded"):
            continue
        fields = row.get("fields") or {}
        scene = _normalize_search_text(fields.get("scene"))
        location = _normalize_search_text(fields.get("location"))
        subscene = _normalize_search_text(fields.get("subscene"))
        if not location:
            continue
        by_scene[scene].append((location, subscene))
        by_location[location].append(scene)

    total_location_rows = sum(len(scenes) for scenes in by_location.values())
    suspicious_locations = {
        location
        for location, scenes in by_location.items()
        if total_location_rows >= 50
        and len(scenes) >= max(50, int(total_location_rows * 0.5))
        and len(set(scenes)) >= 5
    }

    candidate_scenes: list[str] = []
    if scene_hint:
        candidate_scenes.append(scene_hint)

    if query:
        scene_hits: Counter[str] = Counter()
        for location, scenes in by_location.items():
            if location in suspicious_locations:
                continue
            if query == location or query in location or location in query:
                for scene in scenes:
                    if scene:
                        scene_hits[scene] += 1
        for scene, _count in scene_hits.most_common():
            if scene and scene not in candidate_scenes:
                candidate_scenes.append(scene)

    if not candidate_scenes and query:
        scene_hits = Counter()
        for scene, items in by_scene.items():
            if query in scene or scene in query:
                scene_hits[scene] += len(items)
        for scene, _count in scene_hits.most_common():
            if scene and scene not in candidate_scenes:
                candidate_scenes.append(scene)

    results: list[dict] = []
    seen_locations: set[str] = set()

    def push_result(location: str, scene: str, subscenes: list[str]) -> None:
        location = _normalize_search_text(location)
        if not location or location in seen_locations or location in suspicious_locations:
            return
        scene = _normalize_search_text(scene) or "本项目"
        sub_text = "、".join([s for s in sorted(set(subscenes)) if s])
        address = f"项目内备选 · 场景：{scene}"
        if sub_text:
            address += f" · 次场景：{sub_text}"
        results.append({
            "id": f"local::{scene}::{location}",
            "name": location,
            "address": address,
            "province": "本项目",
            "city": "本地",
            "district": scene,
            "type": "local",
            "location": "",
        })
        seen_locations.add(location)

    for scene in candidate_scenes:
        loc_counter: Counter[str] = Counter()
        subscenes_by_location: dict[str, list[str]] = defaultdict(list)
        for location, subscene in by_scene.get(scene, []):
            loc_counter[location] += 1
            if subscene and subscene not in subscenes_by_location[location]:
                subscenes_by_location[location].append(subscene)
        for location, _count in loc_counter.most_common():
            push_result(location, scene, subscenes_by_location.get(location, []))
            if len(results) >= limit:
                return results

    return results


def _migrate_role_schedule(data: dict) -> dict:
    """Auto-migrate old object-keyed format to new array format."""
    roles = data.get("roles")
    if isinstance(roles, list):
        return data
    if isinstance(roles, dict):
        arr = []
        for label, entry in roles.items():
            role_obj = {
                "id": f"r_{secrets.token_hex(4)}",
                "label": label,
                "actor": entry.get("actor", ""),
                "contractDays": entry.get("contractDays"),
                "contractStart": entry.get("contractStart"),
                "contractEnd": entry.get("contractEnd"),
                "workHours": entry.get("workHours"),
                "restHours": entry.get("restHours"),
                "rawInput": entry.get("rawInput", ""),
                "segments": entry.get("segments", []),
            }
            arr.append(role_obj)
        return {"roles": arr}
    return _empty_role_schedule()


def create_app(initial_workspace_dir: Path) -> Flask:
    app = Flask(
        __name__,
        template_folder=str(VIEWER_DIR / "templates"),
        static_folder=str(VIEWER_DIR / "static"),
    )
    app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0

    ctx = WorkspaceContext(initial_workspace_dir)

    # Shim accessors so existing route code needs minimal changes
    def workspace_dir() -> Path:        return ctx.path
    def master_path():                  return ctx.master_path()
    def profile_path():                 return ctx.profile_path()
    def schedule_path():                return ctx.schedule_path()
    def role_schedule_path():           return ctx.role_schedule_path()
    def view_styles_path():             return ctx.view_styles_path()
    def production_reports_path():      return ctx.production_reports_path()
    def location_status_path():         return ctx.location_status_path()
    def exports_dir():                  return ctx.exports_dir()
    def day_reports_dir():              return ctx.day_reports_dir()

    @app.route("/")
    def index():
        import os
        static_dir = Path(__file__).parent.parent / "assets" / "viewer" / "static"
        bundle_exists = (static_dir / "reducer.js").exists()
        try:
            jsx_files = list(static_dir.glob("*.jsx"))
            js_files  = list(static_dir.glob("*.js"))
            candidates = jsx_files + js_files
            v = str(int(max(os.path.getmtime(str(p)) for p in candidates)))
        except Exception:
            v = "1"
        return render_template("index.html", v=v, bundle_exists=bundle_exists)

    @app.route("/background/<path:filename>")
    def background_asset(filename: str):
        bg_root = (SKILL_DIR / "assets" / "background").resolve()
        target = (bg_root / filename).resolve()
        try:
            target.relative_to(bg_root)
        except ValueError:
            return ("", 404)
        if not target.is_file():
            return ("", 404)
        ext = target.suffix.lower()
        mime = {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
            ".gif": "image/gif",
            ".svg": "image/svg+xml",
        }.get(ext, "application/octet-stream")
        # 检测 gzip 魔数 (1f 8b)：磁盘文件已是 gzip 压缩则加 Content-Encoding
        with open(target, "rb") as fp:
            is_gzipped = fp.read(2) == b"\x1f\x8b"
        resp = send_file(str(target), mimetype=mime, max_age=0)
        if is_gzipped:
            resp.headers["Content-Encoding"] = "gzip"
            resp.headers["Vary"] = "Accept-Encoding"
        return resp

    @app.route("/api/background_list/<subdir>")
    def background_list(subdir: str):
        bg_root = (SKILL_DIR / "assets" / "background").resolve()
        target = (bg_root / subdir).resolve()
        try:
            target.relative_to(bg_root)
        except ValueError:
            return jsonify({"images": []})
        if not target.is_dir():
            return jsonify({"images": []})
        exts = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
        urls = sorted(
            f"/background/{subdir}/{p.name}"
            for p in target.iterdir()
            if p.is_file() and p.suffix.lower() in exts
        )
        return jsonify({"images": urls})

    @app.route("/api/background_list_multi")
    def background_list_multi():
        """Return combined image list from multiple subdirectories (comma-separated ?dirs=D4,E5)."""
        bg_root = (SKILL_DIR / "assets" / "background").resolve()
        dirs_param = (request.args.get("dirs") or "").strip()
        subdirs = [d.strip() for d in dirs_param.split(",") if d.strip()] if dirs_param else []
        if not subdirs:
            return jsonify({"images": []})
        exts = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
        urls = []
        for subdir in subdirs:
            target = (bg_root / subdir).resolve()
            try:
                target.relative_to(bg_root)
            except ValueError:
                continue
            if not target.is_dir():
                continue
            for p in sorted(target.iterdir()):
                if p.is_file() and p.suffix.lower() in exts:
                    urls.append(f"/background/{subdir}/{p.name}")
        return jsonify({"images": urls})

    @app.route("/api/client_log", methods=["POST"])
    def client_log():
        data = request.get_json(silent=True) or {}
        event = str(data.get("event") or "unknown")[:120]
        detail = data.get("detail") or {}
        record = {
            "ts": datetime.now().isoformat(timespec="seconds"),
            "event": event,
            "detail": detail,
            "href": data.get("href"),
            "userAgent": data.get("userAgent"),
            "msSinceBoot": data.get("msSinceBoot"),
        }
        log_path = workspace_dir() / "client_debug.log"
        try:
            with log_path.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(record, ensure_ascii=False) + "\n")
        except Exception as exc:
            print(f"[client-log] write failed: {exc}", file=sys.stderr, flush=True)
            return jsonify({"ok": False, "reason": str(exc)}), 500
        print(f"[client-log] {event}", flush=True)
        return jsonify({"ok": True})

    @app.route("/api/workspace/status", methods=["GET"])
    def workspace_status():
        return jsonify({"hasWorkspace": master_path().exists()})

    @app.route("/api/workspace", methods=["GET"])
    def get_workspace():
        rs_data = _migrate_role_schedule(load_json(role_schedule_path()))
        write_json(role_schedule_path(), rs_data)
        view_styles = load_json(view_styles_path()) if view_styles_path().exists() else _empty_view_styles()
        # ensure required keys exist (forward-compat with older files)
        for k in ("byScene", "byRole", "bigPlan", "production"):
            view_styles.setdefault(k, {})
        # Backfill profile defaults for older workspaces that pre-date the
        # call-sheet feature.
        profile = load_json(profile_path())
        prof_changed = False
        if "crew" not in profile:
            profile["crew"] = {
                "director": "", "dop": "", "artDirector": "",
                "executiveDirector": "", "fieldAssistant": "",
                "production": "", "extras": "", "props": "",
                "departure": "", "scheduleNote": "",
                "otherHints": "", "specialHints": "",
            }
            prof_changed = True
        if "lodgings" not in profile:
            profile["lodgings"] = []
            prof_changed = True
        if "carRatio" not in profile:
            profile["carRatio"] = 1.4
            prof_changed = True
        if prof_changed:
            write_json(profile_path(), profile)
        return jsonify({
            "profile": profile,
            "master": load_json(master_path()),
            "schedule": load_json(schedule_path()),
            "roleSchedule": rs_data,
            "viewStyles": view_styles,
            "locationStatus": load_json(location_status_path()) if location_status_path().exists() else {},
            "productionReports": load_json(production_reports_path()) if production_reports_path().exists() else {},
            "parserAvailable": _parser_status(workspace_dir()),
            "dayReportParser": _day_report_parser_status(workspace_dir()),
            "amapJs": _amap_js_keys(workspace_dir()),
        })

    @app.route("/api/master", methods=["POST"])
    def save_master():
        data = request.get_json(force=True)
        if not isinstance(data, dict) or "rows" not in data:
            return jsonify({"error": "invalid master shape"}), 400
        write_json(master_path(), data)
        return jsonify({"ok": True, "rowCount": len(data["rows"])})

    @app.route("/api/schedule", methods=["POST"])
    def save_schedule():
        data = request.get_json(force=True)
        if not isinstance(data, dict) or "groups" not in data or "sceneState" not in data:
            return jsonify({"error": "invalid schedule shape"}), 400
        write_json(schedule_path(), data)
        return jsonify({"ok": True, "groupCount": len(data["groups"])})

    def snapshot_dir() -> Path:
        return workspace_dir().parent / "时空隧道"

    @app.route("/api/snapshot", methods=["POST"])
    def save_snapshot():
        data = request.get_json(force=True)
        if not isinstance(data, dict):
            return jsonify({"error": "invalid snapshot shape"}), 400
        d = snapshot_dir()
        d.mkdir(parents=True, exist_ok=True)
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        fname = f"bigplan_{ts}.json"
        # 计算摘要字段存入快照
        groups = (data.get("schedule") or {}).get("groups") or []
        total_scenes = sum(len(g.get("sceneIds") or []) for g in groups)
        total_days = len(groups)
        data["_summary"] = {
            "totalDays": total_days,
            "totalScenes": total_scenes,
            "note": data.pop("note", ""),
        }
        write_json(d / fname, data)
        return jsonify({"ok": True, "file": fname})

    @app.route("/api/snapshots", methods=["GET"])
    def list_snapshots():
        d = snapshot_dir()
        if not d.exists():
            return jsonify([])
        files = sorted(d.glob("bigplan_*.json"), reverse=True)
        result = []
        for f in files:
            stem = f.stem.replace("bigplan_", "")
            try:
                dt = datetime.strptime(stem, "%Y%m%d_%H%M%S")
                saved_at = dt.isoformat()
                date_str = dt.strftime("%Y-%m-%d")
            except ValueError:
                saved_at = stem
                date_str = stem[:10] if len(stem) >= 10 else stem
            # 读取摘要字段；旧快照没有 _summary 则实时计算
            summary = {}
            try:
                raw = load_json(f)
                if raw.get("_summary"):
                    summary = raw["_summary"]
                else:
                    groups = (raw.get("schedule") or {}).get("groups") or []
                    total_scenes = sum(len(g.get("sceneIds") or []) for g in groups)
                    summary = {"totalDays": len(groups), "totalScenes": total_scenes, "note": ""}
            except Exception:
                pass
            result.append({
                "file": f.name,
                "savedAt": saved_at,
                "date": date_str,
                "summary": summary,
            })
        return jsonify(result)

    @app.route("/api/snapshot/<fname>", methods=["GET"])
    def get_snapshot(fname):
        safe = Path(fname).name
        p = snapshot_dir() / safe
        if not p.exists():
            return jsonify({"error": "not found"}), 404
        return jsonify(load_json(p))

    @app.route("/api/role_schedule", methods=["POST"])
    def save_role_schedule():
        data = request.get_json(force=True)
        if not isinstance(data, dict) or "roles" not in data:
            return jsonify({"error": "invalid role_schedule shape"}), 400
        write_json(role_schedule_path(), data)
        return jsonify({"ok": True, "roleCount": len(data["roles"])})

    @app.route("/api/location_status", methods=["POST"])
    def save_location_status():
        data = request.get_json(force=True)
        if not isinstance(data, dict):
            return jsonify({"error": "invalid location_status shape"}), 400
        write_json(location_status_path(), data)
        return jsonify({"ok": True, "count": len(data)})

    @app.route("/api/view_styles", methods=["POST"])
    def save_view_styles():
        data = request.get_json(force=True)
        if not isinstance(data, dict):
            return jsonify({"error": "invalid view_styles shape"}), 400
        # Load existing file so we never lose keys we don't know about yet.
        existing = load_json(view_styles_path()) if view_styles_path().exists() else _empty_view_styles()
        # Merge: start from existing, overlay with incoming data.
        # For the known dict buckets, only accept dict values to prevent corruption.
        # For known bool flags, only accept bool values.
        # All other keys (e.g. shootingStartDate, shootCycleDays, …) are passed through as-is.
        dict_keys = {"byScene", "byRole", "bigPlan", "production"}
        bool_keys = {"hideStatusSuffix"}
        out = dict(existing)
        for k, v in data.items():
            if k in dict_keys:
                if isinstance(v, dict):
                    out[k] = v
            elif k in bool_keys:
                if isinstance(v, bool):
                    out[k] = v
            else:
                out[k] = v  # pass through: shootingStartDate, shootCycleDays, etc.
        # Ensure required keys always exist
        for k in dict_keys:
            out.setdefault(k, {})
        out.setdefault("hideStatusSuffix", False)
        write_json(view_styles_path(), out)
        return jsonify({"ok": True})

    archive_log_path = workspace_dir() / "archive_log.json"

    @app.route("/api/archive_log", methods=["GET"])
    def get_archive_log():
        if archive_log_path.exists():
            return jsonify(json.loads(archive_log_path.read_text(encoding="utf-8")))
        return jsonify({"entries": []})

    @app.route("/api/archive_log", methods=["POST"])
    def append_archive_log():
        entry = request.get_json(force=True)
        if not isinstance(entry, dict):
            return jsonify({"error": "invalid entry"}), 400
        log = {"entries": []}
        if archive_log_path.exists():
            try:
                log = json.loads(archive_log_path.read_text(encoding="utf-8"))
            except Exception:
                pass
        log.setdefault("entries", []).append(entry)
        write_json(archive_log_path, log)
        return jsonify({"ok": True, "count": len(log["entries"])})

    @app.route("/api/production_reports", methods=["POST"])
    def save_production_reports():
        data = request.get_json(force=True)
        if not isinstance(data, dict):
            return jsonify({"error": "invalid production_reports shape"}), 400
        write_json(production_reports_path(), data)
        return jsonify({"ok": True, "dayCount": len(data)})

    @app.route("/api/weather", methods=["POST"])
    def lookup_weather_endpoint():
        from weather import lookup_weather, resolve_venue, _load_config
        data = request.get_json(force=True) or {}
        venue = (data.get("venue") or "").strip()
        iso_date = (data.get("date") or "").strip()
        mode = (data.get("mode") or "auto").strip()
        try:
            result = lookup_weather(venue, iso_date, workspace_dir(), mode=mode)
        except Exception as exc:
            import traceback
            traceback.print_exc()
            return jsonify({"ok": False, "reason": f"服务器异常: {exc}"}), 500
        if not result.get("ok"):
            return jsonify(result), 400
        # Try to fetch sunrise/sunset from QWeather
        try:
            cfg = _load_config(workspace_dir())
            qw_key = cfg.get("qweather_api_key", "")
            qw_host = cfg.get("qweather_host", "")
            location = (result.get("venue") or {}).get("location", "")
            if qw_key and qw_host and location and iso_date:
                import urllib.request, urllib.parse
                params = urllib.parse.urlencode({"location": location, "date": iso_date.replace("-", ""), "key": qw_key})
                url = f"https://{qw_host}/v7/astronomy/sun?{params}"
                req = urllib.request.Request(url, headers={"Accept-Encoding": "gzip"})
                with urllib.request.urlopen(req, timeout=8) as resp:
                    raw = resp.read()
                    if resp.headers.get("Content-Encoding") == "gzip":
                        import gzip, io
                        raw = gzip.GzipFile(fileobj=io.BytesIO(raw)).read()
                    sun_data = json.loads(raw)
                    if sun_data.get("code") == "200":
                        result["sunrise"] = sun_data.get("sunrise", "")
                        result["sunset"] = sun_data.get("sunset", "")
        except Exception:
            pass
        return jsonify(result)

    # -- Import / version management ---------------------------------------
    # The whole flow:
    #   1. POST /api/import/preview  (multipart .xlsx) → diagnostic JSON
    #   2. POST /api/import/commit   (multipart .xlsx) → snapshot current,
    #                                                    write fresh workspace
    #   3. GET  /api/versions                          → list versions
    #   4. POST /api/versions/save                     → snapshot now
    #   5. POST /api/versions/<id>/switch              → switch to version
    #                                                    (auto-snapshots first)
    #   6. POST /api/versions/<id>/delete              → delete a version

    import tempfile

    def _save_uploaded_xlsx() -> Path | None:
        """Pull the uploaded xlsx into a temp file. Returns Path or None."""
        if "file" not in request.files:
            return None
        f = request.files["file"]
        if not f.filename:
            return None
        # Keep the original filename — used as project name during commit
        suffix = ".xlsx"
        if f.filename.lower().endswith(".xlsm"):
            suffix = ".xlsm"
        tmp = tempfile.NamedTemporaryFile(suffix=suffix, delete=False)
        f.save(tmp.name)
        tmp.close()
        return Path(tmp.name), f.filename  # type: ignore[return-value]

    @app.route("/api/import/preview", methods=["POST"])
    def import_preview():
        from import_workbook import analyze_workbook
        saved = _save_uploaded_xlsx()
        if not saved:
            return jsonify({"ok": False, "reason": "未上传文件"}), 400
        tmp_path, original_name = saved
        try:
            diag = analyze_workbook(tmp_path)
            # Override the projectName to reflect the uploaded filename's stem
            # (the temp file has a random name)
            diag["workbook"] = original_name
            diag["projectName"] = Path(original_name).stem
            if not diag.get("ok"):
                return jsonify(diag), 400
            # Stash the temp path in meta so the user can commit without
            # re-uploading. Store keyed by the random tmp filename.
            diag["_tmpId"] = tmp_path.name
            return jsonify(diag)
        finally:
            # Don't auto-delete: commit might come right after.
            # We rely on /tmp's natural cleanup + a safety check at commit.
            pass

    @app.route("/api/import/commit", methods=["POST"])
    def import_commit():
        from import_workbook import write_workspace
        from versions import snapshot
        # Two ways: multipart upload OR JSON {"tmpId": "..."}
        from_tmp_id = None
        new_project_name = None
        if request.content_type and "application/json" in request.content_type:
            data = request.get_json(silent=True) or {}
            from_tmp_id = data.get("tmpId")
            new_project_name = (data.get("newProjectName") or "").strip() or None
        if from_tmp_id:
            candidate = Path(tempfile.gettempdir()) / from_tmp_id
            if not candidate.exists():
                return jsonify({"ok": False,
                                  "reason": "临时文件已失效，请重新上传"}), 400
            tmp_path = candidate
            original_name = data.get("filename") or candidate.name
            hidden_column_ids = data.get("hiddenColumnIds") or []
        else:
            saved = _save_uploaded_xlsx()
            if not saved:
                return jsonify({"ok": False, "reason": "未上传文件"}), 400
            tmp_path, original_name = saved
            hidden_column_ids = []

        # Determine target workspace: new project or current
        import re as _re
        if new_project_name:
            film_output = ctx.film_output_dir()
            safe_name = _re.sub(r'[/\\\0<>:"|?*]', "-", new_project_name).strip("-") or "新项目"
            target_ws = film_output / safe_name / "workspace"
            target_ws.mkdir(parents=True, exist_ok=True)
            is_new_project = True
        else:
            target_ws = workspace_dir()
            is_new_project = False

        try:
            # 1. Auto-snapshot current state before overwriting (only for existing project)
            pre_meta = None
            if not is_new_project:
                try:
                    pre_meta = snapshot(workspace_dir(),
                                     label="导入前",
                                     note=f"自动备份 - 导入《{original_name}》前")
                except Exception as exc:
                    import traceback; traceback.print_exc()
                    return jsonify({"ok": False,
                                      "reason": f"自动备份失败: {exc}"}), 500

            # 2. Run actual import
            try:
                summary = write_workspace(tmp_path, target_ws,
                                          hidden_column_ids=hidden_column_ids)
            except Exception as exc:
                import traceback; traceback.print_exc()
                return jsonify({"ok": False,
                                  "reason": f"导入失败: {exc}"}), 500

            # 3. Update projectName in profile
            target_profile = target_ws / "profile.json"
            try:
                pj = json.loads(target_profile.read_text(encoding="utf-8"))
                pj["projectName"] = new_project_name or Path(original_name).stem
                pj["sourceWorkbook"] = original_name
                target_profile.write_text(json.dumps(pj, ensure_ascii=False, indent=2),
                                         encoding="utf-8")
            except Exception:
                pass

            # 4. If new project, write .active_project so next restart opens it
            if is_new_project:
                ctx.switch(target_ws)

            return jsonify({
                "ok": True,
                **summary,
                "snapshotBefore": pre_meta,
                "isNewProject": is_new_project,
                "newWorkspacePath": str(target_ws) if is_new_project else None,
            })
        finally:
            try:
                tmp_path.unlink()
            except OSError:
                pass

    @app.route("/api/versions", methods=["GET"])
    def list_versions_endpoint():
        from versions import list_versions
        return jsonify({"versions": list_versions(workspace_dir())})

    @app.route("/api/versions/save", methods=["POST"])
    def save_version():
        from versions import snapshot
        data = request.get_json(silent=True) or {}
        label = (data.get("label") or "").strip() or "手动保存"
        note = (data.get("note") or "").strip()
        try:
            meta = snapshot(workspace_dir(), label=label, note=note, is_draft=False)
            return jsonify({"ok": True, "version": meta})
        except Exception as exc:
            import traceback; traceback.print_exc()
            return jsonify({"ok": False, "reason": str(exc)}), 500

    @app.route("/api/versions/save-draft", methods=["POST"])
    def save_draft_version():
        from versions import snapshot
        data = request.get_json(silent=True) or {}
        label = (data.get("label") or "").strip()
        if not label:
            return jsonify({"ok": False, "reason": "稿次名称不能为空"}), 400
        note = (data.get("note") or "").strip()
        try:
            meta = snapshot(workspace_dir(), label=label, note=note, is_draft=True)
            return jsonify({"ok": True, "version": meta})
        except Exception as exc:
            import traceback; traceback.print_exc()
            return jsonify({"ok": False, "reason": str(exc)}), 500

    @app.route("/api/projects", methods=["GET"])
    def list_projects():
        import json as _json
        film_output = ctx.film_output_dir()
        projects = []
        if film_output.is_dir():
            for proj_dir in sorted(film_output.iterdir()):
                if not proj_dir.is_dir():
                    continue
                ws = proj_dir / "workspace"
                master = ws / "master.json"
                if not master.exists():
                    continue
                profile_file = ws / "profile.json"
                project_name = proj_dir.name
                scene_count = 0
                try:
                    m = _json.loads(master.read_text(encoding="utf-8"))
                    scene_count = len(m.get("rows") or [])
                except Exception:
                    pass
                try:
                    p = _json.loads(profile_file.read_text(encoding="utf-8"))
                    project_name = p.get("projectName") or proj_dir.name
                except Exception:
                    pass
                active_from_file = ""
                try:
                    ap = ctx.active_project_file()
                    if ap.exists():
                        active_from_file = str(Path(_json.loads(ap.read_text(encoding="utf-8")).get("activeWorkspacePath", "")).resolve())
                except Exception:
                    pass
                is_active = (ws.resolve() == ctx.path.resolve()) or (str(ws.resolve()) == active_from_file)
                projects.append({
                    "folderName": proj_dir.name,
                    "projectName": project_name,
                    "workspacePath": str(ws),
                    "sceneCount": scene_count,
                    "lastModified": datetime.fromtimestamp(master.stat().st_mtime).isoformat(timespec="seconds"),
                    "isActive": is_active,
                })
        projects.sort(key=lambda p: p["lastModified"], reverse=True)
        return jsonify({"projects": projects, "activeWorkspace": str(ctx.path)})

    @app.route("/api/projects/set-active", methods=["POST"])
    def set_active_project():
        data = request.get_json(silent=True) or {}
        target_path = (data.get("workspacePath") or "").strip()
        if not target_path:
            return jsonify({"ok": False, "reason": "workspacePath 不能为空"}), 400
        target = Path(target_path)
        if not (target / "master.json").exists():
            return jsonify({"ok": False, "reason": "目标项目不存在或数据不完整"}), 400
        ctx.switch(target)
        return jsonify({"ok": True, "message": "切换成功", "workspacePath": str(target)})

    @app.route("/api/projects/delete", methods=["POST"])
    def delete_project():
        import shutil as _shutil
        data = request.get_json(silent=True) or {}
        target_path = (data.get("workspacePath") or "").strip()
        if not target_path:
            return jsonify({"ok": False, "reason": "workspacePath 不能为空"}), 400
        target = Path(target_path).resolve()
        film_output = ctx.film_output_dir()
        try:
            target.relative_to(film_output.resolve())
        except ValueError:
            return jsonify({"ok": False, "reason": "路径不在 Film_output 目录内"}), 400
        # Cannot delete the currently active workspace (in-process or persisted)
        active_paths = {ctx.path.resolve()}
        try:
            ap_file = ctx.active_project_file()
            if ap_file.exists():
                import json as _j
                ap_path = Path(_j.loads(ap_file.read_text(encoding="utf-8")).get("activeWorkspacePath", ""))
                active_paths.add(ap_path.resolve())
        except Exception:
            pass
        if target in active_paths:
            return jsonify({"ok": False, "reason": "不能删除当前正在使用的项目，请先切换到其他项目"}), 400
        proj_dir = target.parent
        if not proj_dir.is_dir():
            return jsonify({"ok": False, "reason": "项目目录不存在"}), 404
        try:
            _shutil.rmtree(proj_dir)
        except Exception as exc:
            return jsonify({"ok": False, "reason": f"删除失败: {exc}"}), 500
        return jsonify({"ok": True})

    @app.route("/api/versions/<version_id>/switch", methods=["POST"])
    def switch_version(version_id: str):
        from versions import switch_to
        try:
            result = switch_to(workspace_dir(), version_id)
            return jsonify(result)
        except ValueError as exc:
            return jsonify({"ok": False, "reason": str(exc)}), 404
        except Exception as exc:
            import traceback; traceback.print_exc()
            return jsonify({"ok": False, "reason": str(exc)}), 500

    @app.route("/api/versions/<version_id>/delete", methods=["POST"])
    def delete_version(version_id: str):
        from versions import delete
        ok = delete(workspace_dir(), version_id)
        if not ok:
            return jsonify({"ok": False, "reason": "版本不存在"}), 404
        return jsonify({"ok": True})

    @app.route("/api/versions/<version_id>/rename", methods=["POST"])
    def rename_version(version_id: str):
        from versions import rename
        data = request.get_json(force=True) or {}
        new_label = (data.get("label") or "").strip()
        new_note  = data.get("note")  # None means "don't change"
        meta = rename(workspace_dir(), version_id, new_label, new_note)
        if meta is None:
            return jsonify({"ok": False, "reason": "版本不存在"}), 404
        return jsonify({"ok": True, "version": meta})

    # ----- Profile patch (crew / lodgings / carRatio …) -----------------
    @app.route("/api/profile", methods=["POST"])
    def patch_profile():
        data = request.get_json(force=True) or {}
        if not isinstance(data, dict):
            return jsonify({"ok": False, "reason": "invalid body"}), 400
        try:
            current = load_json(profile_path())
        except Exception as exc:
            return jsonify({"ok": False, "reason": f"读取 profile 失败: {exc}"}), 500
        # We only let the client patch a known whitelist of project-level fields
        ALLOWED = {"crew", "lodgings", "carRatio", "projectName", "crewMembers", "departures", "walkieChannels", "roleAbbreviations"}
        for k, v in data.items():
            if k in ALLOWED:
                current[k] = v
        write_json(profile_path(), current)
        return jsonify({"ok": True})

    # ----- Amap JS keys (for map modal) ---------------------------------
    # Lightweight endpoint the MapModal falls back to if the initial
    # /api/workspace didn't carry amapJs (old cached page, or keys added
    # mid-session).
    @app.route("/api/amap_js_keys", methods=["GET"])
    def amap_js_keys_endpoint():
        return jsonify(_amap_js_keys(workspace_dir()))

    # ----- Bulk geocode a list of venue strings ------------------------
    # Used by the map modal to resolve every (主场景, 实拍地) pair in
    # master.rows to lon,lat for marker rendering. The result is cached
    # in workspace/geocode_cache.json so a project of 800 scenes doesn't
    # re-hit the POI API on every modal open.
    @app.route("/api/geocode/bulk", methods=["POST"])
    def geocode_bulk():
        from weather import resolve_venue, _load_config
        cfg = _load_config(workspace_dir())
        amap_key = cfg.get("amap_api_key", "")
        if not amap_key:
            return jsonify({"ok": False, "reason": "未配置 amap_api_key"}), 400
        data = request.get_json(force=True) or {}
        queries = data.get("queries") or []
        refresh = bool(data.get("refresh"))
        if not isinstance(queries, list):
            return jsonify({"ok": False, "reason": "queries 必须是数组"}), 400

        cache_path = workspace_dir() / "geocode_cache.json"
        cache = {}
        if cache_path.exists():
            try: cache = json.loads(cache_path.read_text(encoding="utf-8"))
            except Exception: cache = {}

        def _failure_is_fresh(entry: dict) -> bool:
            """Cached failures are soft: retry old-format/old failures so a
            stale "unresolved" entry cannot lock a corrected address forever."""
            ts = entry.get("cachedAt")
            if not ts:
                return False
            try:
                age_seconds = (datetime.now() - datetime.fromisoformat(str(ts))).total_seconds()
            except Exception:
                return False
            return age_seconds < 12 * 60 * 60

        out = {}
        dirty = False
        for q in queries:
            if not isinstance(q, str): continue
            key = q.strip()
            if not key: continue
            cached = cache.get(key)
            if isinstance(cached, dict) and not refresh:
                if cached.get("ok") and cached.get("location"):
                    out[key] = cached
                    continue
                if cached.get("ok") is False and _failure_is_fresh(cached):
                    out[key] = cached
                    continue
            r = resolve_venue(amap_key, key)
            if r.get("ok"):
                now = datetime.now().isoformat(timespec="seconds")
                hit = {
                    "ok": True,
                    "name": r["name"],
                    "address": r["address"],
                    "location": r["location"],   # "lon,lat"
                    "adcode": r["adcode"],
                    "cityname": r["cityname"],
                    "adname": r["adname"],
                    "cachedAt": now,
                }
                out[key] = hit
                cache[key] = hit
                dirty = True
            else:
                miss = {
                    "ok": False,
                    "reason": r.get("reason") or "未识别",
                    "cachedAt": datetime.now().isoformat(timespec="seconds"),
                }
                out[key] = miss
                # Cache failures briefly too so we don't hammer the API.
                # They are retried after the freshness window above.
                cache[key] = miss
                dirty = True
        if dirty:
            try:
                cache_path.write_text(
                    json.dumps(cache, ensure_ascii=False, indent=2),
                    encoding="utf-8")
            except Exception:
                pass
        return jsonify({"ok": True, "results": out})

    # ----- Single geocode cache write (called when user picks a POI) -----
    @app.route("/api/geocode/put", methods=["POST"])
    def geocode_put():
        data = request.get_json(force=True) or {}
        key = (data.get("key") or "").strip()
        location = (data.get("location") or "").strip()
        if not key or not location:
            return jsonify({"ok": False, "reason": "key and location required"}), 400
        hit = {
            "ok": True,
            "name": data.get("name") or key,
            "address": data.get("address") or "",
            "location": location,
            "adcode": data.get("adcode") or "",
            "cityname": data.get("cityname") or "",
            "adname": data.get("adname") or "",
            "cachedAt": datetime.now().isoformat(timespec="seconds"),
        }
        cache_path = workspace_dir() / "geocode_cache.json"
        cache = {}
        if cache_path.exists():
            try: cache = json.loads(cache_path.read_text(encoding="utf-8"))
            except Exception: cache = {}
        cache[key] = hit
        try:
            cache_path.write_text(
                json.dumps(cache, ensure_ascii=False, indent=2),
                encoding="utf-8")
        except Exception:
            pass
        return jsonify({"ok": True})

    # ----- Driving directions (Amap) ------------------------------------
    @app.route("/api/directions", methods=["POST"])
    def directions_endpoint():
        from amap_directions import drive
        from weather import resolve_venue, _load_config  # reuse POI helper
        cfg = _load_config(workspace_dir())
        amap_key = cfg.get("amap_api_key", "")
        if not amap_key:
            return jsonify({"ok": False, "reason": "未配置 amap_api_key"}), 400

        data = request.get_json(force=True) or {}
        origin = (data.get("origin") or "").strip()
        dest = (data.get("dest") or "").strip()
        origin_venue = (data.get("originVenue") or "").strip()
        dest_venue = (data.get("destVenue") or "").strip()
        car_ratio = float(data.get("carRatio") or 1.0)

        # --- Persistent directions cache (stored in geocode_cache.json) ---
        cache_path = workspace_dir() / "geocode_cache.json"
        dir_cache: dict = {}
        try:
            raw = json.loads(cache_path.read_text(encoding="utf-8")) if cache_path.exists() else {}
            dir_cache = raw.get("directions") or {}
        except Exception:
            dir_cache = {}

        cache_key = f"{origin_venue or origin}|{dest_venue or dest}|{car_ratio}"
        if cache_key in dir_cache:
            return jsonify(dir_cache[cache_key])

        if not origin and origin_venue:
            v = resolve_venue(amap_key, origin_venue)
            if not v.get("ok"):
                return jsonify({"ok": False,
                                  "reason": f"起点定位失败: {v.get('reason')}"}), 400
            origin = v.get("location") or ""
        if not dest and dest_venue:
            v = resolve_venue(amap_key, dest_venue)
            if not v.get("ok"):
                return jsonify({"ok": False,
                                  "reason": f"终点定位失败: {v.get('reason')}"}), 400
            dest = v.get("location") or ""
        if not origin or not dest:
            return jsonify({"ok": False, "reason": "起点或终点为空"}), 400

        r = drive(amap_key, origin, dest)
        if not r.get("ok"):
            return jsonify(r), 400
        # Apply driver-time multiplier
        adj = round(r["duration_minutes"] * car_ratio)
        r["adjusted_minutes"] = adj
        r["car_ratio"] = car_ratio

        # Persist result to directions cache
        try:
            raw2 = json.loads(cache_path.read_text(encoding="utf-8")) if cache_path.exists() else {}
            if "directions" not in raw2:
                raw2["directions"] = {}
            raw2["directions"][cache_key] = r
            cache_path.write_text(json.dumps(raw2, ensure_ascii=False, indent=2), encoding="utf-8")
        except Exception:
            pass

        return jsonify(r)

    # ----- Call-sheet export --------------------------------------------
    @app.route("/api/callsheet/preview", methods=["POST"])
    def callsheet_preview():
        """Build the structured-but-text preview for the call-sheet form.

        Input shape (any optional bits may be omitted; we degrade
        gracefully):
            {
              "groupId":  "...",
              "day2GroupId": "...",
              "lodgings": [{name, address, location?}],
              "carRatio": 1.4,
              "locations": [{name, sceneIds, lodgingDistances?, transitionFromPrev?}],
              "callSheet": {departure, ...}
            }

        Returns:
            {
              "ok": true,
              "day1": {
                "date", "subGroup",
                "sceneCount",
                "segments": [
                  {name, sceneIds, sceneLabels[], pages, lodgingDistances,
                   transitionFromPrev, routeText}
                ],
                "routeText": "<full multi-line description>"
              },
              "day2": {...} | null
            }
        """
        from export_callsheet import _segments_from_payload, compute_segment_distances

        data = request.get_json(force=True) or {}
        group_id = (data.get("groupId") or "").strip()
        if not group_id:
            return jsonify({"ok": False, "reason": "未提供 groupId"}), 400

        try:
            schedule = load_json(schedule_path())
            master = load_json(master_path())
            profile = load_json(profile_path())
        except Exception as exc:
            return jsonify({"ok": False, "reason": f"读取 workspace 失败: {exc}"}), 500
        # Auto-fill distances uses amap key when available; None disables.
        try:
            from weather import _load_config
            _api_cfg = _load_config(workspace_dir())
            _amap_key = _api_cfg.get("amap_api_key", "")
        except Exception:
            _amap_key = ""
        _auto_distances = bool(data.get("autoDistances", True)) and bool(_amap_key)
        groups = schedule.get("groups", []) or []
        rows_by_id = {r["id"]: r for r in master.get("rows", [])}
        # role_id → label, used to compute "出演角色" per segment
        role_label_by_id = {
            c["id"]: c["label"]
            for c in (profile.get("columns") or [])
            if c.get("type") == "role"
        }

        def _build_day(payload_for_day: dict, group: dict) -> dict:
            segs = _segments_from_payload(payload_for_day, group, rows_by_id)
            lodgings = (payload_for_day or {}).get("lodgings") or profile.get("lodgings") or []
            car_ratio = float(
                (payload_for_day or {}).get("carRatio")
                or profile.get("carRatio")
                or 1.0
            )
            if _auto_distances:
                try:
                    compute_segment_distances(segs, lodgings, _amap_key, car_ratio)
                except Exception:
                    pass
            out_segs = []
            for i, seg in enumerate(segs):
                pages = sum(((sr.get("fields") or {}).get("pages") or 0)
                              for sr in seg["sceneRows"])
                main_name = seg.get("mainName") or seg.get("name") or ""
                actual = seg.get("actualAddress") or ""
                # Derive scene names from sceneRows (deduplicated, order-preserved)
                seen = {}
                for sr in seg["sceneRows"]:
                    sn = ((sr.get("fields") or {}).get("scene") or "").strip()
                    if sn and sn not in seen:
                        seen[sn] = True
                scene_names = list(seen.keys())
                label = f"第{_zh_ord(i + 1)}拍摄现场"
                if scene_names:
                    scenes_str = " / ".join(scene_names)
                    head = f"{label}: {scenes_str}（{main_name}）" if main_name else f"{label}: {scenes_str}"
                else:
                    head = f"{label}: {main_name}"
                parts = []
                if i > 0 and seg.get("transitionFromPrev") and not seg["transitionFromPrev"].get("error"):
                    tr = seg["transitionFromPrev"]
                    prev_label = f"第{_zh_ord(i)}现场"
                    d = []
                    if tr.get("distance_km") is not None: d.append(f"{tr['distance_km']}km")
                    if tr.get("duration_minutes") is not None: d.append(f"车程{tr['duration_minutes']}分钟")
                    if d: parts.append(f"{prev_label}转场{', '.join(d)}")
                for ldg, ld in zip(lodgings, seg.get("lodgingDistances") or []):
                    if ld and not ld.get("error") and (ldg.get("alias") or ldg.get("name")):
                        d = []
                        if ld.get("distance_km") is not None: d.append(f"{ld['distance_km']}km")
                        if ld.get("duration_minutes") is not None: d.append(f"车程{ld['duration_minutes']}分钟")
                        if d:
                            display = ldg.get("alias") or ldg.get("name") or ""
                            parts.append(f"{display}距离拍摄现场{', '.join(d)}")
                if parts:
                    head += f"（{'; '.join(parts)}）"

                # Roles that actually appear in this segment
                role_set = set()
                for sr in seg["sceneRows"]:
                    f = sr.get("fields") or {}
                    for fid, label_zh in role_label_by_id.items():
                        if f.get(fid):  # any non-empty truthy value = on screen
                            role_set.add(label_zh)
                # Stable order: profile.columns role order
                role_order = [c["label"] for c in (profile.get("columns") or [])
                                if c.get("type") == "role"]
                roles = [r for r in role_order if r in role_set]

                out_segs.append({
                    "mainName": main_name,
                    "actualAddress": actual,
                    "sceneIds": [r["id"] for r in seg["sceneRows"]],
                    "sceneLabels": [_scene_label_str(r) for r in seg["sceneRows"]],
                    "sceneCount": len(seg["sceneRows"]),
                    "pages": pages,
                    "lodgingDistances": seg.get("lodgingDistances") or [],
                    "transitionFromPrev": seg.get("transitionFromPrev"),
                    "roles": roles,
                    "text": head,
                })
            scene_count = sum(s["sceneCount"] for s in out_segs)
            full_text = "\n".join(s["text"] for s in out_segs)
            crew_members = profile.get("crewMembers") or []
            departures_list = profile.get("departures") or []
            project_title = profile.get("projectName") or profile.get("project_name") or ""
            return {
                "date": group.get("date") or "",
                "subGroup": (payload_for_day or {}).get("subGroup")
                              or group.get("subGroup") or "",
                "sceneCount": scene_count,
                "segments": out_segs,
                "routeText": full_text,
                "crewMembers": crew_members,
                "departures": departures_list,
                "projectName": project_title,
                "carRatio": car_ratio,
                "lodgings": lodgings,
            }

        group = next((g for g in groups if g.get("id") == group_id), None)
        if not group:
            return jsonify({"ok": False, "reason": "找不到大计划日"}), 404

        day1_payload = {**data, "lodgings": data.get("lodgings") or []}
        day1_out = _build_day(day1_payload, group)

        day2_out = None
        day2_id = (data.get("day2GroupId") or "").strip()
        if day2_id:
            day2_group = next((g for g in groups if g.get("id") == day2_id), None)
            if day2_group:
                day2_payload = data.get("day2") or {"lodgings": data.get("lodgings") or []}
                # carry through lodgings if day2 didn't supply its own
                if not day2_payload.get("lodgings"):
                    day2_payload["lodgings"] = data.get("lodgings") or []
                day2_out = _build_day(day2_payload, day2_group)

        return jsonify({"ok": True, "day1": day1_out, "day2": day2_out})

    @app.route("/api/callsheet/export", methods=["POST"])
    def export_callsheet_endpoint():
        from export_callsheet import export_callsheet
        data = request.get_json(force=True) or {}
        group_id = (data.get("groupId") or "").strip()
        day2_group_id = (data.get("day2GroupId") or "").strip() or None
        if not group_id:
            return jsonify({"ok": False, "reason": "未提供 groupId"}), 400

        # Filename: <project>_通告_<date>_<timestamp>.xlsx
        try:
            profile = load_json(profile_path())
        except Exception:
            profile = {}
        project = profile.get("projectName") or "project"
        safe = "".join(c if c.isalnum() or c in "-_（）()《》" else "_" for c in project)
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")

        # Find date from group_id
        try:
            schedule = load_json(schedule_path())
            grp = next((g for g in (schedule.get("groups") or [])
                          if g.get("id") == group_id), None)
            date_str = (grp or {}).get("date") or ""
        except Exception:
            date_str = ""
        date_part = (date_str or ts[:8])
        sub = (data.get("subGroup") or (grp or {}).get("subGroup") or "").strip()
        sub_part = f"_{sub}" if sub else ""
        out_filename = f"{safe}_通告_{date_part}{sub_part}_{ts}.xlsx"
        out_path = exports_dir() / out_filename
        try:
            # Inject role_schedule from disk so actor names are always available
            try:
                rs_data = load_json(role_schedule_path())
            except Exception:
                rs_data = {"roles": []}
            if "roleSchedule" not in data:
                data = {**data, "roleSchedule": rs_data}
            result = export_callsheet(workspace_dir(), out_path,
                                        payload=data,
                                        group_id=group_id,
                                        day2_group_id=day2_group_id)
        except Exception as exc:
            import traceback; traceback.print_exc()
            return jsonify({"ok": False, "reason": f"导出失败: {exc}"}), 500
        if not result.get("ok"):
            return jsonify(result), 400
        return jsonify({
            **result,
            "filename": out_filename,
            "relativePath": f"workspace/exports/{out_filename}",
        })

    def _storyline_dirs() -> tuple[Path, Path, Path]:
        """Return (img_dir, md_dir, pdf_dir).

        Layout (new): Film_output/<project>/故事线|剧本|pdf/
          workspace_dir() = Film_output/<project>/workspace/
          so parent     = Film_output/<project>/

        Fallback (legacy): workspace/uploads/<project>/故事线|剧本|pdf/
        """
        # Prefer sibling dirs next to workspace/ (Film_output layout)
        project_dir = workspace_dir().parent
        # Detect Film_output layout: parent should contain a 'workspace' subdir
        if (project_dir / "workspace").is_dir():
            base = project_dir
        else:
            # Legacy: store inside workspace/uploads/<safe_name>/
            try:
                pname = (load_json(profile_path()).get("projectName") or "project").strip()
            except Exception:
                pname = "project"
            import re as _re
            safe = _re.sub(r'[^\w一-鿿\- ]', '_', pname).strip("_ ")[:60] or "project"
            base = workspace_dir() / "uploads" / safe

        img_dir = base / "故事线"
        md_dir  = base / "剧本"
        pdf_dir = base / "pdf"
        img_dir.mkdir(parents=True, exist_ok=True)
        md_dir.mkdir(parents=True, exist_ok=True)
        pdf_dir.mkdir(parents=True, exist_ok=True)

        # one-time migration from old flat storyline/ dir
        old_dir = workspace_dir() / "uploads" / "storyline"
        if old_dir.exists():
            for old_img in old_dir.glob("image.*"):
                dest = img_dir / old_img.name
                if not dest.exists():
                    try: old_img.rename(dest)
                    except OSError: pass
            old_md = old_dir / "script.md"
            if old_md.exists() and not (md_dir / "script.md").exists():
                try: old_md.rename(md_dir / "script.md")
                except OSError: pass

        return img_dir, md_dir, pdf_dir

    @app.route("/api/storyline/files", methods=["GET"])
    def storyline_files():
        img_dir, md_dir, _ = _storyline_dirs()
        result = {"image": None, "imageName": None, "script": None, "scriptName": None}
        imgs = sorted(img_dir.glob("image.*"))
        if imgs:
            result["image"] = "/api/storyline/image"
            result["imageName"] = imgs[0].name
        md_path = md_dir / "script.md"
        if md_path.exists():
            result["script"] = md_path.read_text(encoding="utf-8")
            result["scriptName"] = "script.md"
        return jsonify(result)

    @app.route("/api/storyline/upload_image", methods=["POST"])
    def storyline_upload_image():
        if "file" not in request.files:
            return jsonify({"ok": False, "error": "no file"}), 400
        f = request.files["file"]
        img_dir, _, _ = _storyline_dirs()
        suffix = Path(f.filename or "image.png").suffix.lower() or ".png"
        for old in img_dir.glob("image.*"):
            try: old.unlink()
            except OSError: pass
        dest = img_dir / f"image{suffix}"
        f.save(str(dest))
        return jsonify({"ok": True, "url": "/api/storyline/image", "name": dest.name})

    @app.route("/api/storyline/image", methods=["GET"])
    def storyline_image():
        img_dir, _, _ = _storyline_dirs()
        imgs = sorted(img_dir.glob("image.*"))
        if not imgs:
            return jsonify({"error": "not found"}), 404
        path = imgs[0]
        mime_map = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
                    ".gif": "image/gif", ".webp": "image/webp"}
        mime = mime_map.get(path.suffix.lower(), "application/octet-stream")
        return send_file(str(path), mimetype=mime)

    @app.route("/api/storyline/upload_script", methods=["POST"])
    def storyline_upload_script():
        if "file" not in request.files:
            return jsonify({"ok": False, "error": "no file"}), 400
        f = request.files["file"]
        _, md_dir, _ = _storyline_dirs()
        text = f.read().decode("utf-8", errors="replace")
        dest = md_dir / "script.md"
        dest.write_text(text, encoding="utf-8")
        return jsonify({"ok": True, "name": f.filename or "script.md"})

    @app.route("/api/upload_day_report", methods=["POST"])
    def upload_day_report():
        from parse_day_report import parse_day_report, DayReportParseError
        if "file" not in request.files:
            return jsonify({"error": "no file provided"}), 400
        f = request.files["file"]
        group_id = request.form.get("groupId", "")
        if not group_id:
            return jsonify({"error": "missing groupId"}), 400
        if not f.filename:
            return jsonify({"error": "empty filename"}), 400
        # 存档: workspace/uploads/day_reports/<ts>__<groupId>__<原名>
        # 同时写"最新"软副本: workspace/uploads/day_reports/latest/<groupId>.<ext>
        # 这样 PP 卡片始终能按 groupId 找到一个稳定路径去预览。
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        safe_name = "".join(c if c.isalnum() or c in ".-_" else "_" for c in f.filename)
        archive_name = f"{timestamp}__{group_id}__{safe_name}"
        archive_path = day_reports_dir() / archive_name
        f.save(str(archive_path))
        suffix = Path(safe_name).suffix.lower() or ".pdf"
        latest_dir = day_reports_dir() / "latest"
        latest_dir.mkdir(parents=True, exist_ok=True)
        latest_path = latest_dir / f"{group_id}{suffix}"
        # 覆盖写: 删掉可能存在的其它后缀的旧版本 + 复制最新的
        for stale in latest_dir.glob(f"{group_id}.*"):
            try:
                stale.unlink()
            except OSError:
                pass
        import shutil
        shutil.copyfile(str(archive_path), str(latest_path))
        try:
            parsed = parse_day_report(archive_path, workspace_dir=workspace_dir())
            parsed["sourceFile"] = f"workspace/uploads/day_reports/{archive_name}"
            parsed["previewUrl"] = f"/api/day_report_file/{group_id}"
            parsed["fileExt"] = suffix.lstrip(".")
            return jsonify({"ok": True, "parsed": parsed})
        except DayReportParseError as exc:
            # 解析失败也保留已存档文件 + 暴露预览链接, 便于手工核对
            return jsonify({
                "ok": False,
                "error": str(exc),
                "previewUrl": f"/api/day_report_file/{group_id}",
                "sourceFile": f"workspace/uploads/day_reports/{archive_name}",
            }), 400
        except Exception as exc:
            import traceback
            traceback.print_exc()
            return jsonify({"ok": False, "error": str(exc)}), 500

    @app.route("/api/day_report_file/<group_id>", methods=["GET"])
    def day_report_file(group_id: str):
        """Return the latest uploaded day-report file for a given group, if any.

        File lives at workspace/uploads/day_reports/latest/<groupId>.<ext>. The
        extension is unknown to the caller, so we glob.
        """
        safe_gid = "".join(c for c in group_id if c.isalnum() or c in "-_")
        if not safe_gid:
            return jsonify({"error": "bad group id"}), 400
        latest_dir = day_reports_dir() / "latest"
        if not latest_dir.exists():
            return jsonify({"error": "not found"}), 404
        matches = sorted(latest_dir.glob(f"{safe_gid}.*"))
        if not matches:
            return jsonify({"error": "not found"}), 404
        path = matches[0]
        mime = {
            ".pdf": "application/pdf",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
        }.get(path.suffix.lower(), "application/octet-stream")
        return send_file(str(path), mimetype=mime, as_attachment=False, max_age=0)

    @app.route("/api/parse_availability", methods=["POST"])
    def parse_availability_endpoint():
        from parse_availability import parse_availability, ParserError
        data = request.get_json(force=True) or {}
        raw_text = data.get("rawText", "")
        role_name = data.get("roleName", "")
        today = data.get("today") or date.today().isoformat()
        shoot_start = data.get("shootStart") or today
        shoot_end = data.get("shootEnd") or today
        try:
            result = parse_availability(
                raw_text=raw_text,
                role_name=role_name,
                today=today,
                shoot_start=shoot_start,
                shoot_end=shoot_end,
                workspace_dir=workspace_dir(),
            )
            return jsonify({"ok": True, **result})
        except ParserError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.route("/api/callsheet/parse_crew", methods=["POST"])
    def parse_crew_endpoint():
        from parse_crew import parse_crew, CrewParseError
        data = request.get_json(force=True) or {}
        raw_text = data.get("rawText", "")
        try:
            result = parse_crew(raw_text=raw_text, workspace_dir=workspace_dir())
            return jsonify({"ok": True, **result})
        except CrewParseError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.route("/api/ai_polish", methods=["POST"])
    def ai_polish_endpoint():
        """DeepSeek text polish/expand/summarize for personal notes."""
        import urllib.request as _ur
        import urllib.error as _ue

        data = request.get_json(force=True) or {}
        text = (data.get("text") or "").strip()
        mode = data.get("mode", "polish")
        custom_sys = (data.get("systemPrompt") or "").strip()
        if not text:
            return jsonify({"ok": False, "error": "文本不能为空"}), 400

        api_key = _load_api_key("deepseek_api_key", workspace_dir())
        if not api_key:
            return jsonify({"ok": False, "error": "DeepSeek API key 未配置，请在 api_config.json 中设置 deepseek_api_key"}), 400

        # 前端可传入自定义 systemPrompt（如主演档期备注场景）
        if custom_sys:
            sys_prompt = custom_sys
        else:
            sys_prompt = (
                "你是一位资深影视制片统筹的文字助手。"
                "统筹日常需要向制片人和投资方汇报拍摄进度、资金使用、现场状况等内容。"
                "请将用户提供的原始备注润色为简洁专业、条理清晰的汇报文字：\n"
                "- 保留所有关键事实（场次、时间、人员、金额等数字信息不可改动）\n"
                "- 语气正式但不生硬，适合向上级汇报\n"
                "- 如果内容过于简短，适当补充上下文使表达完整\n"
                "- 如果内容冗长，精简提炼重点\n"
                "- 直接输出润色后的文字，不要加任何解释或前缀"
            )

        body = json.dumps({
            "model": "deepseek-chat",
            "messages": [
                {"role": "system", "content": sys_prompt},
                {"role": "user", "content": text},
            ],
            "temperature": 0.7,
        }).encode("utf-8")

        try:
            req = _ur.Request(
                "https://api.deepseek.com/chat/completions",
                data=body,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                method="POST",
            )
            with _ur.urlopen(req, timeout=60) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            result = payload["choices"][0]["message"]["content"].strip()
            return jsonify({"ok": True, "result": result})
        except _ue.HTTPError as exc:
            err = ""
            try:
                err = exc.read().decode("utf-8")[:300]
            except Exception:
                pass
            return jsonify({"ok": False, "error": f"DeepSeek API 错误 ({exc.code}): {err}"}), 502
        except Exception as exc:
            return jsonify({"ok": False, "error": f"请求失败: {exc}"}), 500

    @app.route("/api/almanac", methods=["GET"])
    def almanac_get():
        almanac_path = workspace_dir() / "almanac.json"
        if almanac_path.exists():
            try:
                return jsonify(json.loads(almanac_path.read_text(encoding="utf-8")))
            except Exception:
                pass
        return jsonify({})

    @app.route("/api/almanac", methods=["POST"])
    def almanac_save():
        body = request.get_json(force=True) or {}
        almanac = body.get("almanac", {})
        almanac_path = workspace_dir() / "almanac.json"
        almanac_path.write_text(json.dumps(almanac, ensure_ascii=False, indent=2), encoding="utf-8")
        return jsonify({"ok": True})

    @app.route("/api/almanac/yiji", methods=["POST"])
    def almanac_yiji():
        """Generate daily yiji (宜忌) via DeepSeek based on scheduled scenes."""
        import urllib.request as _ur
        import urllib.error as _ue

        data = request.get_json(force=True) or {}
        date_str = (data.get("date") or "").strip()
        scenes = data.get("scenes", [])

        api_key = _load_api_key("deepseek_api_key", workspace_dir())
        if not api_key:
            return jsonify({"ok": False, "error": "DeepSeek API key 未配置"}), 400

        # Build scene summary
        if scenes:
            scene_lines = []
            for s in scenes[:20]:
                parts = []
                if s.get("ji") and s.get("chang"):
                    parts.append(f"第{s['ji']}集第{s['chang']}场")
                elif s.get("chang"):
                    parts.append(f"第{s['chang']}场")
                if s.get("scene"):
                    parts.append(s["scene"])
                if s.get("location"):
                    parts.append(f"实拍地:{s['location']}")
                if s.get("tod"):
                    parts.append(f"时段:{s['tod']}")
                if s.get("io"):
                    parts.append(f"内外:{s['io']}")
                scene_lines.append("、".join(parts))
            scenes_summary = f"共{len(scenes)}场：\n" + "\n".join(f"- {l}" for l in scene_lines)
        else:
            scenes_summary = "今日无排期场次（休机日或待排期）"

        sys_prompt = (
            "你是一位资深剧组黄历大师，专门为影视剧组生成每日宜忌。"
            "风格：有趣、接地气、带点玄学感，但建议要实用。"
            "宜忌内容要结合今日拍摄信息，不要太通用。"
            "直接输出 JSON，不要任何其他文字：\n"
            '{"yi": ["宜 拍夜戏", "宜 演员记词"], "ji": ["忌 设备故障", "忌 超时"], "score": 4}\n'
            "score 是今日拍摄指数 1-5 星（根据场景复杂度、数量、特殊要求综合判断）。"
            "宜/忌各 3-5 条，每条不超过 10 个字。"
        )
        user_msg = f"今日（{date_str}）拍摄信息：\n{scenes_summary}"

        body_bytes = json.dumps({
            "model": "deepseek-chat",
            "messages": [
                {"role": "system", "content": sys_prompt},
                {"role": "user", "content": user_msg},
            ],
            "temperature": 0.9,
            "response_format": {"type": "json_object"},
        }).encode("utf-8")

        try:
            req = _ur.Request(
                "https://api.deepseek.com/chat/completions",
                data=body_bytes,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                method="POST",
            )
            with _ur.urlopen(req, timeout=60) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            raw = payload["choices"][0]["message"]["content"].strip()
            result = json.loads(raw)
            yi = result.get("yi", [])
            ji = result.get("ji", [])
            score = max(1, min(5, int(result.get("score", 3))))
            return jsonify({"ok": True, "yi": yi, "ji": ji, "score": score})
        except _ue.HTTPError as exc:
            err = ""
            try:
                err = exc.read().decode("utf-8")[:300]
            except Exception:
                pass
            return jsonify({"ok": False, "error": f"DeepSeek API 错误 ({exc.code}): {err}"}), 502
        except Exception as exc:
            return jsonify({"ok": False, "error": f"请求失败: {exc}"}), 500

    @app.route("/api/place_search", methods=["GET"])
    def place_search():
        """Proxy to Amap POI text search. Returns trimmed candidate list."""
        import urllib.parse
        import urllib.request
        import urllib.error
        q = (request.args.get("q") or "").strip()
        city = (request.args.get("city") or "").strip()
        scene_hint = (request.args.get("scene") or "").strip()
        if not q:
            return jsonify({"ok": True, "results": []})
        source_results = []
        try:
            source_results = _build_local_place_candidates(
                _load_project_place_rows(workspace_dir()),
                q,
                scene_hint=scene_hint,
            )
        except Exception:
            source_results = []
        master_results = []
        try:
            master_data = load_json(master_path())
            master_results = _build_local_place_candidates(
                master_data.get("rows") or [],
                q,
                scene_hint=scene_hint,
            )
        except Exception:
            master_results = []
        local_results = _merge_place_candidates(source_results, master_results)
        api_key = _load_api_key("amap_api_key", workspace_dir())
        if not api_key:
            if local_results:
                return jsonify({
                    "ok": True,
                    "results": local_results,
                    "warning": "amap_api_key 未配置，已显示项目内备选",
                })
            return jsonify({"ok": False, "error": "amap_api_key 未配置"}), 400
        params = {
            "key": api_key,
            "keywords": q,
            "offset": "10",
            "page": "1",
            "extensions": "base",
        }
        if city:
            params["city"] = city
        url = "https://restapi.amap.com/v3/place/text?" + urllib.parse.urlencode(params)
        try:
            with urllib.request.urlopen(url, timeout=8) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except urllib.error.URLError as exc:
            if local_results:
                return jsonify({
                    "ok": True,
                    "results": local_results,
                    "warning": f"高德 API 请求失败，已显示项目内备选: {exc.reason}",
                })
            return jsonify({"ok": False, "error": f"高德 API 请求失败: {exc.reason}"}), 502
        except Exception as exc:
            if local_results:
                return jsonify({
                    "ok": True,
                    "results": local_results,
                    "warning": f"高德 API 异常，已显示项目内备选: {exc}",
                })
            return jsonify({"ok": False, "error": str(exc)}), 500
        if str(payload.get("status")) != "1":
            if local_results:
                return jsonify({
                    "ok": True,
                    "results": local_results,
                    "warning": payload.get("info") or "高德未返回有效结果，已显示项目内备选",
                })
            return jsonify({
                "ok": False,
                "error": payload.get("info") or "Amap returned non-success",
            }), 400
        pois = payload.get("pois") or []
        amap_results = []
        for p in pois:
            amap_results.append({
                "id":       p.get("id", ""),
                "name":     p.get("name", ""),
                "address":  p.get("address", ""),
                "province": p.get("pname", ""),
                "city":     p.get("cityname", ""),
                "district": p.get("adname", ""),
                "adcode":   p.get("adcode", ""),
                "type":     p.get("type", ""),
                "location": p.get("location", ""),
            })
        if scene_hint:
            results = _merge_place_candidates(local_results, amap_results, limit=16)
        else:
            results = _merge_place_candidates(amap_results, local_results, limit=16)
        return jsonify({"ok": True, "results": results})


    @app.route("/api/export", methods=["POST"])
    def export_excel():
        from export_excel import export_workspace
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        profile = load_json(profile_path())
        project_name = profile.get("projectName", "workspace")
        # safe filename
        safe_name = "".join(c if c.isalnum() or c in "-_（）()" else "_" for c in project_name)
        out_filename = f"{safe_name}_统筹_{timestamp}.xlsx"
        out_path = exports_dir() / out_filename
        try:
            export_workspace(workspace_dir(), out_path)
        except Exception as exc:
            import traceback
            traceback.print_exc()
            return jsonify({"error": str(exc)}), 500
        return jsonify({
            "ok": True,
            "path": str(out_path),
            "filename": out_filename,
            "relativePath": f"workspace/exports/{out_filename}",
        })

    @app.route("/api/export_cast_schedule", methods=["POST"])
    def export_cast_schedule_endpoint():
        from export_excel import export_cast_schedule_only
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        profile = load_json(profile_path())
        project_name = profile.get("projectName", "workspace")
        safe_name = "".join(c if c.isalnum() or c in "-_（）()" else "_" for c in project_name)
        out_filename = f"{safe_name}_主演档期统计_{timestamp}.xlsx"
        out_path = exports_dir() / out_filename
        try:
            export_cast_schedule_only(workspace_dir(), out_path)
        except Exception as exc:
            import traceback
            traceback.print_exc()
            return jsonify({"error": str(exc)}), 500
        return jsonify({
            "ok": True,
            "path": str(out_path),
            "filename": out_filename,
            "relativePath": f"workspace/exports/{out_filename}",
        })
    def export_bigplan_endpoint():
        from export_bigplan import export_bigplan_sheet
        body = request.get_json(force=True) or {}
        mode       = body.get("mode", "all")
        start_date = body.get("startDate")
        days       = int(body.get("days", 7))
        timestamp  = datetime.now().strftime("%Y%m%d_%H%M%S")
        profile    = load_json(profile_path())
        project_name = profile.get("projectName", "workspace")
        safe_name  = "".join(c if c.isalnum() or c in "-_（）()" else "_" for c in project_name)
        suffix     = f"_{start_date}起{days}天" if mode == "range" and start_date else ""
        out_filename = f"{safe_name}_大计划{suffix}_{timestamp}.xlsx"
        out_path   = exports_dir() / out_filename
        try:
            export_bigplan_sheet(workspace_dir(), out_path, mode=mode, start_date=start_date, days=days)
        except Exception as exc:
            import traceback
            traceback.print_exc()
            return jsonify({"error": str(exc)}), 500
        return jsonify({
            "ok": True,
            "path": str(out_path),
            "filename": out_filename,
            "relativePath": f"workspace/exports/{out_filename}",
        })

    @app.route("/api/export_synopsis", methods=["POST"])
    def export_synopsis_endpoint():
        from export_synopsis import export_synopsis
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        profile = load_json(profile_path())
        project_name = profile.get("projectName", "workspace")
        safe_name = "".join(c if c.isalnum() or c in "-_（）()" else "_" for c in project_name)
        out_filename = f"{safe_name}_剧本概述_{timestamp}.xlsx"
        out_path = exports_dir() / out_filename
        try:
            export_synopsis(workspace_dir(), out_path)
        except Exception as exc:
            import traceback
            traceback.print_exc()
            return jsonify({"error": str(exc)}), 500
        return jsonify({
            "ok": True,
            "path": str(out_path),
            "filename": out_filename,
            "relativePath": f"workspace/exports/{out_filename}",
        })

    @app.route("/api/open-folder", methods=["POST"])
    def open_folder():
        body = request.get_json(force=True) or {}
        file_path = body.get("path")
        try:
            system = platform.system()
            if file_path and Path(file_path).exists():
                # Reveal the specific file in Finder/Explorer
                if system == "Darwin":
                    subprocess.run(["open", "-R", str(file_path)], check=False)
                elif system == "Windows":
                    subprocess.run(["explorer", f"/select,{file_path}"], check=False)
                else:
                    subprocess.run(["xdg-open", str(Path(file_path).parent)], check=False)
            else:
                target = exports_dir()
                if system == "Darwin":
                    subprocess.run(["open", str(target)], check=False)
                elif system == "Windows":
                    subprocess.run(["explorer", str(target)], check=False)
                else:
                    subprocess.run(["xdg-open", str(target)], check=False)
            return jsonify({"ok": True})
        except Exception as exc:
            return jsonify({"error": str(exc)}), 500

    @app.route("/api/download/<path:filename>")
    def download_export(filename):
        """Serve an export file as a browser download (triggers Save-As dialog)."""
        safe_name = Path(filename).name  # strip any path traversal
        file_path = exports_dir() / safe_name
        if not file_path.exists():
            return jsonify({"error": "file not found"}), 404
        return send_file(str(file_path), as_attachment=True,
                         download_name=safe_name,
                         mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

    return app


def _parser_status(workspace_dir: Path | None = None) -> dict:
    """Surface whether NL parsing is usable (DeepSeek API key available)."""
    try:
        from parse_availability import has_api_key
        ok = has_api_key(workspace_dir)
    except Exception:
        ok = False
    return {
        "provider": "deepseek",
        "sdkInstalled": True,
        "apiKeySet": bool(ok),
        "ready": bool(ok),
    }


def _day_report_parser_status(workspace_dir: Path) -> dict:
    """Surface whether production day-report parsing is usable."""
    api_key = _load_api_key("doubao_api_key", workspace_dir)

    try:
        import pypdf  # noqa: F401
        pypdf_ok = True
    except Exception:
        pypdf_ok = False
    try:
        import pdf2image  # noqa: F401
        pdf2image_ok = True
    except Exception:
        pdf2image_ok = False

    return {
        "provider": "doubao",
        "apiKeySet": bool(api_key),
        "pypdfInstalled": pypdf_ok,
        "pdf2imageInstalled": pdf2image_ok,
        "ready": bool(api_key and pypdf_ok),
        "scanPdfReady": bool(api_key and pdf2image_ok),
    }


def _amap_js_keys(workspace_dir: Path) -> dict:
    """Return the Amap JS API key + security code (for embedding the
    interactive map in the browser)."""
    from weather import _load_config
    cfg = _load_config(workspace_dir)
    return {
        "key":    cfg.get("amap_js_key", ""),
        "secret": cfg.get("amap_js_secret", ""),
    }


def main() -> None:
    args = parse_args()
    workspace_dir = Path(args.workspace).resolve()
    app = create_app(workspace_dir)
    print(f"[viewer] http://{args.host}:{args.port}")
    app.run(host=args.host, port=args.port, debug=False, use_reloader=False, threaded=True)


if __name__ == "__main__":
    main()
