"""WorkspaceContext — single source of truth for the active workspace path.

All Flask routes access workspace paths through a shared WorkspaceContext
instance, eliminating the closure/parameter confusion that caused the
'PosixPath is not callable' bug.
"""
from __future__ import annotations

import json
from pathlib import Path

from workspace_common import write_json


def _empty_role_schedule() -> dict:
    return {"roles": []}


def _empty_view_styles() -> dict:
    return {
        "byScene": {}, "byRole": {}, "bigPlan": {},
        "production": {}, "hideStatusSuffix": False,
    }


class WorkspaceContext:
    """Holds the active workspace path and exposes typed path accessors.

    Hot-switching is done via switch(new_path), which updates the internal
    reference and persists the choice to .active_project.
    """

    def __init__(self, initial_workspace_dir: Path) -> None:
        self._path = Path(initial_workspace_dir).resolve()
        self._init_from_active_project()
        self._ensure_workspace(self._path)

    # ------------------------------------------------------------------
    # Path accessors — always reflect the current active workspace
    # ------------------------------------------------------------------

    @property
    def path(self) -> Path:
        return self._path

    def master_path(self)           -> Path: return self._path / "master.json"
    def profile_path(self)          -> Path: return self._path / "profile.json"
    def schedule_path(self)         -> Path: return self._path / "schedule.json"
    def role_schedule_path(self)    -> Path: return self._path / "role_schedule.json"
    def view_styles_path(self)      -> Path: return self._path / "view_styles.json"
    def production_reports_path(self) -> Path: return self._path / "production_reports.json"
    def location_status_path(self)  -> Path: return self._path / "location_status.json"
    def exports_dir(self)           -> Path: return self._path / "exports"
    def day_reports_dir(self)       -> Path: return self._path / "uploads" / "day_reports"
    def api_config_path(self)       -> Path: return self._path / "api_config.json"

    # Convenience: Film_output root (two levels up from workspace/)
    def film_output_dir(self) -> Path:
        return self._path.parent.parent

    def active_project_file(self) -> Path:
        return self.film_output_dir() / ".active_project"

    # ------------------------------------------------------------------
    # Hot-switch
    # ------------------------------------------------------------------

    def switch(self, new_path: Path) -> None:
        """Switch to a new workspace directory and persist the choice."""
        new_path = Path(new_path).resolve()
        self._path = new_path
        self._ensure_workspace(new_path)
        self._persist_active_project(new_path)

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _init_from_active_project(self) -> None:
        """On startup, prefer .active_project over the CLI arg if valid."""
        try:
            ap_file = self.active_project_file()
            if ap_file.exists():
                data = json.loads(ap_file.read_text(encoding="utf-8"))
                ap_path = Path(data.get("activeWorkspacePath", ""))
                if (ap_path / "master.json").exists():
                    self._path = ap_path.resolve()
        except Exception:
            pass

    def _ensure_workspace(self, path: Path) -> None:
        """Lazy-init missing files and directories in a workspace."""
        path.mkdir(parents=True, exist_ok=True)
        rs = path / "role_schedule.json"
        vs = path / "view_styles.json"
        pr = path / "production_reports.json"
        if not rs.exists():
            write_json(rs, _empty_role_schedule())
        if not vs.exists():
            write_json(vs, _empty_view_styles())
        if not pr.exists():
            write_json(pr, {})
        (path / "exports").mkdir(parents=True, exist_ok=True)
        (path / "uploads" / "day_reports").mkdir(parents=True, exist_ok=True)

    def _persist_active_project(self, path: Path) -> None:
        try:
            ap_file = self.active_project_file()
            ap_file.write_text(
                json.dumps({"activeWorkspacePath": str(path)}, ensure_ascii=False),
                encoding="utf-8",
            )
        except Exception:
            pass
