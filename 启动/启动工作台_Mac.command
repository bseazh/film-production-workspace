#!/bin/bash
# 影视统筹工作台 — Mac 启动器
# 双击此文件即可启动。如双击没反应，请右键→"打开方式"→"终端 / Terminal"。

set -e

# 确保自身有执行权限（skill 安装后可能丢失 +x）
chmod +x "${BASH_SOURCE[0]}" 2>/dev/null || true

# 此文件在 启动/ 子目录，往上一级才是项目根目录
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$SCRIPT_DIR"

# 找 Python：优先 python3
if command -v python3 >/dev/null 2>&1; then
  PY=python3
elif command -v python >/dev/null 2>&1; then
  PY=python
else
  echo ""
  echo "  ✗ 没有找到 Python 3。"
  echo ""
  echo "  请先安装：访问 https://www.python.org/downloads/"
  echo "  装好后重新双击此文件即可。"
  echo ""
  read -p "按回车键退出…" _
  exit 1
fi

exec "$PY" "$SCRIPT_DIR/scripts/launcher.py"
