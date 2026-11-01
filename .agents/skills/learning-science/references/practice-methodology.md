# 实践方法论与伪科学辨别（证据参考）

本文件用途：当 AI agent 需要给出「具体怎么练、怎么做卡、怎么安排学习流程」，或需要识别某个流行学习法是否为伪科学时读这份文档。**注意：本文件大量内容来自实践者的启发式，未必有随机对照实验；每条的「证据等级」栏都如实标注，不要把实践者经验当实证结论。**

证据等级图例：

- `【事实】`：有实证/元分析支撑。
- `【理论模型·有实证】`：有实验支持，但有边界。
- `【类比·隐喻】`：启发式经验/比喻，**无直接对照实验**，可作为实践建议但不可称「科学证明」。
- `【争议·勿用】`：伪科学或已被证伪，禁止使用。

---

## 1. Andy Matuschak

- 【类比·隐喻】对「书籍/讲授式传播」的批评：*Why books don't work* 认为大多数书假设了「transmissionism（知识可直接传输）」这一未经检验的前提。出处：Matuschak, *Why books don't work*, <https://andymatuschak.org/books/>
  → 含义：不要默认「我讲过=你学会」，应设计让学生主动提取/行动。

- 【理论模型·有实证（部分）·实践启发式】制卡准则（*How to write good prompts*, <https://andymatuschak.org/prompts）。良好提示词的五属性（**五属性**）：>
  1. **focused（聚焦）**：一次只问一个点。
  2. **precise（精确）**：答案唯一、无歧义。
  3. **consistent（一致）**：每次提出的是同一反馈路径。
  4. **tractable（可处理）**：在合理时间内可答。
  5. **effortful（需要努力）**：需要提取，而非一眼即知。
  → 含义：这与最小信息原则、合意困难相互印证；可作为制卡验收清单。

- 【类比·隐喻】按知识类型使用不同「透镜」：**事实性知识**（多角度提问、事实间的因果）、**程序性知识**（在真实情境中执行）、**概念性知识**（正例/反例、边界、辨析）。出处：Matuschak, *How to write good prompts*。
  → 含义：不要用同一种卡型套所有知识。

- 【类比·隐喻】开放列表用**标签（tags）**而非一次性列全；用 **salience prompts**（在情境中追问「这里该想到什么」）促进迁移；提供 **litmus tests**（判断题目是否合格的试金石）；**迭代重写**卡片。出处：Matuschak, *How to write good prompts*。
  → 含义：卡片是持续迭代的产物，不是一次成型。

- 【类比·隐喻】「记忆媒介（mnemonic medium）」构想：把嵌入文本的间隔重复作为一种新型阅读媒介，主张**原子化**、**避免孤岛卡**、**多形态提问**、**在变化情境中提问**。出处：Matuschak & Nielsen, *How can we develop transformative tools for thought?*, <https://numinous.productions/ttft/>
  → 含义：卡片应互相关联、在多个情境中检验，而非孤立事实堆砌。

---

## 2. Michael Nielsen

- 【类比·隐喻】判断「是否值得做卡」的标准：**「若一个事实值得你未来花 10 分钟，就值得做成卡」**；一次至少加 **2–3 张**（相关联的卡一起加）；避免 yes/no 题；存储「**某文声称 X**」而非「X 是事实」（保留来源与置信度）。出处：Nielsen, *Augmenting Long-term Memory*, <https://augmentingcognition.com/ltm.html>
  → 含义：制卡要有筛选门槛与来源意识。

- 【类比·隐喻·重要】**过程（procedure）必须在真实情境中实际执行**，因为记忆动作的记忆不等于能做该动作。出处：Nielsen, *Augmenting Long-term Memory*。
  → 含义：程序性知识不能只做卡片，必须上手做。

- 【类比·隐喻】用间隔重复系统「看穿」数学：两阶段法——**先理解证明 → 再做边界推压（找反例、改条件）**；把证明蒸馏为**一句话和一张图**。出处：Nielsen, *Using spaced repetition systems to see through a piece of mathematics*, <https://cognitivemedium.com/srs-mathematics>
  → 含义：数学学习可用「一句话+一张图」压缩，但压缩后仍要能重建推理。

---

## 3. Scott Young

- 【类比·隐喻】Ultralearning 的三项核心方法：**directness（直接性，直接在目标情境中练）**、**drill（钻练，拆解最弱环节）**、**retrieval（提取）**。出处：Scott Young, *Ultralearning*（书）。
  → 含义：练习要尽量贴近真实使用场景。

- 【类比·隐喻】循环：**See → Do → Feedback**。出处：Scott Young, *Ultralearning* 相关材料。
  → 含义：看—做—反馈闭环优于纯看。

- 【类比·隐喻】*Practice Made Perfect*：在**解题与看解答之间交替**，而非一次看完全部解答。出处：Scott Young, *Practice Made Perfect*。
  → 含义：示范与尝试交替，避免「看会了=会做」。

- 【类比·隐喻·2026 观点】对「用 AI 出题」持怀疑：检索练习的价值在于「**选择该检索什么**」这一人类判断；**自由回忆不需要 AI 且非常有效**。出处：Scott Young, *I Wrote Ultralearning. This is What I'd Change Because of AI*（2026）。
  → 含义：不要迷信「AI 自动出题」；主动自由回忆本身就有力。

---

## 4. Woźniak 的 20 条制卡规则（完整）

出处：Piotr Woźniak, *Effective learning: Twenty rules of formulating knowledge*, February 1999, <https://super-memory.com/articles/20rules.htm> 。规则按重要性排序。以下 20 条**完整列出**（每条的实践含义为本文件补充）：

1. **Do not learn if you do not understand** —— 不懂就别学；死背不理解内容几乎白费。
2. **Learn before you memorize** —— 先把整体图景建立起来，再拆成卡片。
3. **Build upon the basics** —— 从基础搭起，不要直接扑向复杂材料。
4. **Stick to the minimum information principle** —— 最小信息原则：单次只提取一个点，答案尽可能短。
5. **Cloze deletion is easy and effective** —— 填空（cloze）易用有效，适合初学者快速制卡。
6. **Use imagery** —— 用图像；一图胜千言（视觉加工能力强于言语）。
7. **Use mnemonic techniques** —— 使用记忆术（peg list、mind map 等）。
8. **Graphic deletion is as good as cloze deletion** —— 图像遮挡（graphic deletion）与填空同样好。
9. **Avoid sets** —— 避免「集合」型问题（无固定顺序），尽可能转成有序列表。
10. **Avoid enumerations** —— 避免长枚举；不得已时用重叠填空拆解。
11. **Combat interference** —— 对抗干扰：相似内容相互干扰，要用例子、情境、个人化、情绪去区分。
12. **Optimize wording** —— 优化措辞，让回忆路径最短、最快「点亮」。
13. **Refer to other memories** —— 引用已有记忆，把知识挂到既有的认知结构上。
14. **Personalize and provide examples** —— 个人化并给例子（个人例子最抗干扰）。
15. **Rely on emotional states** —— 借助情绪状态增强记忆。
16. **Context cues simplify wording** —— 用情境线索（如 `bioch:` 前缀）简化和消歧。
17. **Redundancy does not contradict minimum information principle** —— 冗余（多角度、主动/被动双向）不违反最小信息原则。
18. **Provide sources** —— 提供来源，便于日后更新与判别可靠性。
19. **Provide date stamping** —— 标注日期，尤其对易过时知识。
20. **Prioritize** —— 排序与优先级，是有效学习的关键。

- 【类比·隐喻·重点】第 1、4、9、10、11、14、15、18、20 条是**最常被违反、收益最大**的规则（原文称前 16 条都围绕「让记忆变简单」）。出处：同上。
  → 含义：制卡时优先检查：懂不懂、够不够小、有没有集合/枚举、是否与其他卡干扰、有没有来源。

---

## 5. Barbara Oakley

- 【类比·隐喻·教学简化】专注模式 / 发散模式（focused / diffuse）交替有助于学习。
  - **注意：这是教学简化，不是严格验证的二分模型。** 出处：Barbara Oakley, *A Mind for Numbers* / *Learning How to Learn*（书与课程）。
  → 含义：可用「学一会儿要休息/放空」作为实践建议；**不可**声称「大脑有两种已被证实的模式」。

- 【类比·隐喻】组块（chunking）：把零散信息打包成可整体调用的单元。出处：Oakley, *A Mind for Numbers*。
  → 含义：与工作记忆容量有限、专家靠组块一致。

- 【类比·隐喻】番茄工作法（Pomodoro）：25 分钟专注 + 5 分钟休息的节奏。出处：Francesco Cirillo 的番茄工作法；Oakley 课程推广。
  → 含义：作为抗拖延工具可用；非学习科学定律。

---

## 6. The Learning Scientists 的六策略

- 【理论模型·有实证】六项经研究支持的策略：**spacing（间隔）**、**interleaving（交错）**、**retrieval practice（检索练习）**、**elaboration（精细加工）**、**concrete examples（具体例子）**、**dual coding（双重编码）**。出处：The Learning Scientists（Weinstein, Sumeracki, Caviglioli 等）。
  → 含义：这是可放心采用的策略集合，与 Dunlosky 2013 的评级高度一致。

- 【事实·重要边界】**dual coding ≠ 学习风格**：双重编码指「言语+图像两种表征」，不是「视觉型/言语型学习者」。出处：The Learning Scientists 及 Pashler et al. 2008。
  → 含义：**禁止**把双重编码曲解为学习风格支持。

---

## 7. RetrievalPractice.org（Pooja Agarwal）

- 【理论模型·有实证】核心理念：**「检索练习是一种学习策略，不是评估策略」**。出处：retrievalpractice.org（Agarwal 等）。
  → 含义：把测验前移为教学工具，而非仅作评分。

- 【类比·隐喻】brain dump（大脑倾倒）：白纸写上「关于 X 你记得的一切」，再对照补齐。出处：retrievalpractice.org。
  → 含义：零成本、高价值的自由回忆练习。

---

## 8. 3Blue1Brown（Grant Sanderson）

- 【类比·隐喻】教学主张：**先造直觉，再上形式化**；用可视化建立「为什么」的感觉。出处：3Blue1Brown 系列视频及沙德森的教学理念。
  → 含义：直觉先行有助于动机与理解；但需防可视化带来的认知过载（见认知负荷理论）。

---

## 9. Paul Graham

- 【类比·隐喻】*Putting Ideas into Words*：写作是理解的严苛检验——如果写不清楚，多半是想清楚了。出处：Paul Graham, *Putting Ideas into Words*。
  → 含义：让学习者「写出来」是检测与深化理解的高价值动作。

- 【类比·隐喻】*How to Write Usefully*：用**限定词表达置信度**，不要假装确定。出处：Paul Graham, *How to Write Usefully*。
  → 含义：这与本技能「标注证据等级、标注争议」的纪律完全一致。

---

## 10. 费曼学习法（必须如实说明）

- 【类比·隐喻】「费曼学习法」由 **Scott Young 于 2011 年命名并普及**，**并非费曼本人提出的方法**。出处：Scott Young 2011 年相关文章（命名与普及）。
  → 含义：引用时不得说「费曼发明的学习法」。

- 【事实·必须说明】**对这一整包方法没有直接对照实验**（没有以「费曼学习法」为整体的 RCT）。
  → 含义：不能声称「费曼学习法被科学证明」。只能引用其**成分**的证据。

- 【理论模型·有实证】其成分有实证：自我解释（g≈0.55，Bisra et al. 2018）、检索练习、生成效应（Slamecka & Graf 1978）。
  → 含义：方法有效是因为成分有效，而非「费曼」标签本身。

- 【事实·重要更正】「教别人」的效果被夸大：决定性因素是**「事先预期要教」**——有教学的预期时效应约 **g≈0.48**，无预期时约 **g≈−0.02**。出处：相关「预期教学（teaching expectancy）」研究（任务方给定信息）。
  → 含义：真正起作用的是「以教为目标的准备过程」，而非实际讲课动作。

- 【事实】`Koh et al. 2018` 发现「照着笔记讲」与什么都不做的学习效果无差别。
  → 含义：机械复述笔记不是有效复习；要脱离稿子重建。

- 【事实·2026】`Xu et al. 2026`（N=96）**未发现「教 AI」的学习收益**。
  → 含义：**禁止**推荐「把知识讲给 AI 听能学得更好」；至少目前证据不支持。

---

## 11. 伪科学禁止清单（必须完整；全部【争议·勿用】）

1. **学习风格（learning styles）**：匹配风格教学无效。出处：Pashler, McDaniel, Rohrer & Bjork 2008, *PSPI* 9:105。
2. **左脑/右脑人格化分工**：不存在「左脑型/右脑型学习者」。出处：Nielsen, Zielinski, Ferguson, Lainhart & Anderson 2013, *PLOS ONE*。
3. **莫扎特效应**：听莫扎特不能提升智力。出处：Pietschnig, Voracek & Formann 2010（元分析）；*Scientific Reports* 2023（再次检验）。
4. **多元智能（multiple intelligences）**：缺乏实证支持。出处：Waterhouse 2023, *Frontiers in Psychology*。
5. **速读**：真正的速读无法在保持理解的前提下大幅提升阅读速度。出处：Rayner, Schotter, Masson, Potter & Treiman 2016（阅读科学综述）。
6. **学习金字塔的百分比数字**（如「听讲 5%、实践 75%」）：**无实证来源**，数字是讹传。
7. **10,000 小时定律**：刻意练习解释的成绩方差有限，领域差异巨大。出处：Macnamara, Hambrick & Oswald 2014, *Psychological Science* 25:1608（教育约 4%、专业 <1%）。
8. **「教 AI」/「教别人」的神话**：至少目前证据不支持其额外学习收益。出处：Xu et al. 2026；Koh et al. 2018。

→ 含义：任何学习建议若依赖上述任一说法，必须拦截，并给出正确的替代（检索练习、间隔、交错等）。

---

## 12. 迁移（Transfer）

- 【理论模型·有实证】近迁移 / 远迁移，以及高路迁移 / 低路迁移。出处：Perkins & Salomon 1992。
- 【理论模型·有实证】迁移的九维分类，远迁移很难自发发生。出处：Barnett & Ceci 2002, *Psychological Bulletin* 128:612。
- 【理论模型·有实证】促进迁移的做法：**直接性（在目标情境练）**、**显式抽象（提炼原则）**、**多情境练习**、**把触发点绑定到识别线索上**。
  → 含义：不要期待「刷一种题会所有题」；要显式教迁移。

---

## 13. 有效练习设计

- 【理论模型·有实证】**合意困难**：让当前练习更有挑战但长期更有效（需注意：缺背景知识时会变为「不合意困难」）。出处：Bjork & Bjork 2011。
- 【理论模型·有实证】**样例效应与专长逆转**：新手先学样例，高手要撤掉样例。出处：Sweller 等（见 cognitive-psychology.md）。
- 【理论模型·有实证】**productive failure（生产性失败）**：先让学生自行探索失败，再进行指导，可提升后续学习。出处：Kapur 的相关研究。
  - **但**：**不能取消指导**。出处：Mayer 对纯发现学习（pure discovery / minimal guidance）的批评。
  → 含义：可以「先尝试后讲解」，但不能把学生扔进无指导的纯探索。
- 【理论模型·有实证】**PBL（问题式学习）证据**：元分析显示 PBL **对技能有稳健正效应，对知识的总效应量倾向负**。出处：Dochy, Segers, Van den Bossche & Gijbels 2003（元分析）。
  → 含义：PBL 适合练技能与应用，但**不能**指望它单独高效地传授事实性知识；常需配套讲解与检索练习。

---

## 未核实的引用

- 「预期教学（teaching expectancy）g≈0.48 / 无预期 g≈−0.02」：按任务方给定信息收录，未独立复核具体文献与数值。
- Scott Young 2026 文章标题与观点、Xu et al. 2026（N=96）、Koh et al. 2018：按任务方给定信息收录，未独立复核。
- 「费曼学习法由 Scott Young 2011 命名」：按任务方给定信息收录，未独立复核确切发表载体。
- Barbara Oakley、3Blue1Brown、Paul Graham、The Learning Scientists、retrievalpractice.org 的多数条目属实践者观点，非对照实验，已用【类比·隐喻】标注。

---

## 常见误用

1. **把「费曼学习法」说成费曼发明、或被科学证明**：命名者是 Scott Young（2011），整包方法无直接对照实验。
2. **推荐「讲给 AI 听能学得更好」**：Xu et al. 2026 未发现收益。
3. **认为「照着笔记复述」等于教学式学习**：Koh et al. 2018 显示与什么都不做无差别。
4. **把 dual coding 当学习风格**：二者完全不同。
5. **把 Oakley 的专注/发散当已验证的神经模型**：是教学简化。
6. **用学习金字塔百分比当依据**：数字无实证来源。
7. **宣称 10,000 小时定律**：Macnamara 2014 已挑战。
8. **用 PBL 替代系统讲授**：PBL 对知识效应倾向负。
9. **把莫扎特效应 / 速读 / 多元智能当科学**：均属伪科学清单。
10. **误以为 brain dump（白纸法）需要 AI 辅助**：自由回忆本身即有效，无需 AI。
