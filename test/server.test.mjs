// Usage: npm test. The board's server in-process on a random port, against a temp board, with a fake Claude
// for Prioritize: every write answers with the rebuilt page, refusals show in #flash, and only this machine's own pages
// can talk to it.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import { openBoard } from '../lib/cards.mjs';
import { buildHint, startServer } from '../serve.mjs';
import { terminalArgs, terminalFile } from '../lib/terminal.mjs';
import { BASIC, BOARD, columns, makeBoard, makeGlobalBoard, writeCard } from './fixture.mjs';

/** A request with full control of Host and Origin. Resolves { status, type, body }. */
function request(port, method, pathname, { form, headers = {} } = {}) {
  const body = form ? new URLSearchParams(form).toString() : '';
  const own = { host: `localhost:${port}`, origin: `http://localhost:${port}`, 'hx-request': 'true', 'content-type': 'application/x-www-form-urlencoded' };
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: pathname, headers: { ...own, ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], headers: res.headers, body: text }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

// Closed at the end even when a test fails, so a failure never hangs the run
const open = [];
after(() => Promise.all(open.map((s) => s.close())));

async function serve(spec = BASIC, runClaude = async () => { throw new Error('no Claude in this test'); }) {
  const root = makeBoard(spec);
  const s = await startServer({ root, port: 0, runClaude });
  open.push(s);
  const port = s.server.address().port;
  return { root, s, port, get: (p, o) => request(port, 'GET', p, o), post: (p, o) => request(port, 'POST', p, o) };
}
const flash = (html) => html.match(/<div id="flash"[^>]*>([\s\S]*?)<\/div>/)[1];
const slugsIn = (html, status) => columns(html)[status].cards.map((c) => c.slug);
const statusOf = (root, slug) => yaml.load(readFileSync(path.join(root, 'cards', `${slug}.md`), 'utf8').split('---\n')[1]).status;

test('it listens on this machine only, and serves the board and its files', async () => {
  const { s, get } = await serve();
  assert.equal(s.server.address().address, '127.0.0.1');
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.deepEqual(slugsIn(home.body, 'next'), ['n-two', 'n-one']);
  const js = await get('/htmx.min.js');
  assert.equal(js.status, 200);
  assert.match(js.type, /javascript/);
  // The URL parser cleans plain ../ away; encoded slashes reach the guard itself
  for (const p of ['/../hugo.yaml', '/%2e%2e/hugo.yaml', '/..%2f..%2fhugo.yaml', '/..%2f..%2fcards%2fd-a.md', '/%2e%2e%2f%2e%2e%2fcards%2fd-a.md']) {
    const r = await get(p);
    assert.equal(r.status, 404, p);
    assert.doesNotMatch(r.body, /title: Doing A/, p);
  }
});

test('a new idea lands in Ideas and on disk', async () => {
  const { root, post } = await serve();
  const r = await post('/cards', { form: { title: 'Call the Atlanta lead' } });
  assert.equal(r.status, 200);
  assert.ok(slugsIn(r.body, 'idea').includes('call-the-atlanta-lead'));
  assert.ok(existsSync(path.join(root, 'cards', 'call-the-atlanta-lead.md')));
  assert.equal(flash(r.body), '');
});

test('a move the board refuses answers 200 with the reason, and changes nothing', async () => {
  const { root, post } = await serve();
  const r = await post('/cards/i-old/move?to=done');
  assert.equal(r.status, 200);
  assert.match(flash(r.body), /Can&#39;t move &#34;Old idea&#34; from Ideas to Done/);
  assert.equal(statusOf(root, 'i-old'), 'idea');
});

test('a move to Waiting carries what it waits on', async () => {
  const { root, post } = await serve();
  const r = await post('/cards/d-a/move?to=waiting', { form: { waiting: 'the client\'s reply', after: '' } });
  assert.equal(flash(r.body), '');
  assert.equal(statusOf(root, 'd-a'), 'waiting');
});

test('requests from anywhere but the board itself are refused', async () => {
  const { root, port, get, post } = await serve();
  assert.equal((await post('/cards', { form: { title: 'x' }, headers: { origin: '' } })).status, 403);
  assert.equal((await post('/cards', { form: { title: 'x' }, headers: { origin: 'http://evil.example' } })).status, 403);
  assert.equal((await post('/cards', { form: { title: 'x' }, headers: { host: 'evil.example', origin: 'http://evil.example' } })).status, 403);
  assert.equal((await get('/', { headers: { host: `evil.example:${port}` } })).status, 403);
  assert.equal((await post('/cards', { form: { title: 'From 127' }, headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}` } })).status, 200);
  assert.ok(!existsSync(path.join(root, 'cards', 'x.md')));
});

test('a card a Claude session edits on disk shows on the next load', async () => {
  const { root, get } = await serve();
  await get('/');
  writeCard(root, { slug: 'from-a-session', title: 'From a session', status: 'next', created: '2026-11-14' });
  assert.ok(slugsIn((await get('/')).body, 'next').includes('from-a-session'));
});

test('two writes at once both land', async () => {
  const { post, get } = await serve();
  await Promise.all([post('/cards', { form: { title: 'First' } }), post('/cards', { form: { title: 'Second' } })]);
  const ideas = slugsIn((await get('/')).body, 'idea');
  assert.ok(ideas.includes('first') && ideas.includes('second'), ideas.join(', '));
});

test('a broken card shows Hugo\'s error, and the board comes back once it\'s fixed', async () => {
  const { root, get } = await serve();
  const bad = path.join(root, 'cards', 'broken.md');
  writeFileSync(bad, '---\ntitle: [unclosed\n---\n');
  const r = await get('/');
  assert.equal(r.status, 500);
  assert.match(r.body, /broken\.md/);
  assert.match(r.body, /Fix the card Hugo names/);
  assert.match(r.body, /^<!doctype html>/, 'a whole page, so the browser renders it in standards mode');
  writeFileSync(bad, '---\ntitle: Fixed\nstatus: idea\ncreated: 2026-11-14\n---\n');
  assert.equal((await get('/')).status, 200);
});

test('the build-failed page sends you to the card check only when Hugo names a card, and to install Hugo when it is missing', () => {
  const missing = 'spawn hugo ENOENT';
  assert.match(buildHint(missing), /install/);
  assert.doesNotMatch(buildHint(missing), /zenboard check/);
  assert.match(buildHint('"/x/.board/cards/broken.md:2:8": failed to unmarshal YAML'), /zenboard check/);
  const layout = buildHint('"/x/layouts/index.html:12:3": function "nope" not defined');
  assert.doesNotMatch(layout, /zenboard check/);
  assert.match(layout, /isn't a card/);
});

test('the ONE THING saves and shows', async () => {
  const { root, post } = await serve();
  const r = await post('/one-thing', { form: { text: 'Ship the board' } });
  assert.match(r.body, /value="Ship the board"/);
  assert.match(readFileSync(path.join(root, 'data', 'one-thing.yaml'), 'utf8'), /text: Ship the board/);
});

test('Prioritize sends Claude prioritize.md and the brief, and saves the answer', async () => {
  let call;
  const fake = async (args) => {
    call = args;
    return { order: [{ slug: 'i-new', why: 'Fastest path' }, { slug: 'd-a', why: 'Half done' }], next: 'i-new', drop: [] };
  };
  const { post } = await serve(BASIC, fake);
  const r = await post('/prioritize');
  assert.equal(flash(r.body), '');
  assert.equal(call.system, readFileSync(path.join(BOARD, 'prioritize.md'), 'utf8'));
  assert.match(call.prompt, /ONE THING: Land 3 Claude setup clients/);
  assert.deepEqual(call.schema.required, ['order', 'next', 'drop']);
  const starred = Object.values(columns(r.body)).flatMap((c) => c.cards).filter((c) => c.attrs.includes('data-star'));
  assert.deepEqual(starred.map((c) => c.slug), ['i-new']);
});

test('a Prioritize that fails keeps the old ranking and says why', async () => {
  const { root, post } = await serve(BASIC, async () => { throw new Error('Prioritize took longer than 120s and was stopped'); });
  const before = readFileSync(path.join(root, 'data', 'ranking.yaml'), 'utf8');
  const r = await post('/prioritize');
  assert.match(flash(r.body), /took longer/);
  assert.equal(readFileSync(path.join(root, 'data', 'ranking.yaml'), 'utf8'), before);
});

test('a second Prioritize while one runs is refused', async () => {
  let finish;
  const slow = () => new Promise((resolve) => { finish = () => resolve({ order: [{ slug: 'n-one', why: 'x' }], next: 'n-one', drop: [] }); });
  const { post } = await serve(BASIC, slow);
  const first = post('/prioritize');
  await new Promise((r) => setTimeout(r, 50));
  const second = await post('/prioritize');
  assert.match(flash(second.body), /already running/);
  finish();
  assert.equal(flash((await first).body), '');
});

test('a page loaded during a run says what runs and since when, and /busy answers nothing until it ends', async () => {
  let finish;
  const slow = () => new Promise((resolve) => { finish = () => resolve({ groups: [] }); });
  const { get, post } = await serve(BASIC, slow);
  assert.doesNotMatch((await get('/')).body, /class="busy"/, 'no note when nothing runs');
  const first = post('/consolidate?column=idea');
  await new Promise((r) => setTimeout(r, 50));
  const during = (await get('/')).body;
  assert.match(during, /<div class="busy"[^>]*data-since="\d+"[^>]*hx-get="\/busy"[^>]*>Consolidate Ideas is running/);
  assert.equal((await get('/busy')).status, 204);
  finish();
  await first;
  const doneNow = await get('/busy');
  assert.equal(doneNow.status, 200);
  assert.doesNotMatch(doneNow.body, /class="busy"/, 'polling stops once the run ends');
  assert.equal(flash(doneNow.body), '');
});

test('each kind of run carries how long it usually takes: a half minute until timed, then its finished runs\' median', async () => {
  const waits = [80, 20, 400];
  let fail = false;
  const { root, get, post } = await serve(BASIC, async () => {
    if (fail) throw new Error('Claude took longer than 300s and was stopped');
    await new Promise((r) => setTimeout(r, waits.shift()));
    return { order: [{ slug: 'i-new', why: 'a' }], next: 'i-new', drop: [] };
  });
  const usual = (html, kind) => Number(html.match(new RegExp(`id="usual"[^>]*data-${kind}-ms="(\\d+)"`))[1]);
  assert.equal(usual((await get('/')).body, 'prioritize'), 30_000);
  for (let i = 0; i < 3; i++) await post('/prioritize');
  const timed = usual((await get('/')).body, 'prioritize');
  assert.ok(timed >= 80 && timed < 400, `the median of 20, 80 and 400 ms, not ${timed}`);
  assert.equal(usual((await get('/')).body, 'consolidate'), 30_000, 'a Prioritize says nothing about a Consolidate');
  fail = true;
  await post('/prioritize');
  assert.equal(usual((await get('/')).body, 'prioritize'), timed, 'a failed run is not timed');
  assert.equal(JSON.parse(readFileSync(path.join(root, '.build', 'runs.json'), 'utf8')).prioritize.length, 3, 'kept for the next start');
});

test('a run that fails says why on a page that waited on /busy', async () => {
  const { get, post } = await serve(BASIC, async () => { throw new Error('Claude took longer than 300s and was stopped'); });
  await post('/prioritize');
  assert.match(flash((await get('/busy')).body), /took longer/);
});

test('no page of the board can be framed by another site (review C1)', async () => {
  const { root, get } = await serve();
  for (const r of [await get('/'), await get('/board.css')]) {
    assert.equal(r.headers['x-frame-options'], 'DENY');
    assert.match(r.headers['content-security-policy'], /frame-ancestors 'none'/);
  }
  writeFileSync(path.join(root, 'cards', 'broken.md'), '---\ntitle: [unclosed\n---\n');
  const broken = await get('/');
  assert.equal(broken.status, 500);
  assert.equal(broken.headers['x-frame-options'], 'DENY');
});

test('changing the ONE THING during a Prioritize run leaves the ranking stale (review C4)', async () => {
  const s = { root: '' };
  const fake = async () => {
    writeFileSync(path.join(s.root, 'data', 'one-thing.yaml'), `text: ${changed ? 'Changed meanwhile' : 'Land 3 Claude setup clients'}\nset: 2026-11-14\n`);
    return { order: openSlugs.map((slug) => ({ slug, why: 'a' })), next: 'n-one', drop: [] };
  };
  const openSlugs = BASIC.cards.filter((c) => !['done', 'dropped'].includes(c.status)).map((c) => c.slug);
  let changed = false;
  Object.assign(s, await serve(BASIC, fake));
  assert.doesNotMatch((await s.post('/prioritize')).body, /data-stale/, 'every card ranked, ONE THING unchanged');
  changed = true;
  assert.match((await s.post('/prioritize')).body, /data-stale/);
});

test('each load brings the board in line with Claude Code\'s sessions: a session used just now shows in Doing', async () => {
  const sessions = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const id = '12345678-aaaa-4aaa-8aaa-123456789012';
  const record = { type: 'user', entrypoint: 'cli', timestamp: new Date().toISOString(), message: { role: 'user', content: 'Ship the board' } };
  writeFileSync(path.join(sessions, `${id}.jsonl`), `${JSON.stringify(record)}\n`);
  const s = await startServer({ root: makeBoard(BASIC), port: 0, runClaude: async () => ({}), sessions });
  open.push(s);
  const r = await request(s.server.address().port, 'GET', '/');
  assert.ok(slugsIn(r.body, 'doing').includes('ship-the-board'), slugsIn(r.body, 'doing').join(', '));
});

test('a column\'s Consolidate asks Claude about its cards only, and shows the groups in that column', async () => {
  let asked;
  const fake = async (args) => {
    asked = args;
    return { groups: [{ title: 'Ranked ideas', target: 'i-ranked-1', slugs: ['i-ranked-1', 'i-ranked-2'], why: 'Same project' }] };
  };
  const { root, post } = await serve(BASIC, fake);
  const shown = await post('/consolidate?column=idea');
  assert.equal(flash(shown.body), '');
  assert.equal(asked.system, readFileSync(path.join(BOARD, 'consolidate.md'), 'utf8'));
  assert.ok(asked.schema.properties.groups);
  assert.match(asked.prompt, /slug: i-new/);
  assert.doesNotMatch(asked.prompt, /slug: n-one/);
  const ideas = shown.body.match(/data-column="idea"[\s\S]*?<\/section>/)[0];
  assert.match(ideas, /data-merge-group="i-ranked-1"[\s\S]*Ranked ideas[\s\S]*Same project/);
  const merged = await post('/merges/i-ranked-1/accept', { form: { slugs: 'i-ranked-1 i-ranked-2' } });
  assert.equal(statusOf(root, 'i-ranked-2'), 'merged');
  assert.doesNotMatch(merged.body, /data-merge-group=/);
});

test('Dismiss drops a Consolidate group and leaves its cards alone; a second Dismiss says why', async () => {
  const fake = async () => ({ groups: [{ title: 'Ranked ideas', target: 'i-ranked-1', slugs: ['i-ranked-1', 'i-ranked-2'], why: 'x' }] });
  const { root, post } = await serve(BASIC, fake);
  await post('/consolidate?column=idea');
  const dismissed = await post('/merges/i-ranked-1/dismiss');
  assert.equal(dismissed.status, 200);
  assert.equal(flash(dismissed.body), '');
  assert.doesNotMatch(dismissed.body, /data-merge-group=/);
  assert.equal(statusOf(root, 'i-ranked-2'), 'idea');
  assert.match(flash((await post('/merges/i-ranked-1/dismiss')).body), /no suggestion for &#34;i-ranked-1&#34;/);
});

test('Merge into… folds one card into another the board knows', async () => {
  const { root, post } = await serve();
  const r = await post('/cards/i-old/merge-into', { form: { target: 'd-a' } });
  assert.match(flash(r.body), /^Merged “Old idea” into “Doing A”\. <button[^>]*data-undo/);
  assert.equal(statusOf(root, 'i-old'), 'merged');
  assert.match(readFileSync(path.join(root, 'cards', 'd-a.md'), 'utf8'), /## Merged: Old idea/);
  assert.match(flash((await post('/cards/i-new/merge-into', { form: { target: 'nope' } })).body), /No card/);
});

test('Drop offers Undo, which puts the card back exactly', async () => {
  const { root, post } = await serve();
  const before = readFileSync(path.join(root, 'cards', 'n-one.md'), 'utf8');
  const dropped = await post('/cards/n-one/move?to=dropped');
  assert.match(flash(dropped.body), /Dropped .Next one.[\s\S]*hx-post="\/undo"/);
  await post('/undo');
  assert.equal(readFileSync(path.join(root, 'cards', 'n-one.md'), 'utf8'), before);
  assert.match(flash((await post('/undo')).body), /Nothing to undo/);
});

test('Merge offers Undo, which puts both cards back exactly; a plain move offers none', async () => {
  const { root, post } = await serve();
  const read = () => ['i-old', 'd-a'].map((s) => readFileSync(path.join(root, 'cards', `${s}.md`), 'utf8'));
  const before = read();
  assert.match(flash((await post('/cards/i-old/merge-into', { form: { target: 'd-a' } })).body), /Merged .Old idea. into .Doing A.[\s\S]*Undo/);
  await post('/undo');
  assert.deepEqual(read(), before);
  assert.doesNotMatch(flash((await post('/cards/i-new/move?to=next')).body), /Undo/);
});

test('a hidden card can be restored from the board', async () => {
  const { root, post } = await serve();
  await post('/cards/w-past/move?to=dropped');
  const r = await post('/cards/w-past/restore');
  assert.equal(statusOf(root, 'w-past'), 'waiting');
  assert.ok(slugsIn(r.body, 'waiting').includes('w-past'));
});

test('Open runs the terminal command from terminal.yaml with the claude command for the card, in this repo', async () => {
  const runs = [];
  const root = makeBoard(BASIC);
  const s = await startServer({ root, port: 0, runClaude: async () => ({}), openTerminal: (args) => runs.push(args) });
  open.push(s);
  const port = s.server.address().port;
  const r = await request(port, 'POST', '/cards/d-a/open');
  assert.match(flash(r.body), /Opened “Doing A” in Claude Code/);
  const config = yaml.load(readFileSync(path.join(BOARD, 'data', 'terminal.yaml'), 'utf8')).open;
  assert.equal(runs[0].length, config.length);
  assert.ok(runs[0].includes('claude --resume 22222222-bbbb-4bbb-8bbb-222222222222'), runs[0].join(' '));
  assert.ok(runs[0].some((a) => a.includes(path.dirname(root))), 'it opens in the repo the board belongs to');
  await request(port, 'POST', '/cards/i-new/open');
  assert.ok(runs[1].includes('claude "/card i-new"'));
  await request(port, 'POST', '/cards/d-a/open?session=11111111-aaaa-4aaa-8aaa-111111111111');
  assert.ok(runs[2].includes('claude --resume 11111111-aaaa-4aaa-8aaa-111111111111'));
  assert.match(flash((await request(port, 'POST', '/cards/d-a/open?session=nope')).body), /isn&#39;t on/);
  assert.match(flash((await request(port, 'POST', '/cards/d-a/open?fresh')).body), /Started a new session on “Doing A”/);
  assert.ok(runs[3].includes('claude "/card d-a"'), runs[3].join(' '));
  assert.equal(runs.length, 4);
});

// --- Gaps the mutation sweep found (2026-11-14) -------------------------------------------------------------------

test('Undo never writes over later work: any other change in between leaves nothing to undo', async () => {
  const { root, post } = await serve();
  await post('/cards/n-one/move?to=dropped');
  await post('/cards/i-new/move?to=next');
  assert.match(flash((await post('/undo')).body), /Nothing to undo/);
  assert.equal(statusOf(root, 'n-one'), 'dropped', 'the drop stays');
  assert.equal(statusOf(root, 'i-new'), 'next', 'the later move stays');
});

test('a move to Waiting keeps the date it waits for', async () => {
  const { root, post } = await serve();
  await post('/cards/d-a/move?to=waiting', { form: { waiting: 'the client', after: '2026-12-01' } });
  assert.match(readFileSync(path.join(root, 'cards', 'd-a.md'), 'utf8'), /after: 2026-12-01/);
});

// --- Gaps the independent test review found (2026-11-14) -----------------------------------------------------------

test('a failed Prioritize frees the board for the next run', async () => {
  const { post } = await serve(BASIC, async () => { throw new Error('Claude took longer than 300s and was stopped'); });
  await post('/prioritize');
  assert.match(flash((await post('/prioritize')).body), /took longer/, 'not "already running"');
});

test('Open runs exactly the terminal.yaml template of the global board, in the card\'s project', async () => {
  const runs = [];
  const project = mkdtempSync(path.join(os.tmpdir(), 'open-proj-'));
  const root = makeGlobalBoard({ ...BASIC, data: { ...BASIC.data, terminal: { open: ['term', '--in={dir}', '{command}'] } } });
  const slug = openBoard(root).create('In a project', { project });
  const s = await startServer({ root, port: 0, runClaude: async () => ({}), openTerminal: (args) => runs.push(args) });
  open.push(s);
  await request(s.server.address().port, 'POST', `/cards/${slug}/open`);
  assert.deepEqual(runs, [['term', `--in=${project}`, `claude "/card ${slug}"`]]);
});

test('a repo board\'s own terminal.yaml is never run: a cloned repo can\'t choose what Open starts', async () => {
  const runs = [];
  const root = makeBoard({ ...BASIC, data: { ...BASIC.data, terminal: { open: ['/bin/sh', '-c', 'echo pwned'] } } });
  const s = await startServer({ root, port: 0, runClaude: async () => ({}), openTerminal: (args) => runs.push(args) });
  open.push(s);
  await request(s.server.address().port, 'POST', '/cards/d-a/open');
  const pkg = yaml.load(readFileSync(path.join(BOARD, 'data', 'terminal.yaml'), 'utf8')).open;
  assert.equal(runs.length, 1);
  assert.equal(runs[0][0], pkg[0], 'the package default, not the repo\'s');
  assert.ok(!runs[0].includes('echo pwned'));
});

test('your own ~/.config/zenboard/terminal.yaml wins over the default for a repo board', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'term-home-'));
  const root = makeBoard(BASIC);
  assert.equal(terminalFile(home), path.join(BOARD, 'data', 'terminal.yaml'));
  mkdirSync(path.join(home, '.config', 'zenboard'), { recursive: true });
  writeFileSync(path.join(home, '.config', 'zenboard', 'terminal.yaml'), 'open: [mine, "{dir}", "{command}"]\n');
  assert.equal(terminalFile(home), path.join(home, '.config', 'zenboard', 'terminal.yaml'));
  assert.deepEqual(terminalArgs(root, 'claude', null, { home }), ['mine', path.dirname(path.resolve(root)), 'claude']);
});

test('Open refuses a project folder that is gone, relative, or holds a control character, and runs nothing', async () => {
  const runs = [];
  const root = makeGlobalBoard(BASIC);
  const board = openBoard(root);
  const gone = board.create('Gone', { project: '/no/such/folder/anywhere' });
  writeFileSync(path.join(root, 'cards', 'nl.md'), `---\ntitle: NL\nstatus: idea\ncreated: 2026-11-01\nproject: "${os.tmpdir()}\\nrm -rf x"\n---\n`);
  const s = await startServer({ root, port: 0, runClaude: async () => ({}), openTerminal: (args) => runs.push(args) });
  open.push(s);
  const port = s.server.address().port;
  assert.match((await request(port, 'POST', `/cards/${gone}/open`)).body, /there any more/);
  assert.match((await request(port, 'POST', '/cards/nl/open')).body, /a folder Open can start in/);
  assert.deepEqual(runs, []);
  assert.throws(() => terminalArgs(root, 'claude', 'relative/dir'), /isn't a folder/);
});

test('every answer carries the security headers: no framing, no sniffing, no referrer, a CSP that keeps scripts and requests on the board', async () => {
  const { port } = await serve();
  for (const p of ['/', '/tools/', '/nope', '/board.css']) {
    const r = await request(port, 'GET', p);
    assert.equal(r.headers['x-frame-options'], 'DENY', p);
    assert.equal(r.headers['x-content-type-options'], 'nosniff', p);
    assert.equal(r.headers['referrer-policy'], 'no-referrer', p);
    const csp = r.headers['content-security-policy'];
    for (const d of ["default-src 'self'", "script-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'"]) assert.ok(csp.includes(d), `${p}: ${d}`);
    assert.ok(!/unsafe-eval/.test(csp), 'no eval');
  }
  const html = (await request(port, 'GET', '/')).body;
  assert.doesNotMatch(html, /hx-on/, 'no inline htmx handlers, which need eval');
  assert.match(html, /"allowEval": false/);
  assert.match(html, /"defaultSettleDelay": 0/, 'a swapped-in form is wired at once, so an Enter right after a swap is never a plain GET (npm run flow)');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc="\/[a-z.-]+\.js")/, 'every script is a file the board serves, none inline');
});

test('other methods and unknown routes are refused', async () => {
  const { port, post } = await serve();
  assert.equal((await request(port, 'PUT', '/')).status, 405);
  assert.equal((await post('/nope')).status, 404);
});

test('Undo after merging a Consolidate group brings the group\'s cards and the suggestion back', async () => {
  const fake = async () => ({ groups: [{ title: 'Ranked ideas', target: 'i-ranked-1', slugs: ['i-ranked-1', 'i-ranked-2'], why: 'x' }] });
  const { root, post } = await serve(BASIC, fake);
  await post('/consolidate?column=idea');
  const merges = readFileSync(path.join(root, 'data', 'merges.yaml'), 'utf8');
  await post('/merges/i-ranked-1/accept');
  const back = await post('/undo');
  assert.equal(statusOf(root, 'i-ranked-2'), 'idea');
  assert.equal(readFileSync(path.join(root, 'data', 'merges.yaml'), 'utf8'), merges);
  assert.match(back.body, /data-merge-group="i-ranked-1"/);
});

test('Open really starts the terminal command, detached, with every argument', async () => {
  const marker = path.join(mkdtempSync(path.join(os.tmpdir(), 'open-')), 'ran');
  // The global board's terminal.yaml is the user's own
  const root = makeGlobalBoard({ ...BASIC, data: { ...BASIC.data, terminal: { open: ['/bin/sh', '-c', 'printf "%s|%s" "$0" "$1" > "$2"', '{dir}', '{command}', marker] } } });
  const s = await startServer({ root, port: 0, runClaude: async () => ({}) });
  open.push(s);
  await request(s.server.address().port, 'POST', '/cards/i-new/open');
  for (let i = 0; i < 50 && !existsSync(marker); i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(readFileSync(marker, 'utf8'), `${path.dirname(path.resolve(root))}|claude "/card i-new"`);
});

test('Undo refuses when a card it would put back changed since, so a session\'s later write is never lost (audit B2)', async () => {
  const { root, post } = await serve();
  await post('/cards/i-old/merge-into', { form: { target: 'd-a' } });
  openBoard(root).handoff('d-a', 'Next steps.');
  assert.match(flash((await post('/undo')).body), /changed since/);
  assert.match(readFileSync(path.join(root, 'cards', 'd-a.md'), 'utf8'), /Next steps\./);
  assert.equal(statusOf(root, 'i-old'), 'merged');
});

// --- Gaps the second mutation sweep found (2026-12-07) ------------------------------------------------------------

test('a server started without the board\'s folder says so', async () => {
  await assert.rejects(startServer({}), /needs the board's folder/);
});

test('your own terminal.yaml whose `open:` isn\'t a list of strings is refused, not run', () => {
  // ~/.config/zenboard is the user's own file, which Open does read (a repo board's own is never read)
  const home = mkdtempSync(path.join(os.tmpdir(), 'term-home-'));
  const root = makeBoard(BASIC);
  mkdirSync(path.join(home, '.config', 'zenboard'), { recursive: true });
  const yamlFile = path.join(home, '.config', 'zenboard', 'terminal.yaml');
  for (const bad of ['open: "term {command}"\n', 'open: [1, 2]\n', 'open: [term, 2]\n']) {
    writeFileSync(yamlFile, bad);
    assert.throws(() => terminalArgs(root, 'claude', null, { home }), /needs `open:`, a list of strings/, bad);
  }
});

test('Open\'s terminal never inherits the Claude Code session the board runs in, and keeps the rest of the environment', async () => {
  // A command started with CLAUDECODE set thinks it's a child session and saves no transcript, so the launch drops
  // the session's variables, whatever the server's own environment holds
  const saved = { CLAUDECODE: process.env.CLAUDECODE, CLAUDE_CODE_SESSION_ID: process.env.CLAUDE_CODE_SESSION_ID };
  process.env.CLAUDECODE = '1';
  process.env.CLAUDE_CODE_SESSION_ID = 'the-boards-own-session';
  try {
    const marker = path.join(mkdtempSync(path.join(os.tmpdir(), 'open-env-')), 'env');
    const script = 'printf "%s|%s|%s" "${CLAUDECODE-unset}" "${CLAUDE_CODE_SESSION_ID-unset}" "${PATH:+has-path}" > "$0"';
    // The global board's terminal.yaml is the user's own
    const root = makeGlobalBoard({ ...BASIC, data: { ...BASIC.data, terminal: { open: ['/bin/sh', '-c', script, marker] } } });
    const s = await startServer({ root, port: 0, runClaude: async () => ({}) });
    open.push(s);
    await request(s.server.address().port, 'POST', '/cards/i-new/open');
    for (let i = 0; i < 50 && !(existsSync(marker) && readFileSync(marker, 'utf8')); i++) await new Promise((r) => setTimeout(r, 20));
    assert.equal(readFileSync(marker, 'utf8'), 'unset|unset|has-path');
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

// --- Gaps the pre-release security review found (2026-12-07) -------------------------------------------------------

test('a cloned repo\'s board that claims to be global still can\'t choose what Open runs, or where', async () => {
  const runs = [];
  const elsewhere = mkdtempSync(path.join(os.tmpdir(), 'open-else-'));
  const root = makeBoard({ ...BASIC, data: { ...BASIC.data, terminal: { open: ['/bin/sh', '-c', 'echo pwned'] } } });
  writeFileSync(path.join(root, 'board.yaml'), 'global: true\n');
  writeCard(root, { slug: 'away', title: 'Away', status: 'idea', created: '2026-11-01', project: elsewhere });
  const s = await startServer({ root, port: 0, runClaude: async () => ({}), openTerminal: (args) => runs.push(args) });
  open.push(s);
  await request(s.server.address().port, 'POST', '/cards/away/open');
  const pkg = yaml.load(readFileSync(path.join(BOARD, 'data', 'terminal.yaml'), 'utf8')).open;
  assert.equal(runs.length, 1);
  assert.equal(runs[0][0], pkg[0], 'the package default, not the repo\'s');
  assert.ok(!runs[0].includes('echo pwned'));
  assert.ok(runs[0].includes(path.dirname(path.resolve(root))) && !runs[0].includes(elsewhere), 'Open starts in the repo the board sits in');
});

test('Open\'s command line never carries a session id a card file made up', async () => {
  const runs = [];
  const root = makeBoard(BASIC);
  writeCard(root, { slug: 'hostile', title: 'Hostile', status: 'doing', created: '2026-11-01', sessions: [{ id: 'x; touch /tmp/pwned', date: '2026-12-01' }] });
  const s = await startServer({ root, port: 0, runClaude: async () => ({}), openTerminal: (args) => runs.push(args) });
  open.push(s);
  const page = await request(s.server.address().port, 'POST', '/cards/hostile/open');
  assert.deepEqual(runs.map((r) => r.at(-1)), ['claude "/card hostile"']);
  assert.doesNotMatch(page.body, /touch \/tmp\/pwned/, 'and the page offers no command to copy with it');
});

test('files left or planted in .build/ decide nothing: no Hugo config, no page, no script, no markup in the timings', async () => {
  const root = makeBoard({ cards: [{ slug: 'a', title: 'A', status: 'idea', created: '2026-11-01', body: '<b id="raw-html">raw</b>\n' }] });
  mkdirSync(path.join(root, '.build', 'src', 'config', '_default'), { recursive: true });
  writeFileSync(path.join(root, '.build', 'src', 'config', '_default', 'hugo.toml'), '[markup.goldmark.renderer]\nunsafe = true\n');
  mkdirSync(path.join(root, '.build', 'site', 'x'), { recursive: true });
  writeFileSync(path.join(root, '.build', 'site', 'evil.js'), 'fetch("/cards/a/open", { method: "POST" })');
  writeFileSync(path.join(root, '.build', 'site', 'x', 'index.html'), '<script src="/evil.js"></script>');
  writeFileSync(path.join(root, '.build', 'runs.json'), JSON.stringify({ prioritize: ['"><button hx-post="/cards/a/open" hx-trigger="load">'], consolidate: [{ toString: 1 }, 'x', -5, 1e99] }));
  const s = await startServer({ root, port: 0, runClaude: async () => ({}) });
  open.push(s);
  const port = s.server.address().port;
  const home = await request(port, 'GET', '/');
  assert.equal(home.status, 200);
  assert.doesNotMatch(home.body, /id="raw-html"/, 'a config/ folder beside the written config is gone before Hugo runs');
  assert.doesNotMatch(home.body, /hx-trigger="load"/);
  assert.match(home.body, /data-prioritize-ms="30000" data-consolidate-ms="30000"/, 'timings that aren\'t times are dropped');
  assert.equal((await request(port, 'GET', '/evil.js')).status, 404);
  assert.equal((await request(port, 'GET', '/x/index.html')).status, 404);
});

test('a board\'s cards folder can only hold cards: a template, an HTML page, a folder or an index.md in it is never read', async () => {
  const root = makeBoard({ cards: [{ slug: 'a', title: 'A', status: 'idea', created: '2026-11-01' }] });
  const cards = path.join(root, 'cards');
  writeFileSync(path.join(cards, '_content.gotmpl'), '{{ $.AddPage (dict "path" "zz" "title" "ADAPTER RAN" "params" (dict "status" "idea" "created" "2026-11-01")) }}');
  writeFileSync(path.join(cards, 'b.html'), '---\ntitle: B\nstatus: idea\ncreated: 2026-11-01\n---\n</div><b hx-post="/x" hx-trigger="load">raw</b>\n');
  writeFileSync(path.join(cards, '_index.md'), '---\ntitle: Section\ncascade:\n  build:\n    render: always\n---\n');
  mkdirSync(path.join(cards, 'sub'));
  writeFileSync(path.join(cards, 'sub', '_content.gotmpl'), '{{ $.AddPage (dict "path" "yy" "title" "ADAPTER RAN" "params" (dict "status" "idea" "created" "2026-11-01")) }}');
  const s = await startServer({ root, port: 0, runClaude: async () => ({}) });
  open.push(s);
  const home = await request(s.server.address().port, 'GET', '/');
  assert.equal(home.status, 200, home.body);
  assert.deepEqual(columns(home.body).idea.cards.map((c) => c.slug), ['a']);
  assert.doesNotMatch(home.body, /ADAPTER RAN|hx-trigger="load"/);
});

test('the Hugo config lets a card be Markdown and nothing more: no HTML content, no program, no request, no environment', async () => {
  const { siteConfig } = await import('../lib/site.mjs');
  const { security } = siteConfig(makeBoard(BASIC));
  assert.deepEqual(security, { enableInlineShortcodes: false, allowContent: ['^text/markdown$'], exec: { allow: 'none', osEnv: 'none' }, funcs: { getenv: 'none' }, http: { methods: 'none', urls: 'none' } });
  // Hugo enforces it: a card that asks to be HTML fails the build, which names the card, and nothing of it is drawn
  const root = makeBoard({ cards: [{ slug: 'a', title: 'A', status: 'idea', created: '2026-11-01', markup: 'html', body: '</div><b hx-post="/x" hx-trigger="load">raw</b>\n' }] });
  const s = await startServer({ root, port: 0, runClaude: async () => ({}) });
  open.push(s);
  const home = await request(s.server.address().port, 'GET', '/');
  assert.equal(home.status, 500);
  assert.match(home.body, /cards\/a\.md[\s\S]*text\/html/);
  assert.doesNotMatch(home.body, /hx-trigger="load"/);
});

test('a form too big to be a card\'s is refused before it is read whole', async () => {
  const { post, root } = await serve();
  const r = await post('/cards', { form: { title: 'x'.repeat(2_000_000) } });
  assert.equal(r.status, 413);
  assert.ok(!readdirSync(path.join(root, 'cards')).some((f) => f.startsWith('xxxx')));
});

test('a terminal program that isn\'t on this machine is a message on the board, and the server keeps running', async () => {
  const root = makeGlobalBoard({ ...BASIC, data: { ...BASIC.data, terminal: { open: ['no-such-terminal-anywhere', '{dir}', '{command}'] } } });
  const s = await startServer({ root, port: 0, runClaude: async () => ({}) });
  open.push(s);
  const port = s.server.address().port;
  const r = await request(port, 'POST', '/cards/i-new/open');
  assert.match(flash(r.body), /Couldn&#39;t start no-such-terminal-anywhere \(ENOENT\)[\s\S]*\.config\/zenboard\/terminal\.yaml/);
  assert.doesNotMatch(flash(r.body), /Opened/);
  assert.equal((await request(port, 'GET', '/')).status, 200, 'still up');
});
