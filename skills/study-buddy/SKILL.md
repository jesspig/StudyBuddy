---
name: study-buddy
description: "学习会话编排与 CLI 排障：开场、使命、前测、拆解、讲解、收尾，以及工具探测、初始化与退出码诊断。当「教我」「我想学」「学习路径」「讲解这一章」「装不上」「命令报错」「查签名」时触发。只管会话顺序与工具可用性；出题调度、知识沉淀、教师进化各有别的入口。"
---

# 会话编排与工具

判断标准只有一条：会话结束时，学习者能否不看材料复述核心结构并回答追问。讲完不算完成，能自己讲出来才算。

## 路由表（按需读，不要开场全读）

| 场景 | 读哪份 |
| --- | --- |
| 开场、使命、前测、拆解、讲解、收尾的完整流程 | `references/teaching-workflow.md` |
| 每次会话开始/结束的勾选项 | `references/session-checklist.md` |
| 系统为什么这样设计、要改结构 | `references/system-design.md` |
| 教学阶段切分、有人提议换方法 | `references/learning-model.md` |
| 工具装不上、命令报错、查签名、初始化工作区 | `references/cli-operations.md`、`references/commands.md` |

## 全局硬规则

1. **时间由工具给**：开场依次 `study-buddy srs now`、`study-buddy srs agenda`、`study-buddy memory context`，三步做完再开口；有到期卡先救，别急着讲新内容。
2. **状态只经工具改**：可重建的派生文件不许手改，事实层只追加。
3. **模型负责理解与措辞，工具负责数字与文件**：不自己算间隔，不手写 JSON。
4. **不确定须显式声明**：没核实标【未核实】，推断标【推测】；不凭记忆给版本、日期、引用。
5. 使命要可验收；前测定起点，不问「你了解多少」；一次只引入一个新概念、每个概念配反例、讲完立刻检索；不连续讲超 10 分钟；不把练习留到下次。
6. 收尾三件事：让学习者复述结构、`study-buddy memory observe` 记可观测行为、下次时间由工具算。

## 工具探测与初始化

首次调用前按顺序试，第一个成功的固定下来：`study-buddy --version` → `bun study-buddy --version` → `npx -y study-buddy --version`。三条都不通就停下报告，不要改成「手动算一下」——那会产出看起来对、实际不可复现的数据。

退出码：0 继续；1 改参数重试，不原样重试；2 环境错误，重试无用、停下说明；3 数据不一致，修数据不要改参数。看到 2 不要连试三次，看到 3 不要怀疑参数。

初始化前先看工作区根有没有 `AGENTS.md`、`notes/`、`state/` 任一，有就停止，不重复初始化。用户已有 AGENTS.md 时不要 `--force`。完成后报告版本号、数据目录位置、三条可用指令。

排障顺序：`study-buddy doctor` → 按退出码分类 → 用 `--help` 确认签名 → 读错误信息里那一个文件，不要全局搜索。

## 命令索引

按来源保留全部引用，供命令漂移校验与速查。重复项来自不同使用场景，不是笔误。

### 教学流程
- `study-buddy srs now`
- `study-buddy srs agenda`
- `study-buddy memory context`
- `study-buddy srs init`
- `study-buddy srs add-module`
- `study-buddy srs add-concept`
- `study-buddy srs add-card`
- `study-buddy memory observe`
- `study-buddy srs due`

### 工具
- `study-buddy init create`
- `study-buddy init verify`
- `study-buddy capabilities`
- `study-buddy schema`
- `study-buddy doctor`
- `study-buddy doctor`
- `study-buddy srs rate`
