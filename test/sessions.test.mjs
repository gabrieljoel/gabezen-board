// Usage: npm test. Keeping the board in step with Claude Code's sessions (lib/sessions.mjs): which sessions
// count, what a new card is called, and where a card moves when its session is used or goes quiet. Session files are
// written by hand here, in the shape Claude Code writes them, with their modified time set to when the session was
// last worked on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import { openBoard } from '../lib/cards.mjs';
import { loadScans, readSession, saveScans, scanSession, sessionsDir, syncSessions } from '../lib/sessions.mjs';
import { makeBoard } from './fixture.mjs';

const TODAY = '2026-11-14';
const NOW = Date.parse('2026-11-14T12:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const id = (n) => `${String(n).repeat(8)}-aaaa-4aaa-8aaa-${String(n).repeat(12)}`;
const user = (text, at, extra = {}) => ({ type: 'user', timestamp: at, entrypoint: 'cli', message: { role: 'user', content: text }, ...extra });
const reply = (at) => ({ type: 'assistant', timestamp: at, entrypoint: 'cli', message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }] } });

function sessionFile(dir, n, records, touched) {
  const file = path.join(dir, `${id(n)}.jsonl`);
  writeFileSync(file, `${records.map((r) => (typeof r === 'string' ? r : JSON.stringify({ sessionId: id(n), ...r }))).join('\n')}\n`);
  if (touched !== undefined) utimesSync(file, touched / 1000, touched / 1000);
  return file;
}
/** A typed session titled `title`, last worked on at `touched`. */
const session = (dir, n, title, touched) => sessionFile(dir, n, [user(title, new Date(touched).toISOString())], touched);

function setup() {
  const root = makeBoard();
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  let clock = NOW;
  const board = openBoard(root, { today: () => TODAY, now: () => clock });
  const front = (slug) => yaml.load(readFileSync(path.join(root, 'cards', `${slug}.md`), 'utf8').split('---\n')[1], { schema: yaml.JSON_SCHEMA });
  return { root, dir, board, front, setClock: (t) => { clock = t; } };
}

test('the projects folder is the repo path with / and . as dashes', () => {
  assert.equal(sessionsDir('/Users/gabriel/Code/gabe-website', '/home/x'), '/home/x/.claude/projects/-Users-gabriel-Code-gabe-website');
});

test('a session is titled by its own rename, then its AI title, then its first typed prompt', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const at = '2026-11-01T10:00:00Z';
  const prompt = user('Build the pricing page\nwith three tiers', at);
  assert.equal(readSession(sessionFile(dir, 1, [prompt, { type: 'ai-title', aiTitle: 'Old title' }, { type: 'ai-title', aiTitle: 'Pricing page build' }, { type: 'custom-title', customTitle: 'Pricing' }])).title, 'Pricing');
  assert.equal(readSession(sessionFile(dir, 2, [prompt, { type: 'ai-title', aiTitle: 'Old title' }, { type: 'ai-title', aiTitle: 'Pricing page build' }])).title, 'Pricing page build');
  assert.equal(readSession(sessionFile(dir, 3, [prompt])).title, 'Build the pricing page');
});

test('it knows when a session started and was last touched, and skips broken lines', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const s = readSession(sessionFile(dir, 4, [user('Hi', '2026-10-01T09:00:00Z'), 'not json {', reply('2026-10-03T18:30:00Z'), { type: 'ai-title', aiTitle: 'Hi' }]));
  assert.equal(s.id, id(4));
  assert.equal(s.started, '2026-10-01');
});

test('headless runs, command output and sessions with nothing typed are not sessions for the board', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const at = '2026-11-01T10:00:00Z';
  assert.equal(readSession(sessionFile(dir, 5, [user('Rank these', at, { entrypoint: 'sdk-cli' })])), null);
  assert.equal(readSession(sessionFile(dir, 6, [user('<command-name>/clear</command-name>', at), user('hi', at, { isMeta: true })])), null);
  assert.equal(readSession(sessionFile(dir, 7, [{ type: 'ai-title', aiTitle: 'Empty' }])), null);
  const typed = readSession(sessionFile(dir, 8, [user('<command-name>/model</command-name>', at), user([{ type: 'text', text: 'Fix the footer' }], at)]));
  assert.equal(typed.title, 'Fix the footer');
});

test('a new session gets a card: worked on in the last day in Doing, quiet over a week in Done, between in Ideas', () => {
  const { dir, board, front } = setup();
  session(dir, 1, 'Live work', NOW - 2 * HOUR);
  session(dir, 2, 'Last week work', NOW - 3 * DAY);
  session(dir, 3, 'Old work', NOW - 10 * DAY);
  sessionFile(dir, 4, [user('Headless', new Date(NOW).toISOString(), { entrypoint: 'sdk-cli' })], NOW);
  const changes = syncSessions(board, dir, { now: NOW });
  assert.deepEqual(changes.map((c) => [c.title, c.from, c.to]).sort(), [['Last week work', null, 'idea'], ['Live work', null, 'doing'], ['Old work', null, 'done']]);
  assert.equal(front('old-work').done, new Date(NOW - 10 * DAY).toLocaleDateString('en-CA'), 'Done on the day it was last worked on');
  assert.deepEqual(front('live-work').sessions.map((s) => s.id), [id(1)]);
  assert.deepEqual(board.check(), []);
});

test('a card whose session was worked on in the last day moves to Doing from Ideas, Next or Done, never from Waiting', () => {
  const { dir, board, front } = setup();
  for (const n of [1, 2, 3, 4]) session(dir, n, `Card ${n}`, NOW - 30 * DAY);
  syncSessions(board, dir, { now: NOW });
  // All four start in Done (quiet a month); walk three of them to Ideas, Next and Waiting by hand
  board.move('card-1', 'doing');
  board.move('card-1', 'next');
  board.move('card-1', 'idea');
  board.move('card-2', 'doing');
  board.move('card-2', 'next');
  board.move('card-4', 'doing');
  board.move('card-4', 'waiting', { waiting: 'a reply' });
  for (const n of [1, 2, 3, 4]) session(dir, n, `Card ${n}`, NOW + HOUR);
  const moved = syncSessions(board, dir, { now: NOW + 2 * HOUR });
  assert.deepEqual(moved.map((c) => [c.slug, c.from, c.to]).sort(), [['card-1', 'idea', 'doing'], ['card-2', 'next', 'doing'], ['card-3', 'done', 'doing']]);
  assert.equal(front('card-4').status, 'waiting');
});

test('a move Gabe makes wins until the session is worked on again', () => {
  const { dir, board, front, setClock } = setup();
  session(dir, 1, 'Paused work', NOW - 2 * HOUR);
  syncSessions(board, dir, { now: NOW });
  assert.equal(front('paused-work').status, 'doing');
  board.move('paused-work', 'next');
  assert.equal(syncSessions(board, dir, { now: NOW + HOUR }).length, 0, 'the session is still recent, but older than the pause');
  assert.equal(front('paused-work').status, 'next');
  setClock(NOW + 2 * HOUR);
  session(dir, 1, 'Paused work', NOW + 2 * HOUR + 1000);
  syncSessions(board, dir, { now: NOW + 3 * HOUR });
  assert.equal(front('paused-work').status, 'doing', 'worked on after the pause');
});

test('a Doing card goes to Done once its sessions and its last move are over a week old', () => {
  const { dir, board, front, setClock } = setup();
  session(dir, 1, 'Went quiet', NOW - 2 * HOUR);
  session(dir, 2, 'Picked back up', NOW - 20 * DAY);
  syncSessions(board, dir, { now: NOW });
  setClock(NOW + 2 * DAY);
  board.move('picked-back-up', 'doing');
  setClock(NOW + 8 * DAY);
  const moved = syncSessions(board, dir, { now: NOW + 8 * DAY });
  assert.deepEqual(moved.map((c) => [c.slug, c.to]), [['went-quiet', 'done']]);
  assert.equal(front('picked-back-up').status, 'doing', 'moved to Doing by hand 6 days ago: the week counts from then');
  setClock(NOW + 9 * DAY + HOUR);
  assert.deepEqual(syncSessions(board, dir, { now: NOW + 9 * DAY + HOUR }).map((c) => c.slug), ['picked-back-up']);
});

test('a dry run writes nothing, and a second sync changes nothing', () => {
  const { dir, board } = setup();
  session(dir, 1, 'Once', NOW - HOUR);
  assert.equal(syncSessions(board, dir, { now: NOW, dryRun: true }).length, 1);
  assert.equal(board.list().length, 0);
  assert.equal(syncSessions(board, dir, { now: NOW }).length, 1);
  assert.equal(syncSessions(board, dir, { now: NOW }).length, 0);
  assert.equal(board.list().length, 1);
});

test('a parsed session is remembered, so an unchanged file is never read twice', () => {
  const { dir, board } = setup();
  const file = sessionFile(dir, 5, [user('Headless', new Date(NOW).toISOString(), { entrypoint: 'sdk-cli' })], NOW - HOUR);
  const cache = new Map();
  syncSessions(board, dir, { now: NOW, cache });
  assert.ok(cache.has(file));
  writeFileSync(file, `${JSON.stringify(user('Now typed', new Date(NOW).toISOString()))}\n`);
  utimesSync(file, (NOW - HOUR) / 1000, (NOW - HOUR) / 1000);
  assert.equal(syncSessions(board, dir, { now: NOW, cache }).length, 0, 'same modified time: not read again');
});

test('a title with no letters still gets a card, and a missing folder is no sessions', () => {
  const { dir, board } = setup();
  session(dir, 9, '???', NOW - HOUR);
  const [r] = syncSessions(board, dir, { now: NOW });
  assert.match(r.slug, /^session-9{8}$/);
  assert.deepEqual(syncSessions(board, path.join(dir, 'nope'), { now: NOW }), []);
});

const command = (name, at, args = '') => user(`<command-message>${name}</command-message>\n<command-name>/${name}</command-name>${args ? `\n<command-args>${args}</command-args>` : ''}`, at);
const skill = (name, at) => ({ type: 'assistant', timestamp: at, entrypoint: 'cli', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Skill', input: { skill: name } }] } });
const iso = (t) => new Date(t).toISOString();

test('reading picks up where it stopped: appended lines give the same answer as a full read', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const file = sessionFile(dir, 1, [user('First ask', iso(NOW - 3 * HOUR))]);
  const first = scanSession(file);
  appendFileSync(file, `${JSON.stringify({ type: 'ai-title', aiTitle: 'Better title' })}\n${JSON.stringify(command('ship', iso(NOW - HOUR)))}\n{"partial":`);
  const next = scanSession(file, first);
  assert.ok(next.size > first.size);
  assert.deepEqual(next.session, scanSession(file).session);
  assert.equal(next.session.title, 'Better title');
  assert.equal(next.session.endedShipped, true);
});

test('a session ends shipped when /deploy (or the old /ship), typed or run by Claude, came after the last thing asked of it', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const ended = (n, records) => readSession(sessionFile(dir, n, records)).endedShipped;
  assert.equal(ended(1, [user('Build it', iso(NOW - 3 * HOUR)), command('ship', iso(NOW - HOUR))]), true, 'typed /ship');
  assert.equal(ended(2, [user('Build it', iso(NOW - 3 * HOUR)), user('ship it', iso(NOW - 2 * HOUR)), skill('ship', iso(NOW - HOUR))]), true, '"ship it", then Claude runs the skill');
  assert.equal(ended(3, [user('Build it', iso(NOW - 3 * HOUR)), command('ship', iso(NOW - 2 * HOUR)), user('Now the footer', iso(NOW - HOUR))]), false, 'asked for more after shipping');
  assert.equal(ended(4, [user('Build it', iso(NOW - 3 * HOUR)), command('ship', iso(NOW - 2 * HOUR)), command('handoff', iso(NOW - HOUR), 'the footer next')]), false, 'a handoff after the ship: the work goes on');
  assert.equal(ended(5, [user('Build it', iso(NOW - 3 * HOUR))]), false);
  assert.equal(ended(6, [user('Build it', iso(NOW - 3 * HOUR)), command('deploy', iso(NOW - HOUR))]), true, 'typed /deploy, the skill\'s name since 2026-12-03');
  assert.equal(ended(7, [user('Build it', iso(NOW - 3 * HOUR)), user('push it', iso(NOW - 2 * HOUR)), skill('deploy', iso(NOW - HOUR))]), true, 'Claude runs the deploy skill');
});

test('a command with words after it counts as what the session was asked, except /card, which attaches itself', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  assert.equal(readSession(sessionFile(dir, 1, [command('new-post', iso(NOW), 'a post about hooks')])).title, '/new-post a post about hooks');
  assert.equal(readSession(sessionFile(dir, 2, [command('card', iso(NOW), 'the-board')])), null);
});

test('a session that ended shipped puts its card in Done, even when it was worked on today', () => {
  const { dir, board, front } = setup();
  sessionFile(dir, 1, [user('Ship the pricing page', iso(NOW - 3 * HOUR)), command('ship', iso(NOW - HOUR))], NOW - HOUR);
  sessionFile(dir, 2, [user('Live work', iso(NOW - 3 * HOUR))], NOW - HOUR);
  syncSessions(board, dir, { now: NOW });
  assert.equal(front('ship-the-pricing-page').status, 'done');
  assert.equal(front('live-work').status, 'doing');
  appendFileSync(path.join(dir, `${id(2)}.jsonl`), `${JSON.stringify(command('ship', iso(NOW + HOUR)))}\n`);
  utimesSync(path.join(dir, `${id(2)}.jsonl`), (NOW + HOUR) / 1000, (NOW + HOUR) / 1000);
  assert.deepEqual(syncSessions(board, dir, { now: NOW + 2 * HOUR }).map((c) => [c.slug, c.from, c.to]), [['live-work', 'doing', 'done']]);
});

test('a card Gabe reopened after its ship stays open until the session ships again', () => {
  const { dir, board, front, setClock } = setup();
  sessionFile(dir, 1, [user('Shipped work', iso(NOW - 3 * HOUR)), command('ship', iso(NOW - HOUR))], NOW - HOUR);
  syncSessions(board, dir, { now: NOW });
  board.move('shipped-work', 'doing');
  assert.equal(syncSessions(board, dir, { now: NOW + HOUR }).length, 0);
  assert.equal(front('shipped-work').status, 'doing');
  const file = path.join(dir, `${id(1)}.jsonl`);
  appendFileSync(file, `${JSON.stringify(command('ship', iso(NOW + 3 * HOUR)))}\n`);
  utimesSync(file, (NOW + 3 * HOUR) / 1000, (NOW + 3 * HOUR) / 1000);
  setClock(NOW + 4 * HOUR);
  syncSessions(board, dir, { now: NOW + 4 * HOUR });
  assert.equal(front('shipped-work').status, 'done', 'shipped again after the reopen');
});

test('the session cards: which card holds a session, and /card absorbs the card the board made for it first', () => {
  const { dir, board, front, root } = setup();
  writeFileSync(path.join(root, 'cards', 'the-board.md'), '---\ntitle: The board\nstatus: next\ncreated: 2026-11-14\n---\nNotes.\n');
  sessionFile(dir, 1, [user('Continue the board', iso(NOW - HOUR))], NOW - HOUR);
  syncSessions(board, dir, { now: NOW });
  assert.equal(board.which(id(1)), 'continue-the-board', 'the board made a card for it before /card ran');
  board.attach('the-board', id(1));
  assert.equal(board.which(id(1)), 'the-board');
  assert.equal(front('continue-the-board').status, 'merged');
  assert.equal(front('continue-the-board').merged_into, 'the-board');
  assert.equal(board.which('99999999-aaaa-4aaa-8aaa-999999999999'), null);
});

test('a ship moves a card to Done from Ideas or Next too, which have no Done key of their own', () => {
  const { dir, board, front } = setup();
  sessionFile(dir, 1, [user('An idea', iso(NOW - 3 * DAY))], NOW - 3 * DAY);
  sessionFile(dir, 2, [user('A next one', iso(NOW - 3 * DAY))], NOW - 3 * DAY);
  syncSessions(board, dir, { now: NOW });
  board.move('a-next-one', 'next');
  for (const n of [1, 2]) {
    appendFileSync(path.join(dir, `${id(n)}.jsonl`), `${JSON.stringify(command('ship', iso(NOW + HOUR)))}\n`);
    utimesSync(path.join(dir, `${id(n)}.jsonl`), (NOW + HOUR) / 1000, (NOW + HOUR) / 1000);
  }
  const moved = syncSessions(board, dir, { now: NOW + 2 * HOUR });
  assert.deepEqual(moved.map((c) => [c.slug, c.from, c.to]).sort(), [['a-next-one', 'next', 'done'], ['an-idea', 'idea', 'done']]);
  assert.equal(front('an-idea').status, 'done');
});

// --- Gaps the mutation sweep found (2026-11-14) -------------------------------------------------------------------

const tool = (name, input, at) => ({ type: 'assistant', timestamp: at, entrypoint: 'cli', message: { role: 'assistant', content: [{ type: 'tool_use', name, input }] } });

test('only the ship and handoff skills count: other tools, and other skills, never end a session', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const ended = (n, records) => readSession(sessionFile(dir, n, records)).endedShipped;
  assert.equal(ended(1, [user('Build it', iso(NOW - 3 * HOUR)), tool('Bash', { command: 'git push' }, iso(NOW - HOUR))]), false, 'a plain tool call');
  assert.equal(ended(2, [user('Build it', iso(NOW - 3 * HOUR)), tool('Skill', { skill: 'revise' }, iso(NOW - HOUR))]), false, 'another skill');
  assert.equal(ended(3, [user('Build it', iso(NOW - 3 * HOUR)), command('ship', iso(NOW - 2 * HOUR)), tool('Bash', { command: 'ls' }, iso(NOW - HOUR))]), true, 'a tool call after the ship is still the ship\'s session');
  assert.equal(ended(4, [user('Build it', iso(NOW - 3 * HOUR)), command('ship', iso(NOW - 2 * HOUR)), tool('Skill', { skill: 'handoff' }, iso(NOW - HOUR))]), false, 'Claude running the handoff skill');
});

test('a /card session is never given a card of its own, even after typed prompts, and only ends shipped after a ship', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const file = sessionFile(dir, 1, [command('card', iso(NOW - 3 * HOUR), 'the-board'), user('Now build step 2', iso(NOW - 2 * HOUR))]);
  const scan = scanSession(file);
  assert.equal(scan.session, null, 'it attached itself to its card');
  assert.equal(scan.ended, false, 'no ship yet');
  const blank = scanSession(sessionFile(dir, 2, [command('card', iso(NOW - HOUR), 'x')]));
  assert.equal(blank.ended, false, 'no prompt and no ship is not a finished session');
});

test('a card held by a /card session that never shipped moves to Doing when used, never to Done', () => {
  const { dir, board, front, root } = setup();
  writeFileSync(path.join(root, 'cards', 'the-board.md'), `---\ntitle: The board\nstatus: next\ncreated: 2026-11-14\nsessions:\n  - id: ${id(1)}\n    date: 2026-11-14\n---\n`);
  sessionFile(dir, 1, [command('card', iso(NOW - 2 * HOUR), 'the-board')], NOW - HOUR);
  syncSessions(board, dir, { now: NOW });
  assert.equal(front('the-board').status, 'doing');
});

test('an imported Idea has no done date', () => {
  const { dir, board, front } = setup();
  session(dir, 1, 'Last week work', NOW - 3 * DAY);
  syncSessions(board, dir, { now: NOW });
  assert.equal(front('last-week-work').done, undefined);
});

// --- Gaps the independent test review found (2026-11-14) -----------------------------------------------------------

test('a card with two sessions follows the newest: an old ship doesn\'t close a card whose newer session is live', () => {
  const { dir, board, front, root } = setup();
  writeFileSync(path.join(root, 'cards', 'two.md'), `---\ntitle: Two\nstatus: next\ncreated: 2026-11-01\nsessions:\n  - id: ${id(1)}\n    date: 2026-11-01\n  - id: ${id(2)}\n    date: 2026-11-14\n---\n`);
  sessionFile(dir, 1, [user('Old part', iso(NOW - 3 * DAY)), command('ship', iso(NOW - 2 * DAY))], NOW - 2 * DAY);
  sessionFile(dir, 2, [user('New part', iso(NOW - 2 * HOUR))], NOW - HOUR);
  syncSessions(board, dir, { now: NOW });
  assert.equal(front('two').status, 'doing');
});

test('a ship never moves a Waiting card', () => {
  const { dir, board, front, root } = setup();
  writeFileSync(path.join(root, 'cards', 'w.md'), `---\ntitle: W\nstatus: waiting\ncreated: 2026-11-01\nwaiting: a reply\nsessions:\n  - id: ${id(1)}\n    date: 2026-11-14\n---\n`);
  sessionFile(dir, 1, [user('Work', iso(NOW - 2 * HOUR)), command('ship', iso(NOW - HOUR))], NOW - HOUR);
  assert.deepEqual(syncSessions(board, dir, { now: NOW }), []);
  assert.equal(front('w').status, 'waiting');
});

test('a sidechain (a subagent\'s) prompt is not what the session was asked', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const s = readSession(sessionFile(dir, 1, [user('Subagent brief', iso(NOW - 2 * HOUR), { isSidechain: true }), user('Gabe asks this', iso(NOW - HOUR))]));
  assert.equal(s.title, 'Gabe asks this');
});

test('a file that shrank or was rewritten is read again from the start', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const file = sessionFile(dir, 1, [user('First version of the work', iso(NOW - 2 * HOUR)), reply(iso(NOW - HOUR))]);
  const first = scanSession(file);
  writeFileSync(file, `${JSON.stringify(user('Other', iso(NOW)))}\n`);
  assert.equal(scanSession(file, first).session.title, 'Other');
});

test('a long first prompt is cut to a title, and a new card is dated by the session\'s first record', () => {
  const { dir, board, front } = setup();
  const long = `Write ${'a very long request '.repeat(10)}`;
  sessionFile(dir, 1, [user(long, iso(NOW - 10 * DAY)), reply(iso(NOW - 2 * HOUR))], NOW - HOUR);
  const [made] = syncSessions(board, dir, { now: NOW });
  assert.equal(made.title, long.slice(0, 80).trim());
  assert.equal(front(made.slug).created, new Date(NOW - 10 * DAY).toLocaleDateString('en-CA'));
});

test('quitting a session doesn\'t reopen its card: only a record Claude Code dates counts as use (audit B4)', () => {
  const { dir, board, front, setClock } = setup();
  const file = sessionFile(dir, 1, [user('Footer work', iso(NOW - 2 * HOUR))], NOW - 2 * HOUR);
  syncSessions(board, dir, { now: NOW });
  assert.equal(front('footer-work').status, 'doing');
  board.move('footer-work', 'done');
  appendFileSync(file, `${JSON.stringify({ type: 'last-prompt', sessionId: id(1) })}\n`);
  utimesSync(file, (NOW + 60_000) / 1000, (NOW + 60_000) / 1000);
  setClock(NOW + 2 * 60_000);
  assert.deepEqual(syncSessions(board, dir, { now: NOW + 2 * 60_000 }), []);
  assert.equal(front('footer-work').status, 'done');
});

test('a scan counts the skills, workflows and agents a session used, typed or run by Claude, with when last', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const t1 = NOW - 3 * HOUR;
  const t2 = NOW - HOUR;
  const { state } = scanSession(sessionFile(dir, 1, [
    command('ship', iso(t1)),
    tool('Skill', { skill: 'ship' }, iso(t2)),
    tool('Skill', { skill: 'dead-code-sweep' }, iso(t1)),
    tool('Workflow', { name: 'new-post', args: {} }, iso(t1)),
    tool('Workflow', { scriptPath: '/repo/.claude/workflows/post-review.js' }, iso(t1)),
    tool('Workflow', { script: "export const meta = { name: 'inline' }" }, iso(t1)),
    tool('Workflow', { scriptPath: '/elsewhere/run.js' }, iso(t1)),
    tool('Agent', { subagent_type: 'fact-checker', prompt: 'x' }, iso(t2)),
    tool('Agent', { prompt: 'no type' }, iso(t2)),
    tool('Bash', { command: 'ls' }, iso(t2)),
    user('Build it', iso(t2)),
  ]));
  assert.deepEqual(state.uses, {
    'skill:ship': { n: 2, last: t2 },
    'skill:dead-code-sweep': { n: 1, last: t1 },
    'workflow:new-post': { n: 1, last: t1 },
    'workflow:post-review': { n: 1, last: t1 },
    'agent:fact-checker': { n: 1, last: t2 },
  }, 'an inline script, a script outside .claude/workflows and an agent with no type are no repo tool');
});

test('appended lines add to the counts, and never change the cached scan they resumed from', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const file = sessionFile(dir, 1, [command('revise', iso(NOW - 2 * HOUR))]);
  const first = scanSession(file);
  appendFileSync(file, `${JSON.stringify(command('revise', iso(NOW - HOUR)))}\n`);
  const next = scanSession(file, first);
  assert.deepEqual(next.state.uses['skill:revise'], { n: 2, last: NOW - HOUR });
  assert.deepEqual(first.state.uses['skill:revise'], { n: 1, last: NOW - 2 * HOUR });
  assert.deepEqual(next.state.uses, scanSession(file).state.uses, 'the same as a full read');
});

test('a scan saved before scans counted tools is read again from the start', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const saved = path.join(dir, 'scans.json');
  saveScans(saved, new Map([['old.jsonl', { size: 9, state: { last: 1 } }], ['new.jsonl', { size: 9, state: { last: 1, uses: {} } }]]));
  assert.deepEqual([...loadScans(saved).keys()], ['new.jsonl']);
});

// --- Gaps the second mutation sweep found (2026-12-07) ------------------------------------------------------------

test('only a Skill tool call counts as a skill, and only Claude\'s own records count tool calls', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const at = iso(NOW - HOUR);
  // A user record can carry a tool_use block (a pasted transcript, a hook's echo); only an assistant record is Claude
  // running the tool
  const echoed = { ...tool('Skill', { skill: 'deploy' }, at), type: 'user' };
  const { state } = scanSession(sessionFile(dir, 1, [
    user('Build it', iso(NOW - 2 * HOUR)),
    tool('Bash', { command: 'ls', skill: 'revise' }, at), // another tool whose input happens to name a skill
    echoed,
  ]));
  assert.deepEqual(state.uses, {});
  assert.equal(state.shipAt, 0, 'the echoed deploy never ships the session');
});

test('only a rename record renames a session, and only an AI-title record gives its AI title', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sessions-'));
  const at = '2026-11-01T10:00:00Z';
  // Other records may carry these fields too; only the record whose type says so is the title
  const stray = { type: 'summary', customTitle: 'Not the rename', aiTitle: 'Not the AI title' };
  assert.equal(readSession(sessionFile(dir, 1, [user('Build the pricing page', at), stray])).title, 'Build the pricing page');
});
