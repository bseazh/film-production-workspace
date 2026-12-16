"""Amap driving directions — distance + duration between two points.

Public:
    drive(amap_key, origin_lonlat, dest_lonlat) -> {
        ok, distance_km, duration_minutes, raw
    }

`origin_lonlat` and `dest_lonlat` are "lon,lat" strings, matching what
weather.py / amap POI search returns.
"""
from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any


def drive(amap_key: str, origin_lonlat: str, dest_lonlat: str) -> dict:
    if not origin_lonlat or not dest_lonlat:
        return {"ok": False, "reason": "起点或终点坐标为空"}
    qs = urllib.parse.urlencode({
        "key": amap_key,
        "origin": origin_lonlat,
        "destination": dest_lonlat,
        "extensions": "base",
    })
    url = f"https://restapi.amap.com/v3/direction/driving?{qs}"
    try:
        with urllib.request.urlopen(url, timeout=10) as r:
            d = json.loads(r.read())
    except urllib.error.HTTPError as e:
        return {"ok": False, "reason": f"高德路径接口 HTTP {e.code}"}
    except urllib.error.URLError as e:
        return {"ok": False, "reason": f"网络错误: {e.reason}"}

    if d.get("status") != "1":
        return {"ok": False, "reason": f"高德路径: {d.get('info') or '未知错误'}"}

    paths = (d.get("route") or {}).get("paths") or []
    if not paths:
        return {"ok": False, "reason": "高德返回了空路径"}
    p0 = paths[0]
    try:
        dist_m = int(p0.get("distance", 0))
        dur_s = int(p0.get("duration", 0))
    except (TypeError, ValueError):
        return {"ok": False, "reason": "高德返回值格式异常"}

    return {
        "ok": True,
        "distance_km":      round(dist_m / 1000, 1),
        "duration_minutes": round(dur_s / 60),
    }
