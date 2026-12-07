// Usage: npm test. The Prioritize runner (lib/claude.mjs) against a fake `claude` on PATH that records how
// it was started: no tools, no MCP servers, skills or settings, no saved session, outside the repo, and with this
// session's Claude Code variables removed. Spike results that set these flags: plans/2026-11-14-kanban-board.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { realpathSync } from 'node:fs';
import { runClaude } from '../lib/claude.mjs';
import { BOARD } from './fixture.mjs';

function fakeClaude(script) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'fake-claude-'));
  const bin = path.join(dir, 'claude');
  writeFileSync(bin, `#!/usr/bin/env node\n${script}`);
  chmodSync(bin, 0o755);
  return { bin, log: path.join(dir, 'log.json') };
}

test('it starts claude bare and outside the repo, and returns the structured answer', async () => {
  const { bin, log } = fakeClaude(`
    const fs = require('node:fs');
    const input = fs.readFileSync(0, 'utf8');
    fs.writeFileSync(process.argv[1].replace(/claude$/, 'log.json'), JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), env: process.env, input }));
    console.log(JSON.stringify({ type: 'result', is_error: false, structured_output: { order: [], next: 'a', drop: [] } }));
  `);
  const answer = await runClaude({ system: 'SYSTEM', prompt: 'PROMPT', schema: { type: 'object' }, bin, env: { ...process.env, CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x' } });
  assert.deepEqual(answer, { order: [], next: 'a', drop: [] });
  const seen = JSON.parse(readFileSync(log, 'utf8'));
  const flag = (name) => seen.argv[seen.argv.indexOf(name) + 1];
  assert.ok(seen.argv.includes('-p'));
  assert.equal(flag('--tools'), '');
  assert.equal(flag('--setting-sources'), '');
  assert.equal(flag('--system-prompt'), 'SYSTEM');
  assert.equal(flag('--json-schema'), '{"type":"object"}');
  assert.equal(flag('--output-format'), 'json');
  for (const f of ['--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence']) assert.ok(seen.argv.includes(f), f);
  assert.equal(seen.input, 'PROMPT');
  // Outside the repo (no project hook or CLAUDE.md can load) and in a folder of its own under the temp folder
  const cwd = path.resolve(seen.cwd); // already a real path (process.cwd()), and the folder is gone by now
  assert.ok(!cwd.startsWith(realpathSync(BOARD) + path.sep) && cwd !== realpathSync(BOARD), cwd);
  assert.ok(cwd.startsWith(realpathSync(os.tmpdir()) + path.sep), cwd);
  assert.equal(seen.env.CLAUDECODE, undefined);
  assert.equal(seen.env.CLAUDE_CODE_SESSION_ID, undefined);
});

test('a run past the timeout is stopped with a reason', async () => {
  const { bin } = fakeClaude('setTimeout(() => {}, 10000);');
  await assert.rejects(runClaude({ system: 's', prompt: 'p', schema: {}, bin, timeoutMs: 200 }), /took longer/);
});

test('a failed run or an answer with no ranking says so', async () => {
  const failing = fakeClaude('process.stderr.write("not logged in"); process.exit(1);');
  await assert.rejects(runClaude({ system: 's', prompt: 'p', schema: {}, bin: failing.bin }), /not logged in/);
  const empty = fakeClaude('console.log(JSON.stringify({ is_error: true, result: "Credit balance is too low" }));');
  await assert.rejects(runClaude({ system: 's', prompt: 'p', schema: {}, bin: empty.bin }), /Credit balance/);
});

test('an answer with no structured output is refused even when claude says it worked', async () => {
  const { bin } = fakeClaude('console.log(JSON.stringify({ is_error: false, result: "I ranked them in prose instead" }));');
  await assert.rejects(runClaude({ system: 's', prompt: 'p', schema: {}, bin }), /no ranking: I ranked them in prose/);
});
