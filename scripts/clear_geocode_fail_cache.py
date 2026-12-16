"""Clear stale failed geocode cache entries.

This keeps successful map coordinates and removes only entries shaped like
{"ok": false, ...}. The map can resolve those addresses again next time.
"""
from __future__ import annotations

import json
import shutil
from datetime import datetime
from pathlib import Path


SKILL_DIR = Path(__file__).resolve().parents[1]
WORKSPACE_DIR = SKILL_DIR / "workspace"
CACHE_PATH = WORKSPACE_DIR / "geocode_cache.json"


def main() -> int:
    print()
    print("地图旧失败缓存清理")
    print("-" * 32)
    print(f"缓存文件: {CACHE_PATH}")

    if not CACHE_PATH.exists():
        print("没有找到 geocode_cache.json，不需要清理。")
        return 0

    try:
        cache = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"读取缓存失败: {exc}")
        return 1

    if not isinstance(cache, dict):
        print("缓存格式不是对象，为安全起见没有修改。")
        return 1

    failed_keys = [
        key for key, value in cache.items()
        if isinstance(value, dict) and value.get("ok") is False
    ]

    if not failed_keys:
        print(f"共有 {len(cache)} 条缓存，没有旧失败项。")
        return 0

    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_path = CACHE_PATH.with_name(f"geocode_cache.bak_clear_failures_{stamp}.json")
    shutil.copy2(CACHE_PATH, backup_path)

    cleaned = {
        key: value for key, value in cache.items()
        if key not in set(failed_keys)
    }
    CACHE_PATH.write_text(
        json.dumps(cleaned, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    print(f"已清理旧失败项: {len(failed_keys)} 条")
    print(f"保留成功缓存: {len(cleaned)} 条")
    print(f"备份文件: {backup_path}")
    print()
    print("被清理的地址:")
    for key in failed_keys[:30]:
        print(f"  - {key}")
    if len(failed_keys) > 30:
        print(f"  ... 还有 {len(failed_keys) - 30} 条")
    print()
    print("完成。下次打开地图时，这些地址会重新向高德解析。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
