export const DESCRIPTION = 'kb — 知识库（索引 / 链接 / 概览 / 校验 / 改名）';

export const USAGE = {};

export const SUBCOMMANDS = {};

const MODULES = {
  new: './new.mjs',
  fix: './fix.mjs',
  check: './check.mjs',
  reindex: './reindex.mjs',
  links: './links.mjs',
  scan: './scan.mjs',
  lint: './lint.mjs',
  rename: './rename.mjs',
  move: './move.mjs',
  rm: './rm.mjs',
  sync: './sync.mjs',
};

for (const [name, spec] of Object.entries(MODULES)) {
  const mod = await import(new URL(spec, import.meta.url).href);
  SUBCOMMANDS[name] = mod.run;
  USAGE[name] = mod.USAGE || '';
}

export function run(positionals, flags, workspace) {
  const command = positionals.shift();
  const handler = SUBCOMMANDS[command];
  if (!handler) throw new Error(`unknown command: ${JSON.stringify(command)}`);
  return handler(positionals, flags, workspace);
}
