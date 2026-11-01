export const DESCRIPTION = 'memory — 学习者画像（三层记忆）';

export const USAGE = {};
export const HELP = {};
export const SUBCOMMANDS = {};

const MODULES = {
  observe: './observe.mjs',
  promote: './promote.mjs',
  distill: './distill.mjs',
  context: './context.mjs',
  rebuild: './rebuild.mjs',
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
