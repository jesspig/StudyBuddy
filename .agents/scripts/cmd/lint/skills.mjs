import fs from 'node:fs';
import path from 'node:path';
import { readText } from '../../lib/store.mjs';

export const USAGE = '            校验 SKILL.md 中引用的脚本命令是否真实存在（含路径写法）';

export const HELP = `skills — 命令漂移校验。

扫描 .agents/skills/**/SKILL.md 中出现的脚本引用模式，
逐一核对三件事：
  1. 路径写法是否正确（SKILL.md 内只允许 ../../scripts/main.mjs 或 .agents/scripts/main.mjs 两种写法）；
  2. 该域是否存在；
  3. 该指令是否在域的 SUBCOMMANDS 中。

用途：脚本拆分或改名后，及时发现文档里失效的引用。只读，不修改文件。

输出：{ checked, references: [...], missing: [...], badPaths: [...], domainErrors: [...], ok }
其中 missing 区分 reason：unknown-domain / unknown-command / domain-load-failed；
badPaths 记录路径写法错误的引用；domainErrors 记录域模块加载失败。`;

// 捕获路径前缀 + 域 + 指令：
//   ../../scripts/main.mjs srs rate / .agents/scripts/main.mjs kb lint / ../scripts/main.mjs srs（错误写法也会被捕获）
const PATTERN = /([A-Za-z0-9_.\/-]*scripts\/main\.mjs)\s+([a-z][a-z-]*)(?:\s+([a-z][a-z-]*))?/g;

// SKILL.md 位于 .agents/skills/<id>/，到 .agents/scripts 的正确相对路径只有这两种写法：
//   ../../scripts/main.mjs（从 skill 目录出发）
//   .agents/scripts/main.mjs（从工作区根出发，用户可直接复制执行）
const SKILL_ALLOWED_PATHS = ['../../scripts/main.mjs', '.agents/scripts/main.mjs'];
// 工作区根文档（README / AGENTS / design）只允许工作区根写法
const ROOT_ALLOWED_PATHS = ['.agents/scripts/main.mjs', './.agents/scripts/main.mjs'];

async function loadDomains(workspace) {
  const domains = {};
  const domainErrors = [];
  const root = path.join(workspace, '.agents', 'scripts', 'cmd');
  if (!fs.existsSync(root)) return { domains, domainErrors };
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const name = entry.isDirectory() ? entry.name : entry.name.replace(/\.mjs$/, '');
    const spec = entry.isDirectory()
      ? path.join(root, entry.name, 'index.mjs')
      : path.join(root, entry.name);
    if (!fs.existsSync(spec)) continue;
    try {
      domains[name] = await import(new URL(`file://${spec.replace(/\\/g, '/')}`).href);
    } catch (error) {
      domains[name] = null;
      domainErrors.push({ domain: name, error: String(error && error.message ? error.message : error) });
    }
  }
  return { domains, domainErrors };
}

function expectedPathsFor(skillRel) {
  // skillRel 形如 .agents/skills/<id>/SKILL.md；其他位置的文档走根写法
  if (skillRel.startsWith('.agents/skills/')) return SKILL_ALLOWED_PATHS;
  return ROOT_ALLOWED_PATHS;
}

export async function run(positionals, flags, workspace) {
  const skillsRoot = path.join(workspace, '.agents', 'skills');
  const files = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === 'SKILL.md') files.push(full);
    }
  };
  walk(skillsRoot);

  const { domains, domainErrors } = await loadDomains(workspace);
  const references = [];
  const missing = [];
  const badPaths = [];

  for (const file of files) {
    const rel = path.relative(workspace, file).split(path.sep).join('/');
    const text = readText(file);
    const allowed = expectedPathsFor(rel);
    let m;
    while ((m = PATTERN.exec(text)) !== null) {
      const [, scriptPath, domain, command] = m;
      if (!domain || domain.startsWith('--')) continue;

      // 1. 先校验路径写法
      if (!allowed.includes(scriptPath)) {
        badPaths.push({ file: rel, path: scriptPath, domain, command: command || null, expected: allowed });
      }

      // 2. 再校验域与指令；域加载失败单独归因，不与"未知指令"混淆
      const loadFailed = domainErrors.some((entry) => entry.domain === domain);
      const known = Object.prototype.hasOwnProperty.call(domains, domain);
      if (loadFailed) {
        references.push({ file: rel, domain, command: command || null, ok: false, reason: 'domain-load-failed' });
        missing.push({ file: rel, domain, command: command || null, reason: 'domain-load-failed' });
        continue;
      }
      const subs = known && domains[domain] && domains[domain].SUBCOMMANDS ? domains[domain].SUBCOMMANDS : {};
      const ok = known && (!command || Object.prototype.hasOwnProperty.call(subs, command));
      const reason = !known ? 'unknown-domain' : (command && !Object.prototype.hasOwnProperty.call(subs, command) ? 'unknown-command' : null);
      references.push({ file: rel, domain, command: command || null, ok, ...(reason ? { reason } : {}) });
      if (!ok) missing.push({ file: rel, domain, command: command || null, reason });
    }
  }

  return { checked: references.length, references, missing, badPaths, domainErrors, ok: missing.length === 0 && badPaths.length === 0 && domainErrors.length === 0 };
}
