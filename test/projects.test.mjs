// Usage: npm test. The global board (lib/projects.mjs, lib/site.mjs findRoot): every project Claude Code has sessions
// in, found from the cwd its sessions record, and cards that carry their project and open there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openBoard } from '../lib/cards.mjs';
import { boardConfig, discoverProjects } from '../lib/projects.mjs';
import { findRoot, globalRoot } from '../lib/site.mjs';
import { syncSessions } from '../lib/sessions.mjs';
import { terminalArgs } from '../lib/terminal.mjs';
import { startServer } from '../serve.mjs';
import { makeBoard, makeGlobalBoard } from './fixture.mjs';

const ID = (n) => `${String(n).repeat(8)}-aaaa-4aaa-8aaa-${String(n).repeat(12)}`;
const tmp = (p) => mkdtempSync(path.join(os.tmpdir(), p));

/** A fake home: ~/.claude/projects/<dir>/<id>.jsonl for each { dir, cwd, n, text }; returns the home. */
function home(sessions) {
  const h = tmp('home-');
  for (const { dir, cwd, n, text = 'Fix the login page', at = new Date().toISOString() } of sessions) {
    const d = path.join(h, '.claude', 'projects', dir);
    mkdirSync(d, { recursive: true });
    const rec = { type: 'user', timestamp: at, entrypoint: 'cli', cwd, message: { role: 'user', content: text } };
    writeFileSync(path.join(d, `${ID(n)}.jsonl`), `${JSON.stringify({ type: 'summary' })}\n${JSON.stringify(rec)}\n`);
  }
  return h;
}

test('projects come from the cwd their sessions record; gone, temp and ignored folders are left out', () => {
  const a = tmp('proj-a-');
  const b = tmp('proj-b-');
  const h = home([
    { dir: 'x-a', cwd: a, n: 1 },
    { dir: 'x-b', cwd: b, n: 2 },
    { dir: 'x-gone', cwd: path.join(a, 'no-such-folder'), n: 3 },
  ]);
  writeFileSync(path.join(h, '.claude', 'projects', 'empty.jsonl'), ''); // a stray file, not a folder
  mkdirSync(path.join(h, '.claude', 'projects', 'no-sessions'));
  const all = discoverProjects({ home: h, temp: [] });
  assert.deepEqual(all.map((p) => p.path).sort(), [a, b].sort());
  assert.equal(all.find((p) => p.path === a).sessions, path.join(h, '.claude', 'projects', 'x-a'));
  assert.deepEqual(discoverProjects({ home: h }), [], 'temp folders are left out by default');
  assert.deepEqual(discoverProjects({ home: h, temp: [], ignore: [path.basename(b)] }).map((p) => p.path), [a]);
  assert.deepEqual(discoverProjects({ home: h, temp: [], ignore: [a] }).map((p) => p.path), [b]);
  assert.deepEqual(discoverProjects({ home: tmp('nohome-') }), []);
});

test('board.yaml says the board in ~/.zenboard is global and what it ignores; no other board is global, whatever it says', () => {
  const h = tmp('cfg-home-');
  const r = path.join(h, '.zenboard');
  mkdirSync(r);
  assert.deepEqual(boardConfig(r, h), { global: false, ignore: [] });
  writeFileSync(path.join(r, 'board.yaml'), 'global: true\nignore: [scratch]\n');
  assert.deepEqual(boardConfig(r, h), { global: true, ignore: ['scratch'] });
  // A cloned repo's .board/ with the same file: still that repo's board
  const repo = path.join(tmp('cfg-repo-'), '.board');
  mkdirSync(repo);
  writeFileSync(path.join(repo, 'board.yaml'), 'global: true\nignore: [scratch]\n');
  assert.deepEqual(boardConfig(repo, h), { global: false, ignore: [] });
});

test('findRoot: BOARD_ROOT, then the nearest .board/, then the global board, else it says how to make one', () => {
  const h = tmp('fr-home-');
  const repo = tmp('fr-repo-');
  const deep = path.join(repo, 'src', 'deep');
  mkdirSync(deep, { recursive: true });
  assert.throws(() => findRoot(deep, {}, h), /init --global/);
  mkdirSync(globalRoot(h));
  assert.equal(findRoot(deep, {}, h), globalRoot(h));
  mkdirSync(path.join(repo, '.board'));
  assert.equal(findRoot(deep, {}, h), path.join(repo, '.board'));
  assert.equal(findRoot(deep, { BOARD_ROOT: '/x/y' }, h), '/x/y');
});

test('a card can carry its project; check accepts an absolute one and refuses a relative one; terminalArgs opens in it', () => {
  const root = makeBoard();
  const board = openBoard(root);
  const slug = board.create('Fix the login page', { project: '/work/app' });
  assert.equal(board.projectOf(slug), '/work/app');
  assert.deepEqual(board.check(`${slug}.md`), [], 'an absolute project is no problem');
  assert.equal(board.projectOf(board.create('No project')), null);
  assert.throws(() => board.create('Bad', { project: 'relative/path' }), /absolute/);
  writeFileSync(path.join(root, 'cards', 'bad.md'), '---\ntitle: Bad\nstatus: idea\ncreated: 2026-11-01\nproject: here\n---\n');
  assert.deepEqual(board.check('bad.md').map((p) => p.problem), ['project must be an absolute path']);
  // Open starts in a card's project on the global board only; a repo board's cards open in its repo
  const real = tmp('proj-open-');
  const global = makeGlobalBoard();
  const args = terminalArgs(global, 'claude', real);
  assert.ok(args.includes(real), args.join(' '));
  assert.ok(terminalArgs(global, 'claude').includes(path.dirname(global)));
  assert.ok(!terminalArgs(root, 'claude', real).includes(real));
  assert.ok(terminalArgs(root, 'claude', real).includes(path.dirname(root)));
});

test('the global server syncs every project: their sessions become cards tagged with the project, drawn with its chip', async () => {
  const a = tmp('glob-a-');
  const b = tmp('glob-b-');
  const h = home([{ dir: 'x-a', cwd: a, n: 1, text: 'Add search to the docs' }, { dir: 'x-b', cwd: b, n: 2, text: 'Fix the flaky upload test' }]);
  const root = makeGlobalBoard();
  const opened = [];
  const s = await startServer({ root, port: 0, projects: () => discoverProjects({ home: h, temp: [] }), openTerminal: (args) => opened.push(args) });
  try {
    const html = await (await fetch(s.url)).text();
    const cards = openBoard(root).list();
    const docs = cards.find((c) => c.front.title === 'Add search to the docs');
    assert.equal(docs.front.project, a);
    assert.equal(docs.front.status, 'doing', 'used just now');
    assert.equal(cards.find((c) => c.front.title === 'Fix the flaky upload test').front.project, b);
    assert.match(html, new RegExp(`class="chip project-chip"[^>]*>${path.basename(a)}<`));
    await fetch(`${s.url}/cards/${docs.slug}/open`, { method: 'POST', headers: { origin: s.url } });
    assert.ok(opened[0].includes(a), 'opens in the card\'s project');
    // A second load makes no second card for the same sessions
    await fetch(s.url);
    assert.equal(openBoard(root).list().length, 2);
  } finally {
    await s.close();
  }
});

test('syncSessions without a project makes cards with none, as a repo board does', () => {
  const root = makeBoard();
  const h = home([{ dir: 'x', cwd: '/w', n: 3 }]);
  syncSessions(openBoard(root), path.join(h, '.claude', 'projects', 'x'), {});
  const [card] = openBoard(root).list();
  assert.equal(card.front.project, undefined);
  assert.doesNotMatch(readFileSync(path.join(root, 'cards', `${card.slug}.md`), 'utf8'), /project:/);
});

test('a session that records a relative cwd names no project, even when that path exists from here', () => {
  const real = tmp('proj-rel-');
  // Relative to the folder the tests run in, so it would resolve to a real folder if it were taken
  const h = home([{ dir: 'x-rel', cwd: path.relative(process.cwd(), real), n: 1 }]);
  assert.deepEqual(discoverProjects({ home: h, temp: [] }), []);
});
