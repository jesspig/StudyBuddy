# records/：教师侧事实层

本目录属于 `study-buddy-evolve` 技能，是**教师对自己教学过程的观测**，不是学生的学习档案。

- `observations.jsonl`：append-only 事实层。**只经 `study-buddy evolve log` 写入**，模型不得手写、修改或删除任何一行。
- 本 `README.md` 只是格式说明，不是观测记录，`evolve rebuild` 不读它。

## 与 `state/` 的关系

`state/` 存学生的客观学习轨迹，属程序正义层；本目录存教师的教法观测，属体验层。
两者用引用键（`sessionId` / `cardId` / `ts`）关联，需要认知成效信号时按引用去 `state/` 读，**不复制、不回写**。
符合宪法「关系只写一个方向」。

## 一行记录的形状

```json
{"ts":"2026-11-10T06:00:00.000Z","topic":"http-status","strategy":"example-first","accept":"requested-change","note":"两次打断，要求换个例子","sessionId":"s-2026-11-10-01","card":"k-0002","count":1}
```

| 字段 | 说明 |
|---|---|
| `ts` | 工具生成的时间戳，不由模型给 |
| `topic` | 主题 slug |
| `strategy` | 讲法标记，描述**教师做了什么**（`example-first` / `definition-first` / `contrast-table` / `analogy` …），不是学生类型 |
| `accept` | 接受度信号：`continued` / `interrupted` / `requested-change` / `switched` / `abandoned` |
| `note` | 可观测行为，不写评价、推断、人格分类 |
| `sessionId` / `card` | 引用键，指向 `state/`，可选 |
| `count` | 同一模式累计次数，由工具计算 |

## 三条硬纪律

1. **不写认知成效信号**（对错、提示层级、尝试次数、作答区间）。那些在 `state/`，按引用取。否则两条因变量在事实层混成一个，体验信号就有污染评分的风险。
2. **不写学习风格 / 人格 / 智力分类**。宪法明令禁止「缺乏证据支持的分类」；只记可观测行为。
3. **不宣称效率提升**。本层回答「他更接受什么」，不回答「他学得更快吗」。

## 派生层

`../references/teaching-experience.md` 与 `../references/skill-candidates.md` 由 `study-buddy evolve rebuild` 从本文件全量重算，幂等、可回滚。
同一模式 ≥2 次才进派生层，计数由工具完成。推翻时新增观测，不删旧观测。
