# learn-note

一个「AI 辅助学习 / 研究」工作区。AI 当老师，我当学生 —— **我学知识，AI 学我**；做项目时它还是研究员。

## 结构

```text
AGENTS.md                 宪法：总是生效的硬约束（20 条，由模板生成）
.markdownlint.jsonc       Markdown 校验配置（中文文档的行宽/表格对齐不适用默认规则）

.agents/
├── skills/               9 个技能（方法层）
│   ├── workspace-init/   一次性：初始化新仓库
│   ├── evidence/         事实查证纪律 + 来源分级（A–F）
│   ├── learner-model/    学习者画像（三层记忆）
│   ├── learning-science/ 学习科学证据底座（5 份 references）
│   ├── srs/              调度（FSRS-6）+ 评分（BKT / Brier）
│   ├── learn/ quiz/ note/ research/
├── scripts/              全部脚本（一个指令一个文件，说明书与代码同文件）
│   ├── main.mjs          入口：node .agents/scripts/main.mjs <域> <指令>
│   ├── templates/        宪法模板
│   ├── lib/              纯函数库（无 I/O）：util / store / frontmatter / fsrs / bkt / score / …
│   ├── cmd/              各域指令：init srs kb score memory source lint
│   └── test/run.mjs      全量测试（35 项）
└── design/               设计文档（index.md 地图 + 7 篇专题，按需读取）
```

```text
notes/                    ① 我的知识资产【人读，任何 Markdown 工具可用】
├── index.md  log.md      （脚本生成）
└── <主题>/{index.md, mission.md, <标题>.md}

.memory/                  ② 大模型的记忆【机器读】
├── profile.md            L1 常驻（≤30 行）
├── profile/<领域>.md      L2 按需（每片 ≤100 行）
├── observations.jsonl    L3 全量（append-only，事实来源）
├── sources.jsonl         来源登记
├── topics/<slug>/        调度状态（state.json / reviews.jsonl / outline.md / …）
└── scores/               评分快照
```

## 四层职责

| 层 | 位置 | 说明 |
| --- | --- | --- |
| 宪法 | `AGENTS.md` | 总是生效；规则冲突时以它为准 |
| 方法 | `.agents/skills/` | 按需加载 |
| 脚本 | `.agents/scripts/` | 确定性计算与 I/O |
| 数据 | `notes/` + `.memory/` | 人读 / 机器读分家 |

**一条铁律**：**正文由模型写；frontmatter、`index.md`、`log.md`、`state.json` 由脚本写，模型禁止手改。**

## 脚本域

| 域 | 职责 |
| --- | --- |
| `init` | 工作区初始化 / 自检 / 旧结构迁移 |
| `srs` | 间隔重复调度、掌握度徽章、学习轨迹、回路审计 |
| `kb` | 知识库：新建/规范化/索引/链接/概览/校验/改名/移动/删除/快照 |
| `score` | 掌握度与多套评分（BKT / 保持 / 独立 / 迁移 / 校准） |
| `memory` | 学习者画像三层记忆（观察/提升/蒸馏/上下文/重建） |
| `source` | 来源登记与核实状态 |
| `lint` | 一致性校验（文档 ↔ 脚本命令漂移） |

## 怎么用

```bash
node .agents/scripts/main.mjs --help              # 全部域
node .agents/scripts/main.mjs srs --help          # 某域的全部指令
node .agents/scripts/main.mjs srs rate --help     # 某指令的详细说明
node .agents/scripts/test/run.mjs                 # 跑测试
```

常用：

```bash
node .agents/scripts/main.mjs srs now             # 现在几点、该复习什么
node .agents/scripts/main.mjs srs audit <slug>    # 回路审计（未复习/无卡/逾期/残留）
node .agents/scripts/main.mjs score topic <slug>  # 主题评分表
node .agents/scripts/main.mjs kb scan             # 知识库概览（只读元数据）
node .agents/scripts/main.mjs memory context      # 会话开场加载画像（L1 + 相关 L2）
node .agents/scripts/main.mjs lint skills         # 检查文档里引用的命令是否还存在
```

**只读指令可并行，写指令必须串行**（并行写会竞争 `state.json`，曾丢过卡）。

对话里直接说即可：

- 「我想学 HTTP 状态码」→ `learn` + `srs`
- 「考考我」→ `quiz`
- 「我该复习什么了」→ `srs`
- 「我学得怎么样」→ `score`
- 「帮我调研一下 X 方案」→ `research`（技术研究）
- 「帮我写篇关于 X 的综述」→ `research`（学术研究）
- 「记笔记」→ `note`
- 「初始化仓库」→ `workspace-init`

## 设计约束（摘要）

- **工具中立**：任何 Markdown 编辑器都能正确使用；链接用标准 Markdown 格式。
- **文件名用中文**，与 frontmatter 的 `title` 一致（人读优先）。
- **信心不进评分**：评分由客观信号（对错/提示/尝试次数/题型）程序化派生；信心只用于元认知校准。
- **不追求玄学**：拒绝学习风格论、速读、固定扩展间隔表等已被证伪的做法。
- **禁止凭记忆生成引用**。
- **时间与调度一律由脚本提供**，禁止模型心算或凭记忆推断。

完整约束见 `AGENTS.md`；设计理由见 `.agents/design/index.md`（按主题拆分的地图）。

## 前提

只依赖 **Node.js ≥ 18**（脚本用纯标准库，零依赖）。

## 在新仓库使用

```bash
cp -r <本仓库>/.agents  <新仓库>/.agents    # 复制方法与脚本
# 然后在 OpenCode 里说「初始化仓库」，或运行：
node .agents/scripts/main.mjs init create    # 生成宪法 + 数据骨架
node .agents/scripts/main.mjs init verify    # 自检
```
