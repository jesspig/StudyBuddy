# 决策 0001：运行在 Bun 上，生产代码用 Node 兼容 API

- 状态：已采纳
- 日期：2026-11-02
- 影响面：`packages/cli/src/**`（22 个文件、42 处 `node:` 导入）

## 背景

项目是 Bun + TypeScript，产物是 `bun build --compile` 打出的单文件二进制。但生产代码里没有用任何 Bun 专有 API：

| 模块 | 导入次数 | 用在哪 |
| --- | --- | --- |
| `node:path` | 20 | 路径拼接、相对路径 |
| `node:fs` | 17 | 原子写、读文件、遍历目录 |
| `node:process` | 4 | `argv`、`cwd`、`env`、`exit` |
| `node:crypto` | 1（已移除） | 临时文件名 |

Bun 专有 API 只出现在测试与构建脚本里：`bun:test`、`Bun.spawnSync`、`import.meta.dir`。

## 决策

**生产代码使用 `node:` 兼容 API；Bun 专有 API 用在测试与构建脚本。**

这不是"忘了用 Bun"，是四条理由的合力。

## 理由

### 1. Bun 的 `node:*` 不是兼容层

`node:fs`、`node:path` 在 Bun 里是用 Zig 自己实现的，不是转译 Node 代码，也没有 JS 中间层。`--compile` 把 Bun runtime 打进二进制，运行时这些调用走的就是 Bun 的实现。

所以"用了 node: API"不等于"跑在 Node 上"，也不带来性能损失——真正的开销在进程启动（约 70 ms），不在单次 `readFileSync`。

### 2. 同步 I/O 是锁设计的前提

写路径是：`acquire(锁) → 读 → 改 → 写(tmp+rename) → release`。全程同步意味着**临界区内没有 `await` 点**，事件循环不会在中间插入另一个写操作。

Bun 的 `Bun.write` / `Bun.file().text()` 都是异步的。换过去就要把整条写路径改成 `async`，锁的持有区间变成"可能跨越多个微任务"——那时要重新论证的不是性能，而是**正确性**。

对一个"每次调用活几毫秒"的 CLI，这个交换不划算。

### 3. 迁移基线是 Node 实现

这批代码是从旧 Node 脚本逐行移植的，等价性靠"逐字段比对"证明（`evidence/T-02/score-diff.json`、`T-03/e2e-diff.json`）。API 保持 1:1，比对时变量只有算法本身，没有"顺手换了个 IO 库"这个额外变量。

### 4. 保留在 Node 下运行的可能性

现在不需要，但代价是零。若将来要在没有 Bun 的环境里跑（CI 镜像、别人的机器），`node:path`/`node:fs` 让这件事只需改构建方式，不用重写代码。

## 什么情况下应该改用 Bun API

反向边界同样重要，否则这条决策会变成教条：

| 场景 | 该用的 Bun API | 为什么 |
| --- | --- | --- |
| 读大文件（>10 MB）或需要流式处理 | `Bun.file(path).stream()` | 零拷贝、背压，`readFileSync` 会把整个文件读进内存 |
| 批量目录遍历、按 glob 匹配 | `Bun.Glob` | 比手写 `readdirSync` 递归短得多，且原生 |
| 启动期读 argv / env | `Bun.argv`、`Bun.env` | 省一次属性链查找，语义更直接 |
| 拿当前文件所在目录 | `import.meta.dir` | 比 `fileURLToPath(import.meta.url)` 短且无需导入 |
| 计算非加密哈希（缓存键、签名） | `Bun.hash` | 比 `node:crypto` 的 sha256 快一个量级 |

当前代码没有落进这五类场景：单文件都是 KB 级 Markdown/JSON，目录深度固定，不处理大文件。

## 已做的小幅切换

- 测试里的 `fileURLToPath(new URL('../src/main.ts', import.meta.url))` → `path.join(import.meta.dir, '../src/main.ts')`（7 处，删掉 7 个 `node:url` 导入）
- `node:crypto` 的 `randomUUID` → Bun 全局提供的 Web Crypto `crypto.randomUUID()`（去掉最后一个 `node:` 之外的加密依赖）

## 代价

- 放弃 `Bun.file` 的零拷贝与并发优势。若将来引入笔记全文检索、批量导入大文件，这条要重新评估。
- 代码里同时存在两种 API 风格（生产 `node:`、测试 Bun），需要这条文档来解释，否则读代码的人会困惑。

## 复核信号

出现下面任一情况时重开这个决策：

1. 单次调用需要处理 >10 MB 数据；
2. 需要并发读写多个工作区；
3. 启动耗时成为瓶颈（当前 70 ms，其中 I/O 占比不到 5%）。
