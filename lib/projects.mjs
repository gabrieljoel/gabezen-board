// The global board (~/.zenboard, `zenboard init --global`): one board for every project Claude Code has sessions in.
// Claude Code keeps each project's sessions in ~/.claude/projects/<its path with / and . as dashes>/; that name can't be
// turned back into a path, so a project's path is the `cwd` its own session records carry. A project whose folder is
// gone, or that sits in a temp folder (scratchpads, eval runs), or that the board's board.yaml `ignore` names, is
// left out. Only ~/.zenboard is ever the global board: a repo's .board/ that says `global: true` is still a repo's board,
// or a repo you cloned could pull every project's sessions into its own cards. Tests: test/projects.test.mjs.
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import { globalRoot } from './site.mjs';

const HEAD_BYTES = 64 * 1024; // enough of a session file to meet its first cwd

/**
 * The board's own settings (<root>/board.yaml): { global, ignore }. A board with none is a repo's board, and so is any
 * board that isn't ~/.zenboard, whatever its board.yaml says.
 */
export function boardConfig(root, home = os.homedir()) {
  const file = path.join(root, 'board.yaml');
  if (path.resolve(root) !== globalRoot(home) || !existsSync(file)) return { global: false, ignore: [] };
  const c = yaml.load(readFileSync(file, 'utf8')) ?? {};
  return { global: c.global === true, ignore: Array.isArray(c.ignore) ? c.ignore.map(String) : [] };
}

/** The first `cwd` a session file records, or null. */
function cwdOf(file) {
  const fd = openSync(file, 'r');
  try {
    const buf = Buffer.alloc(Math.min(HEAD_BYTES, statSync(file).size));
    readSync(fd, buf, 0, buf.length, 0);
    return buf.toString('utf8').match(/"cwd":"((?:[^"\\]|\\.)*)"/)?.[1]?.replace(/\\(.)/g, '$1') ?? null;
  } finally {
    closeSync(fd);
  }
}

const TEMP = [os.tmpdir(), '/tmp', '/private/tmp', '/private/var/folders', '/var/folders'].map((d) => path.resolve(d) + path.sep);
// An ignore entry is a path (that folder and everything under it) or a bare name (any folder with that name)
const ignored = (p, ignore) => ignore.some((i) => (i.includes(path.sep) ? (p + path.sep).startsWith(path.resolve(i.replace(/^~/, os.homedir())) + path.sep) : path.basename(p) === i));

/**
 * Every project with sessions: [{ path, name, sessions }], `sessions` being its folder under ~/.claude/projects.
 * Projects whose folders are gone, temp folders and ignored ones are left out; the newest session's folder wins when two
 * folders record the same path.
 */
export function discoverProjects({ home = os.homedir(), ignore = [], temp = TEMP } = {}) {
  const inTemp = (p) => temp.some((t) => (p + path.sep).startsWith(t));
  const base = path.join(home, '.claude', 'projects');
  if (!existsSync(base)) return [];
  const byPath = new Map();
  for (const name of readdirSync(base)) {
    const dir = path.join(base, name);
    if (!statSync(dir).isDirectory()) continue;
    const files = readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(dir, f));
    if (!files.length) continue;
    const newest = files.reduce((a, b) => (statSync(b).mtimeMs > statSync(a).mtimeMs ? b : a));
    let cwd = null;
    for (const f of [newest, ...files]) if ((cwd = cwdOf(f))) break;
    if (!cwd || !path.isAbsolute(cwd)) continue;
    const p = path.resolve(cwd);
    if (!existsSync(p) || inTemp(p) || ignored(p, ignore)) continue;
    const touched = statSync(newest).mtimeMs;
    const was = byPath.get(p);
    if (!was || touched > was.touched) byPath.set(p, { path: p, name: path.basename(p), sessions: dir, touched });
  }
  return [...byPath.values()].sort((a, b) => a.name.localeCompare(b.name)).map(({ touched, ...rest }) => rest);
}
