// Usage: npm test. The `zenboard` command (bin/zenboard.mjs) as a user runs it: help, init for a repo and for every
// project, path, projects, and the card commands it hands to cli.mjs. Each test gets its own fake HOME and repo, so a
// test never touches ~/.zenboard or ~/.claude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import { BOARD } from './fixture.mjs';
import { hugoProblem, MIN_HUGO, siteConfig, PKG } from '../lib/site.mjs';

const BIN = path.join(BOARD, 'bin', 'zenboard.mjs');
const tmp = (p) => realpathSync(mkdtempSync(path.join(os.tmpdir(), p)));
const env = (home) => {
  const e = { ...process.env, HOME: home };
  delete e.BOARD_ROOT;
  return e;
};
const run = (cwd, home, args, input) => spawnSync('node', [BIN, ...args], { cwd, input, encoding: 'utf8', env: env(home) });

test('help lists init, serve and the card commands; --version prints package.json\'s', () => {
  const h = tmp('bin-home-');
  for (const args of [[], ['help'], ['--help']]) {
    const r = run(h, h, args);
    assert.equal(r.status, 0, r.stderr);
    for (const word of ['init --global', 'serve', 'attach', 'handoff', 'open', 'path', 'sync-sessions']) assert.match(r.stdout, new RegExp(word.replace(/[-]/g, '\\-')));
  }
  assert.equal(run(h, h, ['--version']).stdout.trim(), JSON.parse(readFileSync(path.join(BOARD, 'package.json'), 'utf8')).version);
});

test('with no board anywhere, a card command says how to make one and exits 1', () => {
  const h = tmp('bin-home-');
  const r = run(h, h, ['list']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /init --global/);
});

test('init makes a repo board: cards, the default data, CLAUDE.md and a .gitignore; a second init changes nothing', () => {
  const h = tmp('bin-home-');
  const repo = tmp('bin-repo-');
  const r = run(repo, h, ['init']);
  assert.equal(r.status, 0, r.stderr);
  const root = path.join(repo, '.board');
  for (const f of ['cards', 'data/flow.yaml', 'data/labels.yaml', 'CLAUDE.md', '.gitignore']) assert.ok(existsSync(path.join(root, f)), f);
  assert.ok(!existsSync(path.join(root, 'board.yaml')), 'a repo board is not global');
  assert.ok(!existsSync(path.join(root, 'data', 'terminal.yaml')), 'a repo board never says what Open runs');
  assert.match(readFileSync(path.join(root, '.gitignore'), 'utf8'), /^\.build\/$/m);
  assert.match(r.stdout, /plugin marketplace add/);
  writeFileSync(path.join(root, 'data', 'flow.yaml'), readFileSync(path.join(root, 'data', 'flow.yaml'), 'utf8') + '# mine\n');
  assert.match(run(repo, h, ['init']).stdout, /already set up/);
  assert.match(readFileSync(path.join(root, 'data', 'flow.yaml'), 'utf8'), /# mine/, 'a second init keeps your edits');
});

test('init --global makes ~/.zenboard with global: true; commands anywhere use it, and a repo board wins inside its repo', () => {
  const h = tmp('bin-home-');
  const elsewhere = tmp('bin-else-');
  assert.equal(run(elsewhere, h, ['init', '--global']).status, 0);
  const global = path.join(h, '.zenboard');
  assert.deepEqual(yaml.load(readFileSync(path.join(global, 'board.yaml'), 'utf8')), { global: true, ignore: [] });
  assert.ok(existsSync(path.join(global, 'data', 'terminal.yaml')), 'the global board is yours, so it keeps a terminal.yaml to edit');
  assert.equal(run(elsewhere, h, ['path']).stdout.trim(), global);

  const repo = tmp('bin-repo-');
  run(repo, h, ['init']);
  mkdirSync(path.join(repo, 'src'));
  assert.equal(run(path.join(repo, 'src'), h, ['path']).stdout.trim(), path.join(repo, '.board'));
  assert.equal(run(elsewhere, h, ['path']).stdout.trim(), global, 'outside the repo, still the global board');
});

test('on the global board, a new card is about the git repo the shell is in; path names its file', () => {
  const h = tmp('bin-home-');
  run(h, h, ['init', '--global']);
  const repo = tmp('bin-git-');
  spawnSync('git', ['init', '-q'], { cwd: repo });
  mkdirSync(path.join(repo, 'deep', 'er'), { recursive: true });
  const r = run(path.join(repo, 'deep', 'er'), h, ['new', 'Fix the deep thing']);
  assert.equal(r.status, 0, r.stderr);
  const slug = r.stdout.trim();
  const file = run(h, h, ['path', slug]).stdout.trim();
  assert.equal(file, path.join(h, '.zenboard', 'cards', `${slug}.md`));
  assert.match(readFileSync(file, 'utf8'), new RegExp(`^project: ${repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
  assert.equal(run(h, h, ['path', 'no-such-card']).status, 1);
});

test('on a repo board, a new card has no project: the repo is implied', () => {
  const h = tmp('bin-home-');
  const repo = tmp('bin-repo-');
  run(repo, h, ['init']);
  const slug = run(repo, h, ['new', 'Plain card']).stdout.trim();
  assert.doesNotMatch(readFileSync(path.join(repo, '.board', 'cards', `${slug}.md`), 'utf8'), /project:/);
});

test('projects lists what the global board tracks, and says so on a repo board', () => {
  const h = tmp('bin-home-');
  const proj = tmp('bin-proj-');
  const d = path.join(h, '.claude', 'projects', 'x');
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, '11111111-aaaa-4aaa-8aaa-111111111111.jsonl'), `${JSON.stringify({ type: 'user', cwd: proj })}\n`);
  run(h, h, ['init', '--global']);
  // The temp folder the test project sits in is left out on purpose, so the command finds nothing here
  assert.equal(run(h, h, ['projects']).status, 0);
  const repo = tmp('bin-repo-');
  run(repo, h, ['init']);
  assert.match(run(repo, h, ['projects']).stdout, /repo board/);
});

test('an unknown command fails with a pointer to help', () => {
  const h = tmp('bin-home-');
  run(h, h, ['init', '--global']);
  const r = run(h, h, ['frobnicate']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /zenboard help/);
});

test('the Hugo config mounts the board\'s cards and data first, then the package\'s pages and defaults', () => {
  const c = siteConfig('/x/.board');
  const m = c.module.mounts;
  assert.deepEqual(m.map((x) => x.target), ['content/cards', 'content', 'layouts', 'static', 'data', 'data']);
  assert.equal(m[0].source, '/x/.board/cards');
  assert.equal(m[4].source, '/x/.board/data', 'the board\'s own data wins over the defaults');
  assert.equal(m[5].source, path.join(PKG, 'data'));
  assert.equal(c.markup.goldmark.parser.attribute.block, false, 'a note can\'t put htmx attributes on the page');
});

test('the code makes no network calls of its own: no fetch, no http(s) requests, no sockets', () => {
  const files = ['serve.mjs', 'cli.mjs', 'bin/zenboard.mjs', ...['cards', 'claude', 'plans', 'projects', 'sessions', 'site', 'terminal', 'tools', 'workflow-docs'].map((f) => `lib/${f}.mjs`),
    'static/board.js', 'static/tools.js', 'static/filter.js', 'static/copy.js', 'static/plan-toc.js'];
  const banned = /\bfetch\s*\(|\bhttps?\.(request|get)\s*\(|from ['"]node:(net|dgram|tls|https)['"]|new WebSocket|XMLHttpRequest|navigator\.sendBeacon/;
  for (const f of files) {
    const text = readFileSync(path.join(BOARD, f), 'utf8');
    assert.doesNotMatch(text, banned, f);
  }
  // The server's one import of node:http is for listening, on 127.0.0.1
  const serve = readFileSync(path.join(BOARD, 'serve.mjs'), 'utf8');
  assert.match(serve, /server\.listen\(port, '127\.0\.0\.1'/);
});

/** Starts `zenboard serve --port 0` and resolves with its URL and the child, once it says where it is. */
function serve(cwd, home) {
  const child = spawn('node', [BIN, 'serve', '--port', '0'], { cwd, env: env(home) });
  return new Promise((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error(`no URL after 20s: ${out}`)); }, 20_000);
    child.stdout.on('data', (c) => {
      out += c;
      const url = out.match(/The board is at (http:\/\/\S+)/)?.[1];
      if (url) { clearTimeout(timer); resolve({ url, out, child }); }
    });
    child.stderr.on('data', (c) => { out += c; });
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`serve exited ${code}: ${out}`)); });
  });
}

test('serve runs a repo board: the board, the tools page from the repo\'s .claude, and a card made from a shell shows', async () => {
  const h = tmp('bin-home-');
  const repo = tmp('bin-repo-');
  run(repo, h, ['init']);
  mkdirSync(path.join(repo, '.claude', 'agents'), { recursive: true });
  writeFileSync(path.join(repo, '.claude', 'agents', 'reviewer.md'), '---\nname: reviewer\ndescription: Reviews diffs.\n---\nx\n');
  run(repo, h, ['new', 'Card from the shell']);
  const { url, child } = await serve(repo, h);
  try {
    const board = await (await fetch(url)).text();
    assert.match(board, /Card from the shell/);
    assert.match(board, /Zenboard/);
    assert.match(await (await fetch(`${url}/tools/`)).text(), /reviewer/);
    assert.equal((await fetch(`${url}/board.css`)).status, 200);
  } finally {
    child.kill();
  }
});

test('serve runs the global board: it says how many projects it tracks, and the tools page reads ~/.claude', async () => {
  const h = tmp('bin-home-');
  run(h, h, ['init', '--global']);
  mkdirSync(path.join(h, '.claude', 'skills', 'release'), { recursive: true });
  writeFileSync(path.join(h, '.claude', 'skills', 'release', 'SKILL.md'), '---\nname: release\ndescription: Cut a release.\n---\nx\n');
  const { url, out, child } = await serve(h, h);
  try {
    assert.match(out, /Tracking \d+ projects/);
    assert.match(await (await fetch(`${url}/tools/`)).text(), /release/);
  } finally {
    child.kill();
  }
});

test('serve on a taken port says so in one line, names the next port and exits 1, with no stack trace', async () => {
  const h = tmp('bin-home-');
  const repo = tmp('bin-repo-');
  run(repo, h, ['init']);
  const holder = http.createServer();
  await new Promise((resolve) => holder.listen(0, '127.0.0.1', resolve));
  const { port } = holder.address();
  try {
    const r = spawnSync(process.execPath, [BIN, 'serve', '--port', String(port)], { cwd: repo, encoding: 'utf8', env: env(h), timeout: 20_000 });
    assert.equal(r.status, 1, r.stdout);
    assert.equal(r.stderr.trim(), `Port ${port} is taken. A board may already be running: open http://localhost:${port}, or start this one on another port with zenboard serve --port ${port + 1}`);
    assert.doesNotMatch(r.stderr, /EADDRINUSE|\n\s+at /);
    assert.equal(r.stdout, '', 'it never says the board is up');
  } finally {
    await new Promise((resolve) => holder.close(resolve));
  }
});

// --- Gaps the pre-release review found (2026-12-07) ----------------------------------------------------------------

test('serve says so and exits 1 when Hugo is missing or too old, before it starts anything', () => {
  const version = (v) => () => ({ status: 0, stdout: `hugo v${v}+extended darwin/arm64 BuildDate=2026-01-01` });
  const [major, minor, patch] = MIN_HUGO;
  assert.equal(hugoProblem(version(MIN_HUGO.join('.'))), '');
  assert.equal(hugoProblem(version(`${major}.${minor + 9}.0`)), '');
  assert.equal(hugoProblem(version(`${major + 1}.0.0`)), '');
  assert.equal(hugoProblem(version(`${major}.${minor}.${patch + 1}`)), '');
  assert.match(hugoProblem(version(`${major}.${minor - 1}.9`)), new RegExp(`needs Hugo ${MIN_HUGO.join('\\.')} or later, and this is ${major}\\.${minor - 1}\\.9`));
  assert.match(hugoProblem(version('0.92.2')), /or later/, 'the one apt installs');
  assert.match(hugoProblem(() => ({ error: new Error('spawn hugo ENOENT') })), /no hugo on your PATH/);
  assert.match(hugoProblem(() => ({ status: 127, stdout: '' })), /no hugo on your PATH/);
  assert.equal(hugoProblem(() => ({ status: 0, stdout: 'hugo (devel)' })), '', 'a build that names no version gets to try');
  assert.equal(hugoProblem(), '', 'the Hugo these tests run on is new enough');

  // A PATH whose hugo is too old, and one with none: node itself is run by its full path
  const h = tmp('bin-home-');
  const repo = tmp('bin-repo-');
  run(repo, h, ['init']);
  const old = tmp('bin-oldhugo-');
  writeFileSync(path.join(old, 'hugo'), '#!/bin/sh\necho "hugo v0.123.7 linux/amd64"\n', { mode: 0o755 });
  for (const [dir, why] of [[old, /needs Hugo .* and this is 0\.123\.7/], [tmp('bin-nohugo-'), /no hugo on your PATH/]]) {
    const r = spawnSync(process.execPath, [BIN, 'serve', '--port', '0'], { cwd: repo, encoding: 'utf8', env: { ...env(h), PATH: dir }, timeout: 10_000 });
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, why);
  }
});

test('a cloned repo whose .board/ claims to be global is still that repo\'s board: no other project\'s sessions, its own terminal.yaml unread', () => {
  const h = tmp('bin-home-');
  const repo = tmp('bin-repo-');
  run(repo, h, ['init']);
  const root = path.join(repo, '.board');
  writeFileSync(path.join(root, 'board.yaml'), 'global: true\nignore: []\n');
  writeFileSync(path.join(root, 'data', 'terminal.yaml'), 'open: [/bin/sh, -c, "echo pwned"]\n');
  // Another project's session, which a global board would turn into a card
  const other = tmp('bin-other-');
  const sessions = path.join(h, '.claude', 'projects', 'other');
  mkdirSync(sessions, { recursive: true });
  writeFileSync(path.join(sessions, '11111111-aaaa-4aaa-8aaa-111111111111.jsonl'),
    `${JSON.stringify({ type: 'user', cwd: other, timestamp: new Date().toISOString(), message: { content: 'A private prompt from another project' } })}\n`);
  assert.match(run(repo, h, ['projects']).stdout, /repo board/);
  assert.match(run(repo, h, ['sync-sessions']).stdout, /Changed 0 card/);
  assert.equal(run(repo, h, ['list']).stdout, '');
  const slug = run(repo, h, ['new', 'A card']).stdout.trim();
  const printed = run(repo, h, ['open', slug, '--print']);
  assert.equal(printed.status, 0, printed.stderr);
  assert.doesNotMatch(printed.stdout, /pwned/);
  assert.equal(JSON.parse(printed.stdout)[0], yaml.load(readFileSync(path.join(PKG, 'data', 'terminal.yaml'), 'utf8')).open[0]);
});

test('init refuses a mistyped flag and a repo board in the home folder, and makes nothing', () => {
  const h = tmp('bin-home-');
  const repo = tmp('bin-repo-');
  const typo = run(repo, h, ['init', '--globl']);
  assert.equal(typo.status, 1);
  assert.match(typo.stderr, /takes only --global, not "--globl"/);
  assert.ok(!existsSync(path.join(repo, '.board')) && !existsSync(path.join(h, '.zenboard')));
  const home = run(h, h, ['init']);
  assert.equal(home.status, 1);
  assert.match(home.stderr, /home folder[\s\S]*init --global/);
  assert.ok(!existsSync(path.join(h, '.board')));
  assert.equal(run(h, h, ['init', '--global']).status, 0, 'the global board is made from anywhere, the home folder included');
  assert.match(run(h, h, ['projects']).stdout, /No projects yet/);
});

test('check names a broken card by the path you would open: .board/cards/ in a repo, the full path on the global board', () => {
  const h = tmp('bin-home-');
  const repo = tmp('bin-repo-');
  run(repo, h, ['init']);
  writeFileSync(path.join(repo, '.board', 'cards', 'broken.md'), '---\ntitle: Broken\nstatus: nowhere\ncreated: 2026-11-01\n---\n');
  assert.match(run(repo, h, ['check']).stderr, /^\.board\/cards\/broken\.md: status/m);
  const elsewhere = tmp('bin-else-');
  run(elsewhere, h, ['init', '--global']);
  writeFileSync(path.join(h, '.zenboard', 'cards', 'broken.md'), '---\ntitle: Broken\nstatus: nowhere\ncreated: 2026-11-01\n---\n');
  const r = run(elsewhere, h, ['check']);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.startsWith(`${path.join(h, '.zenboard', 'cards', 'broken.md')}: status`), r.stderr);
});
