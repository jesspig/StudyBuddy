# 一键部署 Prompt

复制下面整段交给支持 Agent Skill 的对话工具。与 [README](../README.md) 中的副本同源，
两处内容必须一致（`evidence/T-08/deploy-prompt-diff.txt` 有校验记录）。

```text
帮我部署 learn-note 学习系统。按以下步骤做，每步失败就停下来告诉我原因，不要跳过。

1. 检查环境：确认 bun 可用（bun --version）。不可用就先装 bun，再继续。
   如果 bun 装不上，检查 node 是否 >= 18 可用作回退。

2. 安装命令行工具：
   npm install -g learn-note
   安装后执行 learn-note --version 确认可用。
   如果 npm 全局安装失败，改用 bun add -g learn-note；两者都失败就停下并告诉我完整报错。

3. 安装技能册：把本仓库 skills/ 下的 9 个目录复制到你读取技能的目录
   （通常是 ~/.claude/skills/ 或项目内的 skills/，以你所在工具的规定为准）。
   复制后确认这 9 个名字都在：learn-note、learn-note-cli、learn-note-quiz、
   learn-note-srs、learn-note-notes、learn-note-profile、learn-note-science、learn-note-research、
   learn-note-evolve。

4. 初始化当前目录：learn-note init create
   然后运行 learn-note init verify 与 learn-note doctor，把两份输出原样贴给我。

5. 自检三项：
   learn-note capabilities   # 应当列出 9 个域
   learn-note schema         # 应当输出 5 类数据结构
   learn-note query notes    # 空库应返回 0 项而不是报错

6. 全部通过后，告诉我三件事：当前版本号、数据目录位置、以及接下来可以用的三条指令
   （建议从「我今天该复习什么」开始）。

禁止事项：
- 不要手动创建 state/ 或 notes/ 下的任何文件，交给 init create。
- 不要改 AGENTS.md，它是工具生成的约束文件。
- 不要用「手动算日期」的方式替代工具调用。
```
