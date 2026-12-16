---
name: film-production-workspace
description: 影视制片统筹工作台。将传统的顺场表 Excel 升级为可双击启动的网页版多维表格——顺场表可直接编辑，分场表/角色戏份表实时联动派生，大计划支持拖拽排期与状态跟踪，导出新 xlsx 永远另存为带时间戳的版本。 适用场景：需要在影视项目中查看、编辑或重组顺场表统筹数据；需要把电影/剧集的拍摄场次按"日"组织成大计划；需要按场景或角色重新审视戏份分布。当用户提到"统筹"、"顺场表"、"分场表"、"大计划"、"角色戏份"、"日报表"、"通告单"、"剧组排期"等术语时使用。不适用场景：单纯的 Excel 读写（用 xlsx skill）；财务表/人事表等非影视统筹用 Excel；剧本格式化或台本编辑。当用户说"帮我启动工作台"、"打开统筹工作台"、"启动后端"、"开一下工作台"、"帮我开工作台"时，直接执行启动流程，不需要用户双击任何文件。
---

# 影视统筹工作台 · Film Production Workspace

## 用途

把影视制片用的统筹 Excel（顺场表 + 分场表 + 角色戏份表 + 大计划）从一份易出错、需手动同步的多 sheet xlsx，升级成一个可双击启动的网页应用：

- **顺场表是唯一真源**，可在网页里像多维表格一样直接编辑（双击单元格、单击角色列切换、右键插入行等）
- **分场表 / 角色戏份表实时派生**——改顺场表，所有派生视图秒级更新
- **大计划独立存储**——用户拖拽场次到"日"分组里，每场可标状态（未拍 / 已拍 / 待补拍）和实际拍摄日
- **导出永远另存**——一键生成带时间戳的新 xlsx（4 sheet 全部刷新），原文件永不被覆盖
- **跨平台双击启动**——Mac 双击 `.command`，Windows 双击 `.bat`，自动装依赖、起 Flask、开浏览器
- **也可通过 Claude 直接启动**——说"帮我启动工作台"即可，无需双击任何文件

## 通过 Claude 启动（推荐）

**用户触发词**（说以下任意一句即可）：

- "帮我启动工作台"
- "打开统筹工作台"
- "启动后端"
- "开一下工作台"
- "帮我开工作台"
- "启动统筹"
- "开启工作台"

---

## Claude 操作指南（收到启动请求后按此执行）

> 本节是给 Claude 的操作手册，不是给用户看的。

**第一步：确认 skill 根目录**

skill 根目录固定为：
```
/Users/Apple/Documents/Project/crew/film-production-workspace
```
（即本文件所在目录）

**第二步：检查并安装 Python 依赖**

```bash
python3 -m pip install --quiet flask openpyxl pypdf pdf2image Pillow 2>&1 | tail -3
```

如果 pip 报 externally-managed-environment，加 `--break-system-packages`。

**第三步：在后台启动服务**

```bash
cd /Users/Apple/Documents/Project/crew/film-production-workspace
python3 scripts/launcher.py
```

用 `run_in_background=True` 在后台运行，这样 Claude 不会被阻塞。

**第四步：等待服务就绪**

用 Monitor 或轮询检查端口 8765 是否已监听：
```bash
until curl -s http://127.0.0.1:8765/ > /dev/null 2>&1; do sleep 1; done; echo "ready"
```
超时 15 秒后若仍未就绪，告知用户手动访问 http://127.0.0.1:8765/

**第五步：打开浏览器**

- macOS：`open http://127.0.0.1:8765/`
- WSL2 / Linux：`explorer.exe http://127.0.0.1:8765/` 或 `wslview http://127.0.0.1:8765/`
- Windows 原生：`cmd.exe /c start http://127.0.0.1:8765/`

**第六步：告知用户**

告诉用户：工作台已在 http://127.0.0.1:8765/ 运行，浏览器应已自动打开。如未打开请手动访问。

**注意事项：**
- 无需 xlsx 文件也能启动，工作台会自动加载上次的项目
- 如果端口 8765 被占用，launcher.py 会自动换用 8766–8780 中的空闲端口，注意观察输出
- 服务崩溃会自动重启，无需手动干预
- 用户想停止服务时，找到后台任务 kill 掉即可

## 工作流

```
film-production-workspace/
├─ 启动/
│   ├─ 启动工作台_Mac.command     ←  Mac 用户双击这个
│   └─ 启动工作台_Windows.bat     ←  Windows 用户双击这个（或让 Claude 启动）
├─ SKILL.md
├─ scripts/                       ←  Python 后端
├─ assets/                        ←  前端 + 配置
├─ references/                    ←  数据契约文档
└─ (Film_output/ 在项目根目录)    ←  首次启动后自动生成
    └─ <项目名>/workspace/
        ├─ master.json            ←  顺场表（唯一真源）
        ├─ schedule.json          ←  大计划
        ├─ profile.json           ←  列定义、角色单字
        ├─ template.xlsx          ←  源文件复本（导出样式模板）
        └─ exports/               ←  历次导出的 xlsx
```

1. 说"帮我启动工作台"，或双击对应平台的启动文件
2. 启动器自动：检查 Python → pip install 依赖 → 起 Flask → 开浏览器
3. 首次使用：在工作台里上传 xlsx 导入，或把 xlsx 放到 skill 根目录后重启
4. 用户在四个 tab 里工作（顺场可编辑，分场/角色派生只读，大计划排期）
5. 改动实时存到 `workspace/master.json` 与 `workspace/schedule.json`
6. 点右上角「导出 Excel」→ 生成 `workspace/exports/xxx_统筹_<时间戳>.xlsx`

## 核心数据模型

| 文件 | 性质 | 内容 |
|---|---|---|
| `master.json` | 唯一真源 | 顺场表全部行（含角色出场标记、页数、是否废场） |
| `schedule.json` | 独立持久化 | `groups[]`（按日分组）+ `sceneState{}`（每场状态/实际日期） |
| `profile.json` | 静态配置 | 列定义、17 角色单字映射、源 sheet 名等 |
| `template.xlsx` | 导出模板 | 源 xlsx 的复本，导出时取样式用，永不修改 |

派生视图（分场表 / 角色戏份表 / 未排期场次列表）在前端通过 `useMemo` 实时计算，**不持久化**，避免人工同步出错。

## 核心规则

- **唯一真源原则**：分场表与角色戏份表是顺场表的纯函数派生
- **永远另存**：导出生成新 xlsx，原文件永不被覆盖
- **页数精度**：内部以整数 ×100 存（避免浮点累加误差）
- **撤销栈**：50 步深度，⌘Z / ⌘⇧Z 快捷键，覆盖顺场编辑、废场切换、大计划增删拖、状态切换
- **软删除（废场）**：废场不影响顺场表行的存在，但不计入派生视图统计；导出时仍写入顺场 sheet 并带删除线样式

## 文件清单

| 路径 | 用途 |
|---|---|
| `启动/启动工作台_Mac.command` / `启动工作台_Windows.bat` | 平台启动器（thin shell wrapper） |
| `scripts/launcher.py` | 启动主体逻辑：依赖检查、首次导入、起服务、开浏览器 |
| `scripts/import_workbook.py` | 首次导入：解析顺场表，自动学习角色单字 |
| `scripts/run_viewer.py` | Flask 服务（GET/POST `/api/*`） |
| `scripts/export_excel.py` | 导出 4-sheet xlsx，使用 template.xlsx 样式 |
| `scripts/workspace_common.py` | JSON 读写、页数转换等工具函数 |
| `scripts/poppler_bootstrap.py` | 跨平台 poppler 解析器：Windows 首启自动下载 poppler-windows，Mac/Linux 走系统包管理器 |
| `scripts/parse_day_report.py` | Doubao 多模态调用：图片直传、PDF 优先抽文字、扫描件渲染 PNG |
| `assets/viewer/templates/index.html` | React 挂载页（CDN 加载 React 18 + Babel） |
| `assets/viewer/static/app.jsx` | 整个前端（约 1700 行，单文件） |
| `assets/viewer/static/styles.css` | 完整样式（剧组牛皮纸笔记本审美） |
| `assets/requirements.txt` | Python 依赖（flask, openpyxl, pypdf, pdf2image, Pillow） |
| `references/contracts.md` | JSON shapes 详细文档 |

## 依赖

**Python 包**（启动器自动 `pip install`，Claude 启动时同样会检查）：
- `flask` — Web 服务
- `openpyxl` — xlsx 读写
- `pypdf` — 提取可复制 PDF 的文字（首选路径）
- `pdf2image` + `Pillow` — 扫描 PDF 渲染成 PNG，再喂给 Doubao 多模态接口

**系统二进制**（`pdf2image` 必须，**不能 pip 安装**）：
- `poppler`（提供 `pdfinfo` / `pdftoppm`）
  - **Windows**：启动器自动从 GitHub 下载 [poppler-windows](https://github.com/oschwartz10612/poppler-windows/releases) 到 `assets/bin/poppler-win/`，**无需用户手动配置 PATH**。首次启动需联网（约 30 MB）。
  - **macOS**：启动器检测到缺失会询问是否自动 `brew install poppler`（要求已装 Homebrew）。
  - **Linux**：`sudo apt-get install poppler-utils`（Ubuntu/Debian）或 `sudo dnf install poppler-utils`（Fedora/RHEL）。

启动器（`launcher.py`）会在每次启动时检查 Python 包和 `poppler`，缺失则提示安装方式。
代码层面通过 `scripts/poppler_bootstrap.py` 统一解析路径——bundled 优先，回退到系统 PATH。

## 不在 MVP 范围

明确排除以避免范围蔓延：

- 多列排序 UI（默认 集→场，手动拖动可覆盖）
- A/B 组分组（暂用 banner 备注代替）
- 一场分多个 group（每场只能在一个分组）
- 撤销栈持久化（关闭浏览器即清）
- 全文搜索 / 多条件筛选
- 多人协作（单机单用户）
- 移动端适配（桌面浏览器）
- 特约 / 群演角色统计（只统 17 主要角色）

## 常见问题

**Q：Windows 双击 .bat 一闪而过？**
A：窗口关闭前来不及看错误信息。修复后的 .bat 会始终 `pause` 等待按键，并把所有输出写入项目根目录的 `startup.log`。如果仍然闪退，直接打开 `startup.log` 查看具体报错。最常见原因：
1. **Python 未安装或未加入 PATH** — 安装时务必勾选「Add Python to PATH」
2. **依赖包未安装** — 在命令提示符里手动执行：
   ```
   python -m pip install --user flask openpyxl pypdf pdf2image Pillow
   ```
3. **路径含中文或空格** — 把项目文件夹移到纯英文路径（如 `C:\crew\`）再试

**Q：启动后浏览器没自动打开？**
A：手动访问 http://127.0.0.1:8765/

**Q：依赖安装失败？**
A：在终端手动运行 `python3 -m pip install --user -r assets/requirements.txt`，或者加上 `--break-system-packages`。

**Q：怎么换源 xlsx？**
A：删除对应项目的 `workspace/` 文件夹，把新 xlsx 放进 skill 根目录，重新启动。

**Q：误废场了怎么办？**
A：⌘Z 撤销，或在顺场表点击该行的「已废场」按钮取消。

**Q：大计划里删除一天，里面的场会丢吗？**
A：不会。删除时会弹窗问你「并到上一天」还是「退回未排期」，状态和实际日期都会保留。

# 影视统筹工作台 · Film Production Workspace

## 用途

把影视制片用的统筹 Excel（顺场表 + 分场表 + 角色戏份表 + 大计划）从一份易出错、需手动同步的多 sheet xlsx，升级成一个可双击启动的网页应用：

- **顺场表是唯一真源**，可在网页里像多维表格一样直接编辑（双击单元格、单击角色列切换、右键插入行等）
- **分场表 / 角色戏份表实时派生**——改顺场表，所有派生视图秒级更新
- **大计划独立存储**——用户拖拽场次到"日"分组里，每场可标状态（未拍 / 已拍 / 待补拍）和实际拍摄日
- **导出永远另存**——一键生成带时间戳的新 xlsx（4 sheet 全部刷新），原文件永不被覆盖
- **跨平台双击启动**——Mac 双击 `.command`，Windows 双击 `.bat`，自动装依赖、起 Flask、开浏览器

## 工作流

```
我的电影项目/  ←  这个 skill 文件夹就是项目文件夹
├─ 疯狂的黑鱼.xlsx               ←  把你的源 xlsx 放进这里
├─ 双击启动_Mac.command           ←  Mac 用户双击这个
├─ 双击启动_Windows.bat           ←  Windows 用户双击这个
├─ SKILL.md
├─ scripts/                       ←  Python 后端
├─ assets/                        ←  前端 + 配置
├─ references/                    ←  数据契约文档
└─ workspace/                     ←  首次启动后自动生成
    ├─ master.json                ←  顺场表（唯一真源）
    ├─ schedule.json              ←  大计划
    ├─ profile.json               ←  列定义、角色单字
    ├─ template.xlsx              ←  源文件复本（导出样式模板）
    └─ exports/                   ←  历次导出的 xlsx
```

1. 用户把源 xlsx 放进 skill 根目录
2. 双击 `双击启动_Mac.command` 或 `双击启动_Windows.bat`
3. 启动器自动：检查 Python → pip install 依赖 → 首次导入 → 起 Flask → 开浏览器
4. 用户在四个 tab 里工作（顺场可编辑，分场/角色派生只读，大计划排期）
5. 改动实时存到 `workspace/master.json` 与 `workspace/schedule.json`
6. 点右上角「导出 Excel」→ 生成 `workspace/exports/xxx_统筹_<时间戳>.xlsx`

## 核心数据模型

| 文件 | 性质 | 内容 |
|---|---|---|
| `master.json` | 唯一真源 | 顺场表全部行（含角色出场标记、页数、是否废场） |
| `schedule.json` | 独立持久化 | `groups[]`（按日分组）+ `sceneState{}`（每场状态/实际日期） |
| `profile.json` | 静态配置 | 列定义、17 角色单字映射、源 sheet 名等 |
| `template.xlsx` | 导出模板 | 源 xlsx 的复本，导出时取样式用，永不修改 |

派生视图（分场表 / 角色戏份表 / 未排期场次列表）在前端通过 `useMemo` 实时计算，**不持久化**，避免人工同步出错。

## 核心规则

- **唯一真源原则**：分场表与角色戏份表是顺场表的纯函数派生
- **永远另存**：导出生成新 xlsx，原文件永不被覆盖
- **页数精度**：内部以整数 ×100 存（避免浮点累加误差）
- **撤销栈**：50 步深度，⌘Z / ⌘⇧Z 快捷键，覆盖顺场编辑、废场切换、大计划增删拖、状态切换
- **软删除（废场）**：废场不影响顺场表行的存在，但不计入派生视图统计；导出时仍写入顺场 sheet 并带删除线样式

## 文件清单

| 路径 | 用途 |
|---|---|
| `双击启动_Mac.command` / `双击启动_Windows.bat` | 平台启动器（thin shell wrapper） |
| `scripts/launcher.py` | 启动主体逻辑：依赖检查、首次导入、起服务、开浏览器 |
| `scripts/import_workbook.py` | 首次导入：解析顺场表，自动学习角色单字 |
| `scripts/run_viewer.py` | Flask 服务（GET/POST `/api/*`） |
| `scripts/export_excel.py` | 导出 4-sheet xlsx，使用 template.xlsx 样式 |
| `scripts/workspace_common.py` | JSON 读写、页数转换等工具函数 |
| `scripts/poppler_bootstrap.py` | 跨平台 poppler 解析器：Windows 首启自动下载 poppler-windows，Mac/Linux 走系统包管理器 |
| `scripts/parse_day_report.py` | Doubao 多模态调用：图片直传、PDF 优先抽文字、扫描件渲染 PNG |
| `assets/viewer/templates/index.html` | React 挂载页（CDN 加载 React 18 + Babel） |
| `assets/viewer/static/app.jsx` | 整个前端（约 1700 行，单文件） |
| `assets/viewer/static/styles.css` | 完整样式（剧组牛皮纸笔记本审美） |
| `assets/requirements.txt` | Python 依赖（flask, openpyxl, pypdf, pdf2image, Pillow） |
| `references/contracts.md` | JSON shapes 详细文档 |

## 依赖

**Python 包**（启动器自动 `pip install`）：
- `flask` — Web 服务
- `openpyxl` — xlsx 读写
- `pypdf` — 提取可复制 PDF 的文字（首选路径）
- `pdf2image` + `Pillow` — 扫描 PDF 渲染成 PNG，再喂给 Doubao 多模态接口

**系统二进制**（`pdf2image` 必须，**不能 pip 安装**）：
- `poppler`（提供 `pdfinfo` / `pdftoppm`）
  - **Windows**：启动器自动从 GitHub 下载 [poppler-windows](https://github.com/oschwartz10612/poppler-windows/releases) 到 `assets/bin/poppler-win/`，**无需用户手动配置 PATH**。首次启动需联网（约 30 MB）。
  - **macOS**：启动器检测到缺失会询问是否自动 `brew install poppler`（要求已装 Homebrew）。
  - **Linux**：`sudo apt-get install poppler-utils`（Ubuntu/Debian）或 `sudo dnf install poppler-utils`（Fedora/RHEL）。

启动器（`launcher.py`）会在每次启动时检查 Python 包和 `poppler`，缺失则提示安装方式。
代码层面通过 `scripts/poppler_bootstrap.py` 统一解析路径——bundled 优先，回退到系统 PATH。

## 不在 MVP 范围

明确排除以避免范围蔓延：

- 多列排序 UI（默认 集→场，手动拖动可覆盖）
- A/B 组分组（暂用 banner 备注代替）
- 一场分多个 group（每场只能在一个分组）
- 撤销栈持久化（关闭浏览器即清）
- 全文搜索 / 多条件筛选
- 多人协作（单机单用户）
- 移动端适配（桌面浏览器）
- 特约 / 群演角色统计（只统 17 主要角色）

## 常见问题

**Q：Windows 双击 .bat 一闪而过？**
A：窗口关闭前来不及看错误信息。修复后的 .bat 会始终 `pause` 等待按键，并把所有输出写入项目根目录的 `startup.log`。如果仍然闪退，直接打开 `startup.log` 查看具体报错。最常见原因：
1. **Python 未安装或未加入 PATH** — 安装时务必勾选「Add Python to PATH」
2. **依赖包未安装** — 在命令提示符里手动执行：
   ```
   python -m pip install --user flask openpyxl pypdf pdf2image Pillow
   ```
3. **路径含中文或空格** — 把项目文件夹移到纯英文路径（如 `C:\crew\`）再试

**Q：启动后浏览器没自动打开？**
A：手动访问 http://127.0.0.1:8765/

**Q：依赖安装失败？**
A：在终端手动运行 `python3 -m pip install --user -r assets/requirements.txt`，或者加上 `--break-system-packages`。

**Q：怎么换源 xlsx？**
A：删除 `workspace/` 文件夹，把新 xlsx 放进 skill 根目录，重新双击启动器。

**Q：误废场了怎么办？**
A：⌘Z 撤销，或在顺场表点击该行的「已废场」按钮取消。

**Q：大计划里删除一天，里面的场会丢吗？**
A：不会。删除时会弹窗问你「并到上一天」还是「退回未排期」，状态和实际日期都会保留。
