---
name: learn-note-cli
description: "learn-note 命令行工具的安装、探测、调用与排障。当需要初始化学习工作区、确认工具是否可用、查询命令签名、检查数据布局是否健康、或调用失败需要判断是参数错还是环境错时触发。含运行器探测与回退顺序、退出码含义、命令面速查、工作区初始化与自检。不涉及教学方法与内容质量。"
---

# 命令行工具

所有确定性计算都在 `learn-note` 里：时间、间隔、评分、索引、画像派生。
模型负责理解与措辞，工具负责数字与文件。**这条分工不要越界**——
自己算的间隔一定会漂，自己写的 JSON 一定会和工具打架。

## 探测与回退（每次会话首次调用前）

按顺序试，第一个成功的就固定用它：

1. `learn-note --version`
2. `bun learn-note --version`
3. `npx -y learn-note --version`

三条都不通，就停下告诉用户「工具不可用」，并给出安装提示。
**不要**在工具不可用时改用「手动算一下」——那会产出看起来对、实际不可复现的数据。

## 退出码决定下一步动作

| 码 | 含义 | 该怎么办 |
| --- | --- | --- |
| 0 | 成功 | 继续 |
| 1 | 输入错误：未知参数、非法取值、缺必填 | 改参数重试，不要重试原样命令 |
| 2 | 环境错误：工作区不可写、被其它进程锁住 | 重试无用，停下说明情况 |
| 3 | 数据不一致：frontmatter 解析失败、引用的概念不存在 | 修数据，不要改参数 |

看到 2 不要连试三次；看到 3 不要怀疑参数。分清这两类，能省掉大部分无效重试。

## 初始化工作区（每仓库一次）

```bash
learn-note init create          # 写 AGENTS.md、.gitignore、notes/ 与 .memory/ 骨架
learn-note init verify          # 自检布局与可写性
```

`init create` 幂等：已存在的文件不会被覆盖，除非显式 `--force`。
如果用户的目录里已有自己的 AGENTS.md，不要加 `--force`——先看差异再决定。

## 命令面速查

完整签名以工具输出为准，不要背：

```bash
learn-note capabilities    # 域、指令、一行用法
learn-note schema          # 数据结构 JSON Schema
learn-note doctor          # 版本、可写性、模板完整性、孤立引用
```

八个域的形状：

| 域 | 管什么 |
| --- | --- |
| `init` | 工作区创建、自检、旧目录结构迁移 |
| `srs` | 主题、模块、概念、卡片、到期、评分、掌握度、轨迹 |
| `kb` | 笔记新建、规范化、索引、链接、移动、删除、状态渲染 |
| `query` | 按元数据与学习状态筛选，只读 |
| `score` | 多套评分表 |
| `memory` | 学习者画像的观察、提升、压缩、重建 |
| `source` | 来源登记与核实状态 |
| `lint` | 技能文档引用的命令是否真实存在 |

## 常用参数

- `--workspace <目录>`：指定工作区，写在域前或末尾都可以。
- `--json`：要完整结构。默认给的是摘要，字段多时会省略细节。

需要程序化解析时永远加 `--json`；给人看时不要加。

## 数据布局

```
<workspace>/
├── AGENTS.md            约束（由工具生成，不要手改）
├── notes/               知识资产：笔记与索引，人读
│   ├── index.md         派生文件，由 kb reindex 重建
│   └── <主题>/*.md
└── .memory/             机器状态，模型不手改
    ├── profile.md       L1 常驻画像
    ├── profile/<域>.md  L2 分片
    ├── observations.jsonl  L3 事实层，append-only
    ├── sources.jsonl    来源库
    └── topics/<主题>/          # 完整路径 .memory/topics/<主题>/
        ├── state.json   卡片与结构（派生，可重建）
        ├── reviews.jsonl 复习记录（事实，append-only）
        └── sessions.log.jsonl
```

判断一个文件该不该手改，看它是不是「可由日志重建」：
`state.json` 与 `index.md` 可以重建，手改会在下次重建时被抹掉；
`observations.jsonl` 与 `reviews.jsonl` 是事实层，只追加、不修改。

## 排障顺序

1. `learn-note doctor` —— 先看布局与可写性，多数问题在这一步暴露。
2. 看退出码，按上表分类。
3. 参数问题用 `--help` 确认签名：`learn-note srs rate --help`。
4. 数据问题看具体文件：错误信息里会带路径，读那一个文件，不要全局搜索。
