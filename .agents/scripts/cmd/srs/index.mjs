export const DESCRIPTION = 'srs — 间隔重复调度 / 掌握度 / 学习轨迹 / 回路审计';

export const USAGE = {};

export const SUBCOMMANDS = {};

export const HELP = {};

const MODULES = {
  init: './init.mjs',
  now: './now.mjs',
  agenda: './agenda.mjs',
  'add-module': './add-module.mjs',
  'add-concept': './add-concept.mjs',
  'add-card': './add-card.mjs',
  due: './due.mjs',
  rate: './rate.mjs',
  mastery: './mastery.mjs',
  trace: './trace.mjs',
  suggest: './suggest.mjs',
  rebuild: './rebuild.mjs',
  audit: './audit.mjs',
};

for (const [name, spec] of Object.entries(MODULES)) {
  const mod = await import(new URL(spec, import.meta.url).href);
  SUBCOMMANDS[name] = mod.run;
  USAGE[name] = mod.USAGE || '';
  HELP[name] = mod.HELP || '';
}

export function run(positionals, flags, workspace) {
  const command = positionals.shift();
  const handler = SUBCOMMANDS[command];
  if (!handler) throw new Error(`unknown command: ${JSON.stringify(command)}`);
  return handler(positionals, flags, workspace);
}
