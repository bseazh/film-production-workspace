# 影·统 — 影视制片统筹工作台 (Film Production Workspace)

> **让传统的多 Sheet 顺场表 Excel，变成实时联动、拖拽排期、AI 赋能的网页版制片统筹工作台。**

- **在线体验**：[https://film-production.hehaizhao.site/](https://film-production.hehaizhao.site/)
- **技术栈**：Python 3.8+ (Flask) + React 18（预编译 `*.js` + 源码 `*.jsx`，零 Node.js 运行时依赖）
- **核心理念**：**顺场表为唯一真源 (Single Source of Truth)** · 派生视图实时计算 · 导出永远另存带时间戳新 `.xlsx`

---

## 目录

- [为什么做这个项目](#为什么做这个项目)
- [业务闭环与核心功能](#业务闭环与核心功能)
- [整体技术架构图](#整体技术架构图)
- [交互模块与数据流向图](#交互模块与数据流向图)
- [十大核心视图与辅助工具](#十大核心视图与辅助工具)
- [快速开始（剧组/制片用户）](#快速开始剧组制片用户)
- [外部 API 配置（可选 AI 与地图能力）](#外部-api-配置可选-ai-与地图能力)
- [开发者指南（目录结构与数据契约）](#开发者指南目录结构与数据契约)

---

## 为什么做这个项目

传统剧组统筹高度依赖手工维护一份包含 **顺场表、分场表、角色戏份表、大计划** 的巨型 Excel：
1. **改一处忘三处**：顺场表调整场次或角色，分场表和角色戏份统计容易漏改、错算。
2. **排期靠剪贴**：按拍摄日编排大计划、核对演员档期冲突、追踪甩戏/补拍/重拍非常繁琐。
3. **通告单与日报表割裂**：每日通告单需要手动查天气、算车程、抄场次；收工后的 PDF/照片日报表又要人工录入销场。

**影·统** 将整套统筹流程装进一个可双击启动的轻量 Web 工作台，既保留剧组熟悉的表格手感和 Excel 套表导出格式，又实现全链路自动联动。

---

## 业务闭环与核心功能

```mermaid
flowchart LR
    A["1. 导入顺场表 (.xlsx)"] --> B["2. 顺场表编辑 (唯一真源)"]
    B --> C["3. 实时派生: 分场表 / 角色戏份 / 梗概"]
    B --> D["4. 大计划拖拽排期 + 演员档期冲突校验"]
    D --> E["5. 生成每日通告单 (天气 + 高德车程)"]
    E --> F["6. 上传拍摄日报表 (Doubao AI 识别销场)"]
    F --> G["7. 生产进度 & 数据看板监控"]
    G --> H["8. 一键导出带样式多 Sheet 套表 (.xlsx)"]
    F -.->|"状态回写 (已拍 / 甩戏 / 补拍 / 重拍)"| B
```

---

## 整体技术架构图

```mermaid
flowchart TB
    subgraph Client["前端层 (浏览器 · React 18 SPA)"]
        UI["10 个主标签页 + 工具/档案弹窗"]
        State["状态机 reducer.jsx + 50 步撤销栈 (⌘Z / ⌘⇧Z)"]
        Derived["useMemo 实时派生引擎 (分场 / 角色 / 统计)"]
        UI <--> State
        State --> Derived
    end

    subgraph Server["后端层 (Python 3.8+ · Flask)"]
        API["run_viewer.py (REST API & 静态资源)"]
        Importer["import_workbook.py (Excel 解析与角色单字学习)"]
        Exporters["导出引擎 (export_excel / bigplan / callsheet / synopsis)"]
        Parsers["AI 与解析模块 (parse_day_report / availability / crew)"]
        Ctx["WorkspaceContext & versions.py (多项目与版本快照)"]
    end

    subgraph Storage["本地持久化层 (workspace/)"]
        JSON["master.json / schedule.json / profile.json / role_schedule.json / production_reports.json"]
        Files["template.xlsx / exports/ / uploads/day_reports/ / snapshots/"]
    end

    subgraph External["外部服务 (按需启用 · api_config.json)"]
        DeepSeek["DeepSeek API (档期解析 / 剧组解析 / 黄历宜忌)"]
        Doubao["豆包 Doubao 多模态 (PDF/图片日报表识别)"]
        Amap["高德地图 API (实景地理编码 + 驾车路线耗时)"]
        QWeather["和风天气 API (拍摄日预报与历史天气)"]
    end

    Client <-->|"HTTP JSON (/api/*)"| API
    API --> Importer
    API --> Exporters
    API --> Parsers
    API --> Ctx
    Importer --> JSON
    Exporters --> Files
    Ctx <--> JSON
    Parsers --> DeepSeek
    Parsers --> Doubao
    API --> Amap
    API --> QWeather
```

---

## 交互模块与数据流向图

所有前端编辑动作均通过 `reducer.jsx` 统一派发并自动同步至后端 JSON，派生视图由 `master.json` 纯函数实时计算，确保数据零分歧：

```mermaid
flowchart LR
    subgraph Sources["核心数据源 (可写)"]
        Master["master.json (顺场表行、页数×100、角色出场、废场标记)"]
        Schedule["schedule.json (大计划日分组、场次状态、实际拍摄日)"]
        RoleSch["role_schedule.json (演员档期区间)"]
        Reports["production_reports.json (每日生产进度与日报)"]
        Styles["view_styles.json (单元格背景/文字高亮)"]
    end

    subgraph Views["交互视图模块"]
        V_Master["顺场表 (master.jsx) - 直接编辑/复制行/废场/状态高亮"]
        V_Derived["分场表 & 角色戏份 (components.jsx) - 只读派生/勘景状态"]
        V_Roles["演员档期 (roles.jsx) - 档期时间轴 + AI 自然语言录入"]
        V_BigPlan["大计划 (bigplan.jsx) - 跨日拖拽排期 + 天气查询"]
        V_Screenplay["销场 (app.jsx) - 拍摄状态切换 (已拍/甩/补/重/增)"]
        V_Prod["生产进度 (production.jsx) - 日报表上传识别 + 进度面板"]
        V_Call["通告单 (callsheet.jsx) - 每日通告预览/导出 + 车程计算"]
        V_Dash["看板 (dashboard.jsx) - Chart.js 进度与戏份图表"]
        V_Aux["辅助模块: 梗概 / 地图 / 故事线 / 黄历 / 时空隧道"]
    end

    Master --> V_Master
    V_Master -->|"SET_FIELD / FILL_CELLS / TOGGLE_ROLE_CELL"| Master
    Master -->|"纯函数派生 (useMemo)"| V_Derived
    Master --> V_BigPlan
    Schedule <-->|"MOVE_SCENES / GROUP_* / SET_SCENE_STATUS"| V_BigPlan
    Schedule <--> V_Screenplay
    RoleSch <-->|"RS_* Actions"| V_Roles
    Reports <-->|"PR_PATCH / PR_APPLY_PARSED"| V_Prod
    Master & Schedule & RoleSch & Reports --> V_Call
    Master & Schedule & RoleSch & Reports --> V_Dash
    Styles <-->|"STYLE_APPLY / STYLE_CLEAR"| Views
```

---

## 十大核心视图与辅助工具

| 模块 | 标签页 / 入口 | 核心交互与功能 | 主要源码 |
|---|---|---|---|
| **顺场表** | `顺场表` | 多维表格直接编辑（双击改字段、单击切换 17+ 角色出场单字）、整行复制粘贴、软删除（废场）、状态高亮条、50 步撤销/重做 | `assets/viewer/static/master.jsx` |
| **分场表** | `分场表` | 由顺场表实时按「场景/次场景」分组派生，支持勘景状态标记、新增自定义分组、单元格上色 | `assets/viewer/static/components.jsx` |
| **角色戏份** | `角色戏份` | 按角色自动统计场数与页数（内部以整数 ×100 存储页数，避免浮点误差），只读联动刷新 | `assets/viewer/static/components.jsx` |
| **演员档期** | `演员档期` | 维护每位演员的进组/离组与请假档期；支持粘贴微信通告文本，调用 DeepSeek 自动解析为结构化时段 | `assets/viewer/static/roles.jsx`, `scripts/parse_availability.py` |
| **大计划** | `大计划` | 按拍摄日分组管理场次，支持跨日拖拽排期、日期级联顺延、甩/补/重/增状态标注、天气查询与大计划独立导出 | `assets/viewer/static/bigplan.jsx`, `scripts/export_bigplan.py` |
| **销场** | `销场` | 聚焦每场戏的拍摄完成状态（未拍 / 已拍 / 甩戏 / 补拍 / 重拍 / 新增）及实际拍摄日记录 | `assets/viewer/static/app.jsx` |
| **生产进度** | `生产进度` | 上传 PDF/图片版拍摄日报表（支持扫描件），调用豆包多模态识别场次完成情况并生成状态 Diff 一键应用 | `assets/viewer/static/production.jsx`, `scripts/parse_day_report.py` |
| **梗概** | `梗概` | 聚合场次梗概与排期信息，支持一键导出场次梗概文档 | `assets/viewer/static/app.jsx`, `scripts/export_synopsis.py` |
| **通告单** | `通告单` | 按拍摄日生成标准剧组通告单，支持 AI 解析剧组人员名单、高德地理编码与酒店/片场驾车耗时计算、导出通告 `.xlsx` | `assets/viewer/static/callsheet.jsx`, `scripts/export_callsheet.py` |
| **数据看板** | `看板` | 基于 Chart.js 可视化全片场数/页数推进曲线、各角色戏份分布、勘景与拍摄完成率 | `assets/viewer/static/dashboard.jsx` |
| **工具与档案** | 顶部下拉菜单 | **地图**（高德实景点位标注）、**故事线**（分镜/剧本上传与关联）、**黄历**（AI 拍摄宜忌）、**时空隧道**（历史排期回溯）、**版本快照**、**多项目切换** | `timetunnel.jsx`, `versions.py` |

---

## 快速开始（剧组/制片用户）

### 方式一：双击一键启动（推荐）
无需配置环境，启动器会自动检查 Python、安装依赖并打开浏览器（默认 `http://127.0.0.1:8765/`）：
- **macOS**：双击 `启动/启动工作台_Mac.command`
- **Windows**：双击 `启动/启动工作台_Windows.bat`

### 方式二：命令行启动

```bash
# 1. 安装 Python 依赖
python3 -m pip install -r assets/requirements.txt

# 2. 启动工作台（会自动探测空闲端口 8765-8780 并打开浏览器）
python3 scripts/launcher.py
```

或直接指定工作区启动 Flask 服务（适合服务端部署）：

```bash
python3 scripts/run_viewer.py \
  --workspace ./workspace \
  --host 127.0.0.1 --port 8765
```

> **关于 PDF 扫描件日报表（Poppler 依赖）**：
> - **Windows**：`launcher.py` 首次启动会自动下载 `poppler-windows` 到 `assets/bin/poppler-win/`。
> - **macOS**：`brew install poppler`
> - **Ubuntu/Debian**：`sudo apt-get install poppler-utils`

---

## 外部 API 配置（可选 AI 与地图能力）

基础统筹功能（顺场/分场/角色/大计划/Excel 导入导出）**完全离线可用**。如需启用 AI 日报表识别、自然语言档期解析、天气与高德路线计算，请复制模板并填入对应密钥：

```bash
cp api_config.example.json api_config.json
```

```json
{
  "deepseek_api_key": "你的 DeepSeek Key（档期/剧组解析、黄历）",
  "doubao_api_key": "你的 豆包 Doubao Key（PDF/图片日报表识别）",
  "amap_api_key": "你的 高德 Web 服务 Key（地理编码与驾车距离）",
  "amap_js_key": "你的 高德 JS API Key（地图面板渲染）",
  "amap_js_secret": "你的 高德 JS 安全密钥",
  "qweather_api_key": "你的 和风天气 Key",
  "qweather_host": "你的 和风天气 API Host"
}
```

> 安全提示：`api_config.json` 已加入 `.gitignore`，请勿将真实密钥提交到代码仓库。

---

## 开发者指南（目录结构与数据契约）

### 目录结构

```text
film-production-workspace/
├── README.md                         # 项目说明文档
├── CLAUDE.md                         # AI Agent 快速操作参考
├── SKILL.md                          # Agent Skill 定义与使用规范
├── api_config.example.json           # 外部 API 密钥配置模板
├── assets/
│   ├── requirements.txt              # Python 依赖 (flask, openpyxl, pypdf, pdf2image, Pillow)
│   ├── templates/                    # Excel 导出模板
│   └── viewer/
│       ├── templates/index.html      # 单页应用挂载页
│       └── static/                   # React 前端 (*.jsx 源码与预编译 *.js) + styles.css + vendor/
├── scripts/
│   ├── launcher.py                   # 主启动器（依赖检查、首次导入、端口探测、开浏览器）
│   ├── run_viewer.py                 # Flask Web 服务与全部 /api/* 路由
│   ├── workspace_context.py          # 多项目工作区上下文切换
│   ├── workspace_common.py           # JSON 读写、页数×100 转换等公共工具
│   ├── versions.py                   # 工作区快照保存、切换与清理
│   ├── import_workbook.py            # 顺场表 .xlsx 解析与角色单字自动学习
│   ├── export_excel.py               # 4+ Sheet 套表导出（保留 template.xlsx 样式）
│   ├── export_bigplan.py             # 大计划独立 Excel 导出
│   ├── export_callsheet.py           # 每日通告单 Excel 导出
│   ├── export_synopsis.py            # 场次梗概导出
│   ├── parse_day_report.py           # 豆包多模态日报表解析
│   ├── parse_availability.py         # DeepSeek 演员档期解析
│   ├── parse_crew.py                 # 剧组人员名单解析
│   ├── weather.py                    # 和风天气 + 高德城市解析
│   ├── amap_directions.py            # 高德驾车路径与耗时计算
│   └── poppler_bootstrap.py          # 跨平台 Poppler 二进制自动解析
├── references/
│   ├── contracts.md                  # 核心 JSON 数据契约定义
│   └── 拍摄期面板公式说明.md           # 生产进度面板统计口径说明
└── 启动/
    ├── 启动工作台_Mac.command
    └── 启动工作台_Windows.bat
```

### 核心数据契约摘要

详细字段定义见 [`references/contracts.md`](references/contracts.md)：
- **`profile.json`**：静态项目配置（项目名、表头行、列映射、主要角色单字缩写表）。
- **`master.json`**：顺场表主数据（每行含全局唯一 `id`、`discarded` 废场标记、`fields` 字段字典；`pages` 以整数 `×100` 存储）。
- **`schedule.json`**：大计划独立存储（`groups[]` 按日分组及 `sceneIds` 列表 + `sceneState{}` 每场拍摄状态与实际日期）。
- **`exports/`**：所有导出操作均生成带时间戳的新 `.xlsx` 文件，绝不覆盖原始导入文件。
