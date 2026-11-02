# KF 笔记格式

KF = Knowledge Format。工具中立、人读优先、可被任何 Markdown 编辑器正确打开。

## 文件布局

```
notes/
├── index.md            派生：由 kb reindex 生成，勿手改
├── log.md              更新日志
└── <主题>/
    ├── index.md        派生
    ├── mission.md      主题使命（结构文件，不参与概念索引）
    └── <标题>.md       概念笔记，文件名 = title
```

## frontmatter 字段

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `type` | 是 | `Concept Note` / `Exercise Note` / `Learning Mission` |
| `title` | 否 | 缺失时用文件名补；文件名应与它一致 |
| `description` | 否 | 一句话摘要，进索引 |
| `concept` | 否 | 关联的学习概念 id（单值） |
| `status` | 否 | `stable` / `draft` / `deprecated` |
| `sources` | 否 | 来源 id 数组 |
| `tags` | 否 | 自由标签，只用于搜索 |
| `aliases` | 否 | 别名数组，便于检索 |

字段由 `kb fix` 规范化顺序，模型不手写。

## 链接

一律标准 Markdown：

```markdown
[目标标题](相对路径.md)
[目标标题](./同目录.md#小节)
```

禁止把 `[[双链]]` 作为唯一形式：它绑编辑器，换工具即失效。
`kb links --format markdown` 可批量转换，无法解析的双链会退化成纯文本并记入 `unresolved`。

## 保留文件名

`index.md` 与 `log.md` 是脚本产出，`kb` 的所有扫描都会跳过它们。
`mission.md` 是结构文件，不参与概念索引，也不检查文件名与标题一致性。

## 一致性规则（`kb lint`）

| 规则 | 检查 |
| --- | --- |
| KF-1 | frontmatter 缺少 `type` |
| KB-1 | 正文为空 |
| KB-2 | 链接指向不存在的文件 |
| KB-3 | 出现 `[[双链]]` |
| KB-4 | 文件名与 `title` 不一致（应为 `<title>.md`） |

## 为什么这些规则值得守

断链在三个月后就是一段读不懂的文字；双链在换编辑器后就是一堆方括号；
文件名与标题不一致会让「按标题找文件」这件事失效。
三条都是小成本、高回报的约束。
