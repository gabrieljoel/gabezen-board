// Usage: npm test. The plan tracker (lib/plans.mjs, rules in docs/plans.md "Status and tracking"): plans
// written to a temp repo, with cards passed in the shape the board's list() returns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { FIELDS_FROM, gitLastChange, readDecisions, readPlans, readSteps, RULES_FROM, STALE_DAYS, WHO } from '../lib/plans.mjs';

const TODAY = '2026-12-31';
const NEW = '2026-11-21'; // dated after RULES_FROM, before FIELDS_FROM: held to the status and card rules only
const OLD = '2026-10-01'; // before both
const FIELDED = '2026-12-01'; // after FIELDS_FROM: also needs a summary, In short, Who and decisions in the new style

function repo(plans) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'plans-'));
  mkdirSync(path.join(dir, 'plans'));
  writeFileSync(path.join(dir, 'plans', 'CLAUDE.md'), '# Plans\n');
  for (const [name, text] of Object.entries(plans)) writeFileSync(path.join(dir, 'plans', name), text);
  return dir;
}
const plan = (front, body = '') => `${front ? `---\n${front}\n---\n` : ''}# A plan\n\n${body}`;
const ORDER = (...steps) => `## 9. Build\n\n### Build order\n\n**Every step** passes the suites.\n\n${steps.join('\n')}\n\n## 10. History\n\n1. **Done: not a step.**\n`;
const card = (slug, status, extra = {}) => ({ slug, front: { title: slug, status, ...extra } });
const read = (plans, { cards = [card('c', 'doing')], changed = TODAY, exists = () => true } = {}) =>
  readPlans(repo(plans), { cards, today: TODAY, lastChange: () => changed, exists });
const one = (...args) => read(...args)[0];

test('the dates in this test sit either side of RULES_FROM and FIELDS_FROM', () => {
  assert.ok(OLD < RULES_FROM && RULES_FROM <= NEW && NEW < FIELDS_FROM && FIELDS_FROM <= FIELDED);
});

test('build steps: state, name, done and "Done when", only under "Build order"', () => {
  const steps = readSteps(ORDER(
    '0. **Done (a1b2c3d): scan.** Done when: the scan is on the card.',
    '1a. **Not started, and only if decision 4 keeps it: the backfill.** Read: section 8.',
    '   Done when: textdiff is empty.',
    '8. **Not started: verify the build,** before the card closes.',
    '   - **Gates:** check:deploy',
  ));
  assert.deepEqual(steps.map((s) => [s.id, s.state, s.name, s.done, s.hasDoneWhen]), [
    ['0', 'Done (a1b2c3d)', 'scan', true, true],
    ['1a', 'Not started', 'and only if decision 4 keeps it: the backfill', false, true],
    ['8', 'Not started', 'verify the build', false, false],
  ]);
  assert.deepEqual(readSteps('## Steps\n\n1. **Done: x.**\n'), [], 'no Build order heading, no steps');
  assert.deepEqual(readSteps('### Build order\n1. **Done: x.**\n2. **Not started: y.**').map((s) => s.id), ['1', '2'], 'at the very top, steps right under it');
  assert.deepEqual(readSteps('### Build order\n## Next\n\n1. **Done: x.**'), [], 'a heading right after it ends it');
});

test('a plan dated after the rules needs a status and a card on the board', () => {
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('') }).problems, ['needs status: one of draft, ready, building, done, dropped', 'needs card: the slug of its board card']);
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: draft\ncard: gone') }).problems, ['card "gone" isn\'t on the board']);
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: draft\ncard: c') }).problems, []);
  assert.match(one({ [`${NEW}-x.md`]: plan('status: [') }).problems[0], /frontmatter isn't valid YAML/);
});

test('a ready or building plan needs a build order, and every step a "Done when"', () => {
  const steps = ORDER('0. **Done (abc): one.** Done when: x.', '1. **Not started: two.** Read: y.');
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: ready\ncard: c', steps) }).problems, ['build step 1 has no "Done when"']);
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: building\ncard: c', 'No order.') }).problems, ['has no "Build order" with numbered steps']);
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: draft\ncard: c', steps) }).problems, [], 'a draft may still be missing them');
});

test('a plan dated on RULES_FROM is held to the rules', () => {
  assert.equal(one({ [`${RULES_FROM}-x.md`]: plan('') }).ruled, true);
});

test('a plan from before the rules is listed, never failed, unless its status is unknown', () => {
  const p = one({ [`${OLD}-x.md`]: plan('') });
  assert.equal(p.ruled, false);
  assert.deepEqual(p.problems, []);
  assert.deepEqual(one({ [`${OLD}-x.md`]: plan('status: finished') }).problems, ['status "finished" isn\'t one of draft, ready, building, done, dropped']);
});

test('stale: an open plan neither it nor its card has changed for more than STALE_DAYS', () => {
  const ago = (days) => new Date(Date.parse(TODAY) - days * 86_400_000).toISOString().slice(0, 10);
  const open = { [`${NEW}-x.md`]: plan('status: building\ncard: c') };
  assert.deepEqual(one(open, { changed: ago(STALE_DAYS) }).flags, [], 'exactly STALE_DAYS is not stale yet');
  assert.deepEqual(one(open, { changed: ago(STALE_DAYS + 1) }).flags, [`stale: no change to it or its card for ${STALE_DAYS + 1} days`]);
  const busyCard = [card('c', 'doing', { sessions: [{ id: 's', date: ago(1) }] })];
  assert.deepEqual(one(open, { changed: ago(60), cards: busyCard }).flags, [], 'a recent session on its card keeps it fresh');
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: done\ncard: c') }, { changed: ago(60), cards: [card('c', 'done')] }).flags, [], 'a done plan is never stale');
});

test('flags: a status its card or its steps disagree with', () => {
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: building\ncard: c') }, { cards: [card('c', 'done')] }).flags, ['its card is done but the plan is building']);
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: done\ncard: c') }, { cards: [card('c', 'doing')] }).flags, ['its card is doing but the plan is done']);
  const steps = ORDER('0. **Done (abc): one.** Done when: x.', '1. **Not started: two.** Done when: y.');
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: done\ncard: c', steps) }, { cards: [card('c', 'done')] }).flags, ['done, but step 1 isn\'t']);
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: draft\ncard: c', steps) }).flags, ['draft, but a step is done']);
  const allDone = ORDER('0. **Done (abc): one.** Done when: x.', '1. **Skipped (not needed): two.** Done when: y.');
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: done\ncard: c', allDone) }, { cards: [card('c', 'done')] }).flags, [], 'Done and Skipped steps finish a plan');
});

test('git gives a committed plan its last commit date, and an uncommitted one none', () => {
  const dir = repo({ [`${NEW}-x.md`]: plan('status: draft') });
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'ignore', env: { ...process.env, GIT_COMMITTER_DATE: '2026-12-02T12:00:00', GIT_AUTHOR_DATE: '2026-12-02T12:00:00' } });
  git('init', '-q');
  git('add', `plans/${NEW}-x.md`);
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x');
  assert.equal(gitLastChange(dir, `plans/${NEW}-x.md`), '2026-12-02');
  assert.equal(gitLastChange(dir, 'docs/plans.md'), null);
});

test('a loop of merged cards ends with no card', () => {
  const p = one({ [`${NEW}-x.md`]: plan('status: draft\ncard: a') }, { cards: [card('a', 'merged', { merged_into: 'b' }), card('b', 'merged', { merged_into: 'a' })] });
  assert.equal(p.cardStatus, 'merged');
});

test('a merged card resolves to the card it went into', () => {
  const p = one({ [`${NEW}-x.md`]: plan('status: draft\ncard: old') }, { cards: [card('old', 'merged', { merged_into: 'c' }), card('c', 'doing')] });
  assert.deepEqual([p.problems, p.cardStatus], [[], 'doing']);
});

test('drift: paths a done plan names that are gone, and only for a done plan', () => {
  const body = 'Uses `scripts/a.mjs`, `lib/b.mjs` and `scripts/a.mjs` again; not `README` or `npm run x`.';
  const exists = (p) => p === 'lib/b.mjs';
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: done\ncard: c', body) }, { cards: [card('c', 'done')], exists }).drift, ['scripts/a.mjs']);
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: building\ncard: c', body) }, { exists }).drift, []);
});

test('next step, title, and docs/plans.md is not a plan', () => {
  const plans = read({ [`${NEW}-x.md`]: plan('status: building\ncard: c', ORDER('0. **Done (abc): one.** Done when: x.', '1. **In progress: two.** Done when: y.')) });
  assert.equal(plans.length, 1);
  assert.deepEqual([plans[0].title, plans[0].next.id, plans[0].next.name], ['A plan', '1', 'two']);
});

// A step in the new style (docs/plans.md "Build steps"), and a plan with every new field
const STEP = (id, state, who = 'Claude') => `${id}. **${state}: step ${id}.** In short: do ${id}. Who: ${who}. Read: x. Does: it does ${id}. Then more. Done when: ${id} passes.`;
const DECIDED = (open = '- None.') => `## Decisions\n\n**Open**\n${open}\n\n**Settled**\n- **D1. Use the dots.** Gabe liked them.\n\n`;
const FULL = (front = 'status: ready\ncard: c\nsummary: "The page shows where the plan stands."', decisions = DECIDED()) =>
  plan(front, `${decisions}${ORDER(STEP('1', 'Done (abc)'), STEP('2', 'Not started', 'Claude, I approve'))}`);

test('steps: In short, Who, Does and Done when, each up to the next label, over several lines', () => {
  const [s] = readSteps(ORDER('1. **Not started: the page.** In short: build the page,', '   to match. Who: Claude, I approve. Read: x. Needs: 1. Does: rewrites it. Adds tests. Done when: tests pass.'));
  assert.deepEqual([s.inShort, s.who, s.does, s.doesFirst, s.doneWhen, s.standard], ['build the page, to match.', 'Claude, I approve', 'rewrites it. Adds tests.', 'rewrites it.', 'tests pass.', true]);
  const [bare] = readSteps(ORDER('1. **Not started: bare.** Read: x.'));
  assert.deepEqual([bare.inShort, bare.who, bare.does, bare.doesFirst, bare.doneWhen], [null, null, null, null, null]);
  assert.equal(readSteps(ORDER('1. **Done: x.** Who: Claude. It runs last. Read: y.')).at(0).who, 'Claude', 'Who is its first sentence');
  const [sub] = readSteps(ORDER('2. **Not started: y.** Read: x.', '   - **Who:** Claude', '   - **Done when:** it passes.'));
  assert.deepEqual([sub.who, sub.doneWhen], ['Claude', 'it passes.'], 'a sub-list\'s next bullet isn\'t part of the field before it');
  const [noted] = readSteps(ORDER('3. **Skipped (moved: see D2): z.** Done when: x.'));
  assert.deepEqual([noted.state, noted.name, noted.standard, noted.done], ['Skipped (moved: see D2)', 'z', true, true], 'a note with a colon in a state');
  assert.equal(readSteps(ORDER('8. **Not started: verify.** Read: x.', '   - **Gates:** a.', '   - **Done when:** it passes.')).at(0).doneWhen, 'it passes.', 'a bold label in a sub-list');
  assert.equal(readSteps(ORDER('1. **Done: x.** Does: one sentence with no stop')).at(0).doesFirst, 'one sentence with no stop');
});

test('a paragraph after a blank line ends the last step; an indented one, or one right under it, goes on', () => {
  const [s] = readSteps('### Build order\n\n1. **Not started: x.** Does: a.\nright under. Done when: b.\n\n   indented, still the step.\n\n**Follow-up:** Done when: not the step.\nlazy after it, not the step.\n');
  assert.equal(s.does, 'a. right under.');
  assert.equal(s.doneWhen, 'b. indented, still the step.');
});

test('a line right under "Build order", before any step, belongs to no step', () => {
  assert.deepEqual(readSteps('### Build order\nEvery step passes the suites.\n1. **Not started: x.** Done when: y.\n').map((s) => [s.id, s.doneWhen]), [['1', 'y.']]);
});

test('the row and the waiting list: a closed plan marks no step next and waits on nothing', () => {
  const steps = ORDER(STEP('1', 'Done (abc)'), STEP('2', 'Not started'));
  const open = DECIDED('- **D2. Which?** Blocks: step 2.');
  const done = one({ [`${FIELDED}-x.md`]: plan('status: done\ncard: c\nsummary: s', `${open}${steps}`) }, { cards: [card('c', 'done')] });
  assert.deepEqual([done.row.map((r) => [r.kind, r.id, r.next]), done.waiting], [[['step', '1', false], ['step', '2', false]], []]);
  const building = one({ [`${FIELDED}-x.md`]: plan('status: building\ncard: c\nsummary: s', `${open}${steps}`) });
  assert.deepEqual(building.row.map((r) => [r.kind, r.id ?? r.label, r.next ?? null]), [['step', '1', false], ['decision', 'Which?', null], ['step', '2', true]]);
  assert.deepEqual(building.waiting, [{ label: 'Which?', blocks: '2' }]);
  const draft = one({ [`${FIELDED}-x.md`]: plan('status: draft\ncard: c', steps) });
  assert.deepEqual(draft.waiting, [{ label: 'Approve the plan', blocks: '1', approve: true }]);
  assert.deepEqual(one({ [`${FIELDED}-x.md`]: plan('status: draft\ncard: c') }).waiting, [], 'no steps, nothing to approve them for');
});

test('steps not in the new style: a state outside Not started, In progress, Done and Skipped', () => {
  const states = ['Not started', 'In progress', 'Done', 'Done (a1b2)', 'Skipped (not needed)', 'Phase 1', 'Done-ish', 'Blocked'];
  assert.deepEqual(readSteps(ORDER(...states.map((st, i) => `${i}. **${st}: s.**`))).map((s) => s.standard), [true, true, true, true, true, false, false, false]);
});

test('decisions: open ones with what they block, settled ones, the label without its number', () => {
  const d = readDecisions(DECIDED([
    '- **D2. Test /rewind?** Gabe spends 15 minutes. Blocks: step 2.',
    '- **D3. Keep the fold.** It stays',
    '  for done plans. Blocks: nothing.',
    '- **D5. Capital.** Blocks: Step 3.',
    '- **D6. Bold.** **Blocks:** nothing.',
    '- **D4. Unsaid.** No blocks line.',
    '- A line with no bold label.',
  ].join('\n')));
  assert.equal(d.standard, true);
  assert.deepEqual(d.open.map((x) => [x.label, x.blocks]), [['Test /rewind?', '2'], ['Keep the fold', 'nothing'], ['Capital', '3'], ['Bold', 'nothing'], ['Unsaid', null], ['A line with no bold label.', null]]);
  assert.equal(d.open[1].text, 'It stays for done plans. Blocks: nothing.');
  assert.deepEqual(d.settled, [{ label: 'Use the dots', text: 'Gabe liked them.' }]);
  assert.deepEqual(readDecisions(DECIDED()).open, [], '"None." is no decision');
});

test('decisions: no section is none; a section without the **Open** list isn\'t in the new style', () => {
  assert.deepEqual(readDecisions('# P\n\nNo decisions.'), { standard: true, open: [], settled: [] });
  assert.equal(readDecisions('## 1. Decisions\n\n**Open:**\n- **D1. X.** Y.\n').standard, false);
  assert.equal(readDecisions('## Decisions for Gabe\n\n1. Pick a name.\n').standard, false);
  assert.equal(readDecisions('## Decisions\n\n**Settled**\n- **D1. X.** Y.\n').standard, false, 'a Settled list alone leaves out the Open one');
  const ends = readDecisions('## Decisions\n\n**Open**\n- **D1. A.** Blocks: nothing.\n\nProse ends the list.\n- **not a decision**\n\n## Next\n\n**Open**\n- **D9. Elsewhere.** x\n');
  assert.deepEqual(ends.open.map((x) => x.label), ['A'], 'prose and the next heading end it');
  const fenced = readDecisions('## Decisions\n\n**Open**\n- None.\n\n```\n**Open**\n- **D2. Example.** Blocks: step 2.\n```\n');
  assert.deepEqual(fenced.open, [], 'an example in a fence is not a decision');
});

test('a plan in the new style: summary, steps and decisions, with no problems', () => {
  const p = one({ [`${FIELDED}-x.md`]: FULL() });
  assert.deepEqual(p.problems, []);
  assert.equal(p.summary, 'The page shows where the plan stands.');
  assert.deepEqual(p.steps.map((s) => s.who), ['Claude', 'Claude, I approve']);
  assert.deepEqual(p.decisions.settled.map((d) => d.label), ['Use the dots']);
  assert.equal(p.fielded, true);
});

test('after FIELDS_FROM, a ready or building plan needs a summary, In short and Who, and decisions in the new style', () => {
  const steps = ORDER('1. **Not started: bare.** Done when: x.');
  assert.deepEqual(one({ [`${FIELDED}-x.md`]: plan('status: building\ncard: c', steps) }).problems, ['needs summary: one sentence on what changes when it\'s done', 'build step 1 has no "In short:"', 'build step 1 has no "Who:"']);
  assert.deepEqual(one({ [`${FIELDED}-x.md`]: plan('status: ready\ncard: c\nsummary: "  "', `## Decisions\n\n1. Old style.\n\n${ORDER(STEP('1', 'Not started'))}`) }).problems, ['needs summary: one sentence on what changes when it\'s done', '"Decisions" has no **Open** list']);
  const open = (line) => one({ [`${FIELDED}-x.md`]: FULL(undefined, DECIDED(line)) }).problems;
  assert.deepEqual(open('- **D2. Which?** No blocks.'), ['open decision "Which?" doesn\'t end with "Blocks: step <id>." or "Blocks: nothing."']);
  assert.deepEqual(open('- **D2. Which?** Blocks: step 7.'), ['open decision "Which?" blocks step 7, which isn\'t in the build order']);
  assert.deepEqual(open('- **D2. Which?** Blocks: step 2.'), []);
  assert.deepEqual(open('- **D2. Which?** Blocks: nothing.'), []);
  assert.deepEqual(one({ [`${FIELDED}-x.md`]: plan('status: draft\ncard: c', steps) }).problems, [], 'a draft may still be missing them');
  assert.deepEqual(one({ [`${FIELDS_FROM}-x.md`]: plan('status: ready\ncard: c', steps) }).problems.length, 3, 'a plan dated on FIELDS_FROM is held to them');
});

test('a Who outside the three values is a problem after FIELDS_FROM, whatever the status', () => {
  assert.deepEqual(WHO, ['Claude', 'Me', 'Claude, I approve']);
  const bad = (status) => plan(`status: ${status}\ncard: c\nsummary: s`, ORDER(STEP('1', 'Not started', 'Gabe and Claude')));
  const problem = 'build step 1\'s Who: is "Gabe and Claude", not one of "Claude", "Me", "Claude, I approve"';
  assert.deepEqual(one({ [`${FIELDED}-x.md`]: bad('draft') }).problems, [problem]);
  assert.deepEqual(one({ [`${FIELDED}-x.md`]: bad('building') }).problems, [problem]);
  assert.deepEqual(one({ [`${NEW}-x.md`]: bad('building') }).problems, [], 'not before FIELDS_FROM');
});

test('before FIELDS_FROM a plan is exempt from the new fields, and still held to the older rules', () => {
  const bare = plan('status: building\ncard: c', `## Decisions\n\n1. Old.\n\n${ORDER('1. **Phase one: bare.** Done when: x.')}`);
  const p = one({ [`${NEW}-x.md`]: bare });
  assert.deepEqual([p.problems, p.fielded, p.summary], [[], false, null]);
  assert.deepEqual(one({ [`${NEW}-x.md`]: plan('status: draft') }).problems, ['needs card: the slug of its board card'], 'a plan dated between the two still needs its card');
});
