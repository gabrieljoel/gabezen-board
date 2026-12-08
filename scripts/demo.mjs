#!/usr/bin/env node
// `npm run demo`: a made-up board in a temp folder, served at http://127.0.0.1:1399, to try Zenboard without touching
// your own sessions, and to take the README's screenshots from (scripts/shots.mjs takes the Tools ones). Every card,
// project, plan, tool and session here is a sample: the tools and the sessions that used them are in demo-tools.mjs.
// scripts/record.mjs films the same board (startDemo), with a canned answer in place of Claude.
import { cpSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { openBoard } from '../lib/cards.mjs';
import { PKG } from '../lib/site.mjs';
import { startServer } from '../serve.mjs';
import { SESSION_RUNS, sessionLines, TOOL_FILES } from './demo-tools.mjs';

const PORT = 1399;
const oneThing = 'Get the first 100 paying Pro customers';
const DAY_MS = 86_400_000;
const SID_DIGITS = 8; // a sample session id starts with its number, this long
const SESSION_AGO_MS = 2 * 3_600_000; // each sample session ran this long before now, on its day


const plan = (card) => `---
status: building
card: ${card}
summary: "People can pay for the Pro plan by card, and a failed payment emails them a fix-it link."
---
# Pro checkout

Goal: Stripe checkout for the Pro plan, with webhooks that keep accounts in step and emails for failed payments.

## Decisions

**Open**
- **D2. Retry failed payments how often?** Stripe's default is four tries over three weeks; a shorter window loses fewer customers to a forgotten card. Blocks: step 3.

**Settled** (2026-12-02)
- **D1. Stripe Checkout, not a custom form.** Less PCI scope, and it handles 3-D Secure.

## Build order

1. **Done (a1b2c3d): webhooks.** In short: accounts change plan when Stripe says so. Who: Claude. Read: Goal. Needs: nothing. Does: adds the webhook route. Done when: the webhook tests pass.
2. **In progress: the checkout page.** In short: a Pro button that opens Stripe Checkout. Who: Claude. Read: Goal. Needs: 1. Does: adds the page and the session route. Done when: a test-mode payment upgrades an account.
3. **Not started: failed-payment emails.** In short: a failed card gets an email with a link to fix it. Who: Claude, I approve. Read: Decisions. Needs: 2, D2. Does: adds the email and its trigger. Done when: you approve the email's wording.
4. **Not started: launch check.** In short: run the whole flow once with a real card. Who: Me. Read: Goal. Needs: 3. Does: a real purchase and refund. Done when: the refund lands.
`;

/**
 * Makes the sample board in a temp folder and serves it. ranked: false starts it with no ONE THING and no ranking (the
 * recording makes them on camera). runClaude: what answers Prioritize and Consolidate; left out, the real `claude`.
 * Returns { url, close, base, slugs, oneThing, ranking }: the cards by short name, and the ranking a ranked board shows.
 */
export async function startDemo({ port = PORT, ranked = true, runClaude } = {}) {
  const base = mkdtempSync(path.join(os.tmpdir(), 'zenboard-demo-'));
  const root = path.join(base, 'board');
  const repo = path.join(base, 'acme-web');
  mkdirSync(path.join(root, 'cards'), { recursive: true });
  cpSync(path.join(PKG, 'data'), path.join(root, 'data'), { recursive: true });

  const day = (n) => new Date(Date.now() - n * DAY_MS).toLocaleDateString('en-CA');
  const sid = (n) => `${String(n).padStart(SID_DIGITS, '0')}-4a1b-4c2d-8e3f-${String(n).padStart(12, '0')}`;
  const P = (name) => path.join(os.homedir(), 'code', name);

  const board = openBoard(root);
  const card = (title, { status = 'idea', project = 'acme-web', sessions = [], body = '', ...rest } = {}) => board.create(title, {
    status, project: P(project), body,
    sessions: sessions.length ? sessions.map(([n, ago, note]) => ({ id: sid(n), date: day(ago), note })) : undefined,
    ...rest,
  });

  const s = {};
  s.checkout = card('Stripe checkout for the Pro plan', { status: 'doing', sessions: [[1, 3, 'Plan the webhook flow'], [2, 1, 'Build the checkout page'], [3, 0, 'Tests for failed payments']],
    body: 'Plan: plans/2026-12-01-pro-checkout.md\n\n## Handoff 2026-12-07\n\n/card stripe-checkout-for-the-pro-plan\n\nGoal: finish the failed-payment emails, then run the checkout flow end to end in test mode.\n' });
  s.flaky = card('Fix the flaky login test on CI', { status: 'doing', project: 'acme-api', sessions: [[4, 0, 'Reproduce the race']] });
  s.search = card('Add search to the docs site', { status: 'next', project: 'acme-docs' });
  s.onboarding = card('Rewrite the onboarding emails', { status: 'next', project: 'acme-web' });
  s.darkmode = card('Dark mode for the dashboard', { status: 'idea' });
  s.ratelimit = card('Rate limits on the public API', { status: 'idea', project: 'acme-api' });
  s.changelog = card('Write the 2.0 changelog and release notes', { status: 'idea', project: 'acme-docs' });
  s.pricing = card('Compare our pricing page with three competitors', { status: 'idea' });
  s.upgrade = card('Upgrade to Node 24 and drop the polyfills', { status: 'idea', project: 'acme-api' });
  card('Logo files from the designer', { status: 'doing' });
  board.move('logo-files-from-the-designer', 'waiting', { waiting: 'the designer sends the final SVGs', after: day(-3) });
  card('Security review of the auth flow', { status: 'doing', project: 'acme-api' });
  board.move('security-review-of-the-auth-flow', 'waiting', { waiting: 'a reply from the auditor' });
  for (const [t, p, n] of [['Migrate the blog to the new theme', 'acme-docs', 2], ['Cache the pricing API responses', 'acme-api', 4], ['Fix the broken signup redirect', 'acme-web', 5], ['Add a sitemap', 'acme-docs', 6], ['Split the deploy workflow in two', 'acme-api', 9]]) {
    card(t, { status: 'done', project: p, done: day(n), sessions: [[100 + n, n, 'Shipped with /ship']] });
  }

  const save = (name, value) => writeFileSync(path.join(root, 'data', `${name}.yaml`), yaml.dump(value));
  const ranking = { date: day(0), one_thing: oneThing, next: s.checkout, order: [
    { slug: s.checkout, why: 'Nobody can pay for Pro until checkout works.' },
    { slug: s.onboarding, why: 'New Pro trials need emails that show them the paid features.' },
    { slug: s.flaky, why: 'Red CI slows every release, checkout included.' },
    { slug: s.search, why: 'Trial users ask how-to questions the docs already answer.' },
    { slug: s.pricing, why: 'Worth a look before the Pro price is final.' },
    { slug: s.ratelimit, why: 'Needed before the free tier grows, not before Pro.' },
    { slug: s.darkmode, why: 'Nice to have; no customer has asked.' },
    { slug: s.changelog, why: 'Due at 2.0, which is weeks out.' },
    { slug: 'logo-files-from-the-designer', why: 'Waits on the designer; the launch page needs it.' },
    { slug: 'security-review-of-the-auth-flow', why: 'Waits on the auditor; must clear before launch.' },
    { slug: s.upgrade, why: 'Last: it moves no Pro signups.' },
  ], drop: [{ slug: s.upgrade, why: "Doesn't move Pro signups; revisit after launch." }] };
  if (ranked) {
    save('one-thing', { text: oneThing, set: day(5) });
    save('ranking', ranking);
  }

  // The repo's .claude, which the tools page reads, and the sessions that used those tools, for its "Used" counts.
  // Every sample session is one a card above already has, so the board gains no card from them
  const claude = path.join(repo, '.claude');
  for (const [file, text] of Object.entries(TOOL_FILES)) {
    mkdirSync(path.dirname(path.join(claude, file)), { recursive: true });
    writeFileSync(path.join(claude, file), text);
  }
  const sessions = path.join(base, 'sessions');
  mkdirSync(sessions);
  for (const c of board.list()) {
    for (const { id, date, note } of c.front.sessions ?? []) {
      const n = Number(id.slice(0, SID_DIGITS));
      const ago = Math.round((Date.parse(day(0)) - Date.parse(date)) / DAY_MS);
      writeFileSync(path.join(sessions, `${id}.jsonl`), sessionLines(note, SESSION_RUNS[n] ?? [], Date.now() - ago * DAY_MS - SESSION_AGO_MS));
    }
  }

  // A plan, for the plan key on the checkout card and its page
  mkdirSync(path.join(repo, 'plans'), { recursive: true });
  writeFileSync(path.join(repo, 'plans', '2026-12-01-pro-checkout.md'), plan(s.checkout));

  const { url, close } = await startServer({ root, port, tools: claude, sessions, plans: repo, ...(runClaude ? { runClaude } : {}), openTerminal: () => { throw new Error('This is the demo. On your own board, this opens the card\'s session in a terminal'); } });
  return { url, close, base, slugs: s, oneThing, ranking };
}

// Run as a script (npm run demo), not imported
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url, base } = await startDemo({ port: Number(process.env.PORT ?? PORT) });
  console.log(`The demo board is at ${url} (made-up cards, from ${base})`);
}
