"""Cross-platform poppler bootstrap for pdf2image.

Resolution order:
  1. Bundled binaries under assets/bin/poppler-<platform>/ (auto-downloaded on first
     launch for Windows; Mac/Linux fall back to system PATH).
  2. System PATH (pdfinfo + pdftoppm).
  3. None — caller decides whether to warn or fail.

Public API:
  - resolve_poppler_dir() -> Path | None
        Directory containing pdfinfo / pdftoppm, or None if poppler isn't available.
        Pass to pdf2image.convert_from_path(..., poppler_path=...). None means "use PATH".
  - ensure_poppler(verbose=True) -> Path | None
        Resolve, and if on Windows and missing, attempt to download poppler-windows.
        Mac/Linux: just resolve; the launcher handles brew/apt prompts separately.
"""
from __future__ import annotations

import io
import platform
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path


SKILL_DIR = Path(__file__).resolve().parent.parent
BIN_DIR = SKILL_DIR / "assets" / "bin"

# Pinned release of https://github.com/oschwartz10612/poppler-windows
# (this is the de-facto Windows distribution — single ZIP, no installer).
POPPLER_WIN_VERSION = "24.08.0-0"
POPPLER_WIN_URL = (
    f"https://github.com/oschwartz10612/poppler-windows/releases/download/"
    f"v{POPPLER_WIN_VERSION}/Release-{POPPLER_WIN_VERSION}.zip"
)


def _platform_key() -> str:
    sys_name = platform.system()
    if sys_name == "Windows":
        return "win"
    if sys_name == "Darwin":
        return "mac"
    return "linux"


def _bundled_dir() -> Path:
    return BIN_DIR / f"poppler-{_platform_key()}"


def _exe(name: str) -> str:
    return f"{name}.exe" if platform.system() == "Windows" else name


def _looks_like_bin_dir(p: Path) -> bool:
    return p.is_dir() and (p / _exe("pdfinfo")).exists() and (p / _exe("pdftoppm")).exists()


def _find_bin_dir(root: Path) -> Path | None:
    """Find the directory inside `root` that actually contains pdfinfo+pdftoppm.

    poppler-windows extracts to e.g. `poppler-24.08.0/Library/bin/`; we walk up
    to a depth of 4 looking for both binaries.
    """
    if _looks_like_bin_dir(root):
        return root
    for sub in root.rglob(_exe("pdfinfo")):
        if _looks_like_bin_dir(sub.parent):
            return sub.parent
    return None


def resolve_poppler_dir() -> Path | None:
    """Return a directory containing pdfinfo+pdftoppm, or None if unavailable."""
    bundled = _bundled_dir()
    if bundled.exists():
        found = _find_bin_dir(bundled)
        if found:
            return found

    # Fall back to system PATH.
    sys_path = shutil.which(_exe("pdfinfo"))
    if sys_path:
        # convert_from_path accepts None to mean "use PATH"; signal that with None
        # so we don't accidentally lock to one specific install.
        return None  # noqa: RET501  — explicit "PATH is fine"
    return None


def has_poppler() -> bool:
    """True if pdfinfo+pdftoppm are reachable (either bundled or on PATH)."""
    if shutil.which(_exe("pdfinfo")) and shutil.which(_exe("pdftoppm")):
        return True
    bundled = _bundled_dir()
    return bundled.exists() and _find_bin_dir(bundled) is not None


def ensure_poppler(verbose: bool = True) -> Path | None:
    """Make sure poppler is available; auto-download on Windows.

    Returns the bundled bin dir (Path) if downloaded, None if relying on PATH,
    or None and prints guidance if it couldn't get poppler.
    """
    if has_poppler():
        return resolve_poppler_dir()

    if platform.system() == "Windows":
        return _download_poppler_windows(verbose=verbose)

    # Mac / Linux — caller (launcher) handles brew/apt prompts.
    return None


def _download_poppler_windows(verbose: bool = True) -> Path | None:
    target = _bundled_dir()
    target.mkdir(parents=True, exist_ok=True)

    if verbose:
        print(f"[i] 正在下载 poppler-windows {POPPLER_WIN_VERSION} …")
        print(f"    {POPPLER_WIN_URL}")

    try:
        with urllib.request.urlopen(POPPLER_WIN_URL, timeout=120) as resp:
            blob = resp.read()
    except Exception as exc:
        if verbose:
            print(f"[x] 下载失败: {exc}", file=sys.stderr)
            print(f"    请手动从 {POPPLER_WIN_URL} 下载并解压到 {target}", file=sys.stderr)
        return None

    try:
        with zipfile.ZipFile(io.BytesIO(blob)) as zf:
            zf.extractall(target)
    except zipfile.BadZipFile as exc:
        if verbose:
            print(f"[x] 解压失败 (zip 损坏): {exc}", file=sys.stderr)
        return None

    found = _find_bin_dir(target)
    if not found:
        if verbose:
            print(f"[x] 解压完成但找不到 pdfinfo.exe — 请检查 {target}", file=sys.stderr)
        return None

    if verbose:
        print(f"[i] poppler 已就绪 ✓ → {found}")
    return found


if __name__ == "__main__":
    # Manual probe: `python3 scripts/poppler_bootstrap.py`
    p = ensure_poppler(verbose=True)
    if p is None and not has_poppler():
        print("[!] poppler 不可用。", file=sys.stderr)
        sys.exit(1)
    print(f"poppler dir: {p or '<system PATH>'}")
