# 调研记录：Hermes Agent 自我进化与技能知识蒸馏

- 日期：2026-11-10
- 研究类型：探索（多源交叉印证）+ 部分学术溯源
- 关联决策：`docs/decisions/0002-teaching-experience-layer.md`

## brief

- 问题：Hermes Agent 的自我进化靠什么机制？「技能蒸馏」在 agent 语境里指什么？对本项目新增教师自进化技能有何可迁移与不可迁移之处？
- 范围：官方一手来源优先；第三方描述一律标注级别与冲突；只回答与架构决策相关的部分。
- 验收：给出机制、概念区分、可迁移点、来源清单与明确的未核实项。

## 一、结论先行

1. Hermes 的改进发生在**技能文本层**，不是模型参数层。官方 README 未描述任何权重更新机制，第三方「在线 RL 更新权重」的说法与之冲突，不采信。
2. 「蒸馏」在此是**隐喻式借用**，不是 Hinton 式知识蒸馏的技术继承。迁移对象是执行轨迹，产物是可复用技能文档，不需要 GPU 训练。
3. 可迁移的是「轨迹 → 模式 → 可复用方法」的闭环与渐进式披露；不可直接迁移的是「按偏好匹配教学」这类已否证命题，以及把 AI 自动写技能当作无审定的默认行为。
4. 本项目已有一套同构机制（画像 `promote` / `distill` / `rebuild`），门槛更严：≥2 次、工具计数、证据绑定。新技能应复用而非另起。

## 二、Hermes 的机制

官方一手（`raw.githubusercontent.com/NousResearch/hermes-agent/main/README.md`，B 级，2026-11-10 访问）把核心写作 **a closed learning loop**：agent-curated memory with periodic nudges、**autonomous skill creation after complex tasks**、**skills self-improve during use**、FTS5 会话检索 + LLM 摘要、Honcho dialectic user modeling，兼容 agentskills.io 开放标准。标语 "The self-improving AI agent built by Nous Research"。README 另提到 "trajectory compression for training the next generation of tool-calling models"，这是研究用途的轨迹导出，不是在线自我改权重。

GitHub 仓库文件树（同日访问）显示 README.md 最后提交 2026-11-06、可见路径最新提交 2026-11-10；技能体系含 frontmatter、references、scripts、插件注册与生成的文档页，是多组件资源包，不宜简化为「一个 Markdown 文件」。

**来源陷阱（必须记住）**：搜索排名最高的 `hermes-agent.ai/features/learning-loop` 页面底部自述 "This is a fan website — not affiliated with Nous Research"，属 E 级，不是官方文档。其「observe → distill → reuse → refine 四阶段、3+ 次触发、~3k tokens 渐进式披露、skill_manage 打补丁、`~/.hermes/skills/`」只能作实践者描述。触发阈值另有腾讯云/CSDN 的「5+ 次工具调用」口径，与前者冲突，官方未给数字【未核实】。

| 环节 | 内容 | 级别 |
|---|---|---|
| 轨迹捕获 | 多步任务的工具调用、决策分支、用户纠正 | E |
| 技能生成 | 复杂任务后生成 SKILL.md，含步骤、坑点、验证 | B（官方「复杂任务后自主创建技能」）+ E（细节） |
| 按需加载 | 只把描述进上下文，命中才读全文 | E |
| 使用中改进 | 发现更好做法时打补丁，不整体重写 | B（官方「skills self-improve during use」）+ E |
| 离线进化 | DSPy + GEPA，产出 PR 由人审核 | F（第三方转述，未抓一手）【未核实】 |
| 模型权重 | 官方未见更新机制 | B（一手，仅单一来源） |

华为云 ModelArts 文档称 Hermes 从 v0.18.0 起支持 `/learn` 手动蒸馏、技能存 `~/.hermes/skills/*.md`；本次抓取未取到正文，仅搜索摘要【未核实】。Hermes 具体版本号【未核实】。

## 三、「蒸馏」是三个不同的东西

| 概念 | 迁移对象 | 产物 | 是否训练 |
|---|---|---|---|
| 经典知识蒸馏 KD | 教师模型软标签分布 / 暗知识 | 学生模型**权重** | 需 GPU |
| Agent 技能蒸馏 | 执行轨迹、决策分支、坑点、验证 | SKILL.md / 可执行技能 | 否，纯文本与 API |
| 企业「人的经验蒸馏」 | 员工经验、沟通风格 | 数字分身 | 厂商口径，多无可核验来源 |

一手核实的文献：

- Hinton, Vinyals & Dean，《Distilling the Knowledge in a Neural Network》，arXiv:1503.02531，2015-03-09，NIPS 2014 Deep Learning Workshop（B 级）。软目标 + 温度参数，把集成模型的泛化方式迁到小模型。
- Wang et al.，《Voyager: An Open-Ended Embodied Agent with Large Language Models》，arXiv:2305.16291，2023-05-25（B 级）。自动课程 + **可执行代码技能库** + 环境反馈 / 执行错误 / 自验证的迭代提示；GPT-4 黑盒查询，**明确绕过参数微调**；技能可迁移到新世界。
- Agrawal et al.，《GEPA: Reflective Prompt Evolution Can Outperform Reinforcement Learning》，arXiv:2507.19457，2025-07-25 提交、2026-02-14 v2，**ICLR 2026 Oral**（C 级预印本，已获会议接收）。自然语言反思学习高层规则、帕累托前沿组合；作者报告六任务平均超 GRPO 6%（最高 20%）、最多 35× 更少 rollouts、超 MIPROv2 逾 10%——这是选定任务上的基准结果，不是保底收益。
- SkillRL，arXiv:2602.08234（C 级预印本）：主张成功与失败轨迹都蒸馏成层次化 SkillBank，并随策略递归进化。本次仅见聚合摘要【未核实】。

**关键区分**：Hermes 语境的「蒸馏」与 KD 共享的只是「教师→学生」「从冗余经验中提炼可迁移内容」的隐喻。往本项目搬温度公式或训练流程是范畴错误。

## 四、两条因变量的证据边界（对决策 0002 最关键）

Pashler et al. 2008 否证的是 meshing hypothesis，因变量为**学习成效**；论文承认偏好存在。Annual Reviews 的 workplace instruction 综述（A 级）转述：「有充分证据表明人们会表达对某种呈现方式的偏好，但几乎没有证据表明迎合这些偏好能带来更优的学习结果」。Aslaksen & Lorås 2018 元分析称「仍无可重复的统计证据支持按模态风格匹配能提升学习结果」。

体验 / 动机是**另一个因变量**：Wang et al. (2024) 教育情境 SDT 干预系统综述与元分析（36 项、N=11,792；元分析 31 项、137 效应量、N=9,433）报告对内在动机、自主感、胜任感有正向效应（A 级，仅核到摘要与二手整理【部分核实】）。局限：干预异质、多为自陈与相关设计，因果推断有限（E 级整理指出）。

因此「偏好 ≠ 效用」不能被推广为「偏好无价值」——这是本项目 2026-11-10 讨论中确认并写入宪法的边界。

## 五、来源清单与核实状态

| id | 来源 | 级别 | 核实状态 |
|---|---|---|---|
| hermes-readme | NousResearch/hermes-agent README（raw） | B | 【已核实】已抓取正文 |
| pashler2008 | Pashler et al. 2008, *PSPI* 9(3):105–119 | A | 【未核实】仅经 Annual Reviews 等二手转述，未抓原文 |
| annualreviews-workplace | *Annual Review of Organizational Psychology*  workplace instruction 综述 | A | 【已核实】已抓取检索结果全文段落 |
| sdt-wang2024 | Wang et al. 2024, SDT 干预系统综述与元分析 | A | 【部分核实】仅摘要与二手整理 |
| hinton2015 | arXiv:1503.02531 | B | 【已核实】标题/作者/年份/摘要 |
| voyager2023 | arXiv:2305.16291 | B | 【已核实】标题/作者/年份/摘要 |
| gepa2025 | arXiv:2507.19457 | C | 【已核实】标题/作者/日期/接收状态/摘要 |
| skillrl2026 | arXiv:2602.08234 | C | 【未核实】仅聚合摘要 |
| hermes-fansite | hermes-agent.ai/features/learning-loop | E | 【已核实】页面自述粉丝站，细节不可作官方依据 |
| huawei-hermes | 华为云 ModelArts《Hermes 自进化》 | D | 【未核实】正文未取到 |
| mech-app-rl | mech.app 在线 RL / 权重更新说 | E | 与官方冲突，不采信 |
| tencent-python-skill | 腾讯云「生成结构化 Python Skill」说 | F | 与官方冲突，不采信 |

## 六、分歧与未核实项

1. 触发阈值：粉丝站 3+ 次同类任务 vs 腾讯云 5+ 次工具调用，官方未给数字【未核实】。
2. 是否改权重：官方与粉丝站 FAQ 说否，mech.app 说是；按一手优先判为否，但仅单一一手来源支撑。
3. 技能是 Markdown 还是 Python：官方文件树显示多组件资源包，两方简化说法都不完整。
4. 离线进化层的 DSPy + GEPA、PR 人审、测试套件与体积上限：仅第三方转述【未核实】。
5. Hermes 具体版本号、v0.18.0 `/learn`：正文未取到【未核实】。
6. 本记录中的架构迁移判断属【推测】，需在本项目真实会话中实测验证。

## 七、留痕

上述来源应使用 `learn-note source add` 登记进 `state/sources.jsonl`，只登记实际打开并核验过的条目；未核实项在 `--note` 里标明核实深度，不得登记为已核实。
