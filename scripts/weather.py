"""Weather lookup for the film production workspace.

Two sources, chosen by date:
  - Amap weather (高德)     — 预报：今天 + 未来 3 天
  - QWeather V7 historical — 实际：过去 ~10 天

Venue resolution (必须有"实拍地"字符串):
  Amap POI text search → (lon, lat, adcode) with strict-ish name validation
  to reject accidental fuzzy hits like "华美空间" → "菲特空间".

Config:
  workspace/api_config.json
    - amap_api_key      (required for POI + forecast)
    - qweather_api_key  (required for historical)
    - qweather_host     (required — project-specific host like
                         xxx.re.qweatherapi.com, mandated by QWeather since 2024)

Public entry point:
    lookup_weather(venue: str, iso_date: str, workspace_dir: Path) -> dict

Returned shape (success):
    {
      "ok": True,
      "kind": "forecast" | "historical",
      "date": "2026-05-07",
      "venue": {
        "query": "锅炉咖啡",
        "name": "锅炉房(阜成门外大街小区店)",
        "address": "阜成门外大街3号院瑞祥宾馆向前5米",
        "adcode": "110102",
        "location": "116.349011,39.922771",
        "cityname": "北京市", "adname": "西城区",
      },
      "summary": "晴/多云 26°/13° 北风 1-3级",
      "dayweather":"晴", "nightweather":"多云",
      "daytemp":26,  "nighttemp":13,
      "wind":"北", "power":"1-3",
    }

On any failure:
    {"ok": False, "reason": "<human-readable zh>"}
"""
from __future__ import annotations

import gzip
import io
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

from api_config import load_config as _api_load_config

REQUEST_TIMEOUT = 10


# ---------------------------------------------------------------------------
# Low-level HTTP helpers
# ---------------------------------------------------------------------------

def _http_json(url: str, headers: dict | None = None) -> dict:
    """GET a JSON endpoint, auto-handling gzip. Returns parsed dict. On HTTP
    error, returns {'_http_error': code, ...}."""
    req = urllib.request.Request(url, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as r:
            raw = r.read()
            if r.headers.get("Content-Encoding") == "gzip":
                raw = gzip.GzipFile(fileobj=io.BytesIO(raw)).read()
            return json.loads(raw)
    except urllib.error.HTTPError as e:
        raw = e.read()
        if e.headers.get("Content-Encoding") == "gzip":
            try:
                raw = gzip.GzipFile(fileobj=io.BytesIO(raw)).read()
            except Exception:
                pass
        try:
            body = json.loads(raw)
        except Exception:
            body = {"_body": raw.decode("utf-8", errors="replace")}
        body["_http_error"] = e.code
        return body
    except urllib.error.URLError as e:
        return {"_url_error": str(e.reason)}


def _load_config(workspace_dir: Path) -> dict:
    return _api_load_config(workspace_dir)


# ---------------------------------------------------------------------------
# Venue → (location, adcode) via Amap POI
# ---------------------------------------------------------------------------

def _longest_substring_match(query: str, name: str) -> str:
    """Return the longest common ≥2-char substring of query inside name, or ''."""
    best = ""
    for L in range(len(query), 1, -1):
        for i in range(len(query) - L + 1):
            sub = query[i : i + L]
            if sub in name and len(sub) > len(best):
                best = sub
                break
        if best:
            return best
    return ""


def _strict_match(query: str, name: str) -> bool:
    """A POI is 'truly a match' if:
       - the query appears verbatim in the name (best case), OR
       - the longest common substring is ≥ 60% of the query length AND ≥ 3 chars.

    Rejects accidental hits like ('华美空间' → '菲特空间') that share only '空间'.
    """
    name = name or ""
    if not query:
        return False
    if query in name:
        return True
    sub = _longest_substring_match(query, name)
    if not sub:
        return False
    # Require meaningful overlap: at least 60% of query length, and at least 3 chars.
    if len(sub) >= max(3, int(len(query) * 0.6)):
        return True
    return False


def _geocode_address(amap_key: str, address: str, city: str = "") -> dict | None:
    """Fallback: resolve a street address via Amap geocoding API (/v3/geocode/geo).
    Returns {ok, query, name, address, location, ...} or None on miss."""
    params = {"key": amap_key, "address": address}
    if city:
        params["city"] = city
    qs = urllib.parse.urlencode(params)
    d = _http_json(f"https://restapi.amap.com/v3/geocode/geo?{qs}")
    if d.get("status") != "1":
        return None
    geocodes = d.get("geocodes") or []
    if not geocodes:
        return None
    g = geocodes[0]
    loc = g.get("location") or ""
    if not loc or loc == "[]":
        return None
    return {
        "ok": True,
        "query": address,
        "name": g.get("formatted_address") or address,
        "address": g.get("formatted_address") or address,
        "location": loc,
        "adcode": g.get("adcode") or "",
        "cityname": g.get("city") or "",
        "adname": g.get("district") or "",
    }


def resolve_venue(
    amap_key: str, query: str, hint_city: str = ""
) -> dict:
    """Resolve a venue string to a POI. Returns
        {ok: True, name, address, location, adcode, cityname, adname, matched}
    or {ok: False, reason}.
    """
    if not query or not query.strip():
        return {"ok": False, "reason": "实拍地不能为空"}
    # Strip trailing "、" comma-separated extras: Excel often had
    # "锅炉咖啡、 华美空间外停车场" — take the first segment for geocoding.
    first = re.split(r"[、，,；;]", query, maxsplit=1)[0].strip()
    if not first:
        first = query.strip()

    # Handle "区域 · 地点名" pattern (e.g. "湖里区 · 锅炉咖啡(联发华美空间店)")
    # Use the part after · as the search keyword, and the part before as city hint.
    district_hint = hint_city
    if "·" in first or "·" in first:
        parts = re.split(r"\s*[··]\s*", first, maxsplit=1)
        if len(parts) == 2 and parts[1].strip():
            district_hint = district_hint or parts[0].strip()
            first = parts[1].strip()

    # Extract district prefix: "思明区XXX" → district_hint="思明区", search on "XXX"
    if not district_hint:
        m = re.match(r"^([一-鿿]{2,4}[区县市])\s*(.+)$", first)
        if m and len(m.group(2)) >= 2:
            district_hint = m.group(1)
            first = m.group(2)

    # Strip parenthetical suffixes for cleaner POI matching
    # e.g. "锅炉咖啡(联发华美空间店)" → search "锅炉咖啡" first, fallback to full
    search_name = re.sub(r"[（(].+?[）)]$", "", first).strip() or first

    params = {
        "key": amap_key, "keywords": search_name,
        "offset": 5, "extensions": "all",
    }
    if district_hint:
        params["city"] = district_hint
        params["citylimit"] = "true"
    qs = urllib.parse.urlencode(params)
    d = _http_json(f"https://restapi.amap.com/v3/place/text?{qs}")

    if d.get("_http_error"):
        return {"ok": False, "reason": f"高德 POI 接口错误 HTTP {d['_http_error']}"}
    if d.get("status") != "1":
        return {"ok": False, "reason": f"高德 POI: {d.get('info') or '未知错误'}"}

    pois = d.get("pois") or []

    for p in (pois or []):
        name = p.get("name") or ""
        if _strict_match(search_name, name) or _strict_match(first, name):
            return {
                "ok": True,
                "query": first,
                "name": name,
                "address": p.get("address") or "",
                "location": p.get("location") or "",
                "adcode": p.get("adcode") or "",
                "cityname": p.get("cityname") or "",
                "adname": p.get("adname") or "",
                "matched": _longest_substring_match(search_name, name) or search_name,
            }

    # Fallback: if the top POI is in the same district, accept it
    if pois:
        top = pois[0]
        top_adname = top.get("adname") or ""
        if district_hint and district_hint in top_adname:
            return {
                "ok": True,
                "query": first,
                "name": top.get("name") or "",
                "address": top.get("address") or "",
                "location": top.get("location") or "",
                "adcode": top.get("adcode") or "",
                "cityname": top.get("cityname") or "",
                "adname": top_adname,
                "matched": search_name,
            }

    # Fallback 2: try Amap geocoding API for street addresses
    # (e.g. "杏林路月美池公园旁公路", "深田路老报社大厦")
    geo_result = _geocode_address(amap_key, query.strip(), district_hint)
    if geo_result and geo_result.get("ok"):
        return geo_result

    if pois:
        sample = [p.get("name") for p in pois[:3]]
        return {
            "ok": False,
            "reason": f"『{search_name}』在高德 POI 中没有足够匹配（候选: {', '.join(filter(None, sample))}）。"
                      f"请改用更标准的地点名。",
        }
    return {"ok": False, "reason": f"搜不到『{search_name}』这个地点"}


# ---------------------------------------------------------------------------
# Weather forecast — QWeather /v7/weather/7d
# ---------------------------------------------------------------------------
# We use QWeather (和风) for forecasts too, not Amap, so 预报/真实 share one
# data source and tone. Free plan gives 7 forecast days which easily covers
# the common "前一天预览" use case.

def qweather_forecast(qw_key: str, qw_host: str, location_id: str, iso_date: str) -> dict:
    """Return the forecast for iso_date if present in QWeather's 7-day window.
    On miss returns {ok: False, reason}."""
    qs = urllib.parse.urlencode({"location": location_id})
    url = f"https://{qw_host}/v7/weather/7d?{qs}"
    d = _http_json(url, headers={"X-QW-Api-Key": qw_key})
    if d.get("_http_error"):
        return {"ok": False, "reason": f"和风预报 HTTP {d['_http_error']}"}
    if d.get("code") != "200":
        return {"ok": False, "reason": f"和风预报: code {d.get('code')}"}
    daily = d.get("daily") or []
    for c in daily:
        if c.get("fxDate") == iso_date:
            return {
                "ok": True,
                "kind": "forecast",
                "date": iso_date,
                "dayweather":   c.get("textDay") or "",
                "nightweather": c.get("textNight") or "",
                "daytemp":   _maybe_int(c.get("tempMax")),
                "nighttemp": _maybe_int(c.get("tempMin")),
                "daywind":   c.get("windDirDay") or "",
                "nightwind": c.get("windDirNight") or "",
                "daypower":  c.get("windScaleDay") or "",
                "nightpower": c.get("windScaleNight") or "",
                "summary": _summarize(c.get("textDay"), c.get("textNight"),
                                      c.get("tempMax"), c.get("tempMin"),
                                      c.get("windDirDay"), c.get("windScaleDay")),
            }
    return {"ok": False,
            "reason": f"和风只提供未来 7 天的预报，{iso_date} 不在其中"}


# ---------------------------------------------------------------------------
# Amap weather forecast (legacy — kept as fallback, unused by default)
# ---------------------------------------------------------------------------

def amap_forecast(amap_key: str, adcode: str, iso_date: str) -> dict:
    """Return the forecast cast for iso_date if present in Amap's 4-day window.
    On miss returns {ok: False, reason}."""
    qs = urllib.parse.urlencode({"key": amap_key, "city": adcode, "extensions": "all"})
    d = _http_json(f"https://restapi.amap.com/v3/weather/weatherInfo?{qs}")

    if d.get("_http_error"):
        return {"ok": False, "reason": f"高德天气接口错误 HTTP {d['_http_error']}"}
    if d.get("status") != "1":
        return {"ok": False, "reason": f"高德天气: {d.get('info') or '未知错误'}"}
    casts = ((d.get("forecasts") or [{}])[0]).get("casts") or []
    for c in casts:
        if c.get("date") == iso_date:
            return {
                "ok": True,
                "kind": "forecast",
                "date": iso_date,
                "dayweather":   c.get("dayweather") or "",
                "nightweather": c.get("nightweather") or "",
                "daytemp":   _maybe_int(c.get("daytemp")),
                "nighttemp": _maybe_int(c.get("nighttemp")),
                "daywind":   c.get("daywind") or "",
                "nightwind": c.get("nightwind") or "",
                "daypower":  c.get("daypower") or "",
                "nightpower": c.get("nightpower") or "",
                "summary": _summarize(c.get("dayweather"), c.get("nightweather"),
                                      c.get("daytemp"), c.get("nighttemp"),
                                      c.get("daywind"), c.get("daypower")),
            }
    return {"ok": False, "reason": f"高德只提供今天起 4 天的预报，{iso_date} 不在其中"}


# ---------------------------------------------------------------------------
# QWeather V7 historical (past ~10 days)
# ---------------------------------------------------------------------------

def qweather_locationid(qw_key: str, qw_host: str, lon_lat: str) -> dict:
    """Round lon,lat to 2 decimals (QWeather requirement) and resolve to a
    LocationID via the GeoAPI."""
    try:
        lon_s, lat_s = lon_lat.split(",")
        lon, lat = round(float(lon_s), 2), round(float(lat_s), 2)
    except Exception:
        return {"ok": False, "reason": f"坐标格式不对: {lon_lat!r}"}
    qs = urllib.parse.urlencode({"location": f"{lon},{lat}", "range": "cn"})
    url = f"https://{qw_host}/geo/v2/city/lookup?{qs}"
    d = _http_json(url, headers={"X-QW-Api-Key": qw_key})
    if d.get("_http_error"):
        return {"ok": False, "reason": f"和风 GeoAPI HTTP {d['_http_error']}"}
    if d.get("code") != "200":
        return {"ok": False, "reason": f"和风 GeoAPI: {d.get('code')} {d.get('error', {}).get('detail') or ''}"}
    hits = d.get("location") or []
    if not hits:
        return {"ok": False, "reason": f"和风没找到坐标 {lon},{lat} 对应的区县"}
    first = hits[0]
    return {"ok": True, "id": first.get("id"), "name": first.get("name"),
            "adm1": first.get("adm1"), "adm2": first.get("adm2")}


def qweather_historical(qw_key: str, qw_host: str, location_id: str, iso_date: str) -> dict:
    """Fetch V7 historical weather for a specific date (YYYY-MM-DD).
    Free tier covers ~10 past days."""
    yyyymmdd = iso_date.replace("-", "")
    qs = urllib.parse.urlencode({"location": location_id, "date": yyyymmdd})
    url = f"https://{qw_host}/v7/historical/weather?{qs}"
    d = _http_json(url, headers={"X-QW-Api-Key": qw_key})
    if d.get("_http_error"):
        err = (d.get("error") or {})
        # Map common codes to user-friendly Chinese
        detail = err.get("detail") or d.get("_body") or "请求失败"
        ibad = err.get("invalidParams") or []
        if "date" in ibad:
            return {"ok": False, "reason": f"和风只保留最近 ~10 天的历史天气，{iso_date} 超范围"}
        return {"ok": False, "reason": f"和风历史天气 HTTP {d['_http_error']}: {detail}"}
    if d.get("code") != "200":
        return {"ok": False, "reason": f"和风历史天气: code {d.get('code')}"}
    daily = d.get("weatherDaily") or {}
    hourly = d.get("weatherHourly") or []
    # Pick a representative noon / day weather from hourly if present
    day_text, night_text = "", ""
    for h in hourly:
        t = h.get("time") or ""
        hr = t[11:13] if len(t) >= 13 else ""
        if hr == "14" and not day_text:
            day_text = h.get("text") or ""
        if hr == "22" and not night_text:
            night_text = h.get("text") or ""
    # Get dominant wind
    wind_dir, wind_scale = "", ""
    if hourly:
        mid = hourly[len(hourly) // 2]
        wind_dir = mid.get("windDir") or ""
        wind_scale = mid.get("windScale") or ""
    return {
        "ok": True,
        "kind": "historical",
        "date": iso_date,
        "dayweather":   day_text,
        "nightweather": night_text,
        "daytemp":   _maybe_int(daily.get("tempMax")),
        "nighttemp": _maybe_int(daily.get("tempMin")),
        "daywind":  wind_dir,
        "nightwind": wind_dir,
        "daypower":  wind_scale,
        "nightpower": wind_scale,
        "summary": _summarize(day_text, night_text,
                              daily.get("tempMax"), daily.get("tempMin"),
                              wind_dir, wind_scale),
    }


# ---------------------------------------------------------------------------
# Formatting helpers
# ---------------------------------------------------------------------------

def _maybe_int(x: Any) -> int | None:
    if x is None or x == "":
        return None
    try:
        return int(float(x))
    except (TypeError, ValueError):
        return None


def _summarize(dayw, nightw, dayt, nightt, wind, power) -> str:
    """Produce one-line Chinese summary: '多云/晴 25°/14° 北风 1-3级'."""
    w = (dayw or "").strip()
    nw = (nightw or "").strip()
    weather = w if w == nw or not nw else f"{w}/{nw}"
    t_parts = []
    if dayt not in (None, ""):
        t_parts.append(f"{int(float(dayt))}°")
    if nightt not in (None, "") and str(nightt) != str(dayt):
        t_parts.append(f"{int(float(nightt))}°")
    temp = "/".join(t_parts)
    wind_s = (wind or "").strip()
    power_s = (power or "").strip()
    wind_full = ""
    if wind_s:
        wind_full = wind_s if wind_s.endswith("风") else f"{wind_s}风"
        if power_s:
            wind_full += f" {power_s}级"
    chunks = [c for c in (weather, temp, wind_full) if c]
    return " ".join(chunks)


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def lookup_weather(venue: str, iso_date: str, workspace_dir: Path,
                    mode: str = "auto") -> dict:
    """Main dispatcher.

    mode:
      "auto"      — decide by iso_date vs today
      "forecast"  — force Amap forecast
      "historical"— force QWeather historical
    """
    if not venue or not venue.strip():
        return {"ok": False, "reason": "实拍地为空 — 请先填写拍摄地点后再刷新天气"}
    if not iso_date or not re.match(r"^\d{4}-\d{2}-\d{2}$", iso_date):
        return {"ok": False, "reason": "日期为空或格式不对 — 请先填写拍摄日期后再刷新天气"}

    cfg = _load_config(workspace_dir)
    amap_key = cfg.get("amap_api_key", "")
    qw_key = cfg.get("qweather_api_key", "")
    qw_host = cfg.get("qweather_host", "")
    if not amap_key:
        return {"ok": False, "reason": "未配置 amap_api_key（写到 workspace/api_config.json）"}

    # Step 1 — venue → (location, adcode)
    # Check geocode cache first (populated when user picks a POI from search)
    cache_path = Path(workspace_dir) / "geocode_cache.json"
    v = None
    if cache_path.exists():
        try:
            cache = json.loads(cache_path.read_text(encoding="utf-8"))
            cached = cache.get(venue.strip())
            if cached and cached.get("ok") and cached.get("location"):
                v = {
                    "ok": True,
                    "query": venue.strip(),
                    "name": cached.get("name") or venue.strip(),
                    "address": cached.get("address") or "",
                    "location": cached["location"],
                    "adcode": cached.get("adcode") or "",
                    "cityname": cached.get("cityname") or "",
                    "adname": cached.get("adname") or "",
                }
        except Exception:
            pass
    if not v:
        v = resolve_venue(amap_key, venue)
    if not v.get("ok"):
        return v

    # Step 2 — choose source
    if mode == "auto":
        today = date.today().isoformat()
        if iso_date < today:
            mode = "historical"
        else:
            mode = "forecast"

    # Both forecast & historical now route through QWeather for unified
    # data + tone. We only need Amap for POI→coords resolution.
    if not qw_key or not qw_host:
        return {
            "ok": False,
            "reason": "未配置和风天气 (需要 qweather_api_key + qweather_host)",
        }
    loc_id = qweather_locationid(qw_key, qw_host, v["location"])
    if not loc_id.get("ok"):
        return {"ok": False, "reason": loc_id["reason"]}

    if mode == "forecast":
        r = qweather_forecast(qw_key, qw_host, loc_id["id"], iso_date)
    else:
        r = qweather_historical(qw_key, qw_host, loc_id["id"], iso_date)

    if not r.get("ok"):
        return r
    r["venue"] = v
    return r


def has_full_config(workspace_dir: Path) -> dict:
    """For the status bar."""
    cfg = _load_config(workspace_dir)
    return {
        "amap":    bool(cfg.get("amap_api_key")),
        "qweather": bool(cfg.get("qweather_api_key") and cfg.get("qweather_host")),
    }
