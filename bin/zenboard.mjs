#!/usr/bin/env node
// zenboard: `init` sets up a board in this repo, `serve` runs it, anything else is a card command (cli.mjs).
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { findRoot, globalRoot, PKG } from '../lib/site.mjs';
import { boardConfig, discoverProjects } from '../lib/projects.mjs';

const HELP = `zenboard: a local kanban board for your Claude Code sessions, skills, workflows and agents

  zenboard init --global            one board for all your projects, in ~/.zenboard (recommended)
  zenboard init                     a board for this repo alone, in .board/ (wins over the global one here)
  zenboard serve [--port 1317]      run the board at http://localhost:1317 (needs Hugo: brew install hugo)
  zenboard projects                 the projects the global board tracks

Every command finds the nearest .board/ above the current folder, else ~/.zenboard.

Card commands (what Claude sessions run; the board's buttons follow the same rules):
  new "<title>" [--body <text>|-] [--status <s>] [--waiting <text>] [--after YYYY-MM-DD]
  move <slug> <status> [--waiting <text>] [--after YYYY-MM-DD]
  attach <slug> [--id <session id>] [--note <text>]
  handoff <slug> <file>|-           append a dated handoff prompt to the card
  open <slug> [--fresh] [--print]   open the card in Claude Code in a new terminal
  which [--id <session id>]         the card a session is on
  path [<slug>]                     the board's folder, or a card's file
  list [<status>] | check [--hook] | plans [--card <slug>]
  merge <target> <slug...> [--title <text>] | label <slug> <label> | relabel
  brief | one-thing "<text>" | rank <json>|-
  sync-sessions [--dry-run]         bring cards in line with this repo's Claude Code sessions

Docs: ${path.join(PKG, 'docs', 'board.md')}`;

const [command, ...rest] = process.argv.slice(2);

function init(global) {
  const repo = process.cwd();
  const root = global ? globalRoot() : path.join(repo, '.board');
  if (existsSync(root)) {
    console.log(`${root} is already set up.`);
    return;
  }
  mkdirSync(path.join(root, 'cards'), { recursive: true });
  writeFileSync(path.join(root, 'cards', '.gitkeep'), '');
  cpSync(path.join(PKG, 'data'), path.join(root, 'data'), { recursive: true });
  // How Open starts a terminal is yours, never a repo's (lib/terminal.mjs terminalFile), so a repo board gets none
  if (!global) rmSync(path.join(root, 'data', 'terminal.yaml'));
  cpSync(path.join(PKG, '.board-template', 'CLAUDE.md'), path.join(root, 'CLAUDE.md'));
  writeFileSync(path.join(root, '.gitignore'), '# Made by the server on each load\n.build/\ndata/merges.yaml\ndata/tools.json\ndata/plans.json\n');
  if (global) {
    writeFileSync(path.join(root, 'board.yaml'), `# The global board: every project with Claude Code sessions (lib/projects.mjs). Temp folders and folders that
# are gone are left out on their own; add a path (that folder and everything in it) or a folder name to leave out more.
global: true
ignore: []
`);
    console.log(`Made ${root}: one board for every project you've used Claude Code in.

Next:
  1. zenboard serve, then open http://localhost:1317. Each project's sessions become cards, tagged with the project.
  2. Install the skills (/card, /handoff, /board, /prioritize, /project-plan) in Claude Code:
       /plugin marketplace add ${PKG}
       /plugin install zenboard@gabezen
  3. Optional, so every session knows the board: add to ~/.claude/CLAUDE.md
       The kanban board of open work is at ~/.zenboard; read ~/.zenboard/CLAUDE.md before changing a card.
  zenboard projects lists what it tracks; ~/.zenboard/board.yaml leaves projects out.`);
    return;
  }
  console.log(`Made ${path.relative(repo, root)}/: cards/, data/ (columns, labels), CLAUDE.md. How Open starts a terminal is set in your own ~/.config/zenboard/terminal.yaml, never in a repo.

Next:
  1. Tell Claude sessions about it: add this line to your CLAUDE.md:
       The kanban board of open work is in .board/; read .board/CLAUDE.md before changing a card.
  2. Install the skills (/card, /handoff, /board, /prioritize, /project-plan), in Claude Code:
       /plugin marketplace add ${PKG}
       /plugin install zenboard@gabezen
     (or copy ${path.join(PKG, 'plugin', 'skills')}/* into .claude/skills/)
  3. zenboard serve, then open http://localhost:1317`);
}

async function serve() {
  const { values } = parseArgs({ args: rest, options: { port: { type: 'string' } } });
  const root = findRoot();
  const { startServer, PORT } = await import('../serve.mjs');
  const port = values.port ? Number(values.port) : PORT;
  const config = boardConfig(root);
  // The global board: every project's sessions, and the tools in ~/.claude (user-level skills, agents and workflows)
  const options = config.global
    ? { root, port, projects: () => discoverProjects({ ignore: config.ignore }), tools: path.join(path.dirname(root), '.claude') }
    : { root, repo: path.dirname(root), port };
  const { url } = await startServer(options);
  if (config.global) console.log(`Tracking ${discoverProjects({ ignore: config.ignore }).length} projects (zenboard projects lists them)`);
  console.log(`The board is at ${url}`);
}

try {
  if (!command || command === 'help' || command === '--help' || command === '-h') console.log(HELP);
  else if (command === '--version' || command === '-v') console.log(JSON.parse(readFileSync(path.join(PKG, 'package.json'), 'utf8')).version);
  else if (command === 'init') init(rest.includes('--global'));
  else if (command === 'projects') {
    const config = boardConfig(findRoot());
    if (!config.global) console.log('This is a repo board: it tracks this repo alone. zenboard init --global makes the board for all projects.');
    else for (const p of discoverProjects({ ignore: config.ignore })) console.log(`${p.name}\t${p.path}`);
  }
  else if (command === 'serve') await serve();
  else await import('../cli.mjs');
} catch (e) {
  process.stderr.write(`${e.message}\n`);
  process.exit(1);
}
