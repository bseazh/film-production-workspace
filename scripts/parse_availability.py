"""Natural-language availability parser using the DeepSeek API.

Talks to DeepSeek's OpenAI-compatible /chat/completions endpoint via the
Python stdlib only — no third-party SDK required.

Takes a Chinese natural-language description of a role's availability
(e.g. "4月1日进组, 周六日不来, 5月20号婚礼要请假") and returns a list
of structured time segments.

Segment shape:
    {
      "id": "seg_<random>",
      "type": "in" | "leave_approved" | "leave_pending",
      "kind": "range" | "weekly",
      "start": "YYYY-MM-DD",
      "end":   "YYYY-MM-DD",
      "weekdays": [1-7]   (only when kind=weekly; ISO 1=Mon..7=Sun)
      "note": ""          (short human note)
    }

API key resolution order:
    1. Env var DEEPSEEK_API_KEY
    2. workspace/api_config.json → {"deepseek_api_key": "..."}

Status precedence for a given (role, date):
    1. date not in any `in` segment → 无档期 (✗)
    2. date in any `leave_pending`  → 待批请假 (○)
    3. date in any `leave_approved` → 已批请假 (●)
    4. else                         → 正常 (✓)
"""
from __future__ import annotations

import json
import os
import secrets
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path
from typing import Any


API_URL = "https://api.deepseek.com/chat/completions"
MODEL = "deepseek-chat"          # general chat model — fast, cheap, JSON-friendly
REQUEST_TIMEOUT = 30             # seconds

# DeepSeek SDK is just HTTPS — never unavailable on a working Python install.
AVAILABLE = True


SYSTEM_PROMPT = """你是一个中文日期/档期解析器,专门解析剧组演员的档期文字描述,并输出结构化 JSON。

你必须通过 `emit_segments` 工具返回结果。每条输入可能包含多个时段,每个时段输出一条 segment。
同时,如果文字中包含演员姓名、合同天数、合同周期、工时、休息时间等信息,也一并提取到对应字段。

segment 字段规范:
  • type:
      - "in"              → 进组/在组/可拍摄的档期窗口 (基础档期)
      - "leave_approved"  → 已批准的请假/不能拍的时段 (包含「周X不来」「休息」「固定不拍」这类)
      - "leave_pending"   → 待批准的请假申请 (用户用「想请/申请」「想请假」「打算」等词)
  • kind:
      - "range"           → 连续日期区间 (如 5月15-17号)
      - "weekly"          → 周内循环 (如 每周六日不来)
  • start / end: ISO 日期 YYYY-MM-DD。单天则 start==end
  • weekdays: 仅 kind=weekly 时必填。ISO 周日制:周一=1,周二=2,...,周日=7。多个写数组,如周六周日=[6,7]
  • note: 10 字内中文备注,说明原因 (如「婚礼」「赶戏」)

合同/演员信息提取规则:
  • actor: 演员/艺人姓名 (如「演员王一博」「艺人张三」)
  • gender: 性别。若文字中明确提到「男演员/女演员/男角/女角」或对此角色有性别相关称呼(如「他/她」「先生/女士」),输出"男"或"女";不确定就别输出
  • contractDays: 合同天数 (如「合同50天」「签了30天」)
  • contractStart / contractEnd: 合同周期起止日期 (如「合同周期3月31至5月20」)
  • workHours: 每日工时 (如「工时12小时」「每天工作10小时」)
  • restHours: 连续休息时间 (如「连续休息10小时」「休息不少于8小时」)
  • notes: 备注。原文里所有不能归到上述字段、也不属于具体时段(segments)的零碎补充信息,
           比如「化妆地点」「需要备一辆专车」「替身另定」「跨组协调」等。多条用「;」分隔。
           若没有这类信息就不输出该字段。

推理规则:
1. 若用户没给年份,用上下文中的「今天」推测年份
2. 「进组到X」「X到Y进组」→ type=in, kind=range, start=进组日, end=离组日
3. 「周X不来」「周X休息」→ type=leave_approved, kind=weekly, weekdays=[...]。start/end 应匹配该角色的 in 段(若不知则用项目拍摄窗口)
4. 「X到Y请假」「X到Y要拍戏」→ leave_approved 或 leave_pending,看语气:
   - 已决定: leave_approved (「要拍」「确定」「已批」「请假」)
   - 未决: leave_pending (「想」「申请」「打算」「可能要」「需要」)
5. 若文字里有多个独立时段,全部拆成独立 segment,不要合并
6. 「在组」期间默认是完整拍摄窗口,若没明说具体日期就用 shootStart..shootEnd
7. 不确定时宁可多拆 segment,不要丢信息
8. 合同周期的起止日期同时也是 in 段的 start/end (除非另有说明)

只返回 emit_segments 的 tool_call,不要返回任何额外文字。"""


TOOL_DEF = {
    "type": "function",
    "function": {
        "name": "emit_segments",
        "description": "Emit the parsed availability segments and optional contract metadata for a role.",
        "parameters": {
            "type": "object",
            "properties": {
                "segments": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "type": {"type": "string", "enum": ["in", "leave_approved", "leave_pending"]},
                            "kind": {"type": "string", "enum": ["range", "weekly"]},
                            "start": {"type": "string", "description": "YYYY-MM-DD"},
                            "end": {"type": "string", "description": "YYYY-MM-DD"},
                            "weekdays": {
                                "type": "array",
                                "items": {"type": "integer", "minimum": 1, "maximum": 7},
                            },
                            "note": {"type": "string"},
                        },
                        "required": ["type", "kind", "start", "end"],
                    },
                },
                "actor": {"type": "string", "description": "演员/艺人姓名"},
                "gender": {"type": "string", "enum": ["男", "女"], "description": "角色性别"},
                "contractDays": {"type": "integer", "description": "合同天数"},
                "contractStart": {"type": "string", "description": "合同起始日期 YYYY-MM-DD"},
                "contractEnd": {"type": "string", "description": "合同结束日期 YYYY-MM-DD"},
                "workHours": {"type": "number", "description": "每日工时(小时)"},
                "restHours": {"type": "number", "description": "连续休息时间(小时)"},
                "notes": {"type": "string", "description": "其它备注信息,多条用分号分隔"},
            },
            "required": ["segments"],
        },
    },
}


class ParserError(Exception):
    pass


# ---------------------------------------------------------------------------
# API key resolution
# ---------------------------------------------------------------------------

def _api_config_path() -> Path:
    from api_config import _LEGACY_CFG
    return _LEGACY_CFG


def _load_api_key(workspace_dir=None) -> str:
    from api_config import load_key
    return load_key("deepseek_api_key", workspace_dir)


def has_api_key(workspace_dir=None) -> bool:
    return bool(_load_api_key(workspace_dir))


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def _new_segment_id() -> str:
    return f"seg_{secrets.token_hex(4)}"


def _build_user_prompt(raw_text: str, role_name: str,
                       today: str, shoot_start: str, shoot_end: str) -> str:
    return (
        f"角色: {role_name}\n"
        f"今天日期: {today}\n"
        f"项目拍摄窗口: {shoot_start} 至 {shoot_end}\n\n"
        f"原始描述:\n{raw_text}\n\n"
        f"请调用 emit_segments 工具输出 segments。"
    )


def parse_availability(
    raw_text: str,
    role_name: str = "",
    today: str | None = None,
    shoot_start: str | None = None,
    shoot_end: str | None = None,
    workspace_dir=None,
) -> dict[str, Any]:
    """Parse availability text → dict with segments and optional metadata.

    Returns: {"segments": [...], "actor": ..., "contractDays": ..., ...}
    Raises ParserError on any failure. Caller surfaces the message in UI.
    """
    api_key = _load_api_key(workspace_dir)
    if not api_key:
        raise ParserError(
            "DeepSeek API key 未配置。"
            "请设置环境变量 DEEPSEEK_API_KEY,或在 workspace/api_config.json 写入 "
            '{"deepseek_api_key": "sk-..."}。'
        )
    raw_text = (raw_text or "").strip()
    if not raw_text:
        return []

    today = today or date.today().isoformat()
    shoot_start = shoot_start or today
    shoot_end = shoot_end or today

    user_prompt = _build_user_prompt(raw_text, role_name, today, shoot_start, shoot_end)

    body = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
        "tools": [TOOL_DEF],
        "tool_choice": {"type": "function", "function": {"name": "emit_segments"}},
        "temperature": 0,
        "max_tokens": 1024,
    }

    try:
        req = urllib.request.Request(
            API_URL,
            data=json.dumps(body).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        try:
            err_body = exc.read().decode("utf-8")
        except Exception:
            err_body = ""
        raise ParserError(f"DeepSeek API HTTP {exc.code}: {err_body[:200]}")
    except urllib.error.URLError as exc:
        raise ParserError(f"无法连接 DeepSeek API: {exc.reason}")
    except Exception as exc:
        raise ParserError(f"DeepSeek 请求失败: {exc}")

    result = _extract_result_from_payload(payload)
    result["segments"] = _normalize_segments(result.get("segments") or [])
    return result


def _extract_result_from_payload(payload: dict) -> dict:
    """Pluck the full tool call args out of an OpenAI-compatible chat completion."""
    try:
        choice = payload["choices"][0]
    except (KeyError, IndexError):
        raise ParserError(f"DeepSeek 响应缺少 choices: {str(payload)[:200]}")

    msg = choice.get("message", {})
    tool_calls = msg.get("tool_calls") or []
    for call in tool_calls:
        fn = (call or {}).get("function", {})
        if fn.get("name") != "emit_segments":
            continue
        args_text = fn.get("arguments", "")
        if not args_text:
            continue
        try:
            args = json.loads(args_text)
        except json.JSONDecodeError as exc:
            raise ParserError(f"emit_segments 参数解析失败: {exc} — {args_text[:200]}")
        return args

    # Fallback: model returned a JSON blob in content instead of a tool call
    content = (msg.get("content") or "").strip()
    if content:
        try:
            blob = json.loads(content)
            if isinstance(blob, dict) and "segments" in blob:
                return blob
            if isinstance(blob, list):
                return {"segments": blob}
        except json.JSONDecodeError:
            pass

    raise ParserError("DeepSeek 未返回 emit_segments 工具调用,也未能从内容里提取 JSON。")


def _normalize_segments(raw_segments: list[dict]) -> list[dict]:
    """Validate/normalize segments and assign IDs."""
    cleaned: list[dict] = []
    for seg in raw_segments or []:
        if not isinstance(seg, dict):
            continue
        t = seg.get("type")
        k = seg.get("kind")
        if t not in {"in", "leave_approved", "leave_pending"}:
            continue
        if k not in {"range", "weekly"}:
            continue
        start = seg.get("start") or ""
        end = seg.get("end") or start
        if not _looks_like_iso_date(start) or not _looks_like_iso_date(end):
            continue
        out: dict[str, Any] = {
            "id": _new_segment_id(),
            "type": t,
            "kind": k,
            "start": start,
            "end": end,
            "note": (seg.get("note") or "").strip()[:40],
        }
        if k == "weekly":
            wd = seg.get("weekdays") or []
            out["weekdays"] = sorted({int(x) for x in wd if isinstance(x, int) and 1 <= x <= 7})
            if not out["weekdays"]:
                continue
        cleaned.append(out)
    return cleaned


def _looks_like_iso_date(s: str) -> bool:
    if not isinstance(s, str) or len(s) != 10:
        return False
    try:
        date.fromisoformat(s)
        return True
    except ValueError:
        return False
