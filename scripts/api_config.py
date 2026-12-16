"""Unified API key loader for all scripts.

Priority order for each key:
  1. Environment variable (e.g. DEEPSEEK_API_KEY)
  2. workspace_dir/api_config.json  (caller-supplied, the real project workspace)
  3. <skill_root>/api_config.json   (skill 根目录模板，新工作区未复制时的兜底)
  4. <skill_root>/workspace/api_config.json  (legacy fallback)

Usage:
    from api_config import load_key, load_config

    key = load_key("deepseek_api_key", workspace_dir=workspace_dir)
    cfg = load_config(workspace_dir)
"""
from __future__ import annotations

import json
import os
from pathlib import Path

_SKILL_DIR = Path(__file__).resolve().parent.parent
_SKILL_ROOT_CFG = _SKILL_DIR / "api_config.json"          # skill 根目录模板
_LEGACY_CFG     = _SKILL_DIR / "workspace" / "api_config.json"  # 旧路径兼容

_ENV_VARS = {
    "deepseek_api_key": "DEEPSEEK_API_KEY",
    "doubao_api_key":   "DOUBAO_API_KEY",
    "amap_api_key":     "AMAP_API_KEY",
    "qweather_api_key": "QWEATHER_API_KEY",
}


def load_config(workspace_dir: Path | str | None = None) -> dict:
    """Load api_config.json, trying workspace_dir first then skill root then legacy path."""
    candidates: list[Path] = []
    if workspace_dir:
        candidates.append(Path(workspace_dir) / "api_config.json")
    candidates.append(_SKILL_ROOT_CFG)
    candidates.append(_LEGACY_CFG)

    for path in candidates:
        if path.exists():
            try:
                return json.loads(path.read_text(encoding="utf-8"))
            except Exception:
                pass
    return {}


def load_key(key_name: str, workspace_dir: Path | str | None = None) -> str:
    """Return the API key value, checking env var then config file."""
    env_var = _ENV_VARS.get(key_name, key_name.upper())
    val = os.environ.get(env_var, "").strip()
    if val:
        return val
    cfg = load_config(workspace_dir)
    return str(cfg.get(key_name, "") or "").strip()


def has_key(key_name: str, workspace_dir: Path | str | None = None) -> bool:
    return bool(load_key(key_name, workspace_dir))
