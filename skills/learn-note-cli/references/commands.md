# 命令面参考

以 `learn-note capabilities` 的输出为准；本文件是常用部分的摘要，可能滞后。
两者冲突时，以命令输出为准。

## 顶层

```
learn-note --version
learn-note --help
learn-note capabilities           # 全部命令与一行用法
learn-note schema                 # 数据结构 JSON Schema
learn-note doctor                 # 环境与布局自检
learn-note migrate [--dry-run]    # 数据模型 v1 → v2
```

## init

```
init create [--force]     # 写 AGENTS.md / .gitignore / notes / state
init verify               # 自检布局与可写性
init migrate              # 旧目录结构迁移：把根目录的 topic 目录移入 state/
```

## srs

```
init <topic> --name <名称>
now
agenda [--topic <slug>]
add-module <topic> --id <模块> --name <名称>
add-concept <topic> --id <概念> --name <名称> --module <模块> [--prereq a,b] [--links c,d]
add-card <topic> --concept <概念> --q <问题> --a <答案> [--source <出处>]
due <topic> [--limit N]
rate <topic> <card> --correct yes|no [--hint 0-3] [--attempts N] [--task <类型>]
                    [--rubric accuracy=1,transfer=0.5] [--started-at ISO] [--answered-at ISO]
                    [--session-id <id>] [--seed N] [--confidence high|mid|low]
mastery <topic>
trace <topic>
suggest <topic>
rebuild <topic>
audit <topic>
```

## kb

```
new <主题>/<标题> --type <type> [--description "..."] [--tags a,b] [--knows c-1]
fix <文件>
check [--slug <主题>]
reindex
links --format markdown|wikilink
scan [--slug <主题>] [--type <type>]
lint
rename [--dry-run]
move <旧路径> <新路径>
rm <文件> --yes
sync                      # 清理 v1 遗留的 learning 快照
show <笔记路径>            # 实时渲染学习状态
```

## query

```
query notes [--type <t>] [--status <s>] [--without sources] [--has sources] [--tag <t>]
query concepts [--topic <slug>] [--mastery-lt N] [--mastery-gt N] [--state <s>] [--due]
```

## score

```
score topic <topic>
score concept <topic> <概念>
```

## memory

```
memory observe --domain <领域> --topic <slug> --text "..." [--evidence "..."] [--kind behavior]
memory promote [--domain <领域>]
memory distill
memory context [--domain <领域>]
memory rebuild
```

## source

```
source add --id <标识> --title "..." [--author "..."] [--year YYYY] [--resource <url>] [--tier A-F]
source list [--summary]
```

## lint

```
lint skills [--dir skills]
```

## evolve

```
evolve log --topic <slug> --strategy <讲法> --accept <信号> --note "..." [--session-id X] [--card Y]
evolve context
evolve rebuild
```

教师侧事实层只经此域写入，**不碰 `state/`**；体验层信号不进评分。
见 `skills/learn-note-evolve/` 与 `docs/decisions/0002-teaching-experience-layer.md`。

## 全局参数

- `--workspace <目录>`：位置任意，域前域后等价
- `--json`：输出完整结构（默认是摘要）
