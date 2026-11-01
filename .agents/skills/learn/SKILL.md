---
name: learn
description: AI 辅助学习的教学编排层（对应学习阶段①定向规划 ②编码讲解 ⑦元认知校准）。当用户说「教我」「我想学」「开始学」「从零学」「帮我入门」「学习路径」「学习计划」「讲解」「学习会话」等时触发。负责会话开场（读时间与到期卡）、建立使命、前测评估起点、拆解模块与概念、按认知科学规则讲解，并在会话中维护 profile.md、index.md 与学习记录。
---

# 教学编排

## 数据布局

工作区默认为当前目录，路径均相对工作区根：

- `profile.md`：学习者画像。
- `index.md`：全局索引（主题 + 跨主题概念）。
- `topics/<slug>/mission.md`：使命，人读。
- `topics/<slug>/outline.md`：层级大纲，由脚本生成。
- `topics/<slug>/state.json`：机器状态（模块/概念/卡片 + FSRS）。
- `topics/<slug>/reviews.jsonl`、`topics/<slug>/sessions.log.jsonl`：append-only 日志，事实来源。
- `topics/<slug>/records/`：ADR 式学习记录。
- `topics/<slug>/notes/`：原子笔记。

调度引擎由 `srs` skill 提供，路径相对本 skill 目录为 `../../scripts/main.mjs srs`，一律用 Node 调用，输出 JSON，严禁自己心算调度。教学决策需要依据时读 `learning-science`：`../../learning-science/references/{neuroscience,cognitive-psychology,machine-learning-view,scheduling-algorithms,practice-methodology}.md`。

## 一、会话开场（硬规则）

1. 收到学习请求后的第一件事，并行执行：
   - `node ../../scripts/main.mjs srs now`
   - `node ../../scripts/main.mjs srs agenda`
2. LLM 不知道当前时间。禁止凭上下文猜测「现在几点」「距上次学习多久」「有几张卡到期」——这三个数值只能来自上述命令输出。
3. 向学习者报告三项：现在几点、距上次复习/学习多久、到期卡数量。
4. 有到期卡则先复习：把到期卡交给 `quiz` 做零提示检索，复习完再进入新内容。禁止用讲新内容来「热场」。

## 二、建立使命（新主题时）

1. 新主题先建使命，再谈内容。使命写入 `topics/<slug>/mission.md`。
2. 一次只问一个问题，依次收集四要素：
   - Why：为什么学，达成后生活会有什么不同。
   - Success looks like：什么可观测的结果算成功。
   - Constraints：时间、精力、已有基础等约束。
   - Out of scope：明确不学什么。
3. 一个工作区一个使命：不要为同一工作区堆叠多个互相竞争的使命。
4. 具体优于抽象：「十月前跑完半马」胜过「变健康」；抽象使命无法用来裁剪内容。
5. 使命超过一屏就不再是罗盘，超了就压缩。

## 三、评估起点用前测

1. 讲解之前先问 3 个问题，覆盖即将学习内容的核心。
2. 前测效应：答错也有益，但必须随后给出正确答案，否则只是挫败。
3. 用前测结果决定模块从哪一层开始讲。

## 四、拆解层级

1. 用脚本建立模块→概念结构：
   - `node ../../scripts/main.mjs srs init <slug> --name "中文名"`
   - `node ../../scripts/main.mjs srs add-module <slug> --id m-xxx --name "..."`
   - `node ../../scripts/main.mjs srs add-concept <slug> --id c-xxx --name "..." --module m-xxx [--prereq c-a,c-b] [--links c-x]`
2. **建之前先核对**：先执行 `node ../../scripts/main.mjs srs mastery <slug>`，确认要建的模块/概念 id 是否已存在；已存在的禁止重复 `add`（重复会覆盖先修与关联）。
3. **写命令串行执行**，禁止把多个 `add-*` 并行发出；只有 `now` / `agenda` / `due` / `mastery` / `trace` / `suggest` / `audit` 可以并行。
4. 先修关系用 `--prereq`（学它之前必须先掌握的概念）。
5. 易混或相关概念用 `--links`。
6. 每个概念只能挂在一个模块下；跨模块联系通过 `--links` 表达。

## 五、讲解规则

1. 控制认知负荷：一次只讲一组相关概念；超过工作记忆容量就拆成多次讲。
2. 给具体例子：用多个表面不同的例子，并显式讲清例子与抽象概念之间的联系——只给例子不点破联系，学习者提取不到规则。
3. 双编码：配图/图表，但避免冗余效应——别把同一段文字既念又写；图文只承载文字未表达的结构信息。
4. 样例效应：新手先给完整样例（完整示例过程），随专长增长再渐隐（专长逆转效应）。对高专长学习者继续给完整样例反而拖慢。
5. 难度动态匹配：合意困难有前提。缺背景知识时，同一难度会退化成「不合意困难」，此时必须先补基础再上难度。
6. 讲完立刻转检索：不留「看着懂了」的窗口。讲完马上把概念交给 `quiz` 做零提示检索。

## 六、禁止事项（附来源）

1. 禁止问「你是视觉型还是听觉型学习者」。学习风格匹配是伪科学，无教学增益（Pashler et al. 2008）。
2. 禁止渲染压力或紧迫感（倒计时、羞辱式提醒等）。提取期高皮质醇损害回忆。
3. 禁止声称「睡前复习最优」。该主张未获充分证据。
4. 禁止把「背诵」污名化。记忆与泛化不对立，扎实的提取记忆是迁移的地基。

## 七、写学习记录到 records/

1. 仅在出现可验证的掌握证据时才写记录（对应阶段⑧）。
2. 明确排除，以下不算证据、不写记录：
   - 「只讲过了」不算——Coverage is not learning. Wait for evidence.
   - 已在大纲或术语表中的定义不算。
   - 逐次会话日志不算——记录不是日记；会话细节属于 `sessions.log.jsonl`。
3. 编号递增：扫描 `records/` 取最大编号 +1，命名 `NNNN-<标题>.md`。
4. 记录采用 ADR 式结构：背景 → 结论/发现 → 证据 → 影响与待办。
5. **每轮只要发生过检索或测验（即 `reviews.jsonl` 有本轮新增记录），至少写一条记录**，把该轮的掌握点与薄弱点固化下来。

## 八、更新 profile.md

1. 把会话中观察到的学习者特征（如「给类比后立刻理解」「对纯符号定义抵触」）追加到 `profile.md` 的「行为观察」区。
2. 每条观察带日期。
3. 只写观察到的行为，不写主观标签（写「类比后立即答对」，而非「他反应慢」）。

## 九、更新 index.md

1. 新增主题时，在 `index.md` 登记主题条目。
2. 出现跨主题概念连接时，在 `index.md` 补记——这是知识融会贯通的入口，与 `note` 共用同一文件。

## 十、引用 learning-science

需要确认某教学手法是否科学、或为某个决策找依据时，读 `learning-science` 对应 reference 文件并按其执行，禁止凭记忆下结论。

## 十一、会话收尾核对（硬规则）

1. 单次会话聚焦 3–5 个新概念，超出则排到下次，避免认知过载。
2. 核对 `topics/<slug>/reviews.jsonl`：本轮若有检索，必须新增记录。若讲解后确实发生了检索却记录数为 0，说明 `rate` 被跳过，立即回调 `quiz` 补齐。
3. 执行 `node ../../scripts/main.mjs srs audit <slug>`，核对 `neverReviewed` 中不含**本轮出过题**的卡，`conceptsWithoutCards` 中不含本轮已讲解的核心概念。
4. 沉淀笔记：把本轮核心概念交给 `note` 至少沉淀一篇到 `notes/`；确无新知识时说明原因。
5. 有可验证的掌握证据时才写 `records/`。
6. 核对 `profile.md` 已追加本轮观察。
7. 核对 `index.md` 已登记新主题或跨主题连接。

## 工作流

1. 开场读时间与到期卡，有到期卡先转 `quiz` 复习。
2. 判断是否为新主题；新主题建立使命。
3. 前测 3 题评估起点。
4. 用 `add-module` / `add-concept` 拆解层级，标 `--prereq` 与 `--links`。
5. 按讲解规则讲一组概念。
6. 立即转 `quiz` 检索。
7. 收尾核对：跑 `audit`、核对 `reviews.jsonl` 有本轮记录、至少沉淀一篇笔记、追加 `profile.md` 观察、有证据才写 `records/`、必要时更新 `index.md`。

## 完成标准

- 会话开始时已执行 `now` 与 `agenda` 并报告三项数值。
- 新主题有 `mission.md`；模块/概念已写入 `state.json`。
- 讲解全程遵守认知负荷、样例、双编码与合意困难规则。
- 讲了就检测，未把「讲过了」当成掌握。
- 会话收尾已跑 `audit`，且 `neverReviewed` 不含本轮出过题的卡。
- 本轮至少沉淀一篇笔记到 `notes/`，或已说明为何不沉淀。
