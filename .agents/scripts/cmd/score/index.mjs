export const DESCRIPTION = 'score — 掌握度与多套评分';

export const USAGE = {};

export const SUBCOMMANDS = {};

export const HELP = {};

const MODULES = {
  topic: './topic.mjs',
  concept: './concept.mjs',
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
