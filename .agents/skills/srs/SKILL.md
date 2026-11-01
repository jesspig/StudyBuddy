---
name: srs
description: 间隔重复调度引擎与学习轨迹分析。当需要知道现在几点、距上次学习多久、该复习什么、掌握程度如何、为什么总忘、或需要安排复习时使用。基于 FSRS-6 动态计算每张卡的下次复习时间，分析学习轨迹（假性掌握、反复遗忘、掌握高原、时段效应），并基于知识图谱推荐下一步。查时间、查到期、复习排期、掌握度、学习轨迹、推荐下一步时触发。
---

# SRS 引擎：调度、时间与轨迹

所有关于时间与调度的计算**必须**通过脚本完成，**禁止凭记忆推断时间或间隔**。

## 三条硬规则

1. **你（模型）不知道当前时间。** 任何涉及"现在几点""距上次多久""该不该复习"的判断，**必须先调用 `now` 或 `agenda`**。
2. **绝不手改 `state.json`。** 它是脚本的派生状态；所有写入必须经由 `rate` / `add-*` 等命令。
3. **写命令必须串行执行，禁止并行。** `init` / `add-module` / `add-concept` / `add-card` / `rate` / `rebuild` 都会改写 `state.json`；并行调用会互相覆盖（两个进程读到同一个最大编号 → 丢卡）。只读命令（`now` / `agenda` / `due` / `mastery` / `trace` / `suggest` / `audit`）可以并行。

## 脚本位置

全部脚本集中在 `.agents/scripts/`，本 skill 使用其中的 **`srs` 域**。

- 从本 skill 目录调用：`node ../../scripts/main.mjs srs <命令> [参数]`
- 从工作区根调用：`node .agents/scripts/main.mjs srs <命令> [参数]`
- 查看本域全部命令：`node .agents/scripts/main.mjs srs --help`
- 运行方式：**Node 需可用**；只读命令可并行，**写命令必须串行**。

工作区默认是当前目录，可用 `--workspace <路径>` 或环境变量 `LEARN_WORKSPACE` 指定。

## 命令表（全部输出 JSON）

| 命令                                                                                     | 用途                                                  |
| --- | --- |
| `now`                                                                                    | 系统时间 + 时区 + 星期                                |
| `agenda [--topic <slug>]`                                                                | **核心时效性命令**：到期 / 逾期 / 今日新学 / 最近学过 |
| `init <slug> --name "名称"`                                                              | 新建主题                                              |
| `add-module <slug> --id m-x --name "..."`                                                | 加模块                                                |
| `add-concept <slug> --id c-x --name "..." --module m-x [--prereq c-a,c-b] [--links c-x]` | 加概念（含先修与关联）                                |
| `add-card <slug> --concept c-x --q "..." --a "..." [--source "..."]`                     | 加原子卡                                              |
| `due <slug> [--limit N]`                                                                 | 单主题到期卡，**按预测回忆概率升序**                  |
| `rate <slug> <card-id> --correct yes\|no [--hint 0-3] [--attempts N] [--task <类型>] [--dur ms] [--confidence high\|mid\|low]` | 记录一次复习（rating 由客观信号派生） |
| `mastery <slug>`                                                                         | 分层掌握度（含徽章）                                  |
| `trace <slug>`                                                                           | 学习轨迹分析                                          |
| `suggest <slug>`                                                                         | 下一步推荐                                            |
| `rebuild <slug>`                                                                         | 从 `reviews.jsonl` 重建状态                           |
| `audit <slug>`                                                                           | **回路自检**：列出从未复习的卡、无卡的概念、逾期卡    |

## 评分派生（rating 由脚本算，不由模型选）

调用 `rate` 时只提供**客观信号**，脚本按固定规则派生 rating：

| 客观条件 | rating |
| --- | --- |
| `correct=no` 或 `hint>=3` | `again` |
| `hint>=1` 或 `attempts>=2` | `hard` |
| `correct=yes` 且 `hint=0` 且 `attempts=1` | `good` |
| 上一行 **且** `task=recall` **且** `--dur` 低于该卡历史中位数的一半 | `easy` |

**要点**：

- **信心（`--confidence`）不参与派生**，只用于元认知校准。这是硬规则。
- `easy` 需速度基线（该卡历史 ≥3 条），否则一律 `good`；`easy` 应当稀有。
- **如实填写 `--correct`**：忘了就填 `no`，否则间隔会被算虚。
- 派生命中了哪条规则，会在输出的 `derivedBy` 里给出。

## 掌握度徽章（`mastery` 输出）

徽章**按稳定性天数**判定，不是按正确率（正确率在短延迟上会骗人）：

| 徽章       | 判据                | 含义           |
| --- | --- | --- |
| `unseen`   | 未测                | 还没练过       |
| `weak`     | S < 3 天            | **掌握得不牢** |
| `fair`     | 3 ≤ S < 14 天       | 尚可           |
| `good`     | 14 ≤ S < 90 天      | 良好           |
| `mastered` | S ≥ 90 天，或已停用 | 精通，可降频   |

**概念徽章取该概念下最弱卡的徽章**（木桶原理）—— 这样一个概念里"部分掌握得不牢"会被精确暴露。

## 学习轨迹信号（`trace` 输出）

| 信号                 | 含义                                 | 建议动作                                  |
| --- | --- | --- |
| `falseMastery`       | **假性掌握**：成功复习后短期内就遗忘 | 上次的稳定性被高估 → 拆分该卡或换编码方式 |
| `chronicLapses`      | 反复遗忘（lapses ≥ 3）               | 这张卡对你特别难 → 拆成更小的原子卡       |
| `plateau`            | 掌握高原（连续成功但稳定性几乎不涨） | 换讲解角度                                |
| `solidProgress`      | 真实进步                             | 可推进新内容                              |
| `difficultyMismatch` | 难度误判（D 高但很少忘）             | 间隔可拉长                                |
| `timeOfDayEffect`    | 各时段复习的成功率                   | 据此建议学习时段                          |

**报告这些信号时的措辞规则**：说"检测到模式"并给诊断方向，**不要说成"你的能力问题"**。遗忘是主动且可逆的（`O'Leary et al. 2024, eLife`）—— 忘了 ≠ 没学过。

## 推荐逻辑（`suggest` 输出）

| 字段                | 含义                                        |
| --- | --- |
| `prerequisiteGaps`  | 先修未达标的概念 → 先去补                   |
| `nextUp`            | 先修已通、自身未精通 → 最近发展区内的下一步 |
| `interleaveTargets` | 易混概念对 → 交给 quiz 做交错练习           |
| `crossTopicLinks`   | 跨主题关联 → 用于知识融会贯通               |

## 典型工作流

### 会话开场（每次都要）

```bash
node ../../scripts/main.mjs srs now
node ../../scripts/main.mjs srs agenda --workspace .
```

把结果讲给学习者：现在几点、距上次学习多久、有几张到期。**有到期卡就先复习。**

### 会话收尾（每次都要）

```bash
node ../../scripts/main.mjs srs audit <slug>
```

把 `neverReviewed` 与 `conceptsWithoutCards` 报给学习者。**若本轮出过题却仍有从未复习的卡，说明 `rate` 被跳过，立即补 `rate`。** 不得凭记忆补写，无法确认当时表现时重测该卡。

### 学习新主题

```text
init → add-module → add-concept → add-card
```

### 复习一轮

```text
due → （交 quiz 出题与评分）→ rate（每题一次）→ mastery → trace
```

### 从日志恢复

```text
rebuild
```

当 `state.json` 被误改或损坏时用它恢复；`reviews.jsonl` 是唯一事实来源，永不修改。

## 数据文件（只读说明）

```text
<workspace>/topics/<slug>/
├── state.json         # 机器状态（派生，禁止手改）
├── reviews.jsonl      # append-only 复习日志（事实来源，永不修改）
├── sessions.log.jsonl # append-only 会话日志
└── outline.md         # 生成的大纲（人读）
```

## 算法说明

FSRS-6 的完整公式、21 个参数、状态迁移规则见 `references/algorithm.md`。

**不要自己实现或简化调度**：固定间隔表（1/3/7/14 天）已被证伪 —— Latimier et al. 2021 元分析显示"扩展间隔优于等间隔"无显著差异（g=0.034）。FSRS 不是"每次拉长间隔"，而是**按每张卡的预测回忆概率动态求解最优时机**。

## 与其他技能协作

- 需要教学会话编排时交给 `learn`；它需要时间信息时调用本技能。
- 需要出题与评分时交给 `quiz`；让它把评分结果通过 `rate` 写回。
- 需要维护人类可读笔记时交给 `note`；它与 `state.json` **分离**，互不写入。
- 需要核实事实或来源时交给 `evidence`；需要判断学习结论的科学强度时交给 `learning-science`。
