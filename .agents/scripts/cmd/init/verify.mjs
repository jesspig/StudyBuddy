import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { MEMORY_DIR, memoryDir, notesDir } from '../../lib/store.mjs';

export const USAGE = '            自检工作区完整性';

export const HELP = `verify — 自检工作区是否完整可用。

检查项：
  - AGENTS.md / .agents/skills / .agents/scripts / notes/ / .memory/ 是否存在
  - .memory/profile.md 是否存在
  - Node 主版本是否 >= 18
  - 脚本内是否出现绝对路径（应为 0）

输出：{ workspace, checks: [{check, ok, detail}], ok }
注意：只读，不修改任何文件。`;

export function run(positionals, flags, workspace) {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ check: name, ok, detail: detail || null });

  add('AGENTS.md 存在', fs.existsSync(path.join(workspace, 'AGENTS.md')));
  add('skills 目录存在', fs.existsSync(path.join(workspace, '.agents', 'skills')));
  add('scripts 目录存在', fs.existsSync(path.join(workspace, '.agents', 'scripts')));
  add('notes/ 存在', fs.existsSync(notesDir(workspace)));
  add(`${MEMORY_DIR}/ 存在`, fs.existsSync(memoryDir(workspace)));
  add(`${MEMORY_DIR}/profile.md 存在`, fs.existsSync(path.join(memoryDir(workspace), 'profile.md')));
  add('Node 主版本 >= 18', Number(process.versions.node.split('.')[0]) >= 18, process.versions.node);

  const absoluteHits = [];
  const scriptsRoot = path.join(workspace, '.agents', 'scripts');
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.mjs')) {
        if (/[A-Za-z]:\\|\/(Users|home)\//.test(fs.readFileSync(full, 'utf8'))) {
          absoluteHits.push(path.relative(workspace, full).split(path.sep).join('/'));
        }
      }
    }
  };
  if (fs.existsSync(scriptsRoot)) walk(scriptsRoot);
  add('脚本内无绝对路径', absoluteHits.length === 0, absoluteHits.join(', '));

  return { workspace, checks, ok: checks.every((c) => c.ok) };
}
