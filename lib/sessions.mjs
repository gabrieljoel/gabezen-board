// Keeps the board in step with Claude Code's sessions, read from Claude Code's own session files (one .jsonl per
// session, under ~/.claude/projects/). The server runs it on every load; `zenboard sync-sessions` runs it by hand.
//
// The rules: a session nobody has a card for gets one. A card whose session was worked on in the last day moves to
// Doing (from Ideas, Next or Done, never from Waiting). A Doing card whose sessions and last move are over a week old
// moves to Done, and so does a card whose latest session ended with /ship or /deploy (a /handoff after it means the
// work goes on). A move by hand wins until the session is worked on after it (the card's `moved:`).
//
// "Worked on" is the newest record Claude Code dated: it also appends undated records (when a session quits, for
// one), which don't count. A file's modified time only says it has new lines; each file is read once and then only
// those (loadScans/saveScans keep where each stopped).
//
// Of what was typed, only the first line of the first prompt reaches a card, cut to TITLE_MAX, as the title of a
// session with no title of its own. The session's note is IMPORTED_NOTE, since cards are committed and a prompt can
// hold anything pasted into it. Each scan also counts the skills, workflows and agents the session used (`uses`), for
// the tools page (lib/tools.mjs). The format isn't documented by Anthropic, so every field is read defensively: a
// line that doesn't parse or lacks a field is skipped. Tests: test/sessions.test.mjs.
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { IMPORTED_NOTE, slugify } from './cards.mjs';

const DAY_MS = 86_400_000;
const RECENT_MS = DAY_MS; // worked on this recently, a card belongs in Doing
const STALE_MS = 7 * DAY_MS; // quiet this long, it's finished
const MOVABLE = ['idea', 'next', 'done']; // the columns a session's activity pulls a card out of
const OPEN = ['idea', 'next', 'doing']; // the columns a ship moves a card out of, to Done
// What ends a piece of work: Claude Code's built-in /ship, or a /deploy skill of your own
const SHIP_SKILLS = new Set(['deploy', 'ship']);
const TITLE_MAX = 80; // characters of a first prompt kept as a title

const localDay = (ms) => new Date(ms).toLocaleDateString('en-CA');
const typedText = (content) => (typeof content === 'string' ? content
  : Array.isArray(content) ? content.filter((c) => c?.type === 'text').map((c) => c.text).join('\n') : '');

/** Where Claude Code keeps a repo's sessions: its path with / and . as dashes. */
export const sessionsDir = (repoRoot, home = os.homedir()) => path.join(home, '.claude', 'projects', repoRoot.replace(/[/.]/g, '-'));

// A slash command as Claude Code records it, with what was typed after it
const COMMAND = /<command-name>\/([\w:-]+)<\/command-name>(?:\s*<command-args>([\s\S]*?)<\/command-args>)?/;

const blank = () => ({ custom: '', ai: '', prompt: '', headless: false, carded: false, first: 0, last: 0, promptAt: 0, shipAt: 0, handoffAt: 0, uses: {} });

// A workflow run from its file in this repo, rather than by name or as an inline script (which is no repo tool)
const WORKFLOW_FILE = /\.claude\/workflows\/([\w-]+)\.js$/;
/** The tool a tool_use ran, as `kind:name`, or null for any other tool. The Skill tool runs workflows too. */
function toolOf(b) {
  if (b?.type !== 'tool_use') return null;
  if (b.name === 'Skill' && b.input?.skill) return `skill:${b.input.skill}`;
  if (b.name === 'Agent' && b.input?.subagent_type) return `agent:${b.input.subagent_type}`;
  if (b.name !== 'Workflow') return null;
  const name = b.input?.name ?? String(b.input?.scriptPath ?? '').match(WORKFLOW_FILE)?.[1];
  return name ? `workflow:${name}` : null;
}
// A new entry each time, never a change to the old one: a resumed scan's state is a shallow copy of the cached one
const use = (state, key, at) => {
  const was = state.uses[key];
  state.uses[key] = { n: (was?.n ?? 0) + 1, last: Math.max(was?.last ?? 0, at || 0) };
};

function absorb(state, r) {
  if (r.entrypoint?.startsWith('sdk')) state.headless = true; // claude -p, a script's run
  const at = Date.parse(r.timestamp ?? '');
  if (!Number.isNaN(at)) {
    state.first = state.first ? Math.min(state.first, at) : at;
    state.last = Math.max(state.last, at);
  }
  if (r.type === 'custom-title' && r.customTitle) state.custom = r.customTitle;
  if (r.type === 'ai-title' && r.aiTitle) state.ai = r.aiTitle;
  if (r.type === 'assistant' && Array.isArray(r.message?.content)) {
    for (const b of r.message.content) {
      const tool = toolOf(b);
      if (tool) use(state, tool, at);
      if (b?.type === 'tool_use' && b.name === 'Skill' && SHIP_SKILLS.has(b.input?.skill)) state.shipAt = at;
      if (b?.type === 'tool_use' && b.name === 'Skill' && b.input?.skill === 'handoff') state.handoffAt = at;
    }
  }
  if (r.type !== 'user' || r.isMeta || r.isSidechain) return;
  const text = typedText(r.message?.content).trim();
  if (!text) return;
  const ask = (words) => {
    if (!state.prompt) state.prompt = words;
    state.promptAt = at;
  };
  const cmd = text.match(COMMAND);
  if (!cmd) {
    if (!text.startsWith('<')) ask(text); // other <tags> are Claude Code's own output, not typed
    return;
  }
  use(state, `skill:${cmd[1]}`, at);
  if (SHIP_SKILLS.has(cmd[1])) state.shipAt = at;
  else if (cmd[1] === 'handoff') state.handoffAt = at;
  else if (cmd[1] === 'card') state.carded = true; // /card attaches the session to its card itself
  else if (cmd[2]?.trim()) ask(`/${cmd[1]} ${cmd[2].trim()}`);
}

// Finished: /ship or /deploy, typed or run by Claude, came after the last thing asked, and no /handoff after it
const shipped = (s) => s.shipAt > 0 && s.shipAt >= s.promptAt && !(s.handoffAt > s.shipAt);

/**
 * Reads a session file from where `prev` stopped (Claude Code only appends), or from the start. Returns { size, state,
 * ended, session }: `ended` says it finished with a ship; `session` is { id, title, started, endedShipped } or
 * null for a headless run, one nobody typed into, or one that attached itself with /card.
 */
export function scanSession(file, prev) {
  const size = statSync(file).size;
  const resume = prev?.state && prev.size <= size;
  const state = resume ? { ...prev.state, uses: { ...prev.state.uses } } : blank();
  let read = resume ? prev.size : 0;
  if (size > read) {
    const buf = Buffer.alloc(size - read);
    const fd = openSync(file, 'r');
    readSync(fd, buf, 0, buf.length, read);
    closeSync(fd);
    const whole = buf.lastIndexOf(0x0a) + 1; // a line still being written waits for the next read
    for (const line of buf.subarray(0, whole).toString('utf8').split('\n')) {
      if (!line) continue;
      let r;
      try {
        r = JSON.parse(line);
      } catch {
        continue;
      }
      absorb(state, r);
    }
    read += whole;
  }
  const ended = shipped(state);
  const session = state.headless || state.carded || !state.prompt || !state.last ? null : {
    id: path.basename(file, '.jsonl'),
    title: (state.custom || state.ai || state.prompt.split('\n')[0]).trim().slice(0, TITLE_MAX),
    started: localDay(state.first),
    endedShipped: ended,
  };
  return { size: read, state, ended, session };
}

export const readSession = (file) => scanSession(file).session;

/**
 * The scans saved between runs (.board/.build/), so only new lines are ever read twice. A scan saved before scans
 * counted tools has no `uses`, so its file is read again from the start.
 */
export function loadScans(file) {
  try {
    return new Map(Object.entries(JSON.parse(readFileSync(file, 'utf8'))).filter(([, scan]) => scan?.state?.uses));
  } catch {
    return new Map();
  }
}
export function saveScans(file, scans) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(Object.fromEntries(scans)));
}

/**
 * Brings the board in line with the sessions in `dir`. Returns the changes: { slug, title, from (null: new), to }.
 * `project`: on the global board, the project folder those sessions ran in, which the cards they make carry.
 */
export function syncSessions(board, dir, { now = Date.now(), dryRun = false, cache = new Map(), project } = {}) {
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir).filter((f) => f.endsWith('.jsonl'))
    .map((f) => ({ file: path.join(dir, f), id: f.slice(0, -'.jsonl'.length), touched: statSync(path.join(dir, f)).mtimeMs }));
  // Every file is scanned (only its new lines), since a card's sessions can end with a ship
  const scans = new Map();
  for (const f of files) {
    let scan = cache.get(f.file);
    if (scan?.touched !== f.touched) {
      scan = { touched: f.touched, ...scanSession(f.file, scan) };
      cache.set(f.file, scan);
    }
    scans.set(f.id, scan);
  }
  const cards = board.list();
  const changes = [];

  for (const c of cards) {
    const mine = (c.front.sessions ?? []).map((s) => scans.get(s.id)).filter(Boolean);
    if (!mine.length) continue;
    const latest = mine.reduce((a, b) => (b.state.last > a.state.last ? b : a));
    const last = latest.state.last;
    const moved = Date.parse(c.front.moved ?? '') || 0;
    let to = null;
    if (OPEN.includes(c.front.status) && latest.ended && latest.state.shipAt > moved) to = 'done';
    else if (MOVABLE.includes(c.front.status) && !latest.ended && now - last < RECENT_MS && last > moved) to = 'doing';
    else if (c.front.status === 'doing' && now - Math.max(last, moved) > STALE_MS) to = 'done';
    if (!to || to === c.front.status) continue;
    if (!dryRun) board.move(c.slug, to, { auto: true });
    changes.push({ slug: c.slug, title: c.front.title, from: c.front.status, to });
  }

  const onCard = new Set(cards.flatMap((c) => (c.front.sessions ?? []).map((s) => s.id)));
  const lastOf = (f) => scans.get(f.id).state.last;
  for (const f of files.filter((x) => !onCard.has(x.id)).sort((a, b) => lastOf(a) - lastOf(b))) {
    const { session, ended } = scans.get(f.id);
    if (!session) continue;
    const age = now - lastOf(f);
    const to = ended || age > STALE_MS ? 'done' : age < RECENT_MS ? 'doing' : 'idea';
    const day = localDay(lastOf(f));
    const title = slugify(session.title) ? session.title : `Session ${f.id.slice(0, 8)}`;
    const slug = dryRun ? slugify(title)
      : board.create(title, { status: to, created: session.started, done: day, sessions: [{ id: f.id, date: day, note: IMPORTED_NOTE }], project });
    changes.push({ slug, title, from: null, to });
  }
  return changes;
}
