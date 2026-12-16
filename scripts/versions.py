"""Workspace version manager.

A "version" is a full snapshot of the user-mutable state inside workspace/:
  - master.json
  - schedule.json
  - role_schedule.json
  - view_styles.json
  - production_reports.json
  - profile.json
  - template.xlsx

Snapshots live under workspace/versions/<id>/ where id = "<YYYYMMDD_HHMMSS>"
plus an optional human label appended after a "_". Each version dir also
holds a _meta.json with timestamp, label, note, and quick stats.

Public surface:
  snapshot(workspace_dir, *, label=None, note=None) -> meta dict
  list_versions(workspace_dir) -> list[meta]
  switch_to(workspace_dir, version_id) -> {"ok": True, "snapshotBefore": meta}
  delete(workspace_dir, version_id) -> bool

The newest 50 versions are kept; older ones are pruned automatically
after each new snapshot.
"""
from __future__ import annotations

import json
import re
import shutil
from datetime import datetime
from pathlib import Path
from typing import Any

VERSIONED_FILES = [
    "master.json",
    "schedule.json",
    "role_schedule.json",
    "view_styles.json",
    "production_reports.json",
    "profile.json",
    "template.xlsx",
]

VERSIONS_DIRNAME = "versions"
META_FILE = "_meta.json"
MAX_VERSIONS = 50

# Match dir name like "20260506_143022" or "20260506_143022_label-here"
_VERSION_DIR_RE = re.compile(r"^(\d{8}_\d{6})(?:_(.+))?$")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _versions_root(workspace_dir: Path) -> Path:
    p = Path(workspace_dir) / VERSIONS_DIRNAME
    p.mkdir(parents=True, exist_ok=True)
    return p


def _safe_label(label: str | None) -> str:
    """Filesystem-safe label fragment."""
    if not label:
        return ""
    s = str(label).strip()
    # Allow CJK, alnum, ._- ; replace anything else with -
    s = re.sub(r"[/\\\s\0-\x1f]+", "-", s)
    s = re.sub(r"[\"\'\<\>\|\?\*]+", "", s)
    return s[:32]


def _quick_stats(version_dir: Path) -> dict:
    """Cheap stats so the UI can show "X 行 / Y 天 / Z 角色档期" without
    asking the user to open the version."""
    out = {"rowCount": 0, "groupCount": 0, "roleCount": 0,
            "projectName": ""}
    try:
        master = json.loads((version_dir / "master.json").read_text(encoding="utf-8"))
        out["rowCount"] = len(master.get("rows") or [])
    except Exception:
        pass
    try:
        sched = json.loads((version_dir / "schedule.json").read_text(encoding="utf-8"))
        out["groupCount"] = len(sched.get("groups") or [])
    except Exception:
        pass
    try:
        rs = json.loads((version_dir / "role_schedule.json").read_text(encoding="utf-8"))
        roles = rs.get("roles") or []
        if isinstance(roles, list):
            out["roleCount"] = sum(1 for r in roles if (r.get("segments") or []))
        elif isinstance(roles, dict):
            out["roleCount"] = sum(1 for v in roles.values()
                                    if (v or {}).get("segments"))
    except Exception:
        pass
    try:
        prof = json.loads((version_dir / "profile.json").read_text(encoding="utf-8"))
        out["projectName"] = prof.get("projectName") or ""
    except Exception:
        pass
    return out


def _read_meta(version_dir: Path) -> dict:
    p = version_dir / META_FILE
    if p.exists():
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def _write_meta(version_dir: Path, meta: dict) -> None:
    p = version_dir / META_FILE
    p.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def snapshot(workspace_dir: Path, *, label: str | None = None,
             note: str | None = None, is_draft: bool = False) -> dict:
    """Snapshot the current workspace into a new version dir. Returns the
    meta dict for the created version.

    `label` becomes a tail suffix on the dir name; `note` is metadata only.
    `is_draft=True` marks this as a user-named 稿次 (draft milestone);
    False (default) means a system-created 存档点 (auto-checkpoint).
    """
    workspace_dir = Path(workspace_dir)
    versions_root = _versions_root(workspace_dir)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    label_safe = _safe_label(label)
    dir_name = f"{ts}_{label_safe}" if label_safe else ts
    # Avoid clashes if user snapshots twice in the same second
    target = versions_root / dir_name
    suffix = 1
    while target.exists():
        target = versions_root / f"{dir_name}-{suffix}"
        suffix += 1
    target.mkdir(parents=True, exist_ok=False)

    copied: list[str] = []
    for fname in VERSIONED_FILES:
        src = workspace_dir / fname
        if src.exists():
            shutil.copy2(src, target / fname)
            copied.append(fname)

    meta = {
        "id": target.name,
        "createdAt": datetime.now().isoformat(timespec="seconds"),
        "label": label or "",
        "note": note or "",
        "isDraft": is_draft,
        "files": copied,
        "stats": _quick_stats(target),
    }
    _write_meta(target, meta)

    _prune(versions_root)
    return meta


def list_versions(workspace_dir: Path) -> list[dict]:
    """Return all versions, newest first."""
    versions_root = _versions_root(workspace_dir)
    out: list[dict] = []
    for child in versions_root.iterdir():
        if not child.is_dir():
            continue
        if not _VERSION_DIR_RE.match(child.name):
            continue
        meta = _read_meta(child)
        if not meta:
            # Reconstruct minimum meta on the fly for legacy dirs
            meta = {
                "id": child.name,
                "createdAt": "",
                "label": "",
                "note": "",
                "isDraft": False,
                "files": [f.name for f in child.iterdir() if f.is_file()],
                "stats": _quick_stats(child),
            }
        elif "isDraft" not in meta:
            meta["isDraft"] = False
        out.append(meta)
    out.sort(key=lambda m: m.get("id", ""), reverse=True)
    return out


def switch_to(workspace_dir: Path, version_id: str,
               keep_safety_snapshot: bool = True) -> dict:
    """Replace the live workspace files with the contents of the named
    version. Before doing so, snapshot the *current* live state (so the
    user can always go back). Returns {"ok": True, "snapshotBefore": meta}.

    Raises ValueError if version_id is unknown.
    """
    workspace_dir = Path(workspace_dir)
    versions_root = _versions_root(workspace_dir)
    target = versions_root / version_id
    if not target.is_dir() or not _VERSION_DIR_RE.match(target.name):
        raise ValueError(f"version not found: {version_id}")

    safety_meta = None
    if keep_safety_snapshot:
        safety_meta = snapshot(
            workspace_dir,
            label="切换前",
            note=f"自动备份 - 切换到 {version_id} 之前",
        )

    # Replace each versioned file (atomic-ish: write side-by-side then rename)
    for fname in VERSIONED_FILES:
        src = target / fname
        dst = workspace_dir / fname
        if not src.exists():
            # the version doesn't have this file → remove from live too,
            # so live state matches the snapshot exactly
            if dst.exists():
                try:
                    dst.unlink()
                except OSError:
                    pass
            continue
        tmp = dst.with_suffix(dst.suffix + ".__switching__")
        shutil.copy2(src, tmp)
        tmp.replace(dst)

    return {"ok": True, "switchedTo": version_id, "snapshotBefore": safety_meta}


def delete(workspace_dir: Path, version_id: str) -> bool:
    """Remove a version dir. Returns True on success."""
    versions_root = _versions_root(workspace_dir)
    target = versions_root / version_id
    if not target.is_dir() or not _VERSION_DIR_RE.match(target.name):
        return False
    shutil.rmtree(target, ignore_errors=True)
    return True


def rename(workspace_dir: Path, version_id: str,
           new_label: str, new_note: str | None = None) -> dict | None:
    """Update the label (and optionally note) of an existing version.
    Returns the updated meta dict, or None if version_id not found.
    """
    versions_root = _versions_root(workspace_dir)
    target = versions_root / version_id
    if not target.is_dir() or not _VERSION_DIR_RE.match(target.name):
        return None
    meta = _read_meta(target)
    if not meta:
        return None
    meta["label"] = new_label.strip()
    if new_note is not None:
        meta["note"] = new_note.strip()
    _write_meta(target, meta)
    return meta


def _prune(versions_root: Path) -> None:
    """Keep only the newest MAX_VERSIONS dirs."""
    dirs = [c for c in versions_root.iterdir()
            if c.is_dir() and _VERSION_DIR_RE.match(c.name)]
    if len(dirs) <= MAX_VERSIONS:
        return
    dirs.sort(key=lambda p: p.name, reverse=True)
    for old in dirs[MAX_VERSIONS:]:
        shutil.rmtree(old, ignore_errors=True)
