// Opening a Claude Code session in a terminal of its own, for the board's Open keys (serve.mjs) and `zenboard open`
// (cli.mjs). The program and its arguments are in a terminal.yaml of the user's own (terminalFile): never a repo
// board's, since a cloned repo's .board/ could otherwise make the Open key run any program. The command comes from
// lib/cards.mjs openCommand, never from a request, and a card's project folder must be a real folder.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import { boardConfig } from './projects.mjs';
import { globalRoot, PKG } from './site.mjs';

// A Claude Code session's own variables. A session started with them inherited thinks it's a child session and
// saves no transcript , and a terminal app a session launched keeps them for every
// tab it opens later, so the command clears them as well as the launch
const SESSION_VARS = ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_CODE_SESSION_ATTENDED', 'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_PID'];
const isSessionVar = (name) => SESSION_VARS.includes(name) || /^CLAUDE_CODE_(SESSION|CHILD|MESSAGING)/.test(name);

/**
 * The terminal.yaml to use: the global board's own (it lives in your home folder), else ~/.zenboard's if you have a
 * global board, else ~/.config/zenboard/terminal.yaml, else the package's default. A repo board's data/terminal.yaml
 * is never read: a repo you cloned decides nothing about what runs on your machine.
 */
export function terminalFile(root, home = os.homedir()) {
  const mine = [
    ...(boardConfig(root).global ? [path.join(root, 'data', 'terminal.yaml')] : []),
    path.join(globalRoot(home), 'data', 'terminal.yaml'),
    path.join(home, '.config', 'zenboard', 'terminal.yaml'),
  ];
  return mine.find((f) => existsSync(f)) ?? path.join(PKG, 'data', 'terminal.yaml');
}

// A folder Open may start in: absolute, no control characters (a newline could end a command line), and really there
function checkDir(dir) {
  if (!path.isAbsolute(dir) || /[\u0000-\u001f\u007f]/.test(dir)) throw new Error(`"${dir}" isn't a folder Open can start in`);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`The card's project folder ${dir} isn't there any more`);
  return dir;
}

/**
 * terminal.yaml's arguments with {dir}, {clean} and {command} filled in. {dir} is `project` (a global board's card's
 * folder) or else the repo the board sits in, .board/'s parent.
 */
export function terminalArgs(root, command, project = null, { home = os.homedir() } = {}) {
  const { open: template } = yaml.load(readFileSync(terminalFile(root, home), 'utf8'));
  if (!Array.isArray(template) || !template.every((a) => typeof a === 'string')) throw new Error('terminal.yaml needs `open:`, a list of strings');
  const dir = checkDir(project ?? path.dirname(path.resolve(root)));
  const names = [...new Set([...SESSION_VARS, ...Object.keys(process.env).filter(isSessionVar)])];
  const clean = `env ${names.map((n) => `-u ${n}`).join(' ')}`;
  return template.map((a) => a.replaceAll('{dir}', dir).replaceAll('{clean}', clean).replaceAll('{command}', command));
}

const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !isSessionVar(k)));

// Left running when the board or the session that asked for it stops
export const launch = (args) => spawn(args[0], args.slice(1), { detached: true, stdio: 'ignore', env: cleanEnv() }).unref();
