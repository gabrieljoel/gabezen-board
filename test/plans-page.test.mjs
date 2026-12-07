// Usage: npm test. What the board draws from data/plans.json (lib/plans.mjs plansData): a card's plan key,
// the Plans chip's kind, the plans to set up, and a plan's own page; and what the server does with /plans/<slug>/.
// Read from data- attributes and links, so the look can change without breaking a test.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openBoard } from '../lib/cards.mjs';
import { plansData } from '../lib/plans.mjs';
import { startServer } from '../serve.mjs';
import { buildHtml, makeBoard } from './fixture.mjs';

const TODAY = '2026-11-20';
const CARDS = [
  { slug: 'store', title: 'Build the store', status: 'doing', created: '2026-11-19' },
  { slug: 'plain', title: 'A card with no plan', status: 'next', created: '2026-11-19' },
  { slug: 'drafted', title: 'Draw the page', status: 'doing', created: '2026-11-19' },
  { slug: 'shipped', title: 'Ship the store', status: 'done', created: '2026-11-19' },
  { slug: 'older', title: 'An older plan', status: 'next', created: '2026-11-19' },
];
// A step in the new style (docs/plans.md "Build steps")
const STEP = (id, state, who = 'Claude', more = '') => `${id}. **${state}: step ${id} name.** In short: do ${id}. Who: ${who}. Does: it does ${id}. More.${more} Done when: ${id} passes.`;
const PLANS = {
  '2026-11-20-store.md': `---\nstatus: building\ncard: store\n---\n# The store\n\nGoal: one store.\n\n## Build order\n\n1. **Done (abc123): the checker.** Done when: tests pass.\n2. **Not started: the extractor.** Done when: it runs.\n`,
  '2026-11-20-orphan.md': '# An orphan plan\n\nNo front matter yet.\n',
  // A draft: Approve the plan before step 1, a decision before step 2, one that blocks nothing, a step with no In short
  // or Who, and a Who outside the three
  '2026-11-20-draft.md': `---\nstatus: draft\ncard: drafted\nsummary: "The page shows where a plan stands."\n---\n# The draft\n\n## Decisions\n\n**Open**\n- **D2. Test the tab?** Fifteen minutes. Blocks: step 2.\n- **D3. Keep the fold?** Either way. Blocks: nothing.\n\n**Settled**\n- **D1. Use the dots.** Gabe liked them.\n\n## Build order\n\n${[
    STEP('1', 'Not started'), STEP('2', 'Not started', 'Claude, I approve'), '3. **Not started: step 3 name.** Does: writes the docs. Then more. Done when: docs pass.', STEP('4', 'Not started', 'Gabe and Claude'),
  ].join('\n')}\n`,
  // Done, with a path that's gone; every step done
  '2026-11-20-shipped.md': `---\nstatus: done\ncard: shipped\nsummary: "The store shipped."\n---\n# The shipped plan\n\nUses \`scripts/gone.mjs\`.\n\n## Build order\n\n${STEP('1', 'Done (abc)')}\n${STEP('2', 'Skipped (not needed)')}\n`,
  // Dropped with a step not done: it still gets its card
  '2026-11-20-gaveup.md': `---\nstatus: dropped\ncard: shipped\n---\n# Given up\n\n## Build order\n\n${STEP('1', 'Done (abc)')}\n${STEP('2', 'Not started')}\n`,
  // A draft whose decisions are in its own style: the approval waits, and the box says the decisions aren't read
  '2026-11-20-olddraft.md': `---\nstatus: draft\ncard: drafted\n---\n# Old draft\n\n## Decisions for Gabe\n\n1. Pick a name.\n\n## Build order\n\n${STEP('1', 'Not started')}\n`,
  // Its own style: phases for steps, decisions with no **Open** list
  '2026-11-20-older.md': `---\nstatus: building\ncard: older\n---\n# The older plan\n\n## Decisions for Gabe\n\n1. Pick a name.\n\n## Build order\n\n1. **Phase one: the start.** Done when: x.\n`,
};

/** A temp repo with a plans/ folder of these files. */
function makeRepo(files) {
  const repo = mkdtempSync(path.join(os.tmpdir(), 'plans-repo-'));
  mkdirSync(path.join(repo, 'plans'));
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(repo, 'plans', name), text);
  return repo;
}
const repo = makeRepo(PLANS);
const root = makeBoard({ cards: CARDS });
const data = plansData(repo, { cards: openBoard(root).list(), today: TODAY, lastChange: () => TODAY, exists: (p) => p !== 'scripts/gone.mjs' });
writeFileSync(path.join(root, 'data', 'plans.json'), JSON.stringify({ plans: data }));
const board = buildHtml(root);
const card = (slug) => board.match(new RegExp(`<article class="card" id="card-${slug}"[\\s\\S]*?</article>`))[0];

test('plansData gives the board snake-case keys, the card a merge ends on, and the body without its title', () => {
  const store = data.find((p) => p.slug === '2026-11-20-store');
  assert.equal(store.card_slug, 'store');
  assert.equal(store.steps[0].has_done_when, true);
  assert.ok(!('cardSlug' in store), 'Hugo would lowercase a camel-case key');
  assert.match(store.body, /^Goal: one store\./);
});

const key = (slug, plan) => card(slug).match(new RegExp(`<a class="plan-key" href="/plans/${plan}/"[\\s\\S]*?</a>`))[0];
const dots = (html) => [...html.matchAll(/data-dot="(\w+)"/g)].map((m) => m[1]);

test('a card with a plan wears the plan kind and a key to its page: status, a dot per step, the next one on hover', () => {
  assert.match(card('store'), /data-kind="plan"/);
  const k = key('store', '2026-11-20-store');
  assert.match(k, /data-plan-status="building"/);
  assert.match(k, />Building</);
  assert.match(k, /data-plan-progress="1\/2"/);
  assert.deepEqual(dots(k), ['done', 'next']);
  assert.match(k, /Next: step 2, the extractor/);
  assert.doesNotMatch(k, /data-plan-waiting-mark/, 'nothing is waiting on you');
});

test('the key says "waiting on you" when the page\'s box has anything in it, and never for a done plan', () => {
  assert.deepEqual(dots(key('drafted', '2026-11-20-draft')), ['next', 'todo', 'todo', 'todo']);
  assert.match(key('drafted', '2026-11-20-draft'), /data-plan-waiting-mark/);
  assert.deepEqual(dots(key('shipped', '2026-11-20-shipped')), ['done', 'done']);
  assert.doesNotMatch(key('shipped', '2026-11-20-shipped'), /data-plan-waiting-mark/);
  assert.doesNotMatch(key('older', '2026-11-20-older'), /data-plan-waiting-mark/, 'decisions not in the new style aren\'t counted as waiting');
});

test('a card with no plan has no key and the card kind, so the Plans chip hides it', () => {
  assert.match(card('plain'), /data-kind="card"/);
  assert.doesNotMatch(card('plain'), /plan-key/);
  assert.match(board, /data-filter-kind="plan"/);
});

test('a plan with no card is listed to set up, linking its page', () => {
  const loose = board.match(/<section class="loose-plans" data-loose-plans>[\s\S]*?<\/section>/)[0];
  assert.match(loose, /href="\/plans\/2026-11-20-orphan\/">An orphan plan/);
  assert.doesNotMatch(loose, /2026-11-20-store/);
});

const pages = {};
const page = (slug) => (pages[slug] ??= buildHtml(root, `plans/${slug}/index.html`));
const row = (html) => [...html.match(/<ol [^>]*data-plan-row[\s\S]*?<\/ol>/)[0].matchAll(/<li [^>]*?data-row="(\w+)"(?: data-step="(\w+)")?([^>]*)>[\s\S]*?<span class="row-label"[^>]*>([^<]*)</g)]
  .map((m) => [m[1], m[2] ?? '', m[3].includes('data-done') ? 'done' : m[3].includes('data-next') ? 'next' : '', m[4]]);
const between = (html, from, to = '</') => html.slice(html.indexOf(from)).slice(0, html.slice(html.indexOf(from)).indexOf(to, from.length));

test('a plan\'s page: its card, the row with the next step marked (names capitalized), then the plan once titled, folded', () => {
  const p = page('2026-11-20-store');
  assert.match(p, /<a href="\/#card-store">Build the store<\/a>/);
  assert.deepEqual(row(p), [['step', '1', 'done', 'The checker'], ['step', '2', 'next', 'The extractor']]);
  assert.match(p, /data-plan-next="2"/);
  assert.match(p, /data-step-card="1" data-done="">/);
  assert.doesNotMatch(p, /data-step-card="2"/, 'the next step is the Up next card, not a small one');
  assert.match(p, /Goal: one store\./);
  assert.match(p, /<details class="plan-full" data-plan-full>/, 'the whole plan is one click away');
  assert.equal(p.match(/The store/g).length, 2, 'the <title> and the h1, not the plan\'s own heading again');
});

test('a draft\'s row: Approve the plan before step 1, each decision before the step it holds up', () => {
  assert.deepEqual(row(page('2026-11-20-draft')), [
    ['decision', '', '', 'Approve the plan'], ['step', '1', 'next', 'Step 1 name'], ['decision', '', '', 'Test the tab?'],
    ['step', '2', '', 'Step 2 name'], ['step', '3', '', 'Step 3 name'], ['step', '4', '', 'Step 4 name'],
  ]);
});

test('the page\'s header: the status badge, the card and its column, the summary', () => {
  const p = page('2026-11-20-draft');
  assert.match(p, /data-plan-status="draft">Draft</);
  assert.match(p, /<a href="\/#card-drafted">Draw the page<\/a> · in Doing/);
  assert.match(p, /data-plan-summary>The page shows where a plan stands\.</);
  assert.doesNotMatch(page('2026-11-20-store'), /data-plan-summary/, 'no summary, no empty line');
});

test('Up next: the step\'s In short, Done when and a key that copies /card <slug>', () => {
  const next = between(page('2026-11-20-draft'), 'data-plan-next="1"', '</section>');
  assert.match(next, /Up next · Step 1 \(1 of 4\)/);
  assert.match(next, /Claude does it</);
  assert.match(next, /<p>Do 1\.<\/p>/);
  assert.match(next, /Done when: 1 passes\./);
  assert.match(next, /data-copy="\/card drafted"/);
});

test('step cards: who does it in words, the first sentence of Does with no In short, only "Step N" with no Who', () => {
  const p = page('2026-11-20-draft');
  assert.match(between(p, 'data-step-card="2"', '</li>'), /Claude does it, you approve/);
  const three = between(p, 'data-step-card="3"', '</li>');
  assert.match(three, /data-step-bar><span>Step 3<\/span><\/p>/);
  assert.match(three, /<p>Writes the docs\.<\/p>/);
  assert.match(between(p, 'data-step-card="4"', '</li>'), /<span>Gabe and Claude<\/span>/, 'an unknown Who shows as written');
  assert.match(between(page('2026-11-20-shipped'), 'data-step-card="1"', '</li>'), /Done ✓/);
});

test('the waiting box: what\'s open, nothing, or decisions not in the new style', () => {
  const waiting = (slug) => between(page(slug), 'data-plan-waiting=', '</aside>');
  const draft = waiting('2026-11-20-draft');
  assert.match(draft, /data-plan-waiting="items"/);
  assert.match(draft, /<b>Approve the plan<\/b> so step 1 can start/);
  assert.match(draft, /<b>Test the tab\?<\/b> <span class="muted">Blocks step 2/);
  assert.match(draft, /<b>Keep the fold\?<\/b> <span class="muted">Blocks nothing/);
  assert.match(waiting('2026-11-20-store'), /data-plan-waiting="none"[\s\S]*Nothing is waiting on you/);
  const older = waiting('2026-11-20-older');
  assert.match(older, /data-plan-waiting="old"[\s\S]*aren't in the new style yet; read them in the full plan/);
  assert.doesNotMatch(older, /Nothing is waiting/);
  const mixed = waiting('2026-11-20-olddraft');
  assert.match(mixed, /data-plan-waiting="items"[\s\S]*<b>Approve the plan<\/b> so step 1 can start[\s\S]*aren't in the new style yet; read them in the full plan/);
  assert.doesNotMatch(mixed, /Nothing is waiting/);
});

test('settled decisions are chips; problems and flags sit under the header', () => {
  assert.match(between(page('2026-11-20-draft'), 'data-plan-decided', '</div>'), /<li title="Gabe liked them\."><span aria-hidden="true">✓<\/span> Use the dots<\/li>/);
  const orphan = page('2026-11-20-orphan');
  assert.match(orphan, /data-plan-alert>\s*<ul data-plan-problems><li>needs status: one of draft, ready, building, done, dropped<\/li><li>needs card: the slug of its board card<\/li><\/ul>/);
  assert.ok(orphan.indexOf('data-plan-alert') < orphan.indexOf('data-plan-full'), 'above the plan');
  assert.doesNotMatch(page('2026-11-20-draft'), /data-plan-alert/, 'no box when nothing is wrong');
});

test('a done plan: Done, every step done, no Up next or waiting box, the missing paths, the whole plan open', () => {
  const p = page('2026-11-20-shipped');
  assert.match(p, /data-plan-status="done">Done</);
  assert.deepEqual(row(p).map((r) => r[2]), ['done', 'done']);
  assert.match(p, /data-plan-summary>The store shipped\.</);
  assert.doesNotMatch(p, /data-plan-next|data-plan-waiting=/);
  assert.match(p, /data-plan-drift>[\s\S]*<code>scripts\/gone\.mjs<\/code>/);
  assert.match(p, /data-plan-full open>/);
});

test('a dropped plan: no Up next, so a step not done still gets its card', () => {
  const p = page('2026-11-20-gaveup');
  assert.doesNotMatch(p, /data-plan-next/);
  assert.match(p, /data-step-card="1" data-done=""/);
  assert.match(p, /data-step-card="2">/);
});

test('steps the board can\'t read: no row, the line saying so, the whole plan open', () => {
  const p = page('2026-11-20-older');
  assert.doesNotMatch(p, /data-plan-row|data-plan-next|data-step-card/);
  assert.match(p, /data-plan-old-steps>This plan's steps aren't in the new style yet</);
  assert.match(p, /data-plan-full open>/);
  assert.doesNotMatch(page('2026-11-20-orphan'), /data-plan-row/, 'no build order at all');
});

// The server: /plans/<slug>/ writes data/plans.json from the repo it's given and serves the plan's page
function get(port, pathname) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: pathname, headers: { host: `localhost:${port}` } }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    }).on('error', reject);
  });
}
const open = [];
after(() => Promise.all(open.map((s) => s.close())));

test('/plans/<slug>/ serves a plan\'s page, and anything else under /plans/ is not found', async () => {
  const s = await startServer({ root: makeBoard({ cards: CARDS }), port: 0, plans: makeRepo(PLANS) });
  open.push(s);
  const { port } = s.server.address();
  const served = await get(port, '/plans/2026-11-20-store/');
  assert.equal(served.status, 200);
  assert.match(served.body, /the extractor/);
  assert.equal((await get(port, '/plans/2026-11-20-store')).status, 200, 'without the slash too');
  assert.equal((await get(port, '/plans/nope/')).status, 404);
  assert.equal((await get(port, '/plans/..%2F..%2Fetc/')).status, 404);
  assert.match((await get(port, '/')).body, /href="\/plans\/2026-11-20-store\/"/, 'the board page writes the plans too');
});

test('an unchanged load leaves data/plans.json alone, so nothing rebuilds; a changed plan rewrites it', async () => {
  const r = makeBoard({ cards: CARDS });
  const plans = makeRepo(PLANS);
  const s = await startServer({ root: r, port: 0, plans });
  open.push(s);
  const { port } = s.server.address();
  const file = path.join(r, 'data', 'plans.json');
  await get(port, '/');
  const old = Date.now() / 1000 - 60;
  utimesSync(file, old, old);
  const before = statSync(file).mtimeMs;
  await get(port, '/');
  assert.equal(statSync(file).mtimeMs, before);
  writeFileSync(path.join(plans, 'plans', '2026-11-20-orphan.md'), '# A renamed orphan\n');
  await get(port, '/');
  assert.match(readFileSync(file, 'utf8'), /A renamed orphan/);
});
