export const DESCRIPTION = 'init — 工作区初始化 / 自检 / 旧结构迁移';

export const DEFAULT_COMMAND = 'create';

export const USAGE = {};
export const HELP = {};
export const SUBCOMMANDS = {};

const MODULES = {
  create: './create.mjs',
  verify: './verify.mjs',
  migrate: './migrate.mjs',
};

for (const [name, spec] of Object.entries(MODULES)) {
  const mod = await import(new URL(spec, import.meta.url).href);
  SUBCOMMANDS[name] = mod.run;
  USAGE[name] = mod.USAGE || '';
  HELP[name] = mod.HELP || '';
}

export function run(positionals, flags, workspace) {
  const command = positionals.length ? positionals.shift() : DEFAULT_COMMAND;
  const handler = SUBCOMMANDS[command];
  if (!handler) throw new Error(`unknown command: ${JSON.stringify(command)}`);
  return handler(positionals, flags, workspace);
}
