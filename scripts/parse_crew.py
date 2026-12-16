"""Natural-language crew/departure parser using the DeepSeek API.

Input: a blob of Chinese text pasted by the user — typically a call-sheet
style banner listing crew roles + names + phones, and/or departure times.

Output:
    {
      "crew":       [{"role": str, "name": str, "phone": str}, ...],
      "departures": [{"group": str, "time": str}, ...],
      "notes":      "free-form residual text"
    }

Each list may be empty. Returns partial data on best-effort; raises only when
the network/API call itself fails, so the UI can always render what we got.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any


API_URL = "https://api.deepseek.com/chat/completions"
MODEL = "deepseek-chat"
REQUEST_TIMEOUT = 30


class CrewParseError(Exception):
    pass


SYSTEM_PROMPT = """你是一个中文剧组通告文字解析器。用户会粘贴一段剧组通告里
的文字(可能包含剧组主创名单、出发时间安排、杂项备注),你的任务是抽取为结构化 JSON。

通过 `emit_crew` 工具输出结果。输出字段规范:

crew: 一组 {role, name, phone} 对象,覆盖粘贴文本中提到的所有职务+人名+电话。
  - role: 职务中文描述,例如 "导演"、"执行导演"、"现场副导演"、"摄影指导"、"美术指导"、"造型指导"、"DIT"、"制片" 等。保持原文写法。
  - name: 姓名。如果同一职务多人并列(如 "灯光师: 张三、李四"),每人输出一条记录,role 相同。
  - phone: 手机号码,原文中出现才填,否则留空字符串。

departures: 一组 {group, time} 对象,描述剧组不同组别/工种的出发时间。
  - group: 例如 "导演"、"大队"、"摄影组"、"美术组"、"造型组"、"视效"、"演员" 等。保持原文。
  - time: 24 小时制 HH:MM。如果原文是 "早 8:15" 输出 "08:15"。没时间就跳过。

notes: 无法归类的一小段备注(如特殊说明),不要重复前两部分的内容。没有就空字符串。

约束:
  - 宁可漏也不要编造。文中没有出现的人/时间不要凭空添加。
  - 电话必须是文本里真实出现的数字串(10-11 位数字),不要伪造。
  - role/group 字段保持简洁,不要带冒号、破折号、多余的括号。
"""


TOOL_DEF = {
    "type": "function",
    "function": {
        "name": "emit_crew",
        "description": "输出解析后的剧组主创 + 出发时间列表",
        "parameters": {
            "type": "object",
            "properties": {
                "crew": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "role":  {"type": "string", "description": "职务名称"},
                            "name":  {"type": "string", "description": "姓名"},
                            "phone": {"type": "string", "description": "手机号,没有则空串"},
                        },
                        "required": ["role", "name"],
                    },
                },
                "departures": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "group": {"type": "string", "description": "组别/工种"},
                            "time":  {"type": "string", "description": "HH:MM"},
                        },
                        "required": ["group", "time"],
                    },
                },
                "notes": {"type": "string"},
            },
            "required": ["crew", "departures"],
        },
    },
}


def _api_config_path() -> Path:
    from api_config import _LEGACY_CFG
    return _LEGACY_CFG


def _load_api_key(workspace_dir=None) -> str:
    from api_config import load_key
    return load_key("deepseek_api_key", workspace_dir)


def has_api_key(workspace_dir=None) -> bool:
    return bool(_load_api_key(workspace_dir))


def _clean_phone(s: str) -> str:
    s = (s or "").strip()
    digits = "".join(ch for ch in s if ch.isdigit())
    if 10 <= len(digits) <= 11:
        return digits
    return ""


def _normalize(result: dict) -> dict[str, Any]:
    crew_raw = result.get("crew") or []
    deps_raw = result.get("departures") or []
    crew: list[dict] = []
    for c in crew_raw:
        if not isinstance(c, dict):
            continue
        role = (c.get("role") or "").strip()
        name = (c.get("name") or "").strip()
        if not role and not name:
            continue
        crew.append({
            "role": role,
            "name": name,
            "phone": _clean_phone(c.get("phone") or ""),
        })
    deps: list[dict] = []
    for d in deps_raw:
        if not isinstance(d, dict):
            continue
        group = (d.get("group") or "").strip()
        time = (d.get("time") or "").strip()
        if not group or not time:
            continue
        deps.append({"group": group, "time": time})
    return {
        "crew": crew,
        "departures": deps,
        "notes": (result.get("notes") or "").strip(),
    }


def parse_crew(raw_text: str, workspace_dir=None) -> dict[str, Any]:
    """Parse crew/departure text via DeepSeek → structured dict.

    Raises CrewParseError on network/API failure. Returns best-effort
    structure on success (any of crew/departures may be empty).
    """
    api_key = _load_api_key(workspace_dir)
    if not api_key:
        raise CrewParseError(
            "DeepSeek API key 未配置。请设置环境变量 DEEPSEEK_API_KEY 或在 "
            'workspace/api_config.json 写入 {"deepseek_api_key": "sk-..."}。'
        )
    raw_text = (raw_text or "").strip()
    if not raw_text:
        return {"crew": [], "departures": [], "notes": ""}

    body = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": raw_text},
        ],
        "tools": [TOOL_DEF],
        "tool_choice": {"type": "function", "function": {"name": "emit_crew"}},
        "temperature": 0,
        "max_tokens": 1500,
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
        raise CrewParseError(f"DeepSeek API HTTP {exc.code}: {err_body[:200]}")
    except urllib.error.URLError as exc:
        raise CrewParseError(f"无法连接 DeepSeek API: {exc.reason}")
    except Exception as exc:
        raise CrewParseError(f"DeepSeek 请求失败: {exc}")

    try:
        msg = payload["choices"][0]["message"]
    except (KeyError, IndexError):
        raise CrewParseError(f"DeepSeek 响应结构异常: {str(payload)[:200]}")

    for call in msg.get("tool_calls") or []:
        fn = (call or {}).get("function", {})
        if fn.get("name") != "emit_crew":
            continue
        try:
            args = json.loads(fn.get("arguments") or "{}")
        except json.JSONDecodeError:
            continue
        return _normalize(args)

    content = (msg.get("content") or "").strip()
    if content:
        try:
            blob = json.loads(content)
            if isinstance(blob, dict):
                return _normalize(blob)
        except json.JSONDecodeError:
            pass

    raise CrewParseError("DeepSeek 未返回 emit_crew 工具调用。")
