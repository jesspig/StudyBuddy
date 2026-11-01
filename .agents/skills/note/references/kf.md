# KF：本知识库的格式

**KF（Knowledge Format）** 是本知识库自有的格式。它**参考**了 OKF 的若干机制，但**不是 OKF，也不宣称遵守 OKF**。

## 一、结构

知识库是 `notes/` 下的目录树，每篇笔记是一个带 YAML frontmatter 的 Markdown 文件。

```text
notes/
├── index.md          目录索引（由 kb reindex 生成）
├── log.md            更新日志
└── <主题>/
    ├── index.md
    ├── mission.md    主题使命（结构文件，文件名固定）
    └── <标题>.md      概念笔记（文件名 = title，中文）
```

## 二、frontmatter 字段

```yaml
---
type: Concept Note        # 必填，唯一必填字段
title: 函数的奇偶性        # 显示名；须与文件名一致
description: 一句话摘要    # 供索引与 kb scan 使用
tags: [math, function]
topic: elementary-functions
knows: [c-parity]         # 关联的学习系统概念 id
status: stable            # draft | stable | deprecated
learning: { … }           # 派生快照，由 kb sync 写入，模型禁改
---
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `type` | **是** | 概念类型，见下表 |
| `title` | 否 | 缺省时用文件名 |
| `description` | 否 | 一句话；`kb scan` 与 `index.md` 使用 |
| `tags` | 否 | 交叉分类 |
| `topic` | 否 | 所属主题 slug（迁移/脚本使用） |
| `knows` | 否 | 关联概念 id，`kb sync` 据此写 `learning` |
| `status` | 否 | 缺省视为 `stable` |
| `learning` | 否 | 派生快照；唯一写入者是 `kb sync` |

## 三、`type` 词表

| type | 用途 |
| --- | --- |
| `Concept Note` | 概念笔记 |
| `Learning Mission` | 主题使命（结构文件） |
| `Learner Profile` | 画像 L1 |
| `Profile Aspect` | 画像 L2 分片 |

**消费方必须容忍未知 `type`**，不得因此拒绝文件。

## 四、链接

**一律使用标准 Markdown 链接** `[标题](标题.md)`，相对当前文件所在目录。

- 禁止 `[[双链]]`（在非 Obsidian 的编辑器里是纯文本）
- 允许断链（目标笔记可能尚未创建）
- 需要 Obsidian 风格时用 `kb links --format wikilink` 转换，默认格式是 Markdown

## 五、校验

`kb lint` 检查：`type` 是否缺失、正文是否为空、是否有断链、是否有 `[[双链]]`、文件名是否与 `title` 一致（结构文件除外）。

## 六、与 OKF 的关系

我们的取舍：

| 借用 OKF 的 | 不采纳 OKF 的 |
| --- | --- |
| frontmatter 元数据（`type`/`title`/`description`/`tags`） | **ASCII 概念 id** —— 我们用中文文件名，人读优先 |
| `index.md` 渐进式披露 | 严格的 `type` 中央注册（我们自定词表） |
| `log.md` 更新日志 | `resource` / `usage_count` 等数据资产字段（不适用） |
| `status` 生命周期、`sources` 溯源思路 | 合规认证与形式化一致性要求 |

OKF 的全称是 **Open Knowledge Format**（Google Cloud 发布，规范见 <https://github.com/GoogleCloudPlatform/knowledge-catalog>）。注意另有 **Open Knowledge Foundation**（okfn.org）同名缩写，与格式规范无关。

## 七、相关指令

```bash
node .agents/scripts/main.mjs kb new <主题>/<标题> --type "Concept Note"
node .agents/scripts/main.mjs kb fix <文件>
node .agents/scripts/main.mjs kb reindex
node .agents/scripts/main.mjs kb lint
node .agents/scripts/main.mjs kb scan
node .agents/scripts/main.mjs kb links --format markdown
```
