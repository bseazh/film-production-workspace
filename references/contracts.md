# 数据契约 · Data Contracts

本文档定义 `workspace/` 下三份核心 JSON 文件的结构。所有读写代码都必须遵守这些 shape。

---

## 1. `profile.json` — 静态配置（首次导入后只读）

```json
{
  "projectName": "疯狂的黑鱼",
  "sourceWorkbook": "疯狂的黑鱼_统筹文件0212_对外.xlsx",
  "sheetName": "顺场表",
  "headerRow": 2,
  "dataStartRow": 4,
  "columns": [
    {
      "id": "ji",
      "label": "集",
      "excelColumn": 1,
      "excelColumnLetter": "A",
      "type": "string",
      "group": "meta"
    },
    {
      "id": "pages",
      "label": "页数",
      "excelColumn": 9,
      "excelColumnLetter": "I",
      "type": "page",
      "group": "page"
    },
    {
      "id": "role_唐勇",
      "label": "唐勇",
      "excelColumn": 11,
      "excelColumnLetter": "K",
      "type": "role",
      "group": "role",
      "abbrev": "勇"
    }
  ],
  "roleAbbreviations": {
    "唐勇": "勇",
    "宋大宝": "大",
    "胡赟": "赟"
  }
}
```

### 列类型 (column.type)
- `string` — 普通文本
- `page` — 页数（存为整数 ×100，例如 30 = 0.3 页）
- `role` — 角色出场列（值为单字或空）

### 列分组 (column.group)
- `meta` — 集 / 场 / 拍摄日（行标识）
- `scene` — 场景 / 次场景 / 实景地 / 光景 / 内外
- `page` — 页数
- `summary` — 场次梗概
- `role` — 17 个主要角色
- `extras` — 特约 / 群演 / 服化道提示等

> dataStartRow = 4 是因为原 Excel 的第 3 行是项目汇总行（如 "828场208页..."）。导入时跳过第 3 行；导出时由代码重新生成。

---

## 2. `master.json` — 顺场表数据（唯一真源，可写）

```json
{
  "rows": [
    {
      "id": "顺场表:4",
      "excelRow": 4,
      "sourceOrder": 0,
      "discarded": false,
      "fields": {
        "ji": "1",
        "chang": 1,
        "shoot_day": "",
        "scene": "远郊农舍",
        "subscene": "外屋内外",
        "tod": "日",
        "io": "内/外",
        "pages": 50,
        "summary": "唐勇四人规划绑架",
        "role_唐勇": "勇",
        "role_宋大宝": "大",
        "role_胡赟": "赟"
      }
    }
  ]
}
```

### 行字段
- `id` — 唯一字符串。原始行 = `"顺场表:N"`（N 是 Excel 行号）；新建行 = `"_new_<时间戳>_<随机>"`
- `excelRow` — 原 Excel 行号（新建行为 `null`）
- `sourceOrder` — 原始顺序，仅用于稳定排序参考（新建行为 -1）
- `discarded` — 软删除标记。废场行：保留在数组里，但不计入派生统计；导出时仍写到顺场 sheet 并加删除线
- `fields` — 列 id → 值的字典。`pages` 字段是整数 ×100；`role_X` 字段是单字字符串或空串

### 不变量
- `id` 全局唯一
- `discarded === true` 的行的 id 不应出现在 `schedule.groups[].sceneIds` 中（reducer 在标记废场时自动清理）

---

## 3. `schedule.json` — 大计划（可写）

```json
{
  "groups": [
    {
      "id": "2026-03-15::draft_xxx",
      "date": "2026-03-15",
      "note": "市区夜戏 / 凌志车提前进场",
      "sceneIds": ["顺场表:50", "顺场表:51", "顺场表:52"]
    },
    {
      "id": "_draft_1730000000000_a1b2",
      "date": null,
      "note": "",
      "sceneIds": []
    }
  ],
  "sceneState": {
    "顺场表:50": {
      "status": "已拍",
      "actualDate": "2026-03-18"
    },
    "顺场表:51": {
      "status": "未拍",
      "actualDate": null
    }
  }
}
```

### Group 字段
- `id` — 字符串。日期已设：`"<ISO日期>::<原 draft id>"`；草稿态：`"_draft_<时间戳>_<随机>"`
- `date` — ISO 格式日期 `"YYYY-MM-DD"` 或 `null`（草稿态）
- `note` — 备注（用户手填，目前替代 A/B 组功能）
- `sceneIds` — 这一天要拍的场次 id 数组，顺序即为拍摄顺序

### sceneState 字段
- 键是 `master.rows[].id`
- `status` — 三档状态：`"未拍"` / `"已拍"` / `"待补拍"`
- `actualDate` — 实际拍摄日 ISO 字符串，或 `null`
  - 当状态从非"已拍"变成"已拍"且 `actualDate` 为空时，自动填入所在 group 的 `date`

### 不变量
- 一场只能在一个 group 里（即一个 sceneId 不能同时出现在多个 `groups[].sceneIds` 中）
- `sceneState` 的键不需要与任何 group 关联——拖回未排期时 `sceneState` 保留（per design Z6）
- 派生量「未排期场次」 = `master.rows(非废场)` 减去 所有 `groups[].sceneIds` 的并集

---

## 4. 导出 xlsx 的 sheet 顺序

导出文件包含且仅包含 4 个 sheet（按此顺序）：

1. **顺场表** — 在 template.xlsx 基础上 patch；保留原样式；废场行带删除线
2. **分场表** — 按 `场景` 分组，每组一个 banner 行（深底奶油黄字）
3. **角色戏份表** — 按 17 角色分段，每段一个 banner 行
4. **大计划** — 按 group 分日，每日一个 banner 行；末尾追加未排期段；额外 3 列：计划拍摄日期 / 状态 / 实际拍摄日期

源 xlsx 的其它 sheet（如「分场表（动作组）」「大计划0212」）**不会**出现在导出文件中。

---

## 5. API 契约（Flask 后端）

| 方法 | 路径 | 入参 | 返回 |
|---|---|---|---|
| GET  | `/api/workspace`   | — | `{profile, master, schedule}` |
| POST | `/api/master`      | 完整 master.json | `{ok, rowCount}` |
| POST | `/api/schedule`    | 完整 schedule.json | `{ok, groupCount}` |
| POST | `/api/export`      | `{}` | `{ok, path, filename, relativePath}` |
| POST | `/api/open-folder` | `{}` | `{ok}` |

POST 是**整体替换式保存**——前端始终发送完整的 JSON，后端直接覆盖文件。这种设计简单可靠，配合前端的 300ms debounce 完全够用（master.json 大约 200KB）。
