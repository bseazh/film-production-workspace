# 影·统 影视统筹工作台 — AI Agent 快速参考

## 这是什么项目

一个本地 Web 工作台，帮助影视统筹管理顺场表、角色档期、拍摄通告单和大计划。
技术栈：Python 3.8+ Flask 后端 + React 前端（单页应用，无需 Node.js）。

---

## 目录结构

```
film-production-workspace/          ← skill 根目录（本文件所在位置）
├── CLAUDE.md                       ← 本文件
├── api_config.json                 ← API 密钥模板（新工作区自动复制）
├── scripts/
│   ├── launcher.py                 ← 主入口：检查依赖、找 xlsx、启动 Flask
│   ├── run_viewer.py               ← Flask 应用本体
│   ├── export_callsheet.py         ← 导出拍摄通告单 xlsx
│   ├── export_bigplan.py           ← 导出大计划 xlsx
│   ├── import_workbook.py          ← 首次导入顺场表 xlsx
│   └── poppler_bootstrap.py        ← Windows 自动下载 poppler
├── assets/
│   ├── templates/                  ← Excel 模板文件
│   ├── viewer/static/              ← 前端 (app.jsx, styles.css)
│   └── requirements.txt            ← pip 依赖列表
└── 启动/
    ├── 启动工作台_Mac.command
    └── 启动工作台_Windows.bat

<crew>/Film_output/<项目名>/workspace/   ← 所有项目数据（在 skill 外部）
    ├── master.json                 ← 顺场表主数据
    ├── profile.json                ← 项目配置（列定义、项目名等）
    ├── api_config.json             ← 本项目的 API 密钥
    └── ...

<crew>/Film_output/log/             ← 启动日志（每次启动生成一个文件）
    └── startup-YYYYMMDD-HHMMSS.log
```

---

## 如何启动

### 方法一：双击启动脚本（推荐用户使用）

- **Mac**：双击 `启动/启动工作台_Mac.command`
- **Windows**：双击 `启动/启动工作台_Windows.bat`

### 方法二：命令行（AI agent 或开发者使用）

```bash
# Mac / Linux
python3 film-production-workspace/scripts/launcher.py

# Windows（任选其一）
python film-production-workspace\scripts\launcher.py
py     film-production-workspace\scripts\launcher.py
```

启动后浏览器自动打开 `http://127.0.0.1:8765/`。

### 方法三：直接启动 Flask（跳过依赖检查，适合已知环境）

```bash
python3 film-production-workspace/scripts/run_viewer.py \
  --workspace "<crew>/Film_output/<项目名>/workspace" \
  --host 127.0.0.1 --port 8765
```

---

## Windows 常见启动失败原因

| 现象 | 原因 | 解决方法 |
|------|------|----------|
| `'python' is not recognized` | Python 未加入 PATH | 重装 Python 时勾选"Add to PATH"；或改用 `py launcher.py` |
| `ModuleNotFoundError: flask` | pip 安装失败或装到了错误的 Python | 手动执行 `py -m pip install -r assets/requirements.txt` |
| `Address already in use` / 端口占用 | 上次服务未正常退出 | launcher 会自动换端口；或任务管理器结束 python.exe |
| 终端乱码 | cmd.exe 默认 GBK 编码 | 执行 `chcp 65001` 切换 UTF-8；或用 Windows Terminal |
| poppler 下载失败 | 网络受限或无写权限 | 手动下载解压到 `assets/bin/poppler-win/`（仅影响 PDF 日报上传） |
| 防火墙弹窗后无法访问 | Windows Defender 拦截 Flask | 允许 python.exe 访问本地网络 |
| 窗口一闪而过 | 启动报错但窗口立即关闭 | 查看 `Film_output/log/startup-*.log` 获取完整错误信息 |

---

## 日志位置

每次启动都会在以下路径生成一个带时间戳的日志文件：

```
<crew>/Film_output/log/startup-YYYYMMDD-HHMMSS.log
```

日志包含完整的 stdout + stderr，是排查 Windows 启动问题的首选工具。

---

## API 密钥配置

密钥存储在工作区的 `api_config.json`（不在 skill 内）：

```json
{
  "deepseek_api_key": "sk-...",
  "doubao_api_key": "...",
  "amap_api_key": "...",
  "amap_js_key": "...",
  "amap_js_secret": "...",
  "qweather_api_key": "...",
  "qweather_host": "mn3aar5hte.re.qweatherapi.com"
}
```

skill 根目录的 `api_config.json` 是模板，新建工作区时自动复制过去。

---

## 依赖说明

```
flask          Web 框架
openpyxl       读写 Excel
pypdf          PDF 元数据读取
pdf2image      扫描版 PDF 转图片（需要 poppler）
Pillow         图片处理
```

poppler 是系统级依赖（非 pip）：
- **Windows**：launcher 自动下载，或手动解压到 `assets/bin/poppler-win/`
- **macOS**：`brew install poppler`
- **Linux**：`sudo apt-get install poppler-utils`

---

## 给 AI Agent 的操作指引

**查看当前项目数据：**
```bash
ls <crew>/Film_output/
cat <crew>/Film_output/<项目名>/workspace/profile.json
```

**检查最新启动日志：**
```bash
ls -t <crew>/Film_output/log/ | head -1
# 然后读取该文件
```

**检查端口是否被占用：**
```bash
# Mac/Linux
lsof -i :8765
# Windows
netstat -ano | findstr :8765
```

**重新安装依赖：**
```bash
python3 -m pip install -r film-production-workspace/assets/requirements.txt
```

**验证 Flask 可以启动（不打开浏览器）：**
```bash
python3 -c "import flask, openpyxl, pypdf; print('依赖 OK')"
```
