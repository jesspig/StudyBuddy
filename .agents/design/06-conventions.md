# 06 · 约定与纪律

## 一、工具中立（知识库格式）

**目标不是"Obsidian 可用"，而是"任何 Markdown 工具都可用"。** Obsidian 只是"能用得更好"的加分项。

### 三级兼容性

| 级别 | 要求 | 判定 |
| --- | --- | --- |
| **L0 纯文本** | 任何文本编辑器能读（UTF-8、无二进制） | 硬要求 |
| **L1 标准 Markdown** | 任何渲染器正确渲染（VSCode / GitHub / Typora / Obsidian） | **硬要求** |
| **L2 增强** | 支持 frontmatter/双链的工具获得额外便利 | 加分项 |

**铁律：L2 的特性不得破坏 L1。**

### 语法决策

| 用途 | 采用（L1） | 禁用（单一工具） |
| --- | --- | --- |
| 笔记间链接 | `[文字](相对路径.md)` | ~~`[[双链]]`~~ |
| 元数据 | **YAML frontmatter** | 专有 properties UI |
| 提示框 | 普通引用 `>` | Obsidian callout `> [!note]` |
| 标签 | frontmatter 的 `tags:` | 正文内联 `#tag` |

**依据**：已核实 Obsidian 有「设置 → 文件与链接 → Use [[Wikilinks]]」开关，关掉后用标准 markdown 链接 —— **标准链接是两边都通的公共子集**。
需要时用 `kb links --format wikilink` 双向转换。

### 文件名用中文

**不是 ASCII**。理由：本系统是**人机双线**知识库（人和模型都要读），**人的可读性优先**。

- 文件名 = frontmatter 的 `title`（中文）
- `kb rename` 负责对齐，`kb reindex` 重建索引
- **结构文件例外**：`index.md`、`log.md`、`mission.md` 不改名

### 格式叫 KF，不叫 OKF

本知识库的格式称为 **KF（Knowledge Format）**，是自有的。

它**参考**了 [OKF（Open Knowledge Format）](https://github.com/GoogleCloudPlatform/knowledge-catalog)（Google Cloud 发布的开放规范）的若干机制 —— frontmatter 元数据、`index.md` 渐进式披露、`status` 生命周期、`sources` 溯源思路 —— 但**不宣称遵守 OKF**，也不受其 ASCII 命名等约束。

**命名理由**：我们只在机制层面借鉴，并未满足 OKF 的合规要求；冒用其名会造成"已遵守某标准"的误导。格式细则见 `.agents/skills/note/references/kf.md`。

## 二、正文 vs 信封（写入者边界）

| 产物 | 写入者 | 理由 |
| --- | --- | --- |
| 笔记**正文**散文 | 模型（内置工具） | 散文是模型强项；CLI 参数写多行文本易错 |
| `frontmatter` / `index.md` / `log.md` / `state.json` | **脚本** | 必须确定性；模型写会漂移 |

**模型禁止手改 frontmatter 与任何索引/日志文件。**

## 三、写命令必须串行

**事故记录**：两条 `add-card` 在同一毫秒执行，都读到最大编号 `k-0004`，都算出 `k-0005` → **后写覆盖先写，丢了一张卡**。

- **写命令**（`init` / `add-*` / `rate` / `rebuild` / `kb rename` / `kb sync`）**必须串行**
- **只读命令**（`now` / `agenda` / `due` / `mastery` / `trace` / `suggest` / `audit` / `kb scan` / `kb lint`）可并行

## 四、事实纪律（三态 + 四级）

**两个正交状态**，叠加使用：

| 状态类别 | 取值 | 由谁管 |
| --- | --- | --- |
| **核实状态** | `已核实` / `未核实` / `推测` | `evidence` |
| **证据强度** | `事实` / `理论模型·有实证` / `类比·隐喻` / `争议·勿用` | `learning-science` |

示例：`检索练习优于重读【已核实】（Adesope et al. 2017, g≈0.51）【事实】`

**核心规则**：

- 回答事实性问题前**必须先查证**；禁止凭"感觉我知道"作答。
- **禁止凭记忆生成引用**；给出引用前必须实际检索/抓取并核验。
- 每条事实断言要么带来源，要么显式标注 `【未核实】`/`【推测】`。
- **"我感觉我知道"恰恰是最需要查证的信号** —— 那种熟悉感来自训练数据的眼熟，不等于正确。

## 五、派生数据的处理

凡是**派生**的，都由脚本写；凡是**原生散文**的，才由模型写。

**要求**：

- 派生结果应带**时间戳**（如笔记 `learning` 快照的 `at`），以便检测陈旧。
- `lint` **只报告不自动改**；修复由显式命令完成（不悄悄改用户的文件）。
- 事实来源（`reviews.jsonl`、`observations.jsonl`）**append-only，永不修改**。
