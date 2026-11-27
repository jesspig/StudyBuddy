---
name: study-buddy-srs
description: "学生轨迹与检测：复习调度、掌握度与遗忘原因、零提示出题与反馈、可观测行为画像。当「该复习什么」「为什么总忘」「老是犯同样的错」「考考我」「检查掌握」「记住我的习惯」时触发。时间与评分由工具派生，主观量不进评分；教师教法经验另属一条线。"
---

# 学生轨迹与检测

一切与时间、评分、行为记录有关的数字都来自工具；模型只提供客观信号与理解，不替工具做判断。

## 路由表（按需读，不要开场全读）

| 场景 | 读哪份 |
| --- | --- |
| 查时间、到期、掌握度、遗忘原因、下一步 | `references/scheduling-rules.md`、`references/algorithm.md`、`references/scoring-system.md` |
| 出题、反馈、交错、迁移检验 | `references/quiz-rules.md`、`references/question-patterns.md`、`references/quiz-protocols.md` |
| 记录观察、更新画像、处理冲突 | `references/profile-rules.md`、`references/memory-layers.md`、`references/memory-design.md` |

## 全局硬规则

1. **时间/间隔/评分由工具给**：`study-buddy srs now` 拿时间，`due` 看到期，`rate` 的输出决定下次；不自己加天数，不选 good/hard。
2. **信心不进评分**：三档自评只进 Brier 校准；「高信心但答错」比错题本身更有价值。
3. **评分派生**：答错或完全揭示→again；提示 1–2 或尝试≥2→hard；干净答对→good；干净且明显快于自己历史（≥3 条）→easy。
4. **零提示出题**：题干不得含答案线索；不用是非题、选择题当首选；能自由回忆就不用填空，能填空就不用选择。
5. **反馈三要素**：对错、完整正确答案、具体错在哪一步；针对推理路径，不针对人。
6. **画像只记可观测行为**：能第三方核出来才记；单次观察不下结论，同类≥2 次由工具计数才升格；推翻时新增观察、不删旧观察。禁止学习风格、左右脑、人格、智力分类。
7. 教师经验不进 `state/`；学生轨迹按引用键读，不复制、不回写。

## 关键阈值

- 徽章按最小 stability 分档：unseen / <3 天 / 3–14 天 / 14–90 天 / ≥90 天；模块取最弱概念，不取平均。
- 升格门槛：同一模式 ≥2 次；`promote` 与 `rebuild` 结果必须一致。
- 轨迹信号：falseMastery、chronicLapses（≥3）、plateau、solidProgress、difficultyMismatch、timeOfDayEffect。
- suggest 优先级：prerequisiteGaps → nextUp → interleaveTargets → crossTopicLinks。

## 命令索引

按来源保留全部引用，供命令漂移校验与速查。重复项来自不同使用场景，不是笔误。

### 调度与轨迹
- `study-buddy srs now`
- `study-buddy srs due`
- `study-buddy srs rate`
- `study-buddy srs mastery`
- `study-buddy srs trace`
- `study-buddy srs suggest`
- `study-buddy srs rebuild`

### 检测
- `study-buddy srs rate`

### 画像
- `study-buddy memory context`
- `study-buddy memory context`
- `study-buddy memory observe`
- `study-buddy memory promote`
- `study-buddy memory rebuild`
