# 蒸馏规程：observe → nominate → verify → promote

本技能始终只有一个。`records/` 累积事实，`references/` 是可重算的派生层，`SKILL.md` 由人审定。

## 阶段 1 · observe（每次讲解后，立刻）

调用 `study-buddy evolve log`，只记**可观测**的三件事：

| 字段 | 含义 | 例子 |
|---|---|---|
| `topic` | 主题 slug | `http-status` |
| `strategy` | 讲法标记（受控短标识，不是风格分类） | `example-first`、`definition-first`、`contrast-table`、`analogy` |
| `accept` | 接受度信号 | `continued` / `interrupted` / `requested-change` / `switched` / `abandoned` |
| `note` | 当时发生了什么，只写行为 | 「两次打断，要求换个例子」 |
| `sessionId` / `card` | 引用键，指向 `state/` 的客观轨迹 | `s-2026-11-10-01` / `k-0002` |

纪律：

- 不写「他是 X 型学习者」，不写「这样教效率更高」，不写推断和评价。
- `strategy` 描述**教师做了什么**，不是学生是什么样的人。这是本技能最重要的一条写作约束。
- 引用键只留 id，不复制 `state/` 里的任何数据。
- 认知成效信号（对错、提示层级、尝试次数）**不写进 records**，按引用去 `state/` 读；否则两条因变量会在事实层混成一个。

## 阶段 2 · nominate（门槛由工具数）

`study-buddy evolve rebuild` 按 `(topic, strategy, accept)` 聚合：

- 同一模式 **count ≥ 2** 才进入 `references/teaching-experience.md`。
- 单次的写进 `references/skill-candidates.md` 的「待观察」区，明确标注未达门槛。
- 计数由工具完成，不靠模型自觉——这是复用画像层 `signature` 的同款纪律。

条件化经验的写法：

```markdown
- 在 <主题/概念类型> 下，用 <讲法 A> 而不用 <讲法 B>：
  观测 count=N，接受度信号 ...，认知成效引用 <sessionId/cardId>。
  证据：<records 行号或 ts>，<日期>。可被新证据推翻。
```

注意句子里**不出现**「因为他喜欢 / 他是某种类型 / 这样学得更快」。

## 阶段 3 · verify（提名候选前必过）

逐条过 `references/evidence-gate.md`：

1. 证据闸门：是否引用了 `skills/study-buddy-notes/references/evidence-registry.md` 已否证清单里的做法？
2. 因变量闸门：这条经验是否偷偷把体验信号当成了成效证据，或反过来？
3. 可证伪闸门：有没有写清「什么证据会推翻它」？没写的退回。
4. 宪法闸门：是否与 3 个通用技能的硬规则冲突？冲突时**不产生例外**，只记录冲突并交人裁决——体验层是给规则加条件分支，不是绕过规则。

`lint skills` 目前只校验命令引用；证据闸门由本技能人工执行，尚未自动化【未核实：未实现自动校验】。

## 阶段 4 · promote（人工审定）

- `evolve rebuild` 只重算 `references/`，**不改 `SKILL.md`**。
- 候选改动写进 `references/skill-candidates.md`，列出：改哪条规则、依据哪几条观测、两条因变量分别预期什么变化、什么证据会推翻。
- 人审通过后才手动合入 `SKILL.md` 或 `references/`。合入是一次 git 提交，天然可 diff、可回滚。
- 否决的候选留档，不删——推翻时新增观测，不删旧观测。

## 重建与漂移

`evolve rebuild` 必须由 `records/` 全量重算派生层，且结果幂等：同样的 records 连续跑两次，产物字节相同。
这是防止「每次会话微调一点点、半年后偏差积累成另一套教法」的唯一机制。

若重建结果与人工编辑过的 `references/` 不一致，**以重建为准并保留人工版本到 git 历史**——派生数据可由日志重建，手改会在下次重建时被抹掉。

## 验收

两条因变量分开看，不互相替代：

| | 从哪取 | 看什么 |
|---|---|---|
| 认知成效 | 按引用读 `state/` | 提示层级、尝试次数、首次通过率是否改善 |
| 用户体验 | `records/` | 放弃率、主动继续、要求换讲法频次是否改善 |

体验信号**不进评分、不进掌握度、不参与 FSRS / BKT 计算**。
