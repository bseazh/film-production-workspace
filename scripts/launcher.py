"""Cross-platform launcher for the film production workspace.

What it does:
1. Sets cwd to the project root (the directory containing this skill).
2. Checks pip dependencies; installs anything missing from requirements.txt.
3. Locates a source xlsx at the project root (or prompts user if multiple).
4. If workspace/master.json is missing, runs first-time import.
5. Starts Flask viewer and opens the browser.

Data storage:
  All project data lives OUTSIDE the skill folder, under:
    <parent_of_skill>/Film_output/<project_name>/workspace/
  This means the skill can be updated without touching project data.
  The skill may live at:
    - <crew>/film-production-workspace/          (direct copy)
    - <crew>/.claude/skills/film-production-workspace/  (symlinked skill)
  In both cases the parent is resolved to <crew>/.

Called by the .command (Mac) / .bat (Windows) thin wrappers.
"""
from __future__ import annotations

import json
import os
import platform
import re
import shutil
import socket
import subprocess
import sys
import time
import webbrowser
from pathlib import Path


SKILL_DIR = Path(__file__).resolve().parent.parent  # film-production-workspace/
SCRIPTS_DIR = SKILL_DIR / "scripts"
REQUIREMENTS = SKILL_DIR / "assets" / "requirements.txt"
DEFAULT_PORT = 8765
PORT_FALLBACK_RANGE = 16
DEFAULT_HOST = "127.0.0.1"

# ---------------------------------------------------------------------------
# Resolve the data root: <crew>/Film_output/
# The skill may be at <crew>/film-production-workspace/ OR
# at <crew>/.claude/skills/film-production-workspace/.
# In both cases we want <crew>/ as the anchor.
# ---------------------------------------------------------------------------

def _find_crew_root() -> Path:
    """Walk up from SKILL_DIR to find the crew root.

    Heuristic: the crew root is the first ancestor that is NOT named
    'film-production-workspace' and NOT named '.claude' or 'skills'.
    We stop at the first directory that looks like a project root
    (contains _project_meta.json, or is just 2 levels above SKILL_DIR at most).
    """
    p = SKILL_DIR.parent
    # If we're inside .claude/skills/film-production-workspace, go up 3 levels
    parts = SKILL_DIR.parts
    if ".claude" in parts:
        idx = parts.index(".claude")
        return Path(*parts[:idx])
    # Otherwise we're directly under crew/
    return p


CREW_ROOT   = _find_crew_root()
FILM_OUTPUT = CREW_ROOT / "Film_output"


def _safe_project_name(raw: str) -> str:
    """Sanitize a project name for use as a directory name."""
    s = raw.strip()
    # remove leading 《 》 brackets common in Chinese titles
    s = re.sub(r'^[《〈【\[]', '', s)
    s = re.sub(r'[》〉】\]]', '', s)
    # replace characters not safe for filenames
    s = re.sub(r'[\\/:*?"<>|]', '_', s)
    s = s.strip("_ ")[:60]
    return s or "project"


def _seed_api_config(ws: Path) -> None:
    """Copy api_config.json from skill root to workspace if not already present."""
    dst = ws / "api_config.json"
    if dst.exists():
        return
    src = SKILL_DIR / "api_config.json"
    if src.exists():
        import shutil
        shutil.copy2(src, dst)


def resolve_workspace_dir(xlsx_path: Path) -> Path:
    """Return the workspace dir for this project, creating it if needed.

    Priority:
    1. Read projectName from existing workspace/profile.json (if already imported).
    2. Fall back to the xlsx stem.

    Path: Film_output/<safe_project_name>/workspace/
    """
    # Try to read project name from an existing workspace inside Film_output
    # (scan all subdirs for a profile.json that references this xlsx stem)
    xlsx_stem = xlsx_path.stem
    best: Path | None = None

    if FILM_OUTPUT.exists():
        for proj_dir in FILM_OUTPUT.iterdir():
            if not proj_dir.is_dir():
                continue
            ws = proj_dir / "workspace"
            profile_path = ws / "profile.json"
            if profile_path.exists():
                try:
                    pname = json.loads(profile_path.read_text(encoding="utf-8")).get("projectName", "")
                    if xlsx_stem in pname or pname in xlsx_stem:
                        best = ws
                        break
                except Exception:
                    pass
            # also match by folder name
            if xlsx_stem.replace(" ", "_") in proj_dir.name.replace(" ", "_"):
                best = ws
                break

    if best is not None:
        best.mkdir(parents=True, exist_ok=True)
        return best

    # New project — use xlsx stem as folder name
    safe = _safe_project_name(xlsx_stem)
    ws = FILM_OUTPUT / safe / "workspace"
    ws.mkdir(parents=True, exist_ok=True)
    # Copy api_config.json from skill root if not already present
    _seed_api_config(ws)
    return ws


# Legacy workspace inside the skill (for one-time migration)
_LEGACY_WORKSPACE = SKILL_DIR / "workspace"


def color(s: str, code: str) -> str:
    if platform.system() == "Windows":
        return s
    return f"\033[{code}m{s}\033[0m"


# Tee stdout/stderr to Film_output/log/startup-<ts>.log so Windows users can
# read errors after the terminal window closes. Set up early, before any output.
def _setup_log_tee() -> None:
    import datetime
    log_dir = FILM_OUTPUT / "log"
    try:
        log_dir.mkdir(parents=True, exist_ok=True)
        ts = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        log_path = log_dir / f"startup-{ts}.log"
        log_file = open(log_path, "w", encoding="utf-8", errors="replace")
    except Exception:
        return

    class _Tee:
        def __init__(self, real, log):
            self._real = real
            self._log = log

        def write(self, s):
            self._real.write(s)
            self._real.flush()
            try:
                self._log.write(s)
                self._log.flush()
            except Exception:
                pass

        def flush(self):
            self._real.flush()

        def __getattr__(self, name):
            return getattr(self._real, name)

    log_file.write(f"[{datetime.datetime.now():%Y-%m-%d %H:%M:%S}] 启动中...\n")
    log_file.flush()
    sys.stdout = _Tee(sys.stdout, log_file)
    sys.stderr = _Tee(sys.stderr, log_file)


def banner(msg: str) -> None:
    line = "─" * max(40, len(msg) + 4)
    print()
    print(color(line, "90"))
    print(color(f"  {msg}", "1;33"))
    print(color(line, "90"))


def info(msg: str) -> None:
    print(color(f"[i] {msg}", "36"))


def warn(msg: str) -> None:
    print(color(f"[!] {msg}", "33"))


def err(msg: str) -> None:
    print(color(f"[x] {msg}", "31"))


def check_python_version() -> None:
    if sys.version_info < (3, 8):
        err(f"需要 Python 3.8+，当前版本：{sys.version}")
        sys.exit(2)


_VENDOR_DIR = SKILL_DIR / "assets" / "viewer" / "static" / "vendor"

_VENDOR_FILES = [
    (
        "react.production.min.js",
        "https://cdn.jsdelivr.net/npm/react@18/umd/react.production.min.js",
        "https://unpkg.com/react@18/umd/react.production.min.js",
    ),
    (
        "react-dom.production.min.js",
        "https://cdn.jsdelivr.net/npm/react-dom@18/umd/react-dom.production.min.js",
        "https://unpkg.com/react-dom@18/umd/react-dom.production.min.js",
    ),
    (
        "babel.min.js",
        "https://cdn.jsdelivr.net/npm/@babel/standalone/babel.min.js",
        "https://unpkg.com/@babel/standalone/babel.min.js",
    ),
    (
        "chart.umd.min.js",
        "https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js",
        "https://unpkg.com/chart.js@4/dist/chart.umd.min.js",
    ),
]

# Minimum acceptable file sizes (bytes) — guards against partial downloads
_VENDOR_MIN_SIZES = {
    "react.production.min.js": 5_000,
    "react-dom.production.min.js": 50_000,
    "babel.min.js": 500_000,
    "chart.umd.min.js": 50_000,
}


def _download_file(url: str, dest: Path, timeout: int = 60) -> bool:
    """Download url → dest using urllib (stdlib only). Returns True on success."""
    import urllib.request
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            data = resp.read()
        dest.write_bytes(data)
        return True
    except Exception as exc:
        warn(f"  下载失败 {url}: {exc}")
        if dest.exists():
            dest.unlink(missing_ok=True)
        return False


def ensure_vendor_js() -> None:
    """Download front-end JS libraries to vendor/ if missing or too small."""
    _VENDOR_DIR.mkdir(parents=True, exist_ok=True)
    missing = []
    for fname, primary, fallback in _VENDOR_FILES:
        dest = _VENDOR_DIR / fname
        min_size = _VENDOR_MIN_SIZES.get(fname, 1000)
        if dest.exists() and dest.stat().st_size >= min_size:
            continue
        missing.append((fname, primary, fallback, dest))

    if not missing:
        info("前端 JS 依赖已就绪 ✓")
        return

    info(f"正在下载前端 JS 依赖（共 {len(missing)} 个文件，首次启动约需 10–30 秒）…")
    failed = []
    for fname, primary, fallback, dest in missing:
        info(f"  {fname} …")
        ok = _download_file(primary, dest)
        if not ok:
            info(f"  主源失败，尝试备用源…")
            ok = _download_file(fallback, dest)
        if ok:
            info(f"  {fname} ✓")
        else:
            failed.append(fname)

    if failed:
        warn(f"以下文件下载失败，将在浏览器中回退到 CDN 加载（需要网络）：")
        for f in failed:
            warn(f"  - {f}")
        warn("如果网络受限，可手动把文件放到：")
        warn(f"  {_VENDOR_DIR}")
    else:
        info("前端 JS 依赖下载完成 ✓")


# ---------------------------------------------------------------------------
# esbuild: download binary + bundle JSX → app.bundle.js
# ---------------------------------------------------------------------------

_ESBUILD_DIR  = SKILL_DIR / "assets" / "viewer" / "static" / "vendor"
_ESBUILD_BIN  = _ESBUILD_DIR / ("esbuild.exe" if platform.system() == "Windows" else "esbuild")

_JSX_ENTRY_ORDER = [
    "reducer.jsx", "hooks.jsx", "components.jsx",
    "master.jsx", "bigplan.jsx", "roles.jsx",
    "production.jsx", "timetunnel.jsx", "callsheet.jsx", "dashboard.jsx", "app.jsx",
]

def _esbuild_download_url() -> str:
    sys_name = platform.system()
    machine  = platform.machine().lower()
    if sys_name == "Darwin":
        arch = "arm64" if machine in ("arm64", "aarch64") else "x64"
        return f"https://registry.npmjs.org/@esbuild/darwin-{arch}/-/darwin-{arch}-0.21.5.tgz"
    if sys_name == "Linux":
        arch = "arm64" if machine in ("arm64", "aarch64") else "x64"
        return f"https://registry.npmjs.org/@esbuild/linux-{arch}/-/linux-{arch}-0.21.5.tgz"
    # Windows
    arch = "arm64" if machine in ("arm64", "aarch64") else "x64"
    return f"https://registry.npmjs.org/@esbuild/win32-{arch}/-/win32-{arch}-0.21.5.tgz"


def _install_esbuild() -> bool:
    """Download esbuild binary from npm registry. Returns True on success."""
    import tarfile, io, urllib.request
    url = _esbuild_download_url()
    info(f"  下载 esbuild …")
    try:
        with urllib.request.urlopen(url, timeout=60) as resp:
            data = resp.read()
    except Exception as exc:
        warn(f"  esbuild 下载失败: {exc}")
        return False
    try:
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tf:
            # npm tgz: package/bin/esbuild  or  package/esbuild.exe
            for member in tf.getmembers():
                name = member.name
                if name.endswith("/esbuild") or name.endswith("/esbuild.exe"):
                    f = tf.extractfile(member)
                    if f is None:
                        continue
                    _ESBUILD_DIR.mkdir(parents=True, exist_ok=True)
                    _ESBUILD_BIN.write_bytes(f.read())
                    if platform.system() != "Windows":
                        _ESBUILD_BIN.chmod(0o755)
                    return True
        warn("  esbuild tgz 中未找到可执行文件")
        return False
    except Exception as exc:
        warn(f"  解压 esbuild 失败: {exc}")
        return False


def ensure_esbuild_bundle() -> None:
    """Transpile JSX → JS using esbuild (if needed). Each file is transformed
    individually so global React/ReactDOM variables are preserved."""
    static_dir = SKILL_DIR / "assets" / "viewer" / "static"

    # Check if any JSX is newer than its compiled counterpart
    needs_rebuild = False
    for name in _JSX_ENTRY_ORDER:
        src = static_dir / name
        dst = static_dir / (name[:-4] + ".js")  # reducer.jsx → reducer.js
        if not dst.exists() or (src.exists() and src.stat().st_mtime > dst.stat().st_mtime):
            needs_rebuild = True
            break

    if not needs_rebuild:
        info("前端 bundle 已是最新 ✓")
        return

    # Ensure esbuild binary exists
    if not _ESBUILD_BIN.exists():
        info("正在下载 esbuild 编译器（首次约需 5–15 秒）…")
        if not _install_esbuild():
            warn("esbuild 不可用，将回退到浏览器内 Babel 编译（功能正常，但有 warning）")
            return
        info("esbuild 下载完成 ✓")

    info("正在编译前端 JSX…")
    failed = []
    for name in _JSX_ENTRY_ORDER:
        src = static_dir / name
        dst = static_dir / (name[:-4] + ".js")
        if not src.exists():
            continue
        cmd = [
            str(_ESBUILD_BIN),
            str(src),
            "--jsx=transform",
            "--jsx-factory=React.createElement",
            "--jsx-fragment=React.Fragment",
            "--outfile=" + str(dst),
            "--log-level=warning",
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            warn(f"  {name} 编译失败:\n{result.stderr}")
            failed.append(name)
            if dst.exists():
                dst.unlink(missing_ok=True)

    if failed:
        warn(f"以下文件编译失败，回退到 Babel: {', '.join(failed)}")
        # Clean up any partial .js files so index.html falls back to Babel mode
        for name in _JSX_ENTRY_ORDER:
            dst = static_dir / (name[:-4] + ".js")
            if dst.exists():
                dst.unlink(missing_ok=True)
    else:
        total_kb = sum(
            (static_dir / (n[:-4] + ".js")).stat().st_size
            for n in _JSX_ENTRY_ORDER
            if (static_dir / (n[:-4] + ".js")).exists()
        ) // 1024
        info(f"前端 JSX 编译完成 ✓  (共 {total_kb} KB)")


def ensure_dependencies() -> None:
    info("检查 Python 依赖…")
    required = [
        ("flask", "flask"),
        ("openpyxl", "openpyxl"),
        ("pypdf", "pypdf"),
        ("pdf2image", "pdf2image"),
        ("PIL", "Pillow"),
    ]
    missing_modules: list[str] = []
    for mod, _pkg in required:
        try:
            __import__(mod)
        except ImportError:
            missing_modules.append(mod)

    if not missing_modules:
        info("Python 依赖已就绪 ✓")
    else:
        info(f"缺少 Python 包: {', '.join(missing_modules)} → 安装 {REQUIREMENTS.name}")
        cmd = [sys.executable, "-m", "pip", "install", "--user", "-r", str(REQUIREMENTS)]
        # On externally-managed Python (e.g. Ubuntu 23+, some macOS Homebrew), pip refuses
        # without --break-system-packages. Try once first; if it fails with that hint, retry.
        try:
            subprocess.check_call(cmd)
        except subprocess.CalledProcessError:
            warn("首次 pip install 失败，重试 --break-system-packages…")
            try:
                subprocess.check_call(cmd + ["--break-system-packages"])
            except subprocess.CalledProcessError as e:
                err(f"安装依赖失败：{e}")
                err(f"请手动执行：{' '.join(cmd)}")
                sys.exit(2)
        info("Python 依赖安装完成 ✓")

    _check_poppler()
    ensure_vendor_js()
    ensure_esbuild_bundle()


def _check_poppler() -> None:
    """pdf2image needs poppler binaries (pdfinfo / pdftoppm).

    Cross-platform strategy:
      - Windows: auto-download poppler-windows ZIP into assets/bin/poppler-win/
        (no PATH edits needed; parse_day_report passes poppler_path explicitly).
      - macOS: detect; if Homebrew is present, offer to `brew install poppler`.
      - Linux: detect; print apt/dnf hint if missing.
    """
    sys.path.insert(0, str(SCRIPTS_DIR))
    try:
        from poppler_bootstrap import has_poppler, ensure_poppler
    except ImportError as exc:
        warn(f"poppler_bootstrap 模块导入失败: {exc}")
        return

    if has_poppler():
        info("系统依赖 poppler 已就绪 ✓")
        return

    system = platform.system()

    if system == "Windows":
        info("未检测到 poppler — 正在自动下载 poppler-windows（约 30 MB）…")
        bundled = ensure_poppler(verbose=True)
        if bundled is not None or has_poppler():
            info("poppler 安装完成 ✓")
            return
        warn("poppler 自动下载失败 — 扫描版日报 PDF 暂时无法上传。")
        warn("  可手动从 https://github.com/oschwartz10612/poppler-windows/releases 下载，")
        warn(f"  解压到 {SKILL_DIR / 'assets' / 'bin' / 'poppler-win'}")
        return

    if system == "Darwin":
        warn("未检测到 poppler（pdfinfo / pdftoppm）— 扫描版日报 PDF 无法上传。")
        warn("  安装方法 (macOS): brew install poppler")
        if shutil.which("brew"):
            try:
                ans = input("[?] 现在用 brew 自动安装 poppler？(y/N) ").strip().lower()
            except EOFError:
                ans = ""
            if ans in {"y", "yes"}:
                rc = subprocess.call(["brew", "install", "poppler"])
                if rc == 0 and has_poppler():
                    info("poppler 安装完成 ✓")
                    return
                err("brew install poppler 失败，请手动安装后重试。")
        return

    # Linux
    warn("未检测到 poppler（pdfinfo / pdftoppm）— 扫描版日报 PDF 无法上传。")
    warn("  安装方法 (Ubuntu/Debian): sudo apt-get install poppler-utils")
    warn("  安装方法 (Fedora/RHEL):   sudo dnf install poppler-utils")
    warn("  跳过此步不影响主功能 — 仅在上传扫描 PDF 日报时才会报错。")


def find_source_xlsx() -> Path:
    """Return the source xlsx at the skill root.

    - skip files in workspace/ or Film_output/
    - skip files starting with ~$ (Excel lock files)
    """
    candidates = []
    for p in SKILL_DIR.iterdir():
        if not p.is_file():
            continue
        if p.suffix.lower() not in {".xlsx", ".xlsm"}:
            continue
        if p.name.startswith("~$"):
            continue
        candidates.append(p)

    if not candidates:
        err(f"在 {SKILL_DIR} 找不到 .xlsx 文件。")
        err("请把你的统筹文件（顺场表 .xlsx）放在和"
            "「双击启动」脚本同一个文件夹里，再重新双击启动。")
        input("\n按回车键退出…")
        sys.exit(1)

    if len(candidates) == 1:
        return candidates[0]

    print()
    info(f"在项目目录找到 {len(candidates)} 个 xlsx 文件，请选择源文件：")
    for i, p in enumerate(candidates, 1):
        print(f"  [{i}] {p.name}")
    while True:
        choice = input("请输入序号（默认 1）：").strip() or "1"
        try:
            idx = int(choice) - 1
            if 0 <= idx < len(candidates):
                return candidates[idx]
        except ValueError:
            pass
        warn("输入无效，请重试。")


def _migrate_legacy_workspace(workspace_dir: Path) -> None:
    """One-time migration: move data from old skill-internal workspace/ to Film_output/."""
    legacy = _LEGACY_WORKSPACE
    if not legacy.exists():
        return
    master_legacy = legacy / "master.json"
    master_new    = workspace_dir / "master.json"
    if not master_legacy.exists() or master_new.exists():
        return
    info(f"检测到旧版数据 ({legacy})，正在迁移到 {workspace_dir} …")
    import shutil as _shutil
    for item in legacy.iterdir():
        dest = workspace_dir / item.name
        if dest.exists():
            continue
        try:
            if item.is_dir():
                _shutil.copytree(str(item), str(dest))
            else:
                _shutil.copy2(str(item), str(dest))
        except Exception as e:
            warn(f"迁移 {item.name} 失败: {e}")
    info("旧版数据迁移完成 ✓  (原目录保留，可手动删除)")


def run_import_if_needed(xlsx: Path, workspace_dir: Path) -> None:
    master_path = workspace_dir / "master.json"
    if master_path.exists():
        info(f"检测到现有工作区 → {workspace_dir}")
        return

    banner(f"首次导入：{xlsx.name}")
    workspace_dir.mkdir(parents=True, exist_ok=True)
    cmd = [
        sys.executable, str(SCRIPTS_DIR / "import_workbook.py"),
        "--workbook", str(xlsx),
        "--out-dir", str(workspace_dir),
    ]
    info(f"执行：{' '.join(cmd)}")
    rc = subprocess.call(cmd)
    if rc != 0:
        err(f"导入失败（退出码 {rc}）。")
        input("\n按回车键退出…")
        sys.exit(rc)


def _is_wsl() -> bool:
    """Detect WSL1 / WSL2 — platform.system() returns 'Linux' in both."""
    try:
        return "microsoft" in Path("/proc/version").read_text(encoding="utf-8").lower()
    except Exception:
        return False


def open_browser_after_delay(url: str, delay: float = 2.5) -> None:
    """Open browser in a background thread after a short delay so the
    Flask server has time to bind.

    WSL2 note: platform.system() == 'Linux' but there is no display server.
    We call Windows-side executables (explorer.exe / wslview) instead.
    """
    import threading

    def _go():
        time.sleep(delay)
        try:
            system = platform.system()
            if system == "Darwin":
                subprocess.Popen(["open", url])
            elif system == "Windows":
                # Native Windows — cmd.exe is always available
                subprocess.Popen(["cmd", "/c", "start", "", url],
                                 creationflags=0x08000000)  # CREATE_NO_WINDOW
            elif _is_wsl():
                # WSL2: prefer wslview (wslu), fall back to explorer.exe
                if shutil.which("wslview"):
                    subprocess.Popen(["wslview", url])
                elif shutil.which("explorer.exe"):
                    subprocess.Popen(["explorer.exe", url])
                else:
                    # Last resort: call cmd.exe from WSL2
                    subprocess.Popen(
                        ["cmd.exe", "/c", "start", "", url],
                        stderr=subprocess.DEVNULL,
                    )
            else:
                webbrowser.open(url)
        except Exception:
            pass
    t = threading.Thread(target=_go, daemon=True)
    t.start()


def is_port_free(host: str, port: int) -> bool:
    """Probe host:port by trying to bind — returns True iff the port is free."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind((host, port))
            return True
        except OSError:
            return False


def pick_free_port(host: str, start: int, count: int) -> int | None:
    """Scan start..start+count-1 and return the first free port, or None."""
    for p in range(start, start + count):
        if is_port_free(host, p):
            return p
    return None


def describe_port_holder(port: int) -> str | None:
    """On Mac/Linux, return a short description of the process holding the
    port ('<cmd> (pid <n>)'), or None if unknown."""
    try:
        out = subprocess.check_output(
            ["lsof", "-nP", "-iTCP:%d" % port, "-sTCP:LISTEN"],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=2,
        )
    except (FileNotFoundError, subprocess.SubprocessError):
        return None
    for line in out.splitlines()[1:]:
        parts = line.split()
        if len(parts) >= 2:
            return f"{parts[0]} (pid {parts[1]})"
    return None


def resolve_port(host: str) -> int:
    """Return a free port, preferring DEFAULT_PORT but falling back to the
    next free slot if it's occupied. Tells the user what's going on."""
    if is_port_free(host, DEFAULT_PORT):
        return DEFAULT_PORT

    holder = describe_port_holder(DEFAULT_PORT)
    if holder:
        warn(f"端口 {DEFAULT_PORT} 被进程 {holder} 占用。")
    else:
        warn(f"端口 {DEFAULT_PORT} 已被占用。")

    alt = pick_free_port(host, DEFAULT_PORT + 1, PORT_FALLBACK_RANGE - 1)
    if alt is None:
        err(f"{DEFAULT_PORT}–{DEFAULT_PORT + PORT_FALLBACK_RANGE - 1} 全部被占用。")
        err("请手动关闭占用这些端口的进程后重试。")
        if holder and platform.system() != "Windows":
            pid = holder.rsplit("pid ", 1)[-1].rstrip(")")
            err(f"提示：可执行 `kill {pid}` 终止上面显示的旧进程。")
        input("\n按回车键退出…")
        sys.exit(1)

    info(f"自动改用可用端口 {alt}")
    return alt


def start_viewer(workspace_dir: Path) -> None:
    port = resolve_port(DEFAULT_HOST)
    url = f"http://{DEFAULT_HOST}:{port}/"
    banner(f"启动工作台 → {url}")
    info(f"数据目录：{workspace_dir}")
    info("浏览器即将自动打开。如未自动打开，请手动访问上面的网址。")
    info("按 Ctrl+C 可停止服务。")
    has_env_key = bool(os.environ.get("DEEPSEEK_API_KEY", "").strip())
    cfg_path = workspace_dir / "api_config.json"
    has_cfg_key = False
    if cfg_path.exists():
        try:
            has_cfg_key = bool((json.loads(cfg_path.read_text(encoding="utf-8"))
                                 .get("deepseek_api_key") or "").strip())
        except Exception:
            has_cfg_key = False
    if has_env_key or has_cfg_key:
        info("DeepSeek key 已配置 — 角色档期 tab 的自然语言解析已就绪。")
    else:
        warn("未检测到 DeepSeek key — 角色档期 tab 的自然语言解析不可用。")
        warn(f"方法 1: 在 {cfg_path} 写入{{\"deepseek_api_key\": \"sk-...\"}}")
        warn("方法 2: 终端先 export DEEPSEEK_API_KEY=sk-... 再启动")

    cmd = [
        sys.executable, "-u", str(SCRIPTS_DIR / "run_viewer.py"),
        "--workspace", str(workspace_dir),
        "--host", DEFAULT_HOST,
        "--port", str(port),
    ]

    browser_opened = False
    MAX_RESTARTS = 5
    restart_count = 0

    while True:
        start_ts = time.time()
        if not browser_opened:
            open_browser_after_delay(url)
            browser_opened = True
        try:
            rc = subprocess.call(cmd)
        except KeyboardInterrupt:
            print("\n[i] 已停止服务。")
            return

        uptime = time.time() - start_ts
        if uptime < 3:
            # Crashed almost immediately — likely a hard error, don't loop forever
            restart_count += 1
            if restart_count >= MAX_RESTARTS:
                err(f"服务连续崩溃 {MAX_RESTARTS} 次，已放弃重启。请检查上面的错误信息。")
                return
            warn(f"服务异常退出（退出码 {rc}，运行 {uptime:.1f}s），{restart_count}/{MAX_RESTARTS} 次重启…")
            time.sleep(2)
        else:
            # Ran for a while then exited — offer to restart once
            restart_count = 0
            warn(f"服务已退出（退出码 {rc}，运行 {uptime:.0f}s）。正在自动重启…")
            time.sleep(1)


def kill_stale_viewers() -> None:
    """Kill any lingering run_viewer.py processes from previous sessions."""
    system = platform.system()
    killed = []
    if system in ("Darwin", "Linux"):
        try:
            out = subprocess.check_output(
                ["pgrep", "-f", "run_viewer.py"],
                stderr=subprocess.DEVNULL, text=True,
            ).strip()
            pids = [p for p in out.splitlines() if p.strip()]
            for pid in pids:
                try:
                    subprocess.call(["kill", pid], stderr=subprocess.DEVNULL)
                    killed.append(pid)
                except Exception:
                    pass
        except subprocess.CalledProcessError:
            pass  # pgrep returns exit 1 when no match — that's fine
    elif system == "Windows":
        try:
            subprocess.call(
                ["taskkill", "/F", "/FI", "WINDOWTITLE eq run_viewer*"],
                stderr=subprocess.DEVNULL,
            )
        except Exception:
            pass
    if killed:
        info(f"已清理 {len(killed)} 个旧进程 (pid: {', '.join(killed)})")
        time.sleep(0.8)  # give OS time to release ports


def clear_pycache() -> None:
    """Remove stale .pyc files so the server always loads the latest code."""
    pycache = SCRIPTS_DIR / "__pycache__"
    if pycache.exists():
        try:
            shutil.rmtree(pycache)
            info("已清理 scripts/__pycache__ ✓")
        except Exception as e:
            warn(f"清理 __pycache__ 失败（不影响启动）: {e}")


def main() -> None:
    _setup_log_tee()
    banner("影 · 统  影视统筹工作台")
    info(f"Skill 目录：{SKILL_DIR}")
    check_python_version()
    kill_stale_viewers()
    clear_pycache()
    ensure_dependencies()

    # workspace 存放在 Film_output/<project>/ 下，与 skill 代码分离
    # 首次启动时没有项目，用一个默认占位目录；用户上传 xlsx 后会自动切换
    default_ws = FILM_OUTPUT / "default" / "workspace"
    default_ws.mkdir(parents=True, exist_ok=True)

    # 优先读取 .active_project 配置（由"切换项目"写入）
    workspace_dir = default_ws
    active_config = FILM_OUTPUT / ".active_project"
    if active_config.exists():
        try:
            cfg = json.loads(active_config.read_text(encoding="utf-8"))
            active_path = Path(cfg.get("activeWorkspacePath", ""))
            if (active_path / "master.json").exists():
                workspace_dir = active_path
                info(f"加载项目（上次选择）：{workspace_dir.parent.name}")
        except Exception:
            pass

    # 如果没有 .active_project，用最近修改的项目
    if workspace_dir == default_ws and FILM_OUTPUT.exists():
        candidates = []
        for proj in FILM_OUTPUT.iterdir():
            if not proj.is_dir() or proj.name in ("default", "log"):
                continue
            ws = proj / "workspace"
            master = ws / "master.json"
            if master.exists():
                candidates.append((master.stat().st_mtime, ws))
        if candidates:
            candidates.sort(reverse=True)
            workspace_dir = candidates[0][1]
            info(f"加载项目：{workspace_dir.parent.name}")

    start_viewer(workspace_dir)


if __name__ == "__main__":
    main()
