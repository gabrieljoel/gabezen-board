// Usage: npm test. The `zenboard` command, as a Claude session runs it, against a temp board
// (BOARD_ROOT). The rules themselves are tested in cards.test.mjs; this checks the wiring and the exit codes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BASIC, BOARD, makeBoard } from './fixture.mjs';

const SESSION = 'b44181ea-7803-4c1f-a6d1-f09092058219';
const card = (root, args, { input, env = {} } = {}) =>
  spawnSync('node', [path.join(BOARD, 'cli.mjs'), ...args], { input, encoding: 'utf8', env: { ...process.env, BOARD_ROOT: root, ...env } });

test('new prints the slug; list shows it', () => {
  const root = makeBoard();
  const r = card(root, ['new', 'Write the sales email', '--body', '-'], { input: 'Notes here.\n' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'write-the-sales-email');
  assert.match(readFileSync(path.join(root, 'cards', 'write-the-sales-email.md'), 'utf8'), /---\nNotes here\.\n$/);
  assert.match(card(root, ['list']).stdout, /write-the-sales-email\tidea\tWrite the sales email/);
});

test('a refused move exits 1 with the reason', () => {
  const root = makeBoard(BASIC);
  const r = card(root, ['move', 'i-old', 'done']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Can't move/);
});

test('attach takes the session id from the environment, and handoff reads stdin', () => {
  const root = makeBoard(BASIC);
  assert.equal(card(root, ['attach', 'n-one', '--note', 'step 2'], { env: { CLAUDE_CODE_SESSION_ID: SESSION } }).status, 0);
  assert.equal(card(root, ['handoff', 'n-one', '-'], { input: '/card n-one\nNext: step 3.' }).status, 0);
  const text = readFileSync(path.join(root, 'cards', 'n-one.md'), 'utf8');
  assert.match(text, new RegExp(`id: ${SESSION}`));
  assert.match(text, /## Handoff \d{4}-\d{2}-\d{2}\n\n\/card n-one\nNext: step 3\.\n$/);
});

test('attach with no session id anywhere says so', () => {
  const root = makeBoard(BASIC);
  const r = card(root, ['attach', 'n-one'], { env: { CLAUDE_CODE_SESSION_ID: '' } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /session id/);
});

test('check exits 0 on a clean board and 1 naming a bad card', () => {
  const root = makeBoard(BASIC);
  assert.equal(card(root, ['check']).status, 0);
  writeFileSync(path.join(root, 'cards', 'bad.md'), '---\ntitle: Bad\nstatus: someday\ncreated: 2026-11-01\n---\n');
  const r = card(root, ['check']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /bad\.md: status "someday"/);
});

test('check --hook: exit 2 for a bad card a session just edited, 0 for any other file', () => {
  const root = makeBoard(BASIC);
  const bad = path.join(root, 'cards', 'bad.md');
  writeFileSync(bad, '---\ntitle: Bad\nstatus: idea\n---\n');
  const hook = (file) => card(root, ['check', '--hook'], { input: JSON.stringify({ tool_input: { file_path: file } }) });
  const r = hook(bad);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /bad\.md: created must be a real date/);
  assert.equal(hook(path.join(root, 'cards', 'n-one.md')).status, 0);
  assert.equal(hook(path.join(root, 'hugo.yaml')).status, 0);
  assert.equal(hook(path.join(root, 'cards', 'gone.md')).status, 0);
});

// --- Gaps the mutation sweep found (2026-11-14) -------------------------------------------------------------------

test('list <status> shows only that column', () => {
  const root = makeBoard(BASIC);
  const lines = card(root, ['list', 'doing']).stdout.trim().split('\n');
  assert.deepEqual(lines.map((l) => l.split('\t')[0]).sort(), ['d-a', 'd-b']);
});

test('merge folds every card named after the target into it', () => {
  const root = makeBoard(BASIC);
  assert.equal(card(root, ['merge', 'd-a', 'i-new', 'i-old', '--title', 'All of A']).status, 0);
  const listed = card(root, ['list']).stdout;
  assert.doesNotMatch(listed, /i-new\tidea|i-old\tidea/);
  assert.match(readFileSync(path.join(root, 'cards', 'd-a.md'), 'utf8'), /title: All of A[\s\S]*Merged: New idea[\s\S]*Merged: Old idea/);
});

test('which names this session\'s card from the environment, and says so when there is none', () => {
  const root = makeBoard(BASIC);
  const r = card(root, ['which'], { env: { CLAUDE_CODE_SESSION_ID: '11111111-aaaa-4aaa-8aaa-111111111111' } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'd-a');
  const none = card(root, ['which'], { env: { CLAUDE_CODE_SESSION_ID: SESSION } });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /on no card yet/);
});

test('an unknown command exits 1 and says where the commands are listed', () => {
  const r = card(makeBoard(), ['frobnicate']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Unknown command "frobnicate"/);
});

test('check --hook ignores a bad Markdown file outside cards/', () => {
  const root = makeBoard(BASIC);
  const outside = path.join(root, 'notes.md');
  writeFileSync(outside, 'not a card at all\n');
  const r = card(root, ['check', '--hook'], { input: JSON.stringify({ tool_input: { file_path: outside } }) });
  assert.equal(r.status, 0, r.stderr);
});

test('label, relabel, one-thing, rank and brief reach the board', () => {
  const root = makeBoard(BASIC);
  assert.equal(card(root, ['label', 'i-new', 'tooling']).status, 0);
  assert.match(readFileSync(path.join(root, 'cards', 'i-new.md'), 'utf8'), /label: tooling/);
  assert.match(card(root, ['relabel']).stdout, /Labeled \d+ card/);
  assert.equal(card(root, ['one-thing', 'Ship', 'the', 'board']).status, 0);
  assert.match(card(root, ['brief']).stdout, /^ONE THING: Ship the board/);
  assert.equal(card(root, ['rank', '-'], { input: JSON.stringify({ order: [{ slug: 'n-one', why: 'x' }], next: 'n-one', drop: [] }) }).status, 0);
  assert.match(readFileSync(path.join(root, 'data', 'ranking.yaml'), 'utf8'), /next: n-one/);
});

test('new takes a column and what it waits on; attach takes --id', () => {
  const root = makeBoard();
  const slug = card(root, ['new', 'Wait for it', '--status', 'waiting', '--waiting', 'the client', '--after', '2026-12-01']).stdout.trim();
  assert.match(readFileSync(path.join(root, 'cards', `${slug}.md`), 'utf8'), /status: waiting[\s\S]*waiting: the client[\s\S]*after: 2026-12-01/);
  assert.equal(card(root, ['attach', slug, '--id', SESSION], { env: { CLAUDE_CODE_SESSION_ID: '' } }).status, 0);
  assert.match(readFileSync(path.join(root, 'cards', `${slug}.md`), 'utf8'), new RegExp(`id: ${SESSION}`));
});

test('sync-sessions reads the Claude Code folder of the repo the board sits in', () => {
  const root = makeBoard();
  const home = mkdtempSync(path.join(os.tmpdir(), 'home-'));
  const dir = path.join(home, '.claude', 'projects', path.dirname(path.resolve(root)).replace(/[/.]/g, '-'));
  mkdirSync(dir, { recursive: true });
  const record = { type: 'user', entrypoint: 'cli', timestamp: new Date().toISOString(), message: { role: 'user', content: 'Fix the footer' } };
  writeFileSync(path.join(dir, `${SESSION}.jsonl`), `${JSON.stringify(record)}\n`);
  const r = card(root, ['sync-sessions'], { env: { HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /new → doing\tfix-the-footer/);
});

test('open prints the terminal arguments with --print: the latest session resumed, or a new one with --fresh', () => {
  const root = makeBoard(BASIC);
  const args = (extra) => {
    const r = card(root, ['open', 'd-a', '--print', ...extra]);
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  assert.ok(args([]).includes('claude --resume 22222222-bbbb-4bbb-8bbb-222222222222'));
  const fresh = args(['--fresh']);
  assert.ok(fresh.includes('claude "/card d-a"'), fresh.join(' '));
  assert.ok(fresh.some((a) => a.includes(path.dirname(path.resolve(root)))), 'it opens in the repo the board belongs to');
  assert.equal(card(root, ['open', '../x', '--fresh', '--print']).status, 1);
});

test('open clears the opening session\'s Claude Code variables, so the new session saves its transcript', () => {
  const root = makeBoard(BASIC);
  const r = card(root, ['open', 'd-a', '--fresh', '--print'], { env: { CLAUDE_CODE_SESSION_ID: SESSION, CLAUDE_CODE_SESSION_NEW_ONE: 'x' } });
  const clean = JSON.parse(r.stdout).find((a) => a.startsWith('env -u'));
  for (const name of ['CLAUDECODE', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_SESSION_NEW_ONE']) assert.ok(clean?.includes(`-u ${name}`), `${name} in ${clean}`);
});

test('plans prints "no summary" under an open plan without one, never under a done one', () => {
  // The command reads plans/ in the board's parent folder, so the temp board sits in a temp repo
  const repo = mkdtempSync(path.join(os.tmpdir(), 'cli-plans-'));
  mkdirSync(path.join(repo, 'plans'));
  const write = (name, front) => writeFileSync(path.join(repo, 'plans', name), `---\n${front}\n---\n# ${name}\n`);
  write('2026-12-01-bare.md', 'status: draft\ncard: n-one');
  write('2026-12-01-summed.md', 'status: draft\ncard: n-one\nsummary: "It ships."');
  write('2026-12-01-closed.md', 'status: done\ncard: n-one');
  write('2026-12-01-other.md', 'status: draft\ncard: d-a\nsummary: "Another card."');
  symlinkSync(makeBoard(BASIC), path.join(repo, 'board'));
  const r = card(path.join(repo, 'board'), ['plans']);
  assert.equal(r.status, 0, r.stderr);
  const under = (name) => r.stdout.split(/\n(?=plans\/)/).find((b) => b.startsWith(`plans/${name}`)).split('\n').slice(1).filter(Boolean);
  assert.deepEqual([under('2026-12-01-bare.md'), under('2026-12-01-summed.md'), under('2026-12-01-closed.md').includes('  no summary')], [['  no summary'], [], false]);
  const only = card(path.join(repo, 'board'), ['plans', '--card', 'd-a']).stdout.trim().split('\n');
  assert.deepEqual(only.map((l) => l.split('\t')[0]), ['plans/2026-12-01-other.md'], '--card lists only that card\'s plans');
});
