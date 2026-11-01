#!/usr/bin/env node
import process from 'node:process';
import { parseArgs } from './lib/util.mjs';
import { resolveWorkspace } from './lib/store.mjs';

const DOMAINS = ['init', 'srs', 'kb', 'score', 'memory', 'source', 'lint'];

async function loadDomain(domain) {
  const candidates = [`./cmd/${domain}/index.mjs`, `./cmd/${domain}.mjs`];
  for (const spec of candidates) {
    try {
      return await import(new URL(spec, import.meta.url).href);
    } catch (error) {
      if (error && error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    }
  }
  throw new Error(`domain module not found: ${domain}`);
}

function printOverview() {
  process.stdout.write([
    '用法: node .agents/scripts/main.mjs <域> <指令> [参数] [--workspace <目录>]',
    '',
    `可用域: ${DOMAINS.join(' | ')}`,
    '',
    '查看某域指令: node .agents/scripts/main.mjs <域> --help',
    '查看指令详情: node .agents/scripts/main.mjs <域> <指令> --help',
    '',
    '只读指令可并行；写指令必须串行。',
    '',
  ].join('\n'));
}

function printCommandHelp(domain, mod, command) {
  const help = mod.HELP && mod.HELP[command];
  if (!help) return false;
  process.stdout.write(`${domain} ${command}\n\n${help}\n`);
  return true;
}

function printDomain(domain, mod) {
  const lines = [`${domain}: ${mod.DESCRIPTION || ''}`, ''];
  for (const name of Object.keys(mod.SUBCOMMANDS || {})) {
    const usage = (mod.USAGE && mod.USAGE[name]) || '';
    lines.push(usage ? `  ${name}  ${usage}` : `  ${name}`);
  }
  lines.push('', `查看指令详情: node .agents/scripts/main.mjs ${domain} <指令> --help`, '');
  process.stdout.write(lines.join('\n'));
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const domain = positionals.shift();

  if (!domain || domain === 'help') {
    printOverview();
    return;
  }
  if (!DOMAINS.includes(domain)) {
    throw new Error(`unknown domain: ${JSON.stringify(domain)}; expected one of ${DOMAINS.join(', ')}`);
  }

  const mod = await loadDomain(domain);
  if (!mod.run) throw new Error(`domain module has no run(): ${domain}`);

  if (flags.help === true) {
    const command = positionals[0];
    if (command && printCommandHelp(domain, mod, command)) return;
    printDomain(domain, mod);
    return;
  }

  const subs = mod.SUBCOMMANDS || {};
  if (positionals.length === 0 && !mod.DEFAULT_COMMAND) {
    printDomain(domain, mod);
    return;
  }
  if (positionals.length === 1 && !subs[positionals[0]] && !mod.DEFAULT_COMMAND) {
    throw new Error(`unknown command: ${JSON.stringify(positionals[0])}`);
  }

  const workspace = resolveWorkspace(flags);
  const result = await mod.run(positionals, flags, workspace);
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${JSON.stringify({ error: String(error && error.message ? error.message : error) })}\n`);
  process.exit(1);
});
