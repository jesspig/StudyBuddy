# KF：本知识库的格式

KF = Knowledge Format。工具中立、人读优先、可被任何 Markdown 编辑器正确打开。

它**参考**了 OKF 的若干机制，但**不是 OKF，也不宣称遵守 OKF**（见文末「与 OKF 的关系」）。

## 一、结构

知识库是 `notes/` 下的目录树，每篇笔记是一个带 YAML frontmatter 的 Markdown 文件。

```text
notes/
├── index.md            派生：由 kb reindex 生成，勿手改
├── log.md              更新日志
└── <主题>/
    ├── index.md        派生
    ├── mission.md      主题使命（结构文件，文件名固定，不参与概念索引）
    └── <标题>.md       概念笔记（文件名 = title，中文）
```

## 二、frontmatter 字段

```yaml
---
type: Concept Note        # 必填，唯一必填字段
title: 函数的奇偶性        # 显示名；须与文件名一致
description: 一句话摘要    # 供索引与 kb scan 使用
concept: c-parity         # 关联的学习系统概念 id（单值）
status: stable            # draft | stable | deprecated
sources: [s01, s07]       # 来源 id 数组，指向来源库
tags: [math, function]
aliases: [奇偶函数]        # 别名，便于检索
---
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `type` | **是** | 概念类型，见第三节 |
| `title` | 否 | 缺省时用文件名 |
| `description` | 否 | 一句话；`kb scan` 与 `index.md` 使用 |
| `concept` | 否 | 关联的学习概念 id（单值）。**关系只存这一个方向**，反向由脚本派生 |
| `status` | 否 | 缺省视为 `stable` |
| `sources` | 否 | 来源 id 数组 |
| `tags` | 否 | 交叉分类，只用于搜索 |
| `aliases` | 否 | 别名数组，便于检索 |

字段顺序由 `kb fix` 规范化，**模型不手写 frontmatter**。

> 已移除的字段：`learning` 快照（v2 起改为查询时实时计算，`kb sync` 只负责清理遗留快照）、`knows`（更名为 `concept`）、`topic`（主题由所在目录决定，不再冗余存储）。

## 三、`type` 词表

| type | 用途 |
| --- | --- |
| `Concept Note` | 概念笔记 |
| `Exercise Note` | 练习记录 |
| `Learning Mission` | 主题使命（结构文件） |
| `Learner Profile` | 画像 L1 |
| `Profile Aspect` | 画像 L2 分片 |

**消费方必须容忍未知 `type`**，不得因此拒绝文件。

## 四、链接

**一律使用标准 Markdown 链接** `[标题](标题.md)`，相对当前文件所在目录。

```markdown
[目标标题](相对路径.md)
[目标标题](./同目录.md#小节)
```

- 禁止把 `[[双链]]` 作为唯一形式（在非 Obsidian 的编辑器里是纯文本）
- 允许断链（目标笔记可能尚未创建），`kb lint` 会报告
- 需要 Obsidian 风格时用 `kb links --format wikilink` 转换，默认格式是 Markdown；无法解析的双链会退化成纯文本并记入 `unresolved`

## 五、保留文件名

`index.md` 与 `log.md` 是脚本产出，`kb` 的所有扫描都会跳过它们。
`mission.md` 是结构文件，不参与概念索引，也不检查文件名与标题一致性。

## 六、一致性规则（`kb lint`）

| 规则 | 检查 |
| --- | --- |
| KF-1 | frontmatter 缺少 `type` |
| KB-1 | 正文为空 |
| KB-2 | 链接指向不存在的文件 |
| KB-3 | 出现 `[[双链]]` |
| KB-4 | 文件名与 `title` 不一致（应为 `<title>.md`） |

测试与体检时别把 `mission.md`、`index.md`、`log.md` 判成违规——它们在规则外。

## 七、与 OKF 的关系

我们的取舍：

| 借用 OKF 的 | 不采纳 OKF 的 |
| --- | --- |
| frontmatter 元数据（`type`/`title`/`description`/`tags`） | **ASCII 概念 id** —— 我们用中文文件名，人读优先 |
| `index.md` 渐进式披露 | 严格的 `type` 中央注册（我们自定词表） |
| `log.md` 更新日志 | `resource` / `usage_count` 等数据资产字段（不适用） |
| `status` 生命周期、`sources` 溯源思路 | 合规认证与形式化一致性要求 |

OKF 的全称是 **Open Knowledge Format**（Google Cloud 发布，规范见 <https://github.com/GoogleCloudPlatform/knowledge-catalog>）。注意另有 **Open Knowledge Foundation**（okfn.org）同名缩写，与格式规范无关。

## 八、为什么这些规则值得守

断链在三个月后就是一段读不懂的文字；双链在换编辑器后就是一堆方括号；文件名与标题不一致会让「按标题找文件」这件事失效。四条都是小成本、高回报的约束。

## 九、相关指令

```bash
study-buddy kb new <主题>/<标题> --type "Concept Note"
study-buddy kb fix <文件>
study-buddy kb reindex
study-buddy kb lint
study-buddy kb scan
study-buddy kb show <主题>/<标题>      # 实时渲染概念状态，替代已移除的快照
study-buddy kb links --format markdown
```
