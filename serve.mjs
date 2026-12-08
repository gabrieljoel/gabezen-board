#!/usr/bin/env node
// The board's server: `zenboard serve`, then http://localhost:1317 (docs/board.md). It listens on this machine only and
// answers only pages it served itself. Hugo draws every page; a write changes a card through lib/cards.mjs, rebuilds,
// and answers with the whole page, which htmx cuts down to #board. Tests: test/server.test.mjs.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { localDay, MERGE_SCHEMA, openBoard, RANK_SCHEMA } from './lib/cards.mjs';
import { runClaude as claude } from './lib/claude.mjs';
import { loadScans, saveScans, sessionsDir, syncSessions } from './lib/sessions.mjs';
import { launch, terminalArgs } from './lib/terminal.mjs';
import { plansData } from './lib/plans.mjs';
import { toolsData } from './lib/tools.mjs';
import { PKG, writeSite } from './lib/site.mjs';

export const PORT = 1317;
// The board's own sources, and the package's pages and styles (lib/site.mjs mounts them), so a card a Claude session
// wrote, or a change to Zenboard's own layouts, shows on the next load
const WATCHED = ['cards', 'data'];
const WATCHED_PKG = ['layouts', 'static', 'pages', 'data'];
// On every answer: no other site may frame the board and steer a click; a note can't load an outside image
// Scripts and requests only to the board itself, so even a note that slipped past the escaping couldn't load code or
// send a card anywhere; htmx runs with eval off (layouts set htmx-config), so no 'unsafe-eval'. Inline styles stay:
// the cards carry their view-transition names in style attributes
const HEADERS = {
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const EMPTY_FLASH = '<div id="flash"></div>';
const HOME = 'index.html';
const TOOLS_PAGE = 'tools/index.html'; // pages/tools.md, drawn by layouts/tools.html
// How long a Prioritize or Consolidate usually takes, for its progress bar: the median of its last RUNS_KEPT runs that
// finished, or USUAL_MS until it has one (the half minute the button promised before the board timed its own)
const RUNS_KEPT = 5;
const USUAL_MS = 30_000;
const FORM_MAX = 1_000_000; // characters of a POST's form the server reads
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** What `zenboard serve` says when its port is taken, with the next port to try. */
export const portTaken = (port) => `Port ${port} is taken. A board may already be running: open http://localhost:${port}, or start this one on another port with zenboard serve --port ${port + 1}`;

/** What the build-failed page tells you to do, from the file Hugo's error names: a card, Hugo missing, or anything else. */
export function buildHint(error) {
  if (/[/\\]cards[/\\][^/\\\s"]+\.md/.test(error)) return 'Fix the card Hugo names (zenboard check), then reload.';
  if (/spawn hugo ENOENT/i.test(error)) return 'Zenboard needs Hugo to draw the board: install it (brew install hugo on macOS, sudo snap install hugo on Linux), then restart with zenboard serve.';
  return 'Fix the file Hugo names below, then reload. It isn\'t a card.';
}

/** The newest change under the board's sources, so a card a Claude session wrote shows on the next load. */
function newest(file) {
  if (!existsSync(file)) return 0;
  const st = statSync(file);
  if (!st.isDirectory()) return st.mtimeMs;
  return Math.max(st.mtimeMs, ...readdirSync(file).map((f) => newest(path.join(file, f))));
}

// root: the board's folder (<repo>/.board). repo: the repo it tracks; given, the board reads that repo's Claude Code
// sessions (lib/sessions.mjs), its .claude folder for the tools page (lib/tools.mjs) and its plans/ (lib/plans.mjs).
// A test board passes no repo and reads none of them unless it says so. openTerminal: how the Open key starts a
// terminal (tests pass a fake). projects: the global board's (lib/projects.mjs), a function that lists every project
// with its sessions folder, called on each load; each project's sessions are synced, and the cards they make carry it
export async function startServer({ root, repo = null, port = PORT, runClaude = claude, sessions = repo ? sessionsDir(path.resolve(repo)) : null, projects = null, openTerminal = launch, tools = repo ? path.join(repo, '.claude') : null, plans = repo } = {}) {
  if (!root) throw new Error('startServer needs the board\'s folder (root)');
  const board = openBoard(root);
  const site = path.join(root, '.build', 'site');
  let builtAt = 0;
  let buildError = '';
  let queue = Promise.resolve();
  let busy = null; // what Claude is running for the board, one thing at a time, which kind (for its usual time) and since when: { what, kind, since }
  let failed = ''; // why the last run failed, for a page that loaded during it and waits on /busy
  const columnLabel = (status) => yaml.load(readFileSync(path.join(root, 'data', 'flow.yaml'), 'utf8')).columns.find((c) => c.status === status)?.label ?? status;
  const runsFile = path.join(root, '.build', 'runs.json'); // { prioritize: [ms, …], consolidate: [ms, …] }
  let runs = {};
  try { runs = JSON.parse(readFileSync(runsFile, 'utf8')) ?? {}; } catch { /* none timed yet */ }
  // The times go into the page as they are, so only real times count: .build/ is a cache anyone could have left there
  const times = (kind) => (Array.isArray(runs[kind]) ? runs[kind].filter((ms) => Number.isInteger(ms) && ms > 0 && ms < 24 * 3_600_000) : []);
  const usual = (kind) => (times(kind).length ? median(times(kind)) : USUAL_MS);
  const scansFile = path.join(root, '.build', 'sessions.json');
  const scans = sessions || projects ? loadScans(scansFile) : new Map(); // where each session file was last read (lib/sessions.mjs)
  const sync = () => {
    if (!sessions && !projects) return;
    try {
      if (sessions) syncSessions(board, sessions, { cache: scans });
      for (const p of projects ? projects() : []) syncSessions(board, p.sessions, { cache: scans, project: p.path });
      saveScans(scansFile, scans);
    } catch (e) {
      console.error(`Session sync failed: ${e.message}`);
    }
  };

  // The tools page's data, written only when it changed, so a tools load rebuilds only then and the board never does
  const toolsFile = path.join(root, 'data', 'tools.json');
  const writeTools = () => {
    if (!tools) return;
    const json = `${JSON.stringify(toolsData(tools, { labelFor: board.labelFor, scans }), null, 1)}\n`;
    if (!existsSync(toolsFile) || readFileSync(toolsFile, 'utf8') !== json) writeFileSync(toolsFile, json);
  };

  // The plans in plans/ (lib/plans.mjs), for each card's plan key and a page per plan; written only when changed, like
  // the tools. A plan's day counts come from today, so the file changes at most once a day without an edit
  const plansFile = path.join(root, 'data', 'plans.json');
  const writePlans = () => {
    if (!plans) return;
    const json = `${JSON.stringify({ plans: plansData(plans, { cards: board.list(), today: localDay() }) }, null, 1)}\n`;
    if (!existsSync(plansFile) || readFileSync(plansFile, 'utf8') !== json) writeFileSync(plansFile, json);
  };

  // One Hugo build at a time; a build started while one runs waits for it. builtAt is the newest source it saw
  const src = writeSite(root);
  const sources = () => Math.max(...WATCHED.map((f) => newest(path.join(root, f))), ...WATCHED_PKG.map((f) => newest(path.join(PKG, f))));
  function build() {
    queue = queue.then(() => new Promise((resolve) => {
      const started = sources();
      const hugo = spawn('hugo', ['--logLevel', 'error', '--cleanDestinationDir', '-s', src, '-d', site]);
      let out = '';
      hugo.stdout.on('data', (c) => { out += c; });
      hugo.stderr.on('data', (c) => { out += c; });
      hugo.on('error', (e) => { out += `spawn hugo ${e.code ?? e.message}`; });
      hugo.on('close', (code) => {
        builtAt = started;
        buildError = code === 0 ? '' : out.trim() || `hugo exited ${code}`;
        resolve();
      });
    }));
    return queue;
  }
  const fresh = () => (sources() > builtAt ? build() : queue);

  // The last Drop or Merge, for Undo: the files as they were, as the change left them (taken once its answer has
  // synced), and what to call it. Any other request that changes something clears it first, so Undo is offered only
  // in the answer to the Drop or Merge; a Claude session's write in between makes Undo refuse (lib/cards.mjs putBack)
  let undo = null;

  async function page(res, flash = '', file = HOME) {
    sync();
    if (file === TOOLS_PAGE) writeTools();
    writePlans();
    if (undo && !undo.after) undo.after = board.snapshot(undo.files);
    await fresh();
    if (buildError) {
      res.writeHead(500, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' });
      return res.end(`<!doctype html><title>Board: build failed</title><h1>The board didn't build</h1><p>${escapeHtml(buildHint(buildError))}</p><pre>${escapeHtml(buildError)}</pre>`);
    }
    const undoKey = undo ? ` <button class="btn btn-secondary btn-sm" hx-post="/undo" data-undo title="Put back exactly what this changed">Undo</button>` : '';
    // While Claude runs, every page says so and asks /busy until it's done, so a reload or a second tab still sees it
    const running = busy ? `<div class="busy" role="status" data-since="${busy.since}" data-usual="${usual(busy.kind)}" hx-get="/busy" hx-trigger="every 2s">${escapeHtml(busy.what)} is running <span class="run-bar"><span></span></span> <span data-elapsed></span>. This page updates when it's done.</div>` : '';
    // The usual times, for the bars the Prioritize and Consolidate keys start (static/board.js); inside #board, so
    // every swap brings the latest
    const usuals = `<div id="usual" hidden data-prioritize-ms="${usual('prioritize')}" data-consolidate-ms="${usual('consolidate')}"></div>`;
    const html = readFileSync(path.join(site, file), 'utf8')
      .replace(EMPTY_FLASH, (flash ? `<div id="flash" role="alert">${escapeHtml(flash)}${undoKey}</div>` : EMPTY_FLASH) + running + usuals);
    res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' });
    return res.end(html);
  }

  // Prioritize and Consolidate: Claude reads the brief with the instructions in its .md file, the core checks the answer
  async function ask(what, instructions, schema, save, brief = board.brief()) {
    if (busy) throw new Error(`${busy.what} is already running`);
    const kind = path.basename(instructions, '.md');
    busy = { what, kind, since: Date.now() };
    failed = '';
    try {
      const oneThing = board.oneThing(); // a ranking answers this one, even if it changes mid-run
      save(await runClaude({ system: readFileSync(path.join(PKG, instructions), 'utf8'), prompt: brief, schema }), oneThing);
      // Only a run that finished counts toward the usual time: a timeout or a refusal says nothing about it
      runs = { ...runs, [kind]: [...times(kind), Math.max(1, Date.now() - busy.since)].slice(-RUNS_KEPT) };
      mkdirSync(path.dirname(runsFile), { recursive: true });
      writeFileSync(runsFile, JSON.stringify(runs));
    } catch (e) {
      failed = e.message;
      throw e;
    } finally {
      busy = null;
    }
  }

  // A form's fields, or null for one too big to be the board's own (a title, a reason, a ONE THING)
  const readForm = (req) => new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => {
      if (body.length <= FORM_MAX) body += c;
    });
    req.on('end', () => resolve(body.length > FORM_MAX ? null : Object.fromEntries(new URLSearchParams(body))));
  });

  // A GET: the board, the tools page, a plan's page, /busy, or a file of the built site
  async function get(url, res) {
    if (url.pathname === '/') return page(res);
    if (url.pathname === '/tools/' || url.pathname === '/tools') return page(res, '', TOOLS_PAGE);
    // A plan's page (layouts/plans/single.html): its slug is a plans/ file name, so nothing else gets through
    const plan = url.pathname.match(/^\/plans\/([a-z0-9-]+)\/?$/);
    if (plan) {
      writePlans();
      await fresh();
      if (!existsSync(path.join(site, 'plans', plan[1], 'index.html'))) return res.writeHead(404).end('No such plan');
      return page(res, '', `plans/${plan[1]}/index.html`);
    }
    // A page that loaded during a run: nothing to swap until it ends, then the board with why it failed, if it did
    if (url.pathname === '/busy') return busy ? res.writeHead(204).end() : page(res, failed);
    await fresh();
    const file = path.resolve(site, `.${decodeURIComponent(url.pathname)}`);
    if (!file.startsWith(site + path.sep) || !existsSync(file) || statSync(file).isDirectory()) return res.writeHead(404).end('Not found');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    return res.end(readFileSync(file));
  }

  // A POST's change to the board: the flash to show, or null for a route the board doesn't have. last is the Undo
  // that was offered before this request
  async function act(url, form, last) {
    const move = url.pathname.match(/^\/cards\/([^/]+)\/move$/);
    const mergeInto = url.pathname.match(/^\/cards\/([^/]+)\/merge-into$/);
    const suggestion = url.pathname.match(/^\/merges\/([^/]+)\/(accept|dismiss)$/);
    const restore = url.pathname.match(/^\/cards\/([^/]+)\/restore$/);
    const opening = url.pathname.match(/^\/cards\/([^/]+)\/open$/);
    let flash = '';
    // Drop and Merge hide cards: keep their files as they were before it, and say what happened with an Undo key
    const before = (files) => ({ files, snap: board.snapshot(files) });
    const undoable = (kept, label) => {
      undo = { ...kept, label };
      flash = label;
    };
    try {
      if (url.pathname === '/cards') board.create(form.title);
      else if (move) {
        const to = url.searchParams.get('to');
        const kept = board.hides(to) ? before({ cards: [move[1]] }) : null;
        board.move(move[1], to, { waiting: form.waiting, after: form.after || undefined });
        if (kept) undoable(kept, `Dropped “${board.title(move[1])}”.`);
      }
      else if (url.pathname === '/undo') {
        if (!last) throw new Error('Nothing to undo');
        undo = null;
        board.putBack(last.snap, last.after);
        flash = `Undone: ${last.label}`;
      }
      else if (restore) board.restore(restore[1]);
      else if (opening) {
        // The command comes from lib/cards.mjs, never from the request
        const anew = url.searchParams.has('fresh');
        const command = board.openCommand(opening[1], url.searchParams.get('session') || undefined, { fresh: anew });
        await openTerminal(terminalArgs(root, command, board.projectOf(opening[1])));
        flash = `${anew ? 'Started a new session on' : 'Opened'} “${board.title(opening[1])}” in Claude Code.`;
      }
      else if (url.pathname === '/one-thing') board.setOneThing(form.text);
      else if (url.pathname === '/prioritize') await ask('Prioritize', 'prioritize.md', RANK_SCHEMA, (a, oneThing) => board.rank(a, oneThing));
      else if (url.pathname === '/consolidate') {
        const column = url.searchParams.get('column');
        await ask(`Consolidate ${columnLabel(column)}`, 'consolidate.md', MERGE_SCHEMA, (a) => board.suggestMerges(a, column), board.brief(column));
      }
      else if (mergeInto) {
        const target = String(form.target ?? '').trim();
        const kept = before({ cards: [mergeInto[1], target] });
        board.merge(target, [mergeInto[1]]);
        undoable(kept, `Merged “${board.title(mergeInto[1])}” into “${board.title(target)}”.`);
      }
      else if (suggestion?.[2] === 'accept') {
        const g = board.suggestion(suggestion[1]);
        const kept = g ? before({ cards: g.slugs, data: ['merges'] }) : null;
        board.acceptMerge(suggestion[1], form.slugs?.split(' '));
        undoable(kept, `Merged ${g.slugs.length} cards into “${g.title}”.`);
      }
      else if (suggestion) board.dismissMerge(suggestion[1]);
      else return null;
    } catch (e) {
      flash = e.message;
    }
    return flash;
  }

  async function handle(req, res) {
    const own = [`localhost:${port}`, `127.0.0.1:${port}`];
    // Another site, or a DNS name pointed at this machine, gets nothing: not the cards, not a write
    if (!own.includes(req.headers.host)) return res.writeHead(403).end('Forbidden');
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === 'GET') return get(url, res);
    if (req.method !== 'POST') return res.writeHead(405).end();
    if (req.headers.origin !== `http://${req.headers.host}`) return res.writeHead(403).end('Forbidden');

    const form = await readForm(req);
    if (!form) return res.writeHead(413).end('Too much text for one form');
    const last = undo;
    if (url.pathname !== '/undo') undo = null;
    const flash = await act(url, form, last);
    if (flash === null) return res.writeHead(404).end('Not found');
    return page(res, flash);
  }

  const server = http.createServer((req, res) => {
    for (const [name, value] of Object.entries(HEADERS)) res.setHeader(name, value);
    handle(req, res).catch((e) => {
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' });
      res.end(`The board hit an error: ${e.message}`);
    });
  });
  // A taken port is the usual reason a start fails, so it gets a sentence instead of Node's stack trace
  await new Promise((resolve, reject) => {
    server.once('error', (e) => reject(e.code === 'EADDRINUSE' ? new Error(portTaken(port)) : e));
    server.listen(port, '127.0.0.1', resolve);
  });
  ({ port } = server.address());
  await build();
  return { server, url: `http://localhost:${port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}

