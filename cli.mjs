#!/usr/bin/env node
// The board from a shell: `zenboard <command>` (bin/zenboard.mjs runs this). Claude sessions change cards only through
// this (docs/board.md), so they follow the same rules as the board's buttons (lib/cards.mjs). It never builds the
// site: the server rebuilds when it sees a changed card.
//
//   new "<title>" [--body <text>|-] [--status <s>] [--waiting <text>] [--after YYYY-MM-DD]   prints the new slug
//   move <slug> <status> [--waiting <text>] [--after YYYY-MM-DD]
//   attach <slug> [--id <session id>] [--note <text>]   the id defaults to this session's ($CLAUDE_CODE_SESSION_ID)
//   handoff <slug> <file>|-                          appends a dated handoff section to the card
//   rank <json>|-                                     saves a Prioritize answer (RANK_SCHEMA in lib/cards.mjs)
//   brief                                             what Prioritize ranks: the ONE THING and the open cards
//   one-thing "<text>"
//   list [<status>]                                   slug, status, title per line
//   check [--hook]                                    cards, then plans (lib/plans.mjs); --hook: one hand-edited card only
//   plans [--card <slug>]                             each plan's status, card, next step, flags, and "no summary" (docs/plans.md)
//   merge <target> <slug...> [--title <text>]         folds cards into the target: its sessions and notes, the rest hidden
//   open <slug> [--fresh] [--print]                   opens the card in Claude Code in a new terminal window, as its Open key
//                                                     does; --fresh starts a new session even when it has one; --print only prints the arguments
//   which [--id <session id>]                         the card a session is on (this session's by default)
//   label <slug> <label>                              sets a card's label by hand (data/labels.yaml)
//   relabel                                           labels every card that has none, from its title
//   sync-sessions [--dry-run]                         bring the board in line with Claude Code's sessions (lib/sessions.mjs)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { localDay, openBoard } from './lib/cards.mjs';
import { CLOSED, readPlans } from './lib/plans.mjs';
import { launch, terminalArgs } from './lib/terminal.mjs';
import { loadScans, saveScans, sessionsDir, syncSessions } from './lib/sessions.mjs';
import { findRoot } from './lib/site.mjs';
import { boardConfig, discoverProjects } from './lib/projects.mjs';
import { execFileSync } from 'node:child_process';

const root = findRoot();
const board = openBoard(root);
const { positionals: [command, ...rest], values: opt } = parseArgs({
  allowPositionals: true,
  options: { body: { type: 'string' }, status: { type: 'string' }, waiting: { type: 'string' }, after: { type: 'string' },
    id: { type: 'string' }, card: { type: 'string' }, note: { type: 'string' }, title: { type: 'string' }, hook: { type: 'boolean' }, 'dry-run': { type: 'boolean' },
    fresh: { type: 'boolean' }, print: { type: 'boolean' } },
});
const text = (arg) => (arg === '-' ? readFileSync(0, 'utf8') : arg);

// A repo's board lives in the repo it tracks, so the repo is .board/'s parent. The global board (~/.zenboard) tracks
// every project (lib/projects.mjs); a card made from a shell there is about the project the shell is in
const config = boardConfig(root);
const repo = path.dirname(path.resolve(root));
function here() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return process.cwd();
  }
}
const plans = () => (config.global ? [] : readPlans(repo, { cards: board.list(), today: localDay() }));

function check() {
  // A card's problem names its file as you'd open it: .board/cards/x.md in a repo, the full path on the global board
  const cardFile = (name) => (config.global ? path.join(root, 'cards', name) : path.join('.board', 'cards', name));
  if (!opt.hook) return [...board.check().map((p) => ({ ...p, file: cardFile(p.file) })), ...plans().flatMap((p) => p.problems.map((problem) => ({ file: p.file, problem })))];
  // A PostToolUse hook: only a card file this edit left behind
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  const file = path.resolve(input.tool_input?.file_path ?? '');
  const cards = path.join(path.resolve(root), 'cards');
  if (path.dirname(file) !== cards || !file.endsWith('.md')) return [];
  try {
    readFileSync(file);
  } catch {
    return [];
  }
  return board.check(path.basename(file)).map((p) => ({ ...p, file: cardFile(p.file) }));
}

try {
  switch (command) {
    case 'new':
      console.log(board.create(rest[0], { body: opt.body === undefined ? '' : text(opt.body), status: opt.status, waiting: opt.waiting, after: opt.after, project: config.global ? here() : undefined }));
      break;
    case 'move':
      board.move(rest[0], rest[1], { waiting: opt.waiting, after: opt.after });
      break;
    case 'attach':
      board.attach(rest[0], opt.id || process.env.CLAUDE_CODE_SESSION_ID || '', opt.note);
      break;
    case 'handoff':
      board.handoff(rest[0], rest[1] === '-' ? text('-') : readFileSync(rest[1], 'utf8'));
      break;
    case 'rank':
      board.rank(text(rest[0] ?? '-'));
      break;
    case 'brief':
      console.log(board.brief());
      break;
    case 'one-thing':
      board.setOneThing(rest.join(' '));
      break;
    case 'list':
      for (const c of board.list().filter((x) => !rest[0] || x.front.status === rest[0])) console.log(`${c.slug}\t${c.front.status}\t${c.front.title}`);
      break;
    case 'check': {
      const problems = check();
      if (problems.length) {
        process.stderr.write(`${problems.map((p) => `${p.file}: ${p.problem}`).join('\n')}\n`);
        process.exit(opt.hook ? 2 : 1);
      }
      break;
    }
    case 'plans':
      for (const p of plans().filter((x) => !opt.card || x.card === opt.card)) {
        const next = p.next ? `next: ${p.next.id} ${p.next.name}` : p.steps.length ? 'every step done' : 'no build order';
        console.log([p.file, p.status ?? '(no status)', p.card ? `card ${p.card} (${p.cardStatus ?? 'missing'})` : 'no card', `changed ${p.changed ?? '?'}`, next].join('\t'));
        // An open plan's page leads with its summary (docs/plans.md "What a plan holds"); a done one doesn't need it
        if (!p.summary && !CLOSED.includes(p.status)) console.log('  no summary');
        for (const f of [...p.problems, ...p.flags]) console.log(`  ${f}`);
        if (p.drift.length) console.log(`  drift: ${p.drift.join(', ')}`);
      }
      break;
    case 'merge':
      board.merge(rest[0], rest.slice(1), { title: opt.title });
      break;
    case 'open': {
      const args = terminalArgs(root, board.openCommand(rest[0], undefined, { fresh: opt.fresh }), board.projectOf(rest[0]));
      if (opt.print) console.log(JSON.stringify(args));
      else await launch(args);
      break;
    }
    case 'which': {
      const slug = board.which(opt.id || process.env.CLAUDE_CODE_SESSION_ID || '');
      if (!slug) throw new Error('This session is on no card yet (zenboard sync-sessions makes one)');
      console.log(slug);
      break;
    }
    case 'path':
      // Where the board is, or a card's file, so a skill can read it wherever the board lives (a repo's .board/ or ~/.zenboard)
      if (rest[0] && !board.list().some((c) => c.slug === rest[0])) throw new Error(`No card "${rest[0]}"`);
      console.log(rest[0] ? path.join(root, 'cards', `${rest[0]}.md`) : root);
      break;
    case 'label':
      board.label(rest[0], rest[1]);
      break;
    case 'relabel':
      console.log(`Labeled ${board.relabel()} card(s)`);
      break;
    case 'sync-sessions': {
      const scansFile = path.join(root, '.build', 'sessions.json'); // shared with the server (serve.mjs)
      const scans = loadScans(scansFile);
      const changes = config.global
        ? discoverProjects({ ignore: config.ignore }).flatMap((p) => syncSessions(board, p.sessions, { dryRun: opt['dry-run'], cache: scans, project: p.path }))
        : syncSessions(board, sessionsDir(repo), { dryRun: opt['dry-run'], cache: scans });
      saveScans(scansFile, scans);
      for (const c of changes) console.log(`${c.from ?? 'new'} → ${c.to}\t${c.slug}\t${c.title}`);
      console.log(`${opt['dry-run'] ? 'Would change' : 'Changed'} ${changes.length} card(s)`);
      break;
    }
    default:
      throw new Error(`Unknown command "${command ?? ''}". Run zenboard help for the commands`);
  }
} catch (e) {
  process.stderr.write(`${e.message}\n`);
  process.exit(1);
}
