// The runner for the Prioritize and Consolidate buttons: one `claude -p` call per run, on your own Claude login. It
// runs with no tools, MCP servers, skills or settings, in a temp folder, so no hook of any repo's fires and the call
// reads only its instructions (prioritize.md or consolidate.md) and the brief, not the 137k tokens of setup a plain
// `claude -p` loaded when this was first measured. Tests: test/claude.test.mjs.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const RUN_TIMEOUT_MS = 300_000; // 45 cards took about 30 seconds to rank (2026-11-14); this only catches a hung run
const ERROR_CHARS = 300; // of claude's error output shown on the board

/** Claude's answer, already parsed against `schema`, or a rejection with a reason you can read. */
export function runClaude({ system, prompt, schema, bin = 'claude', timeoutMs = RUN_TIMEOUT_MS, env = process.env }) {
  const args = ['-p', '--tools', '', '--strict-mcp-config', '--disable-slash-commands', '--setting-sources', '',
    '--no-session-persistence', '--output-format', 'json', '--system-prompt', system, '--json-schema', JSON.stringify(schema)];
  // Started from inside a Claude Code session, the child would otherwise inherit that session's identity
  const childEnv = Object.fromEntries(Object.entries(env).filter(([k]) => k !== 'CLAUDECODE' && !k.startsWith('CLAUDE_CODE_')));
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'zenboard-claude-'));

  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd, env: childEnv, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`Claude took longer than ${timeoutMs / 1000}s and was stopped`));
    }, timeoutMs);
    const done = () => {
      clearTimeout(timer);
      rmSync(cwd, { recursive: true, force: true });
    };
    child.stdout.on('data', (c) => { out += c; });
    child.stderr.on('data', (c) => { err += c; });
    child.on('error', (e) => {
      done();
      reject(new Error(`Couldn't start claude: ${e.message}`));
    });
    child.on('close', (code) => {
      done();
      if (code !== 0) return reject(new Error(`claude stopped (exit ${code}): ${(err || out).trim().slice(0, ERROR_CHARS)}`));
      let result;
      try {
        result = JSON.parse(out);
      } catch {
        return reject(new Error(`claude's answer wasn't JSON: ${out.trim().slice(0, ERROR_CHARS)}`));
      }
      if (result.is_error || !result.structured_output) {
        return reject(new Error(`claude gave no ranking: ${String(result.result ?? '').slice(0, ERROR_CHARS)}`));
      }
      return resolve(result.structured_output);
    });
    child.stdin.end(prompt);
  });
}
