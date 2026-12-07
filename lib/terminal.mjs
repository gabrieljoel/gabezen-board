// Opening a Claude Code session in a terminal of its own, for the board's Open keys (serve.mjs) and `zenboard open`
// (cli.mjs). The program and its arguments are in a terminal.yaml in the user's home folder (terminalFile), never in a
// board's own folder: a cloned repo's .board/ could otherwise make the Open key run any program. The command comes from
// lib/cards.mjs openCommand, never from a request, and the folder it starts in must be a real folder.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import { boardConfig } from './projects.mjs';
import { globalRoot, PKG } from './site.mjs';

// A Claude Code session's own variables. A session started with them inherited thinks it's a child session and
// saves no transcript, and a terminal app a session launched keeps them for every tab it opens later, so the command
// clears them as well as the launch
const SESSION_VARS = ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_CODE_SESSION_ATTENDED', 'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_PID'];
// The names go into a shell command ({clean}), so only a plain variable name counts
const isSessionVar = (name) => SESSION_VARS.includes(name) || /^CLAUDE_CODE_(SESSION|CHILD|MESSAGING)\w*$/.test(name);

/**
 * The terminal.yaml to use: the global board's (~/.zenboard/data/terminal.yaml), else ~/.config/zenboard/terminal.yaml,
 * else the package's default. All three are the user's own. A board's folder is never asked, so a repo you cloned
 * decides nothing about what runs on your machine, even if its board.yaml claims to be the global board.
 */
export function terminalFile(home = os.homedir()) {
  const mine = [path.join(globalRoot(home), 'data', 'terminal.yaml'), path.join(home, '.config', 'zenboard', 'terminal.yaml')];
  return mine.find((f) => existsSync(f)) ?? path.join(PKG, 'data', 'terminal.yaml');
}

// A folder Open may start in: absolute, no control characters (a newline could end a command line), and really there
function checkDir(dir) {
  if (!path.isAbsolute(dir) || /[\u0000-\u001f\u007f]/.test(dir)) throw new Error(`"${dir}" isn't a folder Open can start in`);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`The card's project folder ${dir} isn't there any more`);
  return dir;
}

/**
 * terminal.yaml's arguments with {dir}, {clean} and {command} filled in. {dir} is `project` on the global board (the
 * folder its card is about), and otherwise the repo the board sits in, .board/'s parent: a repo board's card can't
 * send Open to another folder.
 */
export function terminalArgs(root, command, project = null, { home = os.homedir() } = {}) {
  const { open: template } = yaml.load(readFileSync(terminalFile(home), 'utf8')) ?? {};
  if (!Array.isArray(template) || !template.every((a) => typeof a === 'string')) throw new Error('terminal.yaml needs `open:`, a list of strings');
  const dir = checkDir((boardConfig(root, home).global && project) || path.dirname(path.resolve(root)));
  const names = [...new Set([...SESSION_VARS, ...Object.keys(process.env).filter(isSessionVar)])];
  const clean = `env ${names.map((n) => `-u ${n}`).join(' ')}`;
  return template.map((a) => a.replaceAll('{dir}', dir).replaceAll('{clean}', clean).replaceAll('{command}', command));
}

const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !isSessionVar(k)));

/**
 * Starts the terminal, left running when the board or the session that asked for it stops. Resolves once the program
 * has started; a program that isn't on this machine (the default is macOS's osascript) rejects with what to do about
 * it, where an unhandled spawn error would take the whole server down.
 */
export function launch(args, { home = os.homedir() } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(args[0], args.slice(1), { detached: true, stdio: 'ignore', env: cleanEnv() });
    child.once('spawn', resolve);
    child.once('error', (e) => reject(new Error(`Couldn't start ${args[0]} (${e.code ?? e.message}). Say how to open your terminal in ${path.join(home, '.config', 'zenboard', 'terminal.yaml')}: ${path.join(PKG, 'data', 'terminal.yaml')} has ready-made lines`)));
    child.unref();
  });
}
