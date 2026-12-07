// Which plans in plans/ are done, in progress or stale (docs/plans.md "Status and tracking" owns the rules). A plan
// declares its status and card in its frontmatter; this reads them, its build order's steps and its card, and works out
// what no one declares: stale, a status its card or its steps disagree with, and paths a done plan names that are gone.
// It also reads the plain words a plan's page shows: the summary, each step's In short and Who, and the decisions.
// `card plans` prints it, `card check` fails on its problems, and plansData feeds the board's plan keys and plan pages
// (docs/board.md "Plans"). Tests: test/plans.test.mjs, test/plans-page.test.mjs.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { load } from 'js-yaml';

export const PLAN_STATUSES = ['draft', 'ready', 'building', 'done', 'dropped'];
export const CLOSED = ['done', 'dropped'];
const CLOSED_CARDS = ['done', 'dropped'];
export const STALE_DAYS = 14; // docs/plans.md "Status and tracking"
// Plans dated before this predate docs/plans.md: they're listed, never failed, until one is reopened
export const RULES_FROM = '2026-11-20';
// Plans dated before this predate the summary, In short, Who and decision fields: they aren't failed for missing them
export const FIELDS_FROM = '2026-11-22';
// A step's Who: (docs/plans.md "Build steps"), each with the words the plan's page shows
export const WHO = ['Claude', 'Me', 'Claude, I approve'];
const DAY_MS = 86_400_000;
const FRONTMATTER = /^---\n([\s\S]*?\n)?---\n([\s\S]*)$/;
const DATED = /^(\d{4}-\d{2}-\d{2})-/;
// A build step: "1a. **Not started: the extractor.** Read: ..." up to the next step or heading
// The state may hold a note in parentheses with its own colon: "Skipped (moved: see D2)"
const STEP = /^(\d+[a-z]?)\. \*\*((?:Done|Skipped) \([^)]*\)|[^:*,]+)[:,]?\s*([^*]*)\*\*/;
const DONE_STEP = /^(done|skipped)\b/i;
// The states a step in the standard style may have; anything else means the page can't draw its steps
const STEP_STATE = /^(?:Not started|In progress|(?:Done|Skipped)(?: \(.*\))?)$/;
// The labeled parts of a step, each running to the next label
const STEP_FIELDS = ['In short', 'Who', 'Read', 'Needs', 'Does', 'Done when'];
// A label may be bold, as in a sub-list: "- **Done when:** ..."
const FIELD_AT = new RegExp(`(?:^|\\s)(?:\\*\\*)?(${STEP_FIELDS.join('|')}):(?:\\*\\*)?\\s*`, 'g');
const DECISIONS = /^#{2,3} (?:\d+\.\s*)?Decisions\b.*$/m;
const DECISION_LIST = /^\*\*(Open|Settled)\*\*/;
const DECISION = /^- \*\*(?:D\d+[a-z]?\.\s*)?([^*]+?)\*\*\s*([\s\S]*)$/;
const BLOCKS = /\bBlocks:(?:\*\*)? (?:step (\d+[a-z]?)|(nothing))\.\s*$/i;
// A path a plan names in backticks: a folder, a slash, a file with an extension
const NAMED_PATH = /`([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+\.[a-z]{1,5})`/g;

const daysBetween = (from, to) => Math.floor((Date.parse(to) - Date.parse(from)) / DAY_MS);

/**
 * A step's labeled parts ("In short: ... Who: ..."), as { 'In short': '...', ... }, with spaces and line breaks squeezed and
 * a sub-list's next bullet marker left off the part before it.
 */
function stepFields(text) {
  const marks = [...text.matchAll(FIELD_AT)];
  return Object.fromEntries(marks.map((m, i) => [m[1], text.slice(m.index + m[0].length, marks[i + 1]?.index ?? text.length).replace(/\s+-\s*$/, '').replace(/\s+/g, ' ').trim()]));
}
/** The lines under the first heading `heading` matches, up to the next heading, or null when there's no such heading. */
function section(body, heading) {
  const start = body.search(heading);
  if (start < 0) return null;
  const rest = body.slice(start).split('\n').slice(1);
  const end = rest.findIndex((l) => /^#{1,3} /.test(l));
  return end < 0 ? rest : rest.slice(0, end);
}
const firstSentence = (s) => s?.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? s ?? null;

/**
 * The build order's steps, from "### Build order" to the next heading: [{ id, state, name, done, standard, inShort,
 * who, does, doesFirst, doneWhen, hasDoneWhen }]. `standard` is false for a state outside STEP_STATE; `who` is the
 * Who's first sentence, so prose may follow it; a missing part is null.
 */
export function readSteps(body) {
  const steps = [];
  let blank; // whether the line before was blank
  let open = false; // whether the next line may still belong to the last step
  for (const line of section(body, /^#{2,3} Build order\s*$/m) ?? []) {
    const m = line.match(STEP);
    if (m) {
      steps.push({ id: m[1], state: m[2].trim(), name: m[3].replace(/[.,]\s*$/, '').trim(), done: DONE_STEP.test(m[2].trim()), text: line });
      open = true;
    } else if (line.trim()) {
      // A step goes on over indented lines, and unindented ones right under it; a paragraph after a blank line ends it
      open &&= !blank || /^\s/.test(line);
      if (open) steps.at(-1).text += `\n${line}`;
    }
    blank = !line.trim();
  }
  return steps.map(({ text, ...s }) => {
    const f = stepFields(text);
    return { ...s, standard: STEP_STATE.test(s.state), inShort: f['In short'] || null, who: f.Who?.match(/^[^.]*/)[0].trim() || null, does: f.Does || null, doesFirst: firstSentence(f.Does) || null, doneWhen: f['Done when'] || null, hasDoneWhen: /Done when\b/.test(text) };
  });
}

/**
 * The plan's decisions, under a "## Decisions" heading in the **Open** and **Settled** lists (docs/plans.md "What a
 * plan holds"): { standard, open: [{ label, text, blocks }], settled: [{ label, text }] }. `label` is the bold part
 * without its "D1."; `blocks` the step id an open one holds up, 'nothing', or null when it doesn't say. A plan with no
 * Decisions section is standard with none; one whose section has no **Open** list isn't.
 */
export function readDecisions(body) {
  const lines = section(body, DECISIONS);
  if (!lines) return { standard: true, open: [], settled: [] };
  const lists = { Open: [], Settled: [] };
  let list = null;
  let fence = false;
  let sawOpen = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) fence = !fence;
    if (fence || /^\s*```/.test(line)) continue; // an example inside a fence isn't a decision
    const head = line.match(DECISION_LIST);
    if (head) {
      list = lists[head[1]];
      sawOpen ||= head[1] === 'Open';
    } else if (list && line.startsWith('- ')) list.push(line);
    else if (list?.length && /^\s+\S/.test(line)) list[list.length - 1] += ` ${line.trim()}`;
    else if (line.trim()) list = null; // prose after a list ends it
  }
  const parse = (line) => {
    const m = line.match(DECISION);
    return m ? { label: m[1].replace(/[.:]$/, '').trim(), text: m[2].trim() } : { label: line.slice(2).trim(), text: '' };
  };
  const open = lists.Open.filter((l) => !/^- None\.?$/i.test(l.trim())).map((l) => {
    const d = parse(l);
    const b = d.text.match(BLOCKS);
    return { ...d, blocks: b ? (b[1] ?? 'nothing') : null };
  });
  return { standard: sawOpen, open, settled: lists.Settled.map(parse) };
}

/** Git's last commit date for a file, or null when it has none (a new, uncommitted plan). */
export function gitLastChange(repo, file) {
  try {
    return execFileSync('git', ['log', '-1', '--format=%cs', '--', file], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

/**
 * What's waiting on you and the row of dots a plan's page draws (layouts/plans/single.html). `waiting`: a draft's
 * approval, then each open decision, as [{ label, blocks, approve? }] (blocks: a step id, 'nothing' or null). `row`:
 * each step as { kind: 'step', id, name, done, next }, after a { kind: 'decision', label } for each item waiting that
 * holds it up. A closed plan waits on nothing.
 */
function layout(status, steps, decisions, next) {
  if (CLOSED.includes(status)) return { waiting: [], row: steps.map((s) => ({ kind: 'step', id: s.id, name: s.name, done: s.done, next: false })) };
  const approve = status === 'draft' && steps.length ? [{ label: 'Approve the plan', blocks: steps[0].id, approve: true }] : [];
  const waiting = [...approve, ...decisions.open.map((d) => ({ label: d.label, blocks: d.blocks }))];
  const row = steps.flatMap((s) => [
    ...waiting.filter((w) => w.blocks === s.id).map((w) => ({ kind: 'decision', label: w.label })),
    { kind: 'step', id: s.id, name: s.name, done: s.done, next: s === next },
  ]);
  return { waiting, row };
}

/**
 * Every plan with its status, card and flags. `cards` is the board's list(); `lastChange(file)` a plan's last change
 * as YYYY-MM-DD (git's, by default), `today` today's date, `exists(p)` whether a repo path exists.
 */
export function readPlans(repo, { cards = [], today, lastChange = (f) => gitLastChange(repo, f), exists = (p) => existsSync(path.join(repo, p)) } = {}) {
  const dir = path.join(repo, 'plans');
  if (!existsSync(dir)) return [];
  const bySlug = new Map(cards.map((c) => [c.slug, c]));
  const resolve = (slug) => {
    let c = bySlug.get(slug);
    const seen = new Set(); // a loop of merges ends instead of spinning
    while (c?.front.status === 'merged' && !seen.has(c.slug)) {
      seen.add(c.slug);
      c = bySlug.get(c.front.merged_into);
    }
    return c;
  };
  return readdirSync(dir).filter((n) => n.endsWith('.md') && n !== 'CLAUDE.md').sort().map((name) => {
    const file = path.join('plans', name);
    const text = readFileSync(path.join(repo, file), 'utf8');
    const m = text.match(FRONTMATTER);
    let front = {};
    let problem = null;
    try {
      front = (m && load(m[1] ?? '')) || {};
    } catch (e) {
      problem = `frontmatter isn't valid YAML: ${e.reason ?? e.message}`;
    }
    const body = m ? m[2] : text;
    const title = body.match(/^# (.+)$/m)?.[1].trim() ?? name;
    const dated = name.match(DATED)?.[1] ?? null;
    const ruled = !dated || dated >= RULES_FROM;
    const fielded = !dated || dated >= FIELDS_FROM;
    const steps = readSteps(body);
    const decisions = readDecisions(body);
    const summary = typeof front.summary === 'string' && front.summary.trim() ? front.summary.trim() : null;
    const card = front.card ? resolve(front.card) : null;
    const status = front.status ?? null;
    // A card's dates are days or timestamps (moved): the day is what counts
    const cardActivity = card ? [card.front.moved, card.front.done, ...(card.front.sessions ?? []).map((s) => s.date)].filter(Boolean).map((d) => String(d).slice(0, 10)).sort().at(-1) : null;
    const changed = [lastChange(file) ?? today, cardActivity].filter(Boolean).sort().at(-1);

    const problems = problem ? [problem] : [];
    const flags = [];
    if (ruled) {
      if (!PLAN_STATUSES.includes(status)) problems.push(`needs status: one of ${PLAN_STATUSES.join(', ')}`);
      if (!front.card) problems.push('needs card: the slug of its board card');
      if (['ready', 'building'].includes(status)) {
        for (const s of steps.filter((x) => !x.hasDoneWhen)) problems.push(`build step ${s.id} has no "Done when"`);
        if (!steps.length) problems.push('has no "Build order" with numbered steps');
      }
    } else if (status && !PLAN_STATUSES.includes(status)) problems.push(`status "${status}" isn't one of ${PLAN_STATUSES.join(', ')}`);
    if (front.card && !card) problems.push(`card "${front.card}" isn't on the board`);
    if (fielded) {
      for (const s of steps.filter((x) => x.who && !WHO.includes(x.who))) problems.push(`build step ${s.id}'s Who: is "${s.who}", not one of ${WHO.map((w) => `"${w}"`).join(', ')}`);
      if (['ready', 'building'].includes(status)) {
        if (!summary) problems.push('needs summary: one sentence on what changes when it\'s done');
        for (const s of steps) {
          if (!s.inShort) problems.push(`build step ${s.id} has no "In short:"`);
          if (!s.who) problems.push(`build step ${s.id} has no "Who:"`);
        }
        if (!decisions.standard) problems.push('"Decisions" has no **Open** list');
        for (const d of decisions.open) {
          if (!d.blocks) problems.push(`open decision "${d.label}" doesn't end with "Blocks: step <id>." or "Blocks: nothing."`);
          else if (d.blocks !== 'nothing' && !steps.some((s) => s.id === d.blocks)) problems.push(`open decision "${d.label}" blocks step ${d.blocks}, which isn't in the build order`);
        }
      }
    }

    if (status && !CLOSED.includes(status) && changed && daysBetween(changed, today) > STALE_DAYS) flags.push(`stale: no change to it or its card for ${daysBetween(changed, today)} days`);
    if (card && status && CLOSED_CARDS.includes(card.front.status) !== CLOSED.includes(status)) flags.push(`its card is ${card.front.status} but the plan is ${status}`);
    if (status === 'done' && steps.some((s) => !s.done)) flags.push(`done, but step ${steps.find((s) => !s.done).id} isn't`);
    if (status === 'draft' && steps.some((s) => s.done)) flags.push('draft, but a step is done');
    const drift = status === 'done' ? [...new Set([...body.matchAll(NAMED_PATH)].map((x) => x[1]))].filter((p) => !exists(p)) : [];

    const next = steps.find((s) => !s.done) ?? null;
    const { waiting, row } = layout(status, steps, decisions, next);
    return { file, slug: path.basename(name, '.md'), title, status, card: front.card ?? null, cardSlug: card?.slug ?? null, cardStatus: card?.front.status ?? null, changed, ruled, fielded, summary, steps, stepsStandard: steps.length > 0 && steps.every((s) => s.standard), decisions, waiting, row, next, problems, flags, drift, body };
  });
}

// Hugo lowercases the keys of maps in a list, so the board's pages get them in snake case, as data/tools.json has them
const snake = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), v]));

/**
 * What the board draws (data/plans.json, which serve.mjs writes): readPlans in snake case, each body without its
 * title, which the plan's page shows as its h1 (layouts/plans/single.html).
 */
export function plansData(repo, options) {
  return readPlans(repo, options).map((p) => snake({ ...p, steps: p.steps.map(snake), next: p.next && snake(p.next), body: p.body.replace(/^\s*# .*\n+/, '') }));
}
