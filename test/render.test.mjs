// Usage: npm test. What Hugo draws from the cards, the ranking and flow.yaml, read from data- attributes
// so the look can change without breaking a test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { BASIC, BOARD, buildHtml, columns, makeBoard } from './fixture.mjs';

const flow = yaml.load(readFileSync(path.join(BOARD, 'data', 'flow.yaml'), 'utf8'));
const root = makeBoard(BASIC);
const html = buildHtml(root);
const cols = columns(html);
const slugs = (status) => cols[status].cards.map((c) => c.slug);
const card = (slug) => Object.values(cols).flatMap((c) => c.cards).find((c) => c.slug === slug);

test('the columns follow flow.yaml, in order', () => {
  assert.deepEqual(Object.keys(cols), flow.columns.map((c) => c.status));
});

test('every card sits in its status column', () => {
  for (const c of BASIC.cards.filter((x) => x.status !== 'dropped' && !x.slug.startsWith('done-'))) {
    assert.ok(slugs(c.status).includes(c.slug), `${c.slug} in ${c.status}`);
  }
});

test('ranked cards come first in ranking order, then unranked ones newest first', () => {
  assert.deepEqual(slugs('idea'), ['i-ranked-1', 'i-ranked-2', 'i-new', 'i-old']);
  assert.deepEqual(slugs('next'), ['n-two', 'n-one']);
  assert.deepEqual(slugs('doing'), ['d-b', 'd-a']);
});

test('the ranking\'s next card has the star, and only it', () => {
  const starred = Object.values(cols).flatMap((c) => c.cards).filter((c) => c.attrs.includes('data-star'));
  assert.deepEqual(starred.map((c) => c.slug), ['n-two']);
});

test('a ranked card shows why, and a suggested drop is marked', () => {
  assert.match(card('i-ranked-1').html, /Unblocks n-two/);
  assert.match(card('i-old').attrs, /data-drop/);
  assert.match(card('i-old').html, /Old and unrelated/);
});

test('each column shows how many cards it holds', () => {
  assert.match(cols.doing.attrs, /data-count="2"/);
  assert.match(cols.done.attrs, /data-count="12"/);
});

test('Waiting is sorted by date, no date last, and a passed date is marked ready', () => {
  assert.deepEqual(slugs('waiting'), ['w-past', 'w-future', 'w-nodate']);
  assert.match(card('w-past').attrs, /data-ready/);
  assert.doesNotMatch(card('w-future').attrs, /data-ready/);
  assert.match(card('w-nodate').html, /Gabe/);
});

test('Done shows only the newest, as many as flow.yaml says; the rest are on the page for search, hidden', () => {
  const shown = flow.columns.find((c) => c.status === 'done').shown;
  const visible = cols.done.cards.filter((c) => !c.attrs.includes('data-overflow'));
  assert.equal(visible.length, shown);
  assert.equal(visible[0].slug, 'done-12');
  assert.equal(slugs('done').length, 12, 'every Done card is on the page');
  assert.deepEqual(cols.done.cards.filter((c) => c.attrs.includes('data-overflow')).map((c) => c.slug), ['done-02', 'done-01']);
});

test('a dropped card is in no column, only in the Hidden list, with a Restore key', () => {
  assert.ok(!Object.values(cols).some((c) => c.cards.some((x) => x.slug === 'x-dropped')));
  const hidden = html.match(/<section[^>]*data-hidden-cards[\s\S]*?<\/section>/)[0];
  assert.match(hidden, /data-hidden-slug="x-dropped"[\s\S]*?Dropped card[\s\S]*?hx-post="\/cards\/x-dropped\/restore"/);
});

test('the key that moves a card to Doing says just that', () => {
  assert.match(card('n-one').html, />Move to Doing</);
  assert.doesNotMatch(html, />Start now</);
});

test('each card offers exactly its column\'s moves', () => {
  for (const col of flow.columns) {
    for (const c of cols[col.status].cards) assert.deepEqual(c.moves, col.moves.map((m) => m.to), c.slug);
  }
});

test('open cards copy their /card command, and each session its resume command', () => {
  assert.ok(card('i-new').copies.includes('claude "/card i-new"'));
  assert.ok(card('d-a').copies.includes('claude --resume 11111111-aaaa-4aaa-8aaa-111111111111'));
  assert.ok(card('d-a').copies.includes('claude --resume 22222222-bbbb-4bbb-8bbb-222222222222'));
  assert.ok(!card('done-12').copies.some((c) => c.includes('/card')));
});

test('a card with sessions offers Start fresh beside Open; a card with none needs only Open', () => {
  assert.ok(html.includes('hx-post="/cards/d-a/open?fresh"'));
  assert.ok(html.includes('hx-post="/cards/i-new/open"'));
  assert.ok(!html.includes('hx-post="/cards/i-new/open?fresh"'));
});

test('the ONE THING shows, and the ranking is stale while open cards are unranked', () => {
  assert.match(html, /Land 3 Claude setup clients/);
  assert.match(html, /data-stale/);
});

test('the ranking is fresh when every open card is ranked for the current ONE THING, stale once it changes', () => {
  const open = BASIC.cards.filter((c) => !['done', 'dropped'].includes(c.status)).map((c) => ({ slug: c.slug, why: 'x' }));
  const r = makeBoard({ ...BASIC, data: { ...BASIC.data, ranking: { ...BASIC.data.ranking, order: open } } });
  assert.doesNotMatch(buildHtml(r), /data-stale/);
  writeFileSync(path.join(r, 'data', 'one-thing.yaml'), 'text: Something else\nset: 2026-11-12\n');
  assert.match(buildHtml(r), /data-stale/);
  rmSync(r, { recursive: true });
});

test('a board with no ranking and no ONE THING still builds and asks for one', () => {
  const r = makeBoard({ cards: BASIC.cards.slice(0, 3) });
  const h = buildHtml(r);
  assert.equal(columns(h).idea.cards.length, 3);
  assert.match(h, /data-one-thing-empty/);
  rmSync(r, { recursive: true });
});

test('a note can\'t carry htmx or other attributes onto the page (review C0)', () => {
  const r = makeBoard({ cards: [{ slug: 'evil', title: 'Evil', status: 'idea', created: '2026-11-14',
    body: '## A {data-hx-get="/board.css" data-hx-trigger="load" hx-on:click="alert(1)"}\n\nText {.x data-hx-post="/x"}\n{data-hx-post="/y"}\n' }] });
  const h = buildHtml(r);
  const [, open, inner] = h.match(/(<div class="notes"[^>]*>)([\s\S]*?)<\/div>/);
  assert.match(open, /hx-disable/, 'htmx ignores everything inside the notes');
  assert.doesNotMatch(inner, /<[^>]+\s(data-)?hx-/, 'no attribute block reached the page');
  rmSync(r, { recursive: true });
});

test('a note quoting a Hugo shortcode builds and shows it as text (review C2)', async () => {
  const { openBoard } = await import('../lib/cards.mjs');
  const r = makeBoard();
  const board = openBoard(r);
  const slug = board.create('Quote', { body: 'Put {{< chart "costs" >}} under it, and {{% note %}}hi{{% /note %}}.\n' });
  board.handoff(slug, 'Next: add {{< graphic name="x" >}}.');
  const h = buildHtml(r);
  assert.match(h, /\{\{&lt; chart \S*costs\S* &gt;\}\}/);
  assert.match(h, /graphic name=/);
  rmSync(r, { recursive: true });
});

test('a card wears its label as a chip in the label\'s tint', () => {
  const r = makeBoard({ cards: [{ slug: 'l', title: 'L', status: 'idea', created: '2026-11-14', label: 'content' }, { slug: 'u', title: 'U', status: 'idea', created: '2026-11-14' }] });
  const h = buildHtml(r);
  const labels = yaml.load(readFileSync(path.join(BOARD, 'test', 'labels.fixture.yaml'), 'utf8'));
  const content = labels.labels.find((l) => l.key === 'content');
  assert.match(h, new RegExp(`data-label="content" data-tint="${content.tint}"[^>]*>${content.name.replace('&', '&amp;')}<`));
  assert.equal(columns(h).idea.cards.find((c) => c.slug === 'u').html.includes('data-label='), false, 'an unlabeled card shows no chip');
  rmSync(r, { recursive: true });
});

test('every column and key explains itself: a caption under each column, help on hover for each key (flow.yaml)', () => {
  for (const col of flow.columns) {
    assert.ok(col.help, `${col.status} has help in flow.yaml`);
    assert.match(cols[col.status].attrs + html, new RegExp(`data-column-help="${col.status}"[^>]*>${col.help.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^<]*<`));
    for (const m of col.moves) assert.ok(m.help, `${col.status} → ${m.to} has help`);
    for (const c of cols[col.status].cards) {
      for (const m of col.moves) assert.match(c.html, new RegExp(`title="${m.help.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll("'", '&#39;')}"[^>]*data-move="${m.to}"`), `${c.slug} ${m.to}`);
    }
  }
});

test('a date says what it means, and copy keys say what they copy', () => {
  assert.match(card('w-future').html, /Not before Jan 1/);
  assert.match(card('w-past').html, /Ready since Jan 1/);
  assert.match(card('i-new').html, />Copy start command</);
  assert.match(card('d-a').html, />Copy resume command</);
});

test('cards carry what the filter bar reads, and the bar has a chip per label', () => {
  const r = makeBoard({ cards: [{ slug: 'l', title: 'LinkedIn Señal post', status: 'waiting', created: '2026-11-14', label: 'marketing', waiting: 'The Client' }] });
  const h = buildHtml(r);
  const c = columns(h).waiting.cards[0];
  assert.match(c.attrs, /data-label="marketing"/);
  const search = c.attrs.match(/data-search="([^"]*)"/)[1].normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replaceAll('&amp;', '&');
  for (const part of ['linkedin senal post', 'the client']) assert.ok(search.includes(part), `${part} in "${search}"`);
  assert.ok(!search.includes('fiverr'), 'the label name stays out: the chips filter by label, so "fiverr" finds Fiverr cards only');
  const labels = yaml.load(readFileSync(path.join(BOARD, 'test', 'labels.fixture.yaml'), 'utf8'));
  for (const l of [...labels.labels, labels.other]) assert.match(h, new RegExp(`data-filter-label="${l.key}"`));
  assert.match(h, /<input[^>]*id="search"/);
  assert.match(h, /<script type="module" src="\/board\.js"/);
  rmSync(r, { recursive: true });
});

test('every open card can be merged into another: a Merge into… key, and the list of cards to pick from', () => {
  assert.match(card('i-new').html, /data-merge-into/);
  assert.doesNotMatch(card('done-12').html, /data-merge-into/);
  const list = html.match(/<datalist id="card-list">([\s\S]*?)<\/datalist>/)[1];
  assert.match(list, /value="d-a"[^>]*>Doing A</);
  assert.doesNotMatch(list, /done-12|x-dropped/);
});

test('moves animate: htmx swaps through a view transition, and each card has its own transition name', () => {
  assert.match(html, /<body[^>]*hx-swap="outerHTML transition:true"/);
  const names = Object.values(cols).flatMap((c) => c.cards).map((c) => c.attrs.match(/view-transition-name: *([\w-]+)/)?.[1]);
  assert.ok(names.every(Boolean), 'every card is named');
  assert.equal(new Set(names).size, names.length, 'no two cards share a name, or the browser skips the animation');
});

test('every column has its own Consolidate key', () => {
  for (const col of flow.columns) assert.match(cols[col.status].attrs + html.split(`data-column="${col.status}"`)[1].split('</section>')[0], new RegExp(`hx-post="/consolidate\\?column=${col.status}"`), col.status);
  assert.equal((html.match(/data-consolidate/g) || []).length, flow.columns.length, 'one per column, none at the top');
});

test('every card has an Open in Claude Code key, and each session its own', () => {
  assert.match(card('i-new').html, /hx-post="\/cards\/i-new\/open"[^>]*>Open in Claude Code</);
  assert.match(card('d-a').html, /hx-post="\/cards\/d-a\/open\?session=11111111-aaaa-4aaa-8aaa-111111111111"/);
  assert.match(card('done-12').html, /\/cards\/done-12\/open/);
});

// --- Gaps the independent test review found (2026-11-14) -----------------------------------------------------------

test('Doing follows the ranking, not just newest first', () => {
  const r = makeBoard({ ...BASIC, data: { ...BASIC.data, ranking: { ...BASIC.data.ranking, order: [{ slug: 'd-a', why: 'x' }, { slug: 'd-b', why: 'y' }] } } });
  assert.deepEqual(columns(buildHtml(r)).doing.cards.map((c) => c.slug), ['d-a', 'd-b']);
  rmSync(r, { recursive: true });
});

test('the stale note counts the open cards that aren\'t ranked', () => {
  const ranked = new Set(BASIC.data.ranking.order.map((o) => o.slug));
  const unranked = BASIC.cards.filter((c) => !['done', 'dropped'].includes(c.status) && !ranked.has(c.slug)).length;
  assert.match(html, new RegExp(`data-stale>${unranked} cards not ranked yet<`));
});

test('Waiting cards with no date come newest first; a column with one card offers no Consolidate', () => {
  const r = makeBoard({ cards: [
    { slug: 'w-old', title: 'Old', status: 'waiting', created: '2026-11-01', waiting: 'a' },
    { slug: 'w-new', title: 'New', status: 'waiting', created: '2026-11-10', waiting: 'b' },
    { slug: 'only', title: 'Only', status: 'next', created: '2026-11-10' },
  ] });
  const h = buildHtml(r);
  assert.deepEqual(columns(h).waiting.cards.map((c) => c.slug), ['w-new', 'w-old']);
  assert.doesNotMatch(h.split('data-column="next"')[1].split('</section>')[0], /data-consolidate/);
  rmSync(r, { recursive: true });
});

test('a merged card in the Hidden list names the card it went into', () => {
  const r = makeBoard({ cards: [{ slug: 'target', title: 'The Target', status: 'idea', created: '2026-11-10' }, { slug: 'gone', title: 'Gone', status: 'merged', created: '2026-11-10', merged_into: 'target' }] });
  assert.match(buildHtml(r), /data-hidden-slug="gone"[\s\S]*?merged into “The Target”/);
  rmSync(r, { recursive: true });
});
