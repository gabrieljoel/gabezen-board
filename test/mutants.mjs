// Usage: npm run mutants. Proves the tests can fail: makes every one-line break of a few kinds in the board's
// code (a flipped comparison, && for ||, a dropped !, a throw removed...), runs npm test against each in a copy, and
// lists the breaks no test caught. Run it after changing the tests or the code they guard; it takes about half an hour, so
// it's by hand, like flow.mjs. A survivor is either a missing test or a change no input can tell apart (a > that
// could be >= on millisecond timestamps), and the list below names the ones judged equivalent.
import { cpSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { BOARD } from './fixture.mjs';

const WORKERS = Math.max(1, os.availableParallelism() - 2);
const TEST_RUN_MS = 120_000; // a whole npm test run; a hung mutant is killed after this
const FILES = ['lib/cards.mjs', 'lib/sessions.mjs', 'lib/claude.mjs', 'lib/projects.mjs', 'lib/site.mjs', 'lib/terminal.mjs', 'serve.mjs', 'cli.mjs', 'bin/zenboard.mjs', 'static/filter.js', 'lib/tools.mjs', 'lib/plans.mjs'];
const BREAKS = [
  [/ === /, ' !== '], [/ !== /, ' === '], [/ > (?!=)/, ' >= '], [/ >= /, ' > '], [/ < (?!=)/, ' <= '], [/ <= /, ' < '],
  [/ && /, ' || '], [/ \|\| /, ' && '], [/!(?=[a-zA-Z_(])/, ''], [/\btrue\b/, 'false'], [/\bfalse\b/, 'true'],
  [/^(\s*)(?:if \(.*\) )?throw new Error\(.*$/, '$1void 0;'], [/\.slice\((\d+)\)/, '.slice($1 + 1)'],
];

// Breaks judged equivalent: no input a real board sees tells them apart, or they change only speed. Matched on the
// file and the trimmed line before and after the break, so they follow the line when code above it moves; the run
// skips them and says how many. A break here that stops matching is named, so the list never quietly goes stale.
const TIE = 'a tie at the same millisecond between two Claude Code timestamps or mtimes, which real transcripts never have';
const EQUIVALENT = [
  { file: 'lib/sessions.mjs', before: 'const shipped = (s) => s.shipAt > 0 && s.shipAt >= s.promptAt && !(s.handoffAt > s.shipAt);', after: 'const shipped = (s) => s.shipAt > 0 && s.shipAt > s.promptAt && !(s.handoffAt > s.shipAt);', why: TIE },
  { file: 'lib/sessions.mjs', before: 'const resume = prev?.state && prev.size <= size;', after: 'const resume = prev?.state && prev.size < size;', why: 'an unchanged size read again from 0 gives the same state, just slower' },
  { file: 'lib/sessions.mjs', before: 'if (size > read) {', after: 'if (size >= read) {', why: 'a zero-byte read absorbs nothing and moves nothing' },
  { file: 'lib/sessions.mjs', before: 'const latest = mine.reduce((a, b) => (b.state.last > a.state.last ? b : a));', after: 'const latest = mine.reduce((a, b) => (b.state.last >= a.state.last ? b : a));', why: TIE },
  { file: 'lib/sessions.mjs', before: "if (OPEN.includes(c.front.status) && latest.ended && latest.state.shipAt > moved) to = 'done';", after: "if (OPEN.includes(c.front.status) && latest.ended && latest.state.shipAt >= moved) to = 'done';", why: TIE },
  { file: 'lib/sessions.mjs', before: "else if (MOVABLE.includes(c.front.status) && !latest.ended && now - last < RECENT_MS && last > moved) to = 'doing';", after: "else if (MOVABLE.includes(c.front.status) && !latest.ended && now - last < RECENT_MS && last >= moved) to = 'doing';", why: TIE },
  { file: 'lib/sessions.mjs', before: "else if (MOVABLE.includes(c.front.status) && !latest.ended && now - last < RECENT_MS && last > moved) to = 'doing';", after: "else if (MOVABLE.includes(c.front.status) && !latest.ended && now - last <= RECENT_MS && last > moved) to = 'doing';", why: 'a session exactly one day old to the millisecond' },
  { file: 'lib/sessions.mjs', before: "else if (c.front.status === 'doing' && now - Math.max(last, moved) > STALE_MS) to = 'done';", after: "else if (c.front.status === 'doing' && now - Math.max(last, moved) >= STALE_MS) to = 'done';", why: 'a card exactly a week quiet to the millisecond' },
  { file: 'lib/sessions.mjs', before: "const to = ended || age > STALE_MS ? 'done' : age < RECENT_MS ? 'doing' : 'idea';", after: "const to = ended || age >= STALE_MS ? 'done' : age < RECENT_MS ? 'doing' : 'idea';", why: 'a session exactly a week old to the millisecond' },
  { file: 'lib/sessions.mjs', before: "const to = ended || age > STALE_MS ? 'done' : age < RECENT_MS ? 'doing' : 'idea';", after: "const to = ended || age > STALE_MS ? 'done' : age <= RECENT_MS ? 'doing' : 'idea';", why: 'a session exactly one day old to the millisecond' },
  { file: 'lib/projects.mjs', before: 'const newest = files.reduce((a, b) => (statSync(b).mtimeMs > statSync(a).mtimeMs ? b : a));', after: 'const newest = files.reduce((a, b) => (statSync(b).mtimeMs >= statSync(a).mtimeMs ? b : a));', why: TIE },
  { file: 'lib/projects.mjs', before: 'if (!was || touched > was.touched) byPath.set(p, { path: p, name: path.basename(p), sessions: dir, touched });', after: 'if (!was || touched >= was.touched) byPath.set(p, { path: p, name: path.basename(p), sessions: dir, touched });', why: TIE },
  { file: 'lib/terminal.mjs', before: "const child = spawn(args[0], args.slice(1), { detached: true, stdio: 'ignore', env: cleanEnv() });", after: "const child = spawn(args[0], args.slice(1), { detached: false, stdio: 'ignore', env: cleanEnv() });", why: 'only shows when the board is killed with its process group, which a test can\'t do without flakiness' },
  { file: 'lib/tools.mjs', before: "if (!lines[0]?.startsWith(META_START) || end < 0) warning = `It doesn't start with \\`${META_START.trim()} {\\``;", after: "if (!lines[0]?.startsWith(META_START) || end <= 0) warning = `It doesn't start with \\`${META_START.trim()} {\\``;", why: 'end is 0 only when line 0 is }, which already failed startsWith' },
  { file: 'lib/tools.mjs', before: 'const to = from < 0 ? -1 : comment.findIndex((l, i) => i > from && /^[A-Z]/.test(l));', after: 'const to = from < 0 ? -1 : comment.findIndex((l, i) => i >= from && /^[A-Z]/.test(l));', why: 'line `from` is the args line, which starts with args, never a capital' },
  { file: 'lib/tools.mjs', before: "const line = text.slice(text.lastIndexOf('\\n', m.index) + 1, end < 0 ? undefined : end);", after: "const line = text.slice(text.lastIndexOf('\\n', m.index) + 1, end <= 0 ? undefined : end);", why: 'end is a newline after a match that starts with a letter, so never 0' },
  { file: 'serve.mjs', before: 'const scans = sessions || projects ? loadScans(scansFile) : new Map(); // where each session file was last read (lib/sessions.mjs)', after: 'const scans = sessions && projects ? loadScans(scansFile) : new Map(); // where each session file was last read (lib/sessions.mjs)', why: 'the saved scans are a cache; without them the first sync reads every file again, slower but the same' },
  { file: 'serve.mjs', before: 'const fresh = () => (sources() > builtAt ? build() : queue);', after: 'const fresh = () => (sources() >= builtAt ? build() : queue);', why: 'an extra rebuild of an unchanged board, slower but the same page' },
  { file: 'serve.mjs', before: "if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' });", after: "if (res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' });", why: 'no handler throws after sending its headers, so the error path never sees headersSent' },
];
const isEquivalent = (m) => EQUIVALENT.some((e) => e.file === m.file && e.before === m.before.trim() && e.after === m.after.trim());

const mutants = FILES.flatMap((file) => readFileSync(path.join(BOARD, file), 'utf8').split('\n').flatMap((line, i) => {
  const t = line.trim();
  if (!t || /^(\/\/|\*|\/\*|import )/.test(t)) return [];
  return BREAKS.filter(([re]) => re.test(line)).map(([re, to]) => ({ file, line: i + 1, before: line, after: line.replace(re, to) }))
    .filter((m) => m.after !== m.before);
}));
const skipped = mutants.filter(isEquivalent);
for (const e of EQUIVALENT.filter((e) => !mutants.some((m) => e.file === m.file && e.before === m.before.trim() && e.after === m.after.trim()))) {
  console.log(`An EQUIVALENT entry matches no break any more; update or drop it: ${e.file}  ${e.before}`);
}

// Each worker has its own copy of the package, beside a link to its node_modules
const SKIP = ['.git', 'node_modules', 'docs', '.build', '.board'].map((d) => path.join(BOARD, d));
function copy() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'zenboard-mutants-'));
  cpSync(BOARD, dir, { recursive: true, filter: (src) => !SKIP.some((d) => src === d || src.startsWith(d + path.sep)) });
  symlinkSync(path.join(BOARD, 'node_modules'), path.join(dir, 'node_modules'));
  return dir;
}
// The test files by name: `node --test` only takes a glob from Node 21 on
const TESTS = readdirSync(path.join(BOARD, 'test')).filter((f) => f.endsWith('.test.mjs')).map((f) => path.join('test', f));
const passes = (dir) => new Promise((resolve) => {
  const run = spawn('node', ['--test', '--test-timeout=15000', ...TESTS], { cwd: dir, stdio: 'ignore' });
  const timer = setTimeout(() => run.kill('SIGKILL'), TEST_RUN_MS);
  run.on('close', (code) => { clearTimeout(timer); resolve(code === 0); });
});

// A copy whose tests fail before any break would count every break as caught, so check the untouched copy first
const baseline = copy();
if (!(await passes(baseline))) {
  console.error(`The tests fail in an untouched copy (${baseline}), so no mutant result would mean anything. Fix that first.`);
  process.exit(1);
}

const queue = mutants.filter((m) => !isEquivalent(m));
const survivors = [];
await Promise.all(Array.from({ length: WORKERS }, async () => {
  const dir = copy();
  for (let m = queue.shift(); m; m = queue.shift()) {
    const file = path.join(dir, m.file);
    const original = readFileSync(file, 'utf8');
    const lines = original.split('\n');
    lines[m.line - 1] = m.after;
    writeFileSync(file, lines.join('\n'));
    if (await passes(dir)) survivors.push(m);
    writeFileSync(file, original);
  }
}));

const tested = mutants.length - skipped.length;
console.log(`Skipped ${skipped.length} breaks judged equivalent (EQUIVALENT above).`);
console.log(`${tested - survivors.length} of ${tested} breaks caught by the tests; ${survivors.length} not:`);
for (const s of survivors.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)) {
  console.log(`  ${s.file}:${s.line}  ${s.before.trim()}\n    → ${s.after.trim()}`);
}
