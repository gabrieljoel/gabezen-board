// Usage: npm run mutants. Proves the tests can fail: makes every one-line break of a few kinds in the board's
// code (a flipped comparison, && for ||, a dropped !, a throw removed...), runs test:board against each in a copy, and
// lists the breaks no test caught. Run it after changing the tests or the code they guard; it takes a few minutes, so
// it's by hand, like flow.mjs. A survivor is either a missing test or a change no input can tell apart (a > that
// could be >= on millisecond timestamps): plans/2026-11-14-kanban-board.md lists the ones judged equivalent.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { BOARD } from './fixture.mjs';

const REPO = path.dirname(BOARD);
const WORKERS = Math.max(1, os.availableParallelism() - 2);
const TEST_RUN_MS = 90_000; // a whole test:board run; a hung mutant is killed after this
const FILES = ['lib/cards.mjs', 'lib/sessions.mjs', 'lib/claude.mjs', 'serve.mjs', 'cli.mjs', 'static/filter.js', 'lib/tools.mjs', 'lib/plans.mjs'];
const BREAKS = [
  [/ === /, ' !== '], [/ !== /, ' === '], [/ > (?!=)/, ' >= '], [/ >= /, ' > '], [/ < (?!=)/, ' <= '], [/ <= /, ' < '],
  [/ && /, ' || '], [/ \|\| /, ' && '], [/!(?=[a-zA-Z_(])/, ''], [/\btrue\b/, 'false'], [/\bfalse\b/, 'true'],
  [/^(\s*)(?:if \(.*\) )?throw new Error\(.*$/, '$1void 0;'], [/\.slice\((\d+)\)/, '.slice($1 + 1)'],
];

const mutants = FILES.flatMap((file) => readFileSync(path.join(BOARD, file), 'utf8').split('\n').flatMap((line, i) => {
  const t = line.trim();
  if (!t || /^(\/\/|\*|\/\*|import )/.test(t)) return [];
  return BREAKS.filter(([re]) => re.test(line)).map(([re, to]) => ({ file, line: i + 1, before: line, after: line.replace(re, to) }))
    .filter((m) => m.after !== m.before);
}));

// Each worker has its own copy of the board beside links to the repo's theme and modules (test/fixture.mjs mounts them)
function copy() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'board-mutants-'));
  cpSync(BOARD, path.join(dir, 'board'), { recursive: true, filter: (s) => !s.includes(`${path.sep}.build`) && !s.startsWith(path.join(BOARD, 'cards', path.sep)) });
  mkdirSync(path.join(dir, 'board', 'cards'), { recursive: true });
  for (const f of ['hugo.yaml', 'netlify.toml']) cpSync(path.join(REPO, f), path.join(dir, f));
  for (const l of ['themes', 'node_modules']) symlinkSync(path.join(REPO, l), path.join(dir, l));
  return dir;
}
const passes = (dir) => new Promise((resolve) => {
  const run = spawn('node', ['--test', '--test-timeout=15000', 'test/*.test.mjs'], { cwd: dir, stdio: 'ignore' });
  const timer = setTimeout(() => run.kill('SIGKILL'), TEST_RUN_MS);
  run.on('close', (code) => { clearTimeout(timer); resolve(code === 0); });
});

const queue = [...mutants];
const survivors = [];
await Promise.all(Array.from({ length: WORKERS }, async () => {
  const dir = copy();
  for (let m = queue.shift(); m; m = queue.shift()) {
    const file = path.join(dir, 'board', m.file);
    const original = readFileSync(file, 'utf8');
    const lines = original.split('\n');
    lines[m.line - 1] = m.after;
    writeFileSync(file, lines.join('\n'));
    if (await passes(dir)) survivors.push(m);
    writeFileSync(file, original);
  }
}));

console.log(`${mutants.length - survivors.length} of ${mutants.length} breaks caught by the tests; ${survivors.length} not:`);
for (const s of survivors.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)) {
  console.log(`  board/${s.file}:${s.line}  ${s.before.trim()}\n    → ${s.after.trim()}`);
}
