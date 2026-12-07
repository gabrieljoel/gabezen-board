// Opening a Claude Code session in a terminal of its own, for the board's Open keys (serve.mjs) and `card open`
// (cli.mjs). The program and its arguments are in data/terminal.yaml; the command comes from lib/cards.mjs
// openCommand, never from a request.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

// A Claude Code session's own variables. A session started with them inherited thinks it's a child session and
// saves no transcript , and a terminal app a session launched keeps them for every
// tab it opens later, so the command clears them as well as the launch
const SESSION_VARS = ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_CODE_SESSION_ATTENDED', 'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_PID'];
const isSessionVar = (name) => SESSION_VARS.includes(name) || /^CLAUDE_CODE_(SESSION|CHILD|MESSAGING)/.test(name);

/**
 * data/terminal.yaml's arguments with {dir}, {clean} and {command} filled in. {dir} is `project` (a global board's
 * card's folder) or else the repo the board sits in, .board/'s parent.
 */
export function terminalArgs(root, command, project = null) {
  const { open: template } = yaml.load(readFileSync(path.join(root, 'data', 'terminal.yaml'), 'utf8'));
  const dir = project ? path.resolve(project) : path.dirname(path.resolve(root));
  const names = [...new Set([...SESSION_VARS, ...Object.keys(process.env).filter(isSessionVar)])];
  const clean = `env ${names.map((n) => `-u ${n}`).join(' ')}`;
  return template.map((a) => a.replaceAll('{dir}', dir).replaceAll('{clean}', clean).replaceAll('{command}', command));
}

const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !isSessionVar(k)));

// Left running when the board or the session that asked for it stops
export const launch = (args) => spawn(args[0], args.slice(1), { detached: true, stdio: 'ignore', env: cleanEnv() }).unref();
