import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import process from 'node:process';
import { isSlug } from './util.mjs';

export const MEMORY_DIR = '.memory';
export const NOTES_DIR = 'notes';
export const TOPICS_DIR = 'topics';

export function resolveWorkspace(flags = {}, env = process.env, cwd = process.cwd()) {
  const raw = typeof flags.workspace === 'string'
    ? flags.workspace
    : (env.LEARN_WORKSPACE || cwd);
  return path.resolve(raw);
}

export function memoryDir(workspace) {
  return path.join(workspace, MEMORY_DIR);
}

export function notesDir(workspace) {
  return path.join(workspace, NOTES_DIR);
}

export function topicsRoot(workspace) {
  return path.join(memoryDir(workspace), TOPICS_DIR);
}

export function topicDir(workspace, slug) {
  return path.join(topicsRoot(workspace), slug);
}

export function stateFile(workspace, slug) {
  return path.join(topicDir(workspace, slug), 'state.json');
}

export function atomicWrite(file, data) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.tmp-${crypto.randomUUID()}`);
  try {
    fs.writeFileSync(tmp, data, 'utf8');
    fs.renameSync(tmp, file);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}

export function readJson(file, fallback = undefined) {
  if (!fs.existsSync(file)) {
    if (fallback === undefined) throw new Error(`file not found: ${file}`);
    return fallback;
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function writeJson(file, value) {
  atomicWrite(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

export function appendJsonl(file, record) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(record)}\n`, 'utf8');
}

export function readState(workspace, slug) {
  const file = stateFile(workspace, slug);
  if (!fs.existsSync(file)) throw new Error(`topic not found: ${slug}`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function listTopics(workspace) {
  const root = topicsRoot(workspace);
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root)
    .filter((name) => isSlug(name) && fs.statSync(path.join(root, name)).isDirectory())
    .sort();
}

export function listStrayTemp(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => name.startsWith('.tmp-')).sort();
}

export function writeText(file, text) {
  atomicWrite(file, text.endsWith('\n') ? text : `${text}\n`);
}

export function readText(file, fallback = undefined) {
  if (!fs.existsSync(file)) {
    if (fallback === undefined) throw new Error(`file not found: ${file}`);
    return fallback;
  }
  return fs.readFileSync(file, 'utf8');
}
