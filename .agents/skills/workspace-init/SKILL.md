---
name: workspace-init
description: 初始化一个新的学习工作区。当用户说「初始化仓库」「新建笔记库」「初始化学习系统」，或在一个还没有 AGENTS.md 与 notes/ 的目录里要求使用本系统时触发。只用于每仓库一次的初始化：生成宪法 AGENTS.md、.gitignore 与数据目录骨架，并做环境自检。重复运行不会覆盖已有内容。
disable-model-invocation: true
---

# 工作区初始化

每仓库运行一次：把只复制了 `.agents/` 的目录变成可用的学习工作区。按下列五步依次执行。

## 一、先判断该不该初始化

1. 检查工作区根是否存在以下任一项：`AGENTS.md`、`notes/`、`.memory/`。
2. 若存在任一项，报告"这已是工作区"，**停止**，不要重复初始化。
3. 若都不存在，继续。

## 二、检查依赖完整性（缺任何一项就报错停止）

1. 检查 `.agents/skills/` 是否存在。缺失则报"skills 未复制"。
2. 检查 `.agents/scripts/` 是否存在。缺失则报"**只复制了 skills，脚本未复制**"——这是最常见的错误。
3. 检查 `node --version` 主版本 ≥ 18。不满足则报 Node 版本过低。

## 三、生成（交给脚本，不要自己写文件）

执行：

```text
node .agents/scripts/main.mjs init create
```

它会：

1. 从 `.agents/scripts/templates/AGENTS.md` 生成工作区根 `AGENTS.md`（宪法）。
2. 创建/更新 `.gitignore`（忽略 `.tmp-*`）。
3. 创建数据骨架：`notes/{index,log}.md` 与 `.memory/{profile.md,profile/,observations.jsonl}`。

**禁止**用内置写文件工具手写 `AGENTS.md` —— 宪法必须逐字一致，只有脚本能保证。

## 四、自检

执行：

```text
node .agents/scripts/main.mjs init verify
```

`ok` 必须为 `true`。若有 `ok:false` 的检查项，逐条报告缺失项并停止。

## 五、报告

向用户报告：

1. 生成了哪些文件（脚本返回的 `agents` / `gitignore` / `skeleton`）。
2. 自检结果。
3. 下一步提示：「现在可以说『我想学 X』开始，或说『帮我调研 X』做研究。」

## 边界情况

| 情况 | 处理 |
| --- | --- |
| 根 `AGENTS.md` 已存在且内容不同 | 脚本默认**不覆盖**，只报告差异；除非用户明确要求，才加 `--force` |
| 用户已在此目录学习过 | 判定为"已是工作区"，**不要**初始化 |
| 旧版目录结构（顶层 `topics/`、根 `profile.md`） | 用 `node .agents/scripts/main.mjs init migrate` 迁移，再 `kb reindex` |
| 只复制了 `.agents/skills/` 没复制 `.agents/scripts/` | 报错并指明：需要整体复制 `.agents/` |
