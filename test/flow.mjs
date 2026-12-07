// Usage: npm run flow [-- --shots <folder>]. The board's clicks in a real browser, against a temp board and a
// slow fake Claude, so no real card changes and no usage is spent. Run by hand after a change to the layouts, the
// server or htmx (like scripts/design/try-flow.mjs for /try/). --shots saves desktop and phone screenshots.
/* global document, window -- page.evaluate callbacks run in the browser */
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { startServer } from '../serve.mjs';
import { BASIC, makeBoard, makeClaude, skillFile, workflowFile } from './fixture.mjs';

const PHONE = { width: 390, height: 844 }; // an iPhone's CSS width
const DESKTOP = { width: 1440, height: 900 };
const FAKE_CLAUDE_MS = 400; // long enough to see the Prioritize button disabled
const { values: opt } = parseArgs({ options: { shots: { type: 'string' } } });

const root = makeBoard(BASIC);
// Answers Prioritize with a ranking and Consolidate with one group, telling them apart by the schema asked for
const fakeClaude = ({ schema }) => new Promise((resolve) => setTimeout(() => resolve(schema.properties.groups
  ? { groups: [{ title: 'Both waiting cards', target: 'w-future', slugs: ['w-future', 'w-nodate'], why: 'One reply' }] }
  : { order: [{ slug: 'n-one', why: 'Fastest way to a client' }, { slug: 'd-a', why: 'Half done' }], next: 'n-one', drop: [] }), FAKE_CLAUDE_MS));
const opened = []; // what the Open key would have run in a terminal
// The tools page reads a temp .claude/ with one tool of each kind
const tools = makeClaude({
  'skills/ship/SKILL.md': skillFile('ship', 'Commit and push. Use when asked to ship.', { body: 'Run the `fact-checker` agent first.' }),
  'workflows/new-post.js': workflowFile('new-post', { phases: ['Plan', 'Write'] }),
  'agents/fact-checker.md': '---\nname: fact-checker\ndescription: Checks facts against sources.\n---\n\nYou check.\n',
});
// One plan in a temp repo, on a card no other step moves, for its key, its page and the Plans chip
const plans = mkdtempSync(path.join(os.tmpdir(), 'flow-plans-'));
mkdirSync(path.join(plans, 'plans'));
writeFileSync(path.join(plans, 'plans', '2026-11-20-new.md'), '---\nstatus: building\ncard: i-new\n---\n# The new plan\n\n## Build order\n\n1. **Done (abc): the first.** Done when: it runs.\n2. **Not started: the second.** Done when: it runs.\n');
const { url, close } = await startServer({ root, port: 0, runClaude: fakeClaude, openTerminal: (args) => opened.push(args.join(' ')), tools, plans });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: DESKTOP });
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: url });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));

let failed = 0;
async function step(name, fn) {
  try {
    await fn();
    console.log(`✔ ${name}`);
  } catch (e) {
    failed++;
    console.log(`✖ ${name}\n  ${e.message.split('\n')[0]}`);
  }
}
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const cardIn = (status, slug) => page.locator(`section[data-column="${status}"] article[data-slug="${slug}"]`);
const waitIn = (status, slug) => cardIn(status, slug).waitFor({ timeout: 5000 });
// A card's keys appear under the pointer (board.scss), so point at the card first, as a person would
const card = (slug) => page.locator(`article[data-slug="${slug}"]`);
const move = async (slug, to) => {
  await card(slug).hover();
  await card(slug).locator(`[data-move="${to}"]`).click();
};

await page.goto(url);

await step('the new-idea box has focus on load', async () => {
  assert(await page.evaluate(() => document.activeElement?.name === 'title'), 'focus is elsewhere');
});

await step('Enter adds the idea to Ideas, then clears and refocuses the box', async () => {
  await page.keyboard.type('Flow idea');
  await page.keyboard.press('Enter');
  await waitIn('idea', 'flow-idea');
  assert(await page.inputValue('#add input') === '', 'the box kept its text');
  assert(await page.evaluate(() => document.activeElement?.name === 'title'), 'focus left the box');
});

await step('a card goes Ideas → Next → Doing → Waiting (with a reason) → Doing → Done', async () => {
  await move('flow-idea', 'next');
  await waitIn('next', 'flow-idea');
  await move('flow-idea', 'doing');
  await waitIn('doing', 'flow-idea');
  await card('flow-idea').hover();
  await page.locator('article[data-slug="flow-idea"] summary[data-move="waiting"]').click();
  await page.locator('article[data-slug="flow-idea"] input[name="waiting"]').fill('a reply from the client');
  await page.locator('article[data-slug="flow-idea"] details.ask:not(.merge-into) button').click();
  await waitIn('waiting', 'flow-idea');
  assert((await cardIn('waiting', 'flow-idea').textContent()).includes('a reply from the client'), 'no reason shown');
  await move('flow-idea', 'doing');
  await waitIn('doing', 'flow-idea');
  await move('flow-idea', 'done');
  await waitIn('done', 'flow-idea');
});

await step('the ONE THING saves with Enter and survives a reload', async () => {
  await page.fill('#one-thing', 'Ship the board');
  await page.press('#one-thing', 'Enter');
  await page.locator('[data-stale]', { hasText: 'changed' }).waitFor({ timeout: 5000 });
  await page.reload();
  assert(await page.inputValue('#one-thing') === 'Ship the board', 'the ONE THING was lost');
});

await step('Prioritize disables its button while it runs, then stars the next card', async () => {
  await page.click('[data-prioritize]');
  assert(await page.locator('[data-prioritize]').isDisabled(), 'the button stayed enabled');
  await page.locator('article[data-slug="n-one"][data-star]').waitFor({ timeout: 5000 });
  assert(!(await page.locator('[data-stale]', { hasText: 'changed' }).count()), 'still says the ONE THING changed');
});

await step('copy buttons put the /card and resume commands on the clipboard', async () => {
  await card('d-a').hover();
  await page.locator('article[data-slug="d-a"] [data-copy^="claude \\"/card"]').click();
  assert(await page.evaluate(() => navigator.clipboard.readText()) === 'claude "/card d-a"', 'wrong /card command');
  await page.locator('article[data-slug="d-a"] details:not(.ask) > summary').click();
  await page.locator('article[data-slug="d-a"] [data-copy^="claude --resume"]').first().click();
  assert(await page.evaluate(() => navigator.clipboard.readText()) === 'claude --resume 11111111-aaaa-4aaa-8aaa-111111111111', 'wrong resume command');
});

const visible = async (status) => page.locator(`section[data-column="${status}"] article:visible`).evaluateAll((els) => els.map((e) => e.dataset.slug));

await step('/ jumps to search, and a search shows only the cards that match, in every column', async () => {
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press('/');
  assert(await page.evaluate(() => document.activeElement?.id === 'search'), 'focus is not on search');
  await page.keyboard.type('ranked');
  const ideas = await visible('idea');
  assert(ideas.sort().join() === 'i-ranked-1,i-ranked-2', `Ideas shows ${ideas.join()}`);
  assert((await visible('next')).length === 0, 'Next still shows cards');
  assert((await page.locator('section[data-column="idea"] [data-filtered]').textContent()).includes('2'), 'no count of the matches');
});

await step('search reaches the older Done cards the column hides, and Esc clears it', async () => {
  await page.fill('#search', 'done 01');
  assert((await visible('done')).join() === 'done-01', `Done shows ${(await visible('done')).join()}`);
  await page.press('#search', 'Escape');
  assert(await page.inputValue('#search') === '', 'Esc left the search');
  const done = await visible('done');
  assert(done.length === 10 && !done.includes('done-01'), `Done shows ${done.length} cards`);
});

await step('a label chip shows only that label, and stays on through a move and a reload', async () => {
  await page.fill('#add input', 'LinkedIn slides for the launch');
  await page.press('#add input', 'Enter');
  await waitIn('idea', 'linkedin-slides-for-the-launch');
  await page.click('[data-filter-label="marketing"]');
  const all = async () => (await Promise.all(['idea', 'next', 'doing', 'waiting', 'done'].map(visible))).flat();
  assert((await all()).join() === 'linkedin-slides-for-the-launch', `shows ${(await all()).join()}`);
  await move('linkedin-slides-for-the-launch', 'next');
  await waitIn('next', 'linkedin-slides-for-the-launch');
  assert((await all()).join() === 'linkedin-slides-for-the-launch', `after the move, shows ${(await all()).join()}`);
  await page.reload();
  assert((await all()).join() === 'linkedin-slides-for-the-launch', `after a reload, shows ${(await all()).join()}`);
  await page.click('[data-filter-label="marketing"]');
  assert((await all()).length > 1, 'turning the chip off shows the board again');
});

await step('Merge into… opens a form that fits its card, and folds the card into another, which gets its notes', async () => {
  // A Next card at 1280px: its keys wrap to two lines, which cut the open form off (Gabe's screenshot, 2026-11-14)
  await page.setViewportSize({ width: 1280, height: 900 });
  await card('n-two').hover();
  await card('n-two').locator('summary[data-merge-into]').click();
  await page.waitForTimeout(500);
  const box = await card('n-two').boundingBox();
  for (const el of ['input[name="target"]', 'details.merge-into button']) {
    const b = await card('n-two').locator(el).boundingBox();
    assert(b && b.x >= box.x && b.x + b.width <= box.x + box.width + 1 && b.y + b.height <= box.y + box.height + 1, `${el} sticks out of its card: ${JSON.stringify(b)} in ${JSON.stringify(box)}`);
  }
  await card('n-two').locator('input[name="target"]').fill('d-b');
  await card('n-two').locator('details.merge-into button').click();
  await page.locator('article[data-slug="n-two"]').waitFor({ state: 'detached', timeout: 5000 });
  await card('d-b').hover();
  await card('d-b').locator('details:not(.ask) > summary').click();
  assert((await card('d-b').textContent()).includes('Merged: Next two'), 'd-b has no Merged: section');
  await page.setViewportSize(DESKTOP);
});

await step('Consolidate suggests a group, and Merge folds it into one card under its new title', async () => {
  await page.click('section[data-column="waiting"] [data-consolidate]');
  await page.locator('section[data-column="waiting"] [data-merge-group="w-future"]').waitFor({ timeout: 5000 });
  assert((await page.locator('[data-merges]').textContent()).includes('Both waiting cards'), 'no suggestion shown');
  await page.click('[data-merge-group="w-future"] button:has-text("Merge")');
  await page.locator('[data-merges]').waitFor({ state: 'detached', timeout: 5000 });
  assert((await card('w-future').locator('h3').textContent()) === 'Both waiting cards', 'the merged card kept its old title');
  assert(!(await page.locator('article[data-slug="w-nodate"]').count()), 'the merged-away card still shows');
});

await step('Drop says what it did and offers Undo, which puts the card back', async () => {
  await move('i-ranked-2', 'dropped');
  await page.locator('#flash', { hasText: 'Dropped' }).waitFor({ timeout: 5000 });
  assert(!(await page.locator('article[data-slug="i-ranked-2"]').count()), 'the dropped card still shows');
  await page.click('#flash [data-undo]');
  await waitIn('idea', 'i-ranked-2');
});

await step('Hidden cards shows what was dropped, and Restore puts it back in its column', async () => {
  await move('w-past', 'dropped');
  await page.click('[data-show-hidden]');
  await page.locator('[data-hidden-slug="w-past"]').waitFor({ timeout: 5000 });
  await page.click('[data-hidden-slug="w-past"] button');
  await waitIn('waiting', 'w-past');
  await page.click('[data-show-hidden]');
  assert(!(await page.locator('[data-hidden-cards]').isVisible()), 'Hidden cards stayed open');
});

await step('Open in Claude Code runs claude for the card, in a terminal', async () => {
  await card('d-a').hover();
  await card('d-a').locator('.open-key').click();
  await page.locator('#flash', { hasText: 'Opened' }).waitFor({ timeout: 5000 });
  assert(opened.at(-1)?.includes('claude --resume 22222222-bbbb-4bbb-8bbb-222222222222'), `ran: ${opened.at(-1)}`);
});

if (opt.shots) await page.screenshot({ path: path.join(opt.shots, 'board-desktop.png'), fullPage: true });

await step('the switch opens Tools; a row shows its tool, a mention jumps to another, Back returns', async () => {
  await page.click('.switch a[href="/tools/"]');
  await page.locator('.tool-intro').waitFor({ timeout: 5000 });
  await page.click('[data-tool="skill-ship"] a');
  const ship = page.locator('[data-tool-detail="skill-ship"]');
  assert(await ship.isVisible(), 'the ship pane is hidden');
  assert(!(await page.locator('.tool-intro').isVisible()), 'the intro stayed');
  assert(await page.evaluate(() => window.scrollY === 0), 'the page jumped');
  await ship.locator('a[href="#agent-fact-checker"]').click();
  assert(await page.locator('[data-tool-detail="agent-fact-checker"]').isVisible(), 'the mention went nowhere');
  assert((await page.locator('[data-tool="agent-fact-checker"] a').getAttribute('aria-current')) === 'true', 'its row isn\'t marked');
  await page.goBack();
  assert(await ship.isVisible(), 'Back didn\'t return to ship');
});

await step('on Tools, / searches, a kind chip filters, both survive a reload, and Esc clears the search', async () => {
  await page.keyboard.press('/');
  await page.keyboard.type('facts');
  const shown = () => page.locator('[data-tool]:visible').evaluateAll((rows) => rows.map((r) => r.dataset.tool));
  assert(JSON.stringify(await shown()) === '["agent-fact-checker"]', `shown: ${await shown()}`);
  await page.keyboard.press('Escape');
  await page.click('[data-filter-kind="workflow"]');
  await page.reload();
  assert(JSON.stringify(await shown()) === '["workflow-new-post"]', `after reload: ${await shown()}`);
  await page.click('[data-filter-kind="workflow"]');
  assert((await shown()).length === 3, 'the chip didn\'t clear');
  if (opt.shots) await page.screenshot({ path: path.join(opt.shots, 'tools-desktop.png'), fullPage: true });
  await page.click('.switch a[href="/"]');
  await page.locator('#board').waitFor({ timeout: 5000 });
});

await step('the Plans chip shows only cards with a plan, and a plan key opens the plan\'s page', async () => {
  await page.click('[data-filter-kind="plan"]');
  const shown = await page.locator('.columns article[data-slug]:visible').evaluateAll((cards) => cards.map((c) => c.dataset.slug));
  assert(JSON.stringify(shown) === '["i-new"]', `shown: ${shown}`);
  await page.click('[data-filter-kind="plan"]');
  await card('i-new').locator('a.plan-key').click();
  await page.locator('[data-plan-row] li[data-next]', { hasText: 'the second' }).waitFor({ timeout: 5000 });
  await page.click('[data-plan-full] > summary');
  await page.locator('[data-plan-full] .plan-body', { hasText: 'Build order' }).waitFor({ timeout: 5000 });
  await page.click('.plan-meta a[href="/#card-i-new"]');
  await page.locator('#board').waitFor({ timeout: 5000 });
});

await step('no sideways scroll on a phone', async () => {
  await page.setViewportSize(PHONE);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  assert(wide <= PHONE.width, `the page is ${wide}px wide`);
  if (opt.shots) await page.screenshot({ path: path.join(opt.shots, 'board-phone.png'), fullPage: false });
});

await step('no sideways scroll on Tools on a phone, and picking a tool brings its pane into view', async () => {
  await page.goto(`${url}/tools/`);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  assert(wide <= PHONE.width, `the page is ${wide}px wide`);
  await page.click('[data-tool="workflow-new-post"] a');
  const top = await page.locator('[data-tool-detail="workflow-new-post"]').evaluate((el) => el.getBoundingClientRect().top);
  assert(top >= 0 && top < PHONE.height, `the pane is at ${top}px`);
  if (opt.shots) await page.screenshot({ path: path.join(opt.shots, 'tools-phone.png'), fullPage: false });
});

await step('no console errors', async () => assert(!errors.length, errors.join(' | ')));

await browser.close();
await close();
console.log(failed ? `\n${failed} step(s) failed` : '\nAll steps passed');
process.exit(failed ? 1 : 0);
