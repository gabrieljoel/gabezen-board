// A throwaway board for tests: the package's default data files, with cards and data written from a spec. The pages
// come from the package through lib/site.mjs, as for a real board. Every test file builds from here, so a test never
// touches a real card.
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { writeSite } from '../lib/site.mjs';

export const BOARD = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// Every test runs with a throwaway home folder, so a real ~/.zenboard or ~/.config/zenboard on the machine running
// the tests can't change what they see (lib/terminal.mjs terminalFile reads both)
process.env.HOME = mkdtempSync(path.join(os.tmpdir(), 'zenboard-home-'));
const SKELETON = ['data/flow.yaml', 'data/terminal.yaml'];

const dump = (o) => yaml.dump(o, { schema: yaml.JSON_SCHEMA, lineWidth: -1 });

/** Writes one card file the way the core does: YAML frontmatter, then the body. */
export function writeCard(root, { slug, body = '', ...front }) {
  writeFileSync(path.join(root, 'cards', `${slug}.md`), `---\n${dump(front)}---\n${body}`);
}

/** A temp .claude/ folder with these files ({ 'skills/x/SKILL.md': text }), for the tools page. Returns its path. */
export function makeClaude(files) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tools-'));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
  }
  return dir;
}

/** A SKILL.md, a workflow file and the shapes this repo writes them in, for makeClaude. */
export const skillFile = (name, description, { hint, body = '' } = {}) =>
  `---\nname: ${name}\ndescription: ${description}\n${hint ? `argument-hint: "${hint}"\n` : ''}---\n\n${body}\n`;
export const workflowFile = (name, { description = `The ${name} workflow`, when = '', phases = [], comment = '', body = '' } = {}) =>
  `export const meta = {\n  name: '${name}',\n  description: '${description}',\n${when ? `  whenToUse: '${when}',\n` : ''}  phases: [${phases.map((p) => `{ title: '${p}' }`).join(', ')}],\n}\n\n${comment}\n\nconst opts = args ?? {}\n${body}\n`;

/** A temp board with these cards and data files ({ 'one-thing': {...}, ranking: {...} }). Returns its root. */
export function makeBoard({ cards = [], data = {} } = {}, root = null) {
  // A repo's board, in a home folder with no board and no terminal.yaml of its own (makeGlobalBoard passes its root)
  if (!root) {
    process.env.HOME = mkdtempSync(path.join(os.tmpdir(), 'zenboard-home-'));
    root = mkdtempSync(path.join(os.tmpdir(), 'board-test-'));
  }
  for (const f of SKELETON) cpSync(path.join(BOARD, f), path.join(root, f), { recursive: true });
  cpSync(path.join(BOARD, 'test', 'labels.fixture.yaml'), path.join(root, 'data', 'labels.yaml'));
  mkdirSync(path.join(root, 'cards'), { recursive: true });
  for (const c of cards) writeCard(root, c);
  for (const [name, value] of Object.entries(data)) writeFileSync(path.join(root, 'data', `${name}.yaml`), dump(value));
  return root;
}

/**
 * A temp global board: only ~/.zenboard is ever global (lib/projects.mjs boardConfig), so this makes a new throwaway
 * home folder, points HOME at it and builds the board there. Returns its root.
 */
export function makeGlobalBoard(spec) {
  process.env.HOME = mkdtempSync(path.join(os.tmpdir(), 'zenboard-home-'));
  const root = path.join(process.env.HOME, '.zenboard');
  mkdirSync(root);
  makeBoard(spec, root);
  writeFileSync(path.join(root, 'board.yaml'), 'global: true\nignore: []\n');
  return root;
}

/** Builds a temp board with Hugo and returns a page's HTML: the board, or `tools/index.html`. */
export function buildHtml(root, page = 'index.html') {
  const out = path.join(root, '.build', 'site');
  const run = spawnSync('hugo', ['--quiet', '--cleanDestinationDir', '-s', writeSite(root), '-d', out], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`hugo failed: ${run.stderr}${run.stdout}`);
  return spawnSync('cat', [path.join(out, page)], { encoding: 'utf8' }).stdout;
}

/** The columns in page order: { status: { attrs, cards: [{ slug, attrs, moves, copies, html }] } }. */
export function columns(html) {
  const out = {};
  for (const [, open, status, inner] of html.matchAll(/(<section[^>]*data-column="([a-z]+)"[^>]*>)([\s\S]*?)<\/section>/g)) {
    const cards = [...inner.matchAll(/<article([^>]*)>([\s\S]*?)<\/article>/g)].map(([whole, attrs, body]) => ({
      slug: attrs.match(/data-slug="([^"]+)"/)[1],
      attrs,
      moves: [...body.matchAll(/data-move="([a-z]+)"/g)].map((m) => m[1]),
      copies: [...body.matchAll(/data-copy=(?:"([^"]+)"|'([^']+)')/g)].map((m) => (m[1] ?? m[2]).replaceAll('&#34;', '"').replaceAll('&quot;', '"')),
      html: whole,
    }));
    out[status] = { attrs: open, cards };
  }
  return out;
}

// The board most tests start from: every status, ranked and unranked cards, Waiting with past, future and no date,
// 12 Done cards (more than the column shows) and a dropped one.
const done = Array.from({ length: 12 }, (_, i) => {
  const n = String(i + 1).padStart(2, '0');
  return { slug: `done-${n}`, title: `Done ${n}`, status: 'done', created: '2026-09-01', done: `2026-10-${n}` };
});
export const BASIC = {
  cards: [
    { slug: 'i-ranked-1', title: 'Ranked idea one', status: 'idea', created: '2026-11-02', body: 'The first idea.\n' },
    { slug: 'i-ranked-2', title: 'Ranked idea two', status: 'idea', created: '2026-11-03' },
    { slug: 'i-new', title: 'New idea', status: 'idea', created: '2026-11-10' },
    { slug: 'i-old', title: 'Old idea', status: 'idea', created: '2026-01-01' },
    { slug: 'n-one', title: 'Next one', status: 'next', created: '2026-11-04' },
    { slug: 'n-two', title: 'Next two', status: 'next', created: '2026-11-05' },
    { slug: 'd-a', title: 'Doing A', status: 'doing', created: '2026-11-06',
      sessions: [{ id: '11111111-aaaa-4aaa-8aaa-111111111111', date: '2026-11-06', note: 'first' }, { id: '22222222-bbbb-4bbb-8bbb-222222222222', date: '2026-11-07' }] },
    { slug: 'd-b', title: 'Doing B', status: 'doing', created: '2026-11-07' },
    { slug: 'w-future', title: 'Waiting future', status: 'waiting', created: '2026-11-01', waiting: 'a reply', after: '2099-01-01' },
    { slug: 'w-past', title: 'Waiting past', status: 'waiting', created: '2026-11-01', waiting: 'a date', after: '2020-01-01' },
    { slug: 'w-nodate', title: 'Waiting no date', status: 'waiting', created: '2026-11-01', waiting: 'Gabe' },
    ...done,
    { slug: 'x-dropped', title: 'Dropped card', status: 'dropped', created: '2026-11-01' },
  ],
  data: {
    'one-thing': { text: 'Land 3 Claude setup clients', set: '2026-11-01' },
    ranking: {
      date: '2026-11-10', one_thing: 'Land 3 Claude setup clients', next: 'n-two',
      order: [
        { slug: 'n-two', why: 'Closest to a client' }, { slug: 'i-ranked-1', why: 'Unblocks n-two' },
        { slug: 'i-ranked-2', why: 'Nice to have' }, { slug: 'd-b', why: 'Half done' }, { slug: 'd-a', why: 'Slow' },
        { slug: 'gone', why: 'A card that no longer exists' },
      ],
      drop: [{ slug: 'i-old', why: 'Old and unrelated' }],
    },
  },
};
