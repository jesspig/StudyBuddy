# 调度算法参考

## FSRS-6

每张卡片维护两个状态量：`stability`（记忆稳定度，天）与 `difficulty`（难度 1–10）。

**遗忘曲线**（幂律）：

```
R(t, S) = (1 + FACTOR · t / S) ^ DECAY
DECAY  = -w20          （w20 为正数，故 DECAY < 0）
FACTOR = 0.9^(1/DECAY) - 1
```

`FACTOR` 的取值保证 `R(S, S) = 0.9`：稳定度为 S 的卡片，经过 S 天后召回概率恰好 0.9。

**下次间隔**由目标留存率反解：

```
I(r, S) = round( (S / FACTOR) · (r^(1/DECAY) - 1) )，夹在 [1, 36500]
```

**稳定度更新**分三种情况：

- 成功（评分 2/3/4）：按难度、当前稳定度、偏离程度放大；评分 2 有惩罚，评分 4 有加成。
- 同日重复（elapsed = 0）：走短期公式，增益有限。
- 遗忘（评分 1）：稳定度被压缩，且不超过 `S / exp(w17·w18)` 的天花板。

**难度更新**：向两端阻尼 + 向 `D0(4)` 均值回归，结果夹在 [1, 10]。

21 个参数沿用参考实现默认值，不做个性化训练。要改参数必须整组替换
（`state.json` 的 `params`），不要只改其中几个。

## BKT

四个参数：`pL0`（初始掌握）、`pLearn`（每次学习迁移概率）、
`pGuess`（未掌握时猜对）、`pSlip`（已掌握时失误）。

```
P(L|correct) = P(L)(1-pSlip) / [P(L)(1-pSlip) + (1-P(L))pGuess]
P(L|wrong)   = P(L)pSlip     / [P(L)pSlip     + (1-P(L))(1-pGuess)]
P(L_next)    = P(L|obs) + (1-P(L|obs)) · pLearn
```

只用「对/错」序列回放，**主观信心不参与**。掌握度 = `P(L) × 100`。

## 为什么两条路径必须共用同一函数

增量评分（`rate`）与重建（`rebuild`）都调用 `scheduleReview`。
如果各写一份公式，任何一次微调都会让「重放结果」与「实时结果」悄悄分叉，
而分叉只在某天有人对账时才会暴露——那时已经没法判断哪边是对的。

## 全量重建的前提

`reviews.jsonl` 是 append-only 的事实层。`state.json` 里所有动态字段
（stability / difficulty / due / reps / lapses / status）都可以由它重放得出。
因此 `state.json` 损坏或漂移时，`rebuild` 就能修好；反过来，删了 reviews 就没救了。
