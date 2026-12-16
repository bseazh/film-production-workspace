"""Day-report PDF/image → structured dict, via Doubao multimodal API.

Parses a crew 拍摄日报表. Accepts either:
  - a PDF (text-extractable, or scanned — auto-rendered to PNG via pdf2image)
  - an image (jpg / png / webp)

Expected to extract:
  - shootDate           (YYYY-MM-DD)
  - dayNum              (int, "开机第X天")
  - callTime            (出发/出工 HH:MM)
  - firstShot           (第一镜 HH:MM)
  - wrapTime            (收工 HH:MM)
  - workHours           (float, hours)
  - shootHours          (float, hours)
  - location            (拍摄地点)
  - sceneSlug           (剧中场景)
  - completedScenes     (list[str] of 场号, e.g. ["6-62","5-41"])
  - uncompletedScenes   (list[str])
  - addedScenes         (list[str] — 加拍)
  - plannedScenes / plannedPages / completedScenesCount / completedPages  (numbers from 通告 footer)
  - siteNote            (场记备注 summary — string)

API key resolution:
  1. env DOUBAO_API_KEY
  2. workspace/api_config.json → {"doubao_api_key": "..."}
"""
from __future__ import annotations

import base64
import io
import json
import os
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any


API_URL = "https://ark.cn-beijing.volces.com/api/v3/chat/completions"
MODEL = "doubao-seed-2-0-pro-260215"
REQUEST_TIMEOUT = 120

# Doubao image_url 仅支持图片 MIME — 不接受 application/pdf。
# 扫描 PDF 必须先转 PNG 再上传。
IMAGE_SUFFIX_MIME = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
}

# 多页 PDF 渲染上限 — 日报通常单页；首 2 页足够兜底多页扫描件。
# Doubao 对单张 image_url 有尺寸限制 (实测 ~4MB base64 之后会拒绝),
# 所以 DPI 调到 144, 并统一重编码成 JPEG(q=82) 以压缩体积。
PDF_RENDER_MAX_PAGES = 2
PDF_RENDER_DPI = 144
PDF_RENDER_JPEG_Q = 82


class DayReportParseError(Exception):
    pass


SYSTEM_PROMPT = """你是剧组拍摄日报表解析器。用户会上传一份 PDF/图片 格式的日报,你必须通过 `emit_day_report` 工具返回结构化结果。

日报常见内容:
  - 拍摄日期、开机第X天
  - 出发时间/出工时间、到达时间、开机时间、收工时间
  - 拍摄地点、剧中场景
  - 一张表格: 场号 / 完成度(✓ 或 未完成原因)/ 开拍时间 / 完成时间
  - 通告场数/页数、完成场数/页数
  - 场记备注、执行导演、现场制片

场号记号说明:
  • 场号格式通常是 "集-场" ,例如 "3-11" 表示 第 3 集 第 11 场。
    也可能是纯场号 "11"、带后缀 "3-11A"、合并 "3-11/12" 或 "3-11,12"。
    原样保留,不要改写(不要把 "3-11" 写成 "3-11 场")。
  • "打勾 / ✓ / √ / 已拍 / 已完成" 这一列等同于 已销场。
    表格里所有在"完成"或"销场"栏里是 ✓ 的场号,**必须**全部放进 completedScenes。
  • 未打勾 / 空 / 留白 / 备注 "甩" / "未完成" / "延期" / "天气" / "演员" 等原因的 → uncompletedScenes,
    同一行上写明的原因写到 uncompletedReasons (顺序与 uncompletedScenes 一一对应)。
  • 带"(加)"/"加拍"/"临时加拍"/"增"/"补拍"的场号 → addedScenes。
  • 带"(删)"/"删戏"/"删"的场号 → removedScenes。
  • 同一场既标"加"又打 ✓,既要写 completedScenes 也要写 addedScenes。

字段规范:
  • shootDate      ISO 日期 YYYY-MM-DD
  • callTime/firstShot/wrapTime   HH:MM (24h)
  • workHours/shootHours          数值(小时),可带小数
  • location       拍摄地点(中文原文)
  • completedScenes   销场(表格里打 ✓ 的所有场号)字符串数组。保持原样,如 "6-62","1-33","5-3B"。
  • uncompletedScenes 未完成/甩戏 的场号数组(未打勾或写了未完成原因的)
  • uncompletedReasons 与 uncompletedScenes 长度一致的原因字符串数组。
                     无原因填空串。常见原因: "甩戏","天气原因","演员未到","补拍后完成","留待下场" 等。
  • addedScenes    (加)/加拍/补拍/增 的场号数组
  • removedScenes  (删)/删戏 的场号数组
  • plannedScenes/plannedPages/completedScenesCount/completedPages  整数/小数
  • siteNote       对日报里"场记备注"、"未完成原因及备注"、异常情况做 50 字内 summary。没有就返回空字符串。

重要:
  • completedScenes 不可漏。只要表格那一行最右侧有 ✓ / √ / 对勾,就必须收录。
  • completedScenes 与 uncompletedScenes 的并集应覆盖表格里列出的所有场号。
  • 场号前后的空格、全角字符请清理。

严格只返回 emit_day_report 的 tool_call,不要输出任何额外文字。"""


TOOL_DEF = {
    "type": "function",
    "function": {
        "name": "emit_day_report",
        "description": "Emit the parsed day report as structured JSON.",
        "parameters": {
            "type": "object",
            "properties": {
                "shootDate": {"type": "string"},
                "dayNum": {"type": "integer"},
                "callTime": {"type": "string"},
                "firstShot": {"type": "string"},
                "wrapTime": {"type": "string"},
                "workHours": {"type": "number"},
                "shootHours": {"type": "number"},
                "location": {"type": "string"},
                "sceneSlug": {"type": "string"},
                "completedScenes": {
                    "type": "array", "items": {"type": "string"},
                    "description": "销场 — 所有打 ✓ / 完成的场号。保持原样, 如 '6-62','3-11A'",
                },
                "uncompletedScenes": {
                    "type": "array", "items": {"type": "string"},
                    "description": "甩戏/未完成 — 未打勾或写了未完成原因的场号",
                },
                "uncompletedReasons": {
                    "type": "array", "items": {"type": "string"},
                    "description": "与 uncompletedScenes 一一对应的原因字符串, 无则留空串",
                },
                "addedScenes": {
                    "type": "array", "items": {"type": "string"},
                    "description": "加拍/增 的场号 (标 (加)/加拍/增/补拍)",
                },
                "removedScenes": {
                    "type": "array", "items": {"type": "string"},
                    "description": "删戏 的场号 (标 (删)/删)",
                },
                "plannedScenes": {"type": "number"},
                "plannedPages": {"type": "number"},
                "completedScenesCount": {"type": "number"},
                "completedPages": {"type": "number"},
                "siteNote": {"type": "string"},
            },
            "required": ["completedScenes"],
        },
    },
}


def _load_api_key(workspace_dir: Path | None = None) -> str:
    from api_config import load_key
    return load_key("doubao_api_key", workspace_dir)


def _extract_text_if_possible(pdf_path: Path) -> str:
    """Best-effort plain-text dump from PDF. Empty string on any failure."""
    try:
        from pypdf import PdfReader
        reader = PdfReader(str(pdf_path))
        parts = [p.extract_text() or "" for p in reader.pages]
        return "\n".join(parts).strip()
    except Exception:
        return ""


def _render_pdf_to_jpeg_b64(pdf_path: Path) -> list[tuple[str, str]]:
    """Render PDF pages to base64.

    Returns list of (mime, base64) tuples. Uses JPEG(q=82) to stay well under
    Doubao's per-image size limit; PNG for a single-page PDF would easily
    exceed ~4 MB at DPI 180 on A4.

    Requires `pdf2image` (Python) + `poppler` (system binary).
    """
    try:
        from pdf2image import convert_from_path
    except ImportError as exc:
        raise DayReportParseError(
            "缺少 Python 包 pdf2image。请执行 "
            "`python3 -m pip install --user pdf2image Pillow` 后重试。"
        ) from exc

    try:
        from poppler_bootstrap import ensure_poppler, has_poppler
        poppler_dir = ensure_poppler(verbose=False)
        poppler_available = has_poppler()
    except Exception:
        poppler_dir = None
        poppler_available = True

    if not poppler_available:
        raise DayReportParseError(
            "缺少系统依赖 poppler(pdf2image 用来渲染 PDF)。\n"
            "  - macOS:  brew install poppler\n"
            "  - Ubuntu: sudo apt-get install poppler-utils\n"
            "  - Windows: 重启工作台,启动器会自动下载 poppler-windows"
        )

    convert_kwargs = {
        "dpi": PDF_RENDER_DPI,
        "first_page": 1,
        "last_page": PDF_RENDER_MAX_PAGES,
        "fmt": "jpeg",
    }
    if poppler_dir is not None:
        convert_kwargs["poppler_path"] = str(poppler_dir)

    try:
        images = convert_from_path(str(pdf_path), **convert_kwargs)
    except Exception as exc:
        msg = str(exc)
        if "poppler" in msg.lower() or "pdfinfo" in msg.lower() or "pdftoppm" in msg.lower():
            raise DayReportParseError(
                "缺少系统依赖 poppler。macOS: brew install poppler"
            ) from exc
        raise DayReportParseError(f"PDF 渲染失败: {exc}") from exc

    out: list[tuple[str, str]] = []
    for img in images:
        # RGBA → RGB 以防 JPEG 编码失败; 同时限制最大边 2048 以控制尺寸
        if img.mode != "RGB":
            img = img.convert("RGB")
        max_side = max(img.size)
        if max_side > 2048:
            ratio = 2048 / max_side
            new_size = (int(img.size[0] * ratio), int(img.size[1] * ratio))
            img = img.resize(new_size)
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=PDF_RENDER_JPEG_Q, optimize=True)
        out.append(("image/jpeg", base64.b64encode(buf.getvalue()).decode("ascii")))
    return out


def _build_user_content(file_path: Path) -> list[dict]:
    """Decide how to package the upload as Doubao chat content.

    Strategy:
      1. If the file is a real image — send as image_url with the right MIME.
      2. If it's a PDF — try text extraction first (cheap, deterministic).
      3. PDF text extraction failed (scanned) — render to PNG via pdf2image
         and send each page as image_url.
    """
    suffix = file_path.suffix.lower()

    if suffix in IMAGE_SUFFIX_MIME:
        mime = IMAGE_SUFFIX_MIME[suffix]
        b64 = base64.b64encode(file_path.read_bytes()).decode("ascii")
        print(f"[day_report] path=image suffix={suffix} mime={mime} size={file_path.stat().st_size}", flush=True)
        return [
            {"type": "text", "text": "以下是一张拍摄日报截图,请解析并调用 emit_day_report。"},
            {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}},
        ]

    if suffix == ".pdf":
        text = _extract_text_if_possible(file_path)
        if text:
            print(f"[day_report] path=pdf-text size={file_path.stat().st_size} text_chars={len(text)}", flush=True)
            return [
                {"type": "text", "text": f"以下是拍摄日报的文字内容,请解析并调用 emit_day_report:\n\n{text}"},
            ]
        # 扫描件 / 纯图 PDF — 渲染为 JPEG 再发
        pages = _render_pdf_to_jpeg_b64(file_path)
        if not pages:
            raise DayReportParseError("PDF 既无可提取文字,也无法渲染为图片。")
        jpeg_sizes = [len(b64) * 3 // 4 for _mime, b64 in pages]
        print(
            f"[day_report] path=pdf-render size={file_path.stat().st_size} "
            f"pages={len(pages)} jpeg_bytes={jpeg_sizes}",
            flush=True,
        )
        parts: list[dict] = [
            {"type": "text", "text": f"以下是一份拍摄日报的 PDF(共 {len(pages)} 页扫描图),请解析并调用 emit_day_report。"},
        ]
        for mime, b64 in pages:
            parts.append({"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}})
        return parts

    raise DayReportParseError(
        f"不支持的文件格式 {suffix or '(无后缀)'}。请上传 PDF 或图片（jpg/png/webp）。"
    )


def parse_day_report(pdf_path: Path, workspace_dir: Path | None = None) -> dict[str, Any]:
    api_key = _load_api_key(workspace_dir)
    if not api_key:
        raise DayReportParseError(
            "Doubao API key 未配置。"
            "请设置环境变量 DOUBAO_API_KEY,或在 workspace/api_config.json 写入 "
            '{"doubao_api_key": "..."}'
        )

    user_content = _build_user_content(pdf_path)

    body = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_content},
        ],
        "tools": [TOOL_DEF],
        "tool_choice": {"type": "function", "function": {"name": "emit_day_report"}},
        "temperature": 0,
    }

    try:
        # Pre-send summary — shows path (text vs image), how many content parts,
        # and the approximate upload size. Useful for triaging Doubao errors.
        parts_summary = []
        for p in user_content:
            t = p.get("type")
            if t == "text":
                parts_summary.append(f"text({len(p.get('text', ''))} chars)")
            elif t == "image_url":
                url = (p.get("image_url") or {}).get("url", "")
                mime = url.split(";")[0].replace("data:", "") if url.startswith("data:") else "?"
                b64_len = len(url.split(",", 1)[1]) if "," in url else 0
                parts_summary.append(f"image_url({mime}, ~{b64_len * 3 // 4} bytes)")
        print(f"[day_report] request -> Doubao: parts=[{', '.join(parts_summary)}]", flush=True)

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
        print(f"[day_report] Doubao HTTP {exc.code} error body: {err_body[:800]}", flush=True)
        raise DayReportParseError(f"Doubao API HTTP {exc.code}: {err_body[:400]}")
    except urllib.error.URLError as exc:
        raise DayReportParseError(f"无法连接 Doubao API: {exc.reason}")
    except Exception as exc:
        raise DayReportParseError(f"Doubao 请求失败: {exc}")

    return _extract_result_from_payload(payload)


def _extract_result_from_payload(payload: dict) -> dict:
    try:
        choice = payload["choices"][0]
    except (KeyError, IndexError):
        raise DayReportParseError(f"Doubao 响应缺少 choices: {str(payload)[:300]}")
    msg = choice.get("message", {})
    tool_calls = msg.get("tool_calls") or []
    for call in tool_calls:
        fn = (call or {}).get("function", {})
        if fn.get("name") != "emit_day_report":
            continue
        args_text = fn.get("arguments", "")
        if not args_text:
            continue
        try:
            return json.loads(args_text)
        except json.JSONDecodeError as exc:
            raise DayReportParseError(f"emit_day_report 参数解析失败: {exc} — {args_text[:200]}")
    # fallback: plain JSON in content
    content = (msg.get("content") or "").strip()
    if content:
        try:
            blob = json.loads(content)
            if isinstance(blob, dict):
                return blob
        except json.JSONDecodeError:
            pass
    raise DayReportParseError("Doubao 未返回 emit_day_report 工具调用,也未能从内容里提取 JSON。")
