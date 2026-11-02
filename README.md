# learn-note

把「学习」这件事里所有确定性的部分交给工具，把理解、判断与措辞留给人（或模型）。

`learn-note` 是一个本地优先的学习系统，由两部分组成：

| 部分 | 是什么 | 解决什么 |
| --- | --- | --- |
| **命令行工具** | 单文件二进制，零运行时依赖 | 时间、间隔、评分、索引、画像派生、查询 |
| **技能册** | 8 个 Agent Skill | 教学编排、出题、笔记、画像、证据判定、研究 |

设计上的核心取舍只有一条：**模型不碰数字，工具不碰判断**。
自己算的间隔一定会漂，自己写的状态一定会和日志打架。

## 一键部署

把下面这段完整交给支持 Agent Skill 的对话工具，它会自己完成安装、初始化与自检。
**不需要逐条手动执行**。

````text
帮我部署 learn-note 学习系统。按以下步骤做，每步失败就停下来告诉我原因，不要跳过。

1. 检查环境：确认 bun 可用（bun --version）。不可用就先装 bun，再继续。
   如果 bun 装不上，检查 node 是否 >= 18 可用作回退。

2. 安装命令行工具：
   npm install -g learn-note
   安装后执行 learn-note --version 确认可用。
   如果 npm 全局安装失败，改用 bun add -g learn-note；两者都失败就停下并告诉我完整报错。

3. 安装技能册：把本仓库 skills/ 下的 8 个目录复制到你读取技能的目录
   （通常是 ~/.claude/skills/ 或项目内的 skills/，以你所在工具的规定为准）。
   复制后确认这 8 个名字都在：learn-note、learn-note-cli、learn-note-quiz、
   learn-note-srs、learn-note-notes、learn-note-profile、learn-note-science、learn-note-research。

4. 初始化当前目录：learn-note init create
   然后运行 learn-note init verify 与 learn-note doctor，把两份输出原样贴给我。

5. 自检三项：
   learn-note capabilities   # 应当列出 8 个域
   learn-note schema         # 应当输出 5 类数据结构
   learn-note query notes    # 空库应返回 0 项而不是报错

6. 全部通过后，告诉我三件事：当前版本号、数据目录位置、以及接下来可以用的三条指令
   （建议从「我今天该复习什么」开始）。

禁止事项：
- 不要手动创建 .memory/ 或 notes/ 下的任何文件，交给 init create。
- 不要改 AGENTS.md，它是工具生成的约束文件。
- 不要用「手动算日期」的方式替代工具调用。
````

同源版本在 [`docs/deploy-prompt.md`](docs/deploy-prompt.md)，两处内容必须一致。

## 手动安装（三步）

```bash
# 1. 安装命令行工具
npm install -g learn-note

# 2. 安装技能册：把 skills/ 下的 8 个目录复制到你所用工具的技能目录
cp -r skills/* ~/.claude/skills/

# 3. 初始化工作区
learn-note init create && learn-note init verify
```

验证：

```bash
learn-note --version
learn-note doctor
learn-note capabilities
```

## 什么时候说什么话

| 你说 | 触发的技能 | 会发生什么 |
| --- | --- | --- |
| 「教我 X」「我想学 X」 | `learn-note` | 查时间与到期 → 读画像 → 立使命 → 前测 → 拆解 → 讲解 |
| 「考考我」「检查我记住了吗」 | `learn-note-quiz` | 零提示出题、交错练习、反馈与客观信号记录 |
| 「我今天该复习什么」 | `learn-note-srs` | 按召回概率排出到期队列，先救快忘的 |
| 「记一下这个」「整理成笔记」 | `learn-note-notes` | 原子化、标准链接、来源标注、元数据规范化 |
| 「记住我的习惯」「我老是在哪卡住」 | `learn-note-profile` | 从可观测行为更新三层画像 |
| 「这样学科学吗」「这说法靠谱吗」 | `learn-note-science` | 给说法定证据等级，区分实证与类比 |
| 「帮我查一下」「做个调研」 | `learn-note-research` | 立题 → 检索 → 留痕 → 综合 → 验证 → 产出 |
| 「装不上」「命令报错」 | `learn-note-cli` | 按退出码分类排障，探测运行器并回退 |

技能之间不互相点名：每个技能靠自己的触发条件被选中，靠行为描述协作。

## 命令面

命令的权威来源是工具本身，不是文档：

```bash
learn-note capabilities    # 8 个域、40 条指令与一行用法
learn-note schema          # 5 类数据结构的 JSON Schema
learn-note doctor          # 版本、可写性、模板完整性、孤立引用
```

八个域：`init`（工作区）、`srs`（调度）、`kb`（笔记）、`query`（查询）、
`score`（评分）、`memory`（画像）、`source`（来源）、`lint`（一致性）。

完整命令表见 [`skills/learn-note-cli/references/commands.md`](skills/learn-note-cli/references/commands.md)。

## 数据在哪里

```
<workspace>/
├── AGENTS.md             约束（工具生成，勿手改）
├── notes/                你写的笔记与派生索引
└── .memory/              工具维护的状态与事实日志
    ├── observations.jsonl  画像事实层，只追加
    ├── reviews.jsonl       复习记录，只追加
    └── topics/<主题>/state.json  派生，可由日志重建
```

一条判据：**能由日志重建的都不许手改**。`state.json` 与 `index.md` 能重建，
`observations.jsonl` 与 `reviews.jsonl` 是事实，只能追加。

数据全部在本地，不上传、不联网、不需要账号。

## 开发

```bash
cd packages/cli
bun install
bun test              # 87 项测试
bunx tsc --noEmit     # 类型检查
bun run build.ts      # 四平台单文件产物，输出到 dist/
```

架构约束在 [`AGENTS.md`](AGENTS.md)：数值算法与旧实现逐行等价，
关系只存一个方向，派生文件不手改。
