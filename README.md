# Study Buddy

把「学习」这件事里所有确定性的部分交给工具，把理解、判断与措辞留给人（或模型）。

`Study Buddy`（命令名 `study-buddy`）是一个本地优先的学习系统，由两部分组成：

| 部分 | 是什么 | 解决什么 |
| --- | --- | --- |
| **命令行工具** | 单文件二进制，零运行时依赖 | 时间、间隔、评分、索引、画像派生、查询 |
| **技能册** | 4 个 Agent Skill | 会话编排与工具、调度检测画像、知识查证、教师进化 |

设计上的核心取舍只有一条：**模型不碰数字，工具不碰判断**。
自己算的间隔一定会漂，自己写的状态一定会和日志打架。

## 一键部署

把下面这段完整交给支持 Agent Skill 的对话工具，它会自己完成安装、初始化与自检。
**不需要逐条手动执行**。

````text
帮我部署 study-buddy 学习系统。按以下步骤做，每步失败就停下来告诉我原因，不要跳过。

1. 检查环境：确认 bun 可用（bun --version）。不可用就先装 bun，再继续。
   如果 bun 装不上，检查 node 是否 >= 18 可用作回退。

2. 安装命令行工具：
   npm install -g study-buddy
   安装后执行 study-buddy --version 确认可用。
   如果 npm 全局安装失败，改用 bun add -g study-buddy；两者都失败就停下并告诉我完整报错。

3. 安装技能册：把本仓库 skills/ 下的 4 个目录复制到你读取技能的目录
   （通常是 ~/.claude/skills/ 或项目内的 skills/，以你所在工具的规定为准）。
   复制后确认这 4 个名字都在：study-buddy、study-buddy-srs、
   study-buddy-notes、study-buddy-evolve。

4. 初始化当前目录：study-buddy init create
   然后运行 study-buddy init verify 与 study-buddy doctor，把两份输出原样贴给我。

5. 自检三项：
   study-buddy capabilities   # 应当列出 9 个域
   study-buddy schema         # 应当输出 5 类数据结构
   study-buddy query notes    # 空库应返回 0 项而不是报错

6. 全部通过后，告诉我三件事：当前版本号、数据目录位置、以及接下来可以用的三条指令
   （建议从「我今天该复习什么」开始）。

禁止事项：
- 不要手动创建 state/ 或 notes/ 下的任何文件，交给 init create。
- 不要改 AGENTS.md，它是工具生成的约束文件。
- 不要用「手动算日期」的方式替代工具调用。
````

## 手动安装（三步）

```bash
# 1. 安装命令行工具
npm install -g study-buddy

# 2. 安装技能册：把 skills/ 下的 4 个目录复制到你所用工具的技能目录
cp -r skills/* ~/.claude/skills/

# 3. 初始化工作区
study-buddy init create && study-buddy init verify
```

验证：

```bash
study-buddy --version
study-buddy doctor
study-buddy capabilities
```

旧命令名 `learn-note` 保留为兼容别名，已安装的旧脚本无需改动；新安装请统一用 `study-buddy`。

## 什么时候说什么话

| 你说 | 触发的技能 | 会发生什么 |
| --- | --- | --- |
| 「教我 X」「装不上」「命令报错」 | `study-buddy` | 查时间与到期 → 读画像 → 立使命 → 前测 → 拆解 → 讲解；或按退出码排障 |
| 「我今天该复习什么」「考考我」「记住我的习惯」 | `study-buddy-srs` | 排到期队列、零提示出题与反馈、从可观测行为更新三层画像 |
| 「记一下这个」「做个调研」「这样学科学吗」 | `study-buddy-notes` | 原子化笔记、立题/检索/留痕/验证、证据定级与来源标注 |
| 「这次讲法他接受吗」「教师怎么进化」 | `study-buddy-evolve` | 记录教学观测、重建条件化经验，只产出候选供人审 |

技能之间不互相点名：每个技能靠自己的触发条件被选中，靠行为描述协作。

## 命令面

命令的权威来源是工具本身，不是文档：

```bash
study-buddy capabilities    # 9 个域、45 条指令与一行用法
study-buddy schema          # 5 类数据结构的 JSON Schema
study-buddy doctor          # 版本、可写性、模板完整性、孤立引用、账本与完整性清单
```

九个域：`init`（工作区）、`srs`（调度）、`kb`（笔记）、`query`（查询）、
`score`（评分）、`memory`（画像）、`source`（来源）、`lint`（一致性）、`evolve`（教师自我进化）。

完整命令表见 [`skills/study-buddy/references/commands.md`](skills/study-buddy/references/commands.md)。

新增的三条入口：`srs replay-eval` 只读回放 incumbent 与候选参数，`lint evidence` 校验教学候选的证据字段与评分泄漏禁用词，`doctor --write-manifest` 显式写入事实层完整性清单。三者默认都不改写学习数据；回放指标只用于调度拟合，不代表学习成效。

## 数据在哪里

```
<workspace>/
├── AGENTS.md             约束（工具生成，勿手改）
├── notes/                你写的笔记与派生索引
└── state/              工具维护的状态与事实日志
    ├── observations.jsonl  画像事实层，只追加
    ├── reviews.jsonl       复习记录，只追加
    └── topics/<主题>/state.json  混合：结构不可重建，动态字段可重建
```

一条判据：**能由日志重建的都不许手改**。`index.md` 可重建、`state.json` 仅动态字段可重建，
`observations.jsonl` 与 `reviews.jsonl` 是事实，只能追加。

数据全部在本地，不上传、不联网、不需要账号。

## 设计依据在哪里

设计与研究依据不走独立文档站，而是**跟着技能走**——谁需要，谁就能在技能自己的 `references/` 里读到。这样一份技能册单独分发出去也是完整的。

| 想知道什么 | 读哪里 |
| --- | --- |
| 这套系统为什么这么设计、四层架构、数据一致性 | [`skills/study-buddy/references/system-design.md`](skills/study-buddy/references/system-design.md) |
| 学习阶段怎么切、为什么不按「学习方法」建技能 | [`skills/study-buddy/references/learning-model.md`](skills/study-buddy/references/learning-model.md) |
| 分数怎么算、BKT、多套评分与校准 | [`skills/study-buddy-srs/references/scoring-system.md`](skills/study-buddy-srs/references/scoring-system.md) |
| 三层记忆、升格门槛、评分与画像为什么必须分离 | [`skills/study-buddy-srs/references/memory-design.md`](skills/study-buddy-srs/references/memory-design.md) |
| 笔记格式与写入边界 | [`skills/study-buddy-notes/references/kf.md`](skills/study-buddy-notes/references/kf.md)、[`conventions.md`](skills/study-buddy-notes/references/conventions.md) |
| 研究依据与**已否证清单** | [`skills/study-buddy-notes/references/evidence-registry.md`](skills/study-buddy-notes/references/evidence-registry.md) |

早期的 `.agents/`（脚本 + 9 个技能 + 设计档案）已全部迁出并删除。需要对照旧实现时从 commit `0143965` 取回：

```bash
git show 0143965:.agents/design/04-scoring.md
git worktree add ../old-impl 0143965     # 整份旧实现
```

## 开发

依赖与代码都在 `packages/cli`，仓库根的 `package.json` 只做转发。**在根目录就能跑全部命令**：

```bash
bun run setup         # 安装依赖（等价于 cd packages/cli && bun install）
bun run test          # 112 项测试
bun run typecheck     # tsc --noEmit
bun run build         # 四平台单文件产物 → packages/cli/dist/
bun run build:one     # 只构建当前平台，日常开发用这个（约 30 秒）
```

直接进 `packages/cli` 跑 `bun test` / `bun run src/main.ts --version` 也一样，两种方式都支持。

架构约束在 [`AGENTS.md`](AGENTS.md)：数值算法与旧实现逐行等价，
关系只存一个方向，派生文件不手改。

规划与交接产物在当前任务的 `.handoff-hardening/`；旧 `.handoff/` 属于已完成的 `cli-skills-restructure` 任务，证据保留但不再更新。
