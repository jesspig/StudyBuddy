# 02 · 架构

## 四层

| 层 | 位置 | 性质 | 加载时机 |
| --- | --- | --- | --- |
| **宪法** | `AGENTS.md`（由模板生成） | 总是生效的硬约束 | 会话初始 |
| **方法** | `.agents/skills/` | 技能（SKILL.md + references + 按需脚本说明） | 按需 |
| **脚本** | `.agents/scripts/` | 确定性计算与 I/O | 调用时 |
| **数据** | `notes/` + `.memory/` | 学习资产与状态 | 按需读取 |

冲突时**以宪法为准**。

## 目录结构（冻结）

```text
learn-note/
├── AGENTS.md                   宪法（脚本由模板生成）
├── README.md
├── .gitignore
├── .agents/
│   ├── skills/                 9 个技能
│   ├── scripts/                全部脚本
│   │   ├── main.mjs            入口分发
│   │   ├── templates/AGENTS.md 宪法模板
│   │   ├── lib/                纯函数库（无 I/O）
│   │   ├── cmd/                各域 CLI（一个指令一个文件）
│   │   └── test/run.mjs        全量测试
│   └── design/                 本目录
├── notes/                      知识资产（人读，工具中立）
│   ├── index.md  log.md        （脚本生成）
│   └── <主题>/{index.md, mission.md, <中文标题>.md}
└── .memory/                    模型记忆
    ├── profile.md              L1 常驻
    ├── profile/<领域>.md        L2 按需
    ├── observations.jsonl      L3 全量
    ├── topics/<slug>/{state.json, outline.md, reviews.jsonl, sessions.log.jsonl}
    └── scores/<ts>.json        评分快照
```

## 脚本架构

- **入口**：`node .agents/scripts/main.mjs <域> <指令> [参数] [--workspace <目录>]`
- **域**：`init` / `srs` / `kb` / `score` / `memory` / `source`
- **分层**：
  - `lib/` —— 纯函数，**无 I/O**，可单测
  - `cmd/<域>/<指令>.mjs` —— 只做 I/O，逻辑尽量下沉到 `lib/`
- **说明书与代码同文件**：每个指令文件导出 `USAGE` + `HELP`；`main.mjs <域> <指令> --help` 直接读它。
  **理由**：集中式手册会与代码漂移；同文件则改代码时必然看到说明。
- **写入者唯一**（避免两个脚本改同一文件）：

| 产物 | 唯一写入者 |
| --- | --- |
| `state.json` / `outline.md` / `reviews.jsonl` | `srs` |
| 笔记 frontmatter / `index.md` / `log.md` | `kb` |
| `profile.md` / `observations.jsonl` | `memory` |
| `sources.md` | `source` |

## 为什么用脚本而不是 MCP

| | MCP | 本地脚本 |
| --- | --- | --- |
| 进程 / 传输 / 鉴权 | 需要 | **不需要** |
| 依赖 | 常驻 server | **只要 Node** |
| 可调试 | 日志埋在 server | **直接 `node x.mjs` 看输出** |
| 可移植 | 需对方支持 MCP | **任何能跑 shell 的 agent** |
| 版本化 | 独立部署 | **随仓库 git** |

## 可移植性

**在新仓库使用 = 复制 `.agents/` + 跑一次初始化**：

```bash
cp -r <本仓库>/.agents  <新仓库>/.agents
node .agents/scripts/main.mjs init create
node .agents/scripts/main.mjs init verify
```

### 为什么宪法不在 `.agents/` 里（重要）

OpenCode 只把**工作区及以上**的 `AGENTS.md` 作为**初始指令**加载；`.agents/` 在工作区**以下**，属于**懒加载**（读到该目录时才生效）。

→ 所以宪法必须**生成到工作区根**，这一步由 `init create` 完成，模板存在 `.agents/scripts/templates/AGENTS.md`。

### 环境要求

只需 **Node.js ≥ 18**，脚本用纯标准库，**零外部依赖**。

## 数据一致性：要性质，不要 DBMS

底层是 **Git 跟踪的 Markdown + JSON**。不引入数据库管理系统，因为版本、diff、回滚**已经免费**；再套一层事务/schema 引擎只增加机械复杂度，不增加保证。

但要保住三个「数据库性质」：

| 性质 | 落地方式 |
| --- | --- |
| **原子性** | 所有写入走 `atomicWrite`（临时文件 + rename），失败时清理临时文件 |
| **可重建性** | 派生数据（`index.md` / `outline.md` / `profile.md` / `learning` 快照）都必须能从源头重建：`kb reindex` / `memory rebuild` / `kb sync` / `srs rebuild` |
| **引用完整性** | `kb check` 跨存储体检；`kb rm` 级联修复指向被删文件的链接 |

### 真正的风险是「派生数据与源头漂移」

因此遵循三条纪律：

1. **只由脚本写派生数据**（宪法第 18 条）。
2. **每个派生数据都有重建命令**，且重建是幂等的。
3. **增删改后立即重建**：`kb new` / `kb move` / `kb rename` / `kb rm` 都会自动重建索引，消除「忘了 reindex」这类遗漏。

### 不做的

跨文件事务、外键约束、迁移版本表、查询语言。**这些在文件系统上无法可靠实现，且上述三条已覆盖实际风险。**
