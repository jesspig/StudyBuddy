/**
 * 单文件二进制构建脚本（T-06）。
 *
 * 为什么不用 npm script 一行命令搞定：四个平台要循环、要注入构建元信息、
 * 要记录体积与启动耗时、要在失败时给出可读原因。这些都不该塞进 JSON 里。
 *
 * 用法：
 *   bun run build.ts                # 四个平台全构建
 *   bun run build.ts windows-x64    # 只构建一个
 *   bun run build.ts --no-measure   # 跳过启动耗时测量（交叉产物无法在本机运行）
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

interface Target {
  /** Bun 的编译目标名 */
  bun: string;
  /** 产物文件名后缀 */
  out: string;
  /** 当前平台能否直接运行该产物 */
  runnableHere: boolean;
}

const TARGETS: Target[] = [
  { bun: 'bun-windows-x64', out: 'study-buddy-windows-x64.exe', runnableHere: process.platform === 'win32' },
  { bun: 'bun-darwin-arm64', out: 'study-buddy-darwin-arm64', runnableHere: process.platform === 'darwin' && process.arch === 'arm64' },
  { bun: 'bun-darwin-x64', out: 'study-buddy-darwin-x64', runnableHere: process.platform === 'darwin' && process.arch === 'x64' },
  { bun: 'bun-linux-x64', out: 'study-buddy-linux-x64', runnableHere: process.platform === 'linux' && process.arch === 'x64' },
];

const here = import.meta.dir;
const dist = path.join(here, 'dist');
const entry = path.join(here, 'src', 'main.ts');

function buildInfo(): { commit: string; time: string } {
  let commit = 'unknown';
  try {
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: here, encoding: 'utf8' }).trim();
  } catch {
    // 不在 git 仓库里构建时不该失败——产物仍需要能出，只是失去可追溯性
  }
  return { commit, time: new Date().toISOString() };
}

interface Built {
  target: string;
  file: string;
  bytes: number;
  startupMs: number | null;
  version: string | null;
}

const args = process.argv.slice(2);
const measure = !args.includes('--no-measure');
const only = args.find((arg) => !arg.startsWith('-'));

const selected = only ? TARGETS.filter((target) => target.bun.includes(only)) : TARGETS;
if (selected.length === 0) {
  console.error(`未知目标：${only}；可用：${TARGETS.map((target) => target.bun).join(', ')}`);
  process.exit(1);
}

fs.mkdirSync(dist, { recursive: true });
const info = buildInfo();
const results: Built[] = [];

for (const target of selected) {
  const outfile = path.join(dist, target.out);
  process.stderr.write(`构建 ${target.bun} → ${target.out} … `);

  const proc = Bun.spawnSync({
    cmd: [
      process.execPath, 'build', entry,
      '--compile',
      `--target=${target.bun}`,
      `--outfile=${outfile}`,
      '--define', `__BUILD_COMMIT__=${JSON.stringify(info.commit)}`,
      '--define', `__BUILD_TIME__=${JSON.stringify(info.time)}`,
    ],
    cwd: here,
    stdout: 'pipe',
    stderr: 'pipe',
  });

  if (proc.exitCode !== 0) {
    process.stderr.write('失败\n');
    console.error(proc.stderr.toString());
    process.exit(1);
  }

  const bytes = fs.statSync(outfile).size;
  let startupMs: number | null = null;
  let version: string | null = null;

  if (measure && target.runnableHere) {
    // 冷启动近似：连跑 3 次取最小，避开首次文件缓存的影响
    for (let i = 0; i < 3; i += 1) {
      const started = performance.now();
      const run = Bun.spawnSync({ cmd: [outfile, '--version'], stdout: 'pipe', stderr: 'pipe' });
      const elapsed = performance.now() - started;
      if (run.exitCode !== 0) {
        process.stderr.write('产物无法运行\n');
        console.error(run.stderr.toString());
        process.exit(1);
      }
      version = run.stdout.toString().trim();
      startupMs = startupMs === null ? elapsed : Math.min(startupMs, elapsed);
    }
  }

  results.push({ target: target.bun, file: target.out, bytes, startupMs, version });
  const sizeMb = (bytes / 1024 / 1024).toFixed(1);
  process.stderr.write(`完成 ${sizeMb} MB${startupMs === null ? '' : `，启动 ${startupMs.toFixed(0)} ms`}\n`);
}

const report = {
  builtAt: info.time,
  commit: info.commit,
  bun: Bun.version,
  targets: results,
};
fs.writeFileSync(path.join(dist, 'build-report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
