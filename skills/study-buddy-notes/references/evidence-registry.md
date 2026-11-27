# 研究依据与否证清单

**本文件是硬约束**：不要因为某方法「听起来合理」就采纳。已否证清单中的做法，禁止使用。

## 一、可用的强证据

| 结论 | 出处 | 强度 |
| --- | --- | --- |
| 检索练习优于重读 | Adesope et al. 2017, *Review of Educational Research* 87(3):659–701（g≈0.51）；Dunlosky et al. 2013（高效用） | 强 |
| 分散练习优于集中 | Cepeda et al. 2006, *Psychological Bulletin* 132(3):354–380；Dunlosky et al. 2013（高效用） | 强 |
| 交错的核心是**辨别** | Rohrer & Taylor 2007, *Instructional Science* 35:481–498；Taylor & Rohrer 2010（d=1.23） | 强 |
| 自我解释 | Bisra et al. 2018, *Educational Psychology Review* 30(3):703–725（g=0.55） | 中 |
| 高信息量反馈最强 | Wisniewski, Zierer & Hattie 2020, *Frontiers in Psychology* 10:3087（d=0.99；纯表扬 0.09，17% 效应为负） | 强 |
| 高信心错误最易纠正 | Butterfield & Metcalfe 2001, *JEP:LMC* 27(6):1491 | 强 |
| 前测即使答错也有益 | Richland, Kornell & Kao 2009（d≈0.43–0.48） | 中 |
| 合意困难**有前提** | Bjork & Bjork 2011（缺背景知识时同一难度变为「不合意困难」） | 强 |
| 遗忘是主动且可逆 | Davis & Zhong 2017, *Neuron* 95(3):490；O'Leary et al. 2024, *eLife* | 中 |
| 睡眠巩固容量有限 | Feld, Weis & Born 2016, *Frontiers in Psychology*（160 词对有效，320 失效） | 中 |
| 睡眠回放促进巩固 | Wilson & McNaughton 1994, *Science* 265:676；Rasch & Born 2013, *Physiological Reviews* 93:681 | 共识 |
| 学习技术效用排序 | Dunlosky et al. 2013, *PSPI* 14(1):4–58 | 强 |
| 迁移需显式设计 | Barnett & Ceci 2002, *Psychological Bulletin* 128(4):612–637 | 中 |
| 知识追踪 BKT | Corbett & Anderson 1995, *User Modeling and User-Adapted Interaction* 4(4):253–278 | 强 |
| BKT ↔ IRT 等价 | Deonovic et al. 2018, arXiv:1803.05926 | 理论结果 |
| FSRS | Ye, Su & Cao 2022, KDD | 强 |
| 校准（Brier） | Brier 1950, *Monthly Weather Review* | 标准方法 |

## 二、已否证 / 禁止使用

| 做法 | 否证来源 |
| --- | --- |
| 按学习风格（视觉/听觉/动觉）匹配教学 | Pashler et al. 2008, *PSPI* 9(3):105 —— **偏好 ≠ 效用** |
| 左脑/右脑型学习者 | Nielsen et al. 2013, *PLoS ONE* |
| 莫扎特效应 | Pietschnig et al. 2010 元分析；*Sci Rep* 2023 |
| 多元智能作为能力分类 | Waterhouse 2023, *Frontiers in Psychology* |
| 速读（>500 wpm 且保持理解） | Rayner et al. 2016 综述 |
| 学习金字塔的「记住 X%」 | 无实证来源 |
| 「10,000 小时决定一切」 | Macnamara et al. 2014（解释方差 4%–26%） |
| **固定扩展间隔表**（1/3/7/14…） | Latimier et al. 2021 元分析（扩展 vs 等间隔 g=0.034，无显著差异） |
| 「睡前复习最优」 | **未获充分证据**（TMR 是实验性线索重放，非普通复习时间研究） |
| 「教 AI / 讲给 AI 听能提升自己」 | Xu et al. 2026（N=96）**未发现学习收益** |
| 把 LLM 缩放定律套到人脑学习 | 风险最高的类比，禁止使用 |

## 三、需要更正的两条常见过度断言

| 常见说法 | 更正 | 来源 |
| --- | --- | --- |
| 「重复学习没用 / 重读完全无效」 | 控制间隔差异后，重复学习与重复测验**都**提升学习 | Soderstrom & Bjork 2016, *Psychological Science* |
| 「**费曼学习法**是费曼提出的科学方法」 | **并非费曼提出**（Scott Young 2011 年命名）；**整包方法无直接对照实验**；有效成分是自我解释 + 检索 + 生成 | History of Science SE；Scott Young 2011 原文 |

## 四、方法论上的告诫

1. **区分「效应量」与「统计显著」**：只说「有研究支持」等于没说。
2. **区分「实验室研究」与「真实课堂研究」**：前测、交错、自我解释的课堂证据相对薄弱。
3. **禁止把单一实验的大效应当作普遍规律**（如某 d>4 的实验室结果）。
4. **区分「记忆」与「理解」**：二者**不对立**，可先记忆后泛化（Zhang et al. 2017；grokking），不要把背诵污名化。
5. **区分「有神经科学依据」与「类比修辞」**：CLS、睡眠回放有依据；「压缩=理解」、「元学习=MAML」、「System1/2↔训练/推理」是隐喻，不得当事实讲。
6. **合意困难有前提**：缺背景知识时先补基础，否则难度变成「不合意困难」。

## 五、本地可查的详细证据

本技能 `references/` 下有五类详细证据，每条标注证据等级与出处：

```text
references/
├── neuroscience.md            神经科学
├── cognitive-psychology.md    认知心理学
├── machine-learning-view.md   机器学习视角
├── scheduling-algorithms.md   调度算法
├── practice-methodology.md    实践方法论
├── verification.md            核查方法论
└── evidence-levels.md         证据等级速查
```

需要判断某条断言属于哪一级、或某个「新方法」是否已被否证时，先读本文件第二节，再按需查上表。
