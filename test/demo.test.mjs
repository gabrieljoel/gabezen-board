// Usage: npm test. The demo board (scripts/demo.mjs), which the README's pictures and GIF are taken from: its sample
// tools read cleanly, its big workflow opens the one it calls, and its sample sessions count as uses without adding a card.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { openBoard } from '../lib/cards.mjs';
import './fixture.mjs'; // a throwaway home folder
import { startDemo } from '../scripts/demo.mjs';

const demo = await startDemo({ port: 0 });
after(() => demo.close());

test('the demo\'s sample tools read without a warning, name only sample agents, and its sessions count as uses on cards it already had', async () => {
  const root = path.join(demo.base, 'board');
  const before = openBoard(root).list().map((c) => `${c.slug} ${c.front.status}`);
  assert.equal((await fetch(`${demo.url}/tools/`)).status, 200);
  const { tools } = JSON.parse(readFileSync(path.join(root, 'data', 'tools.json'), 'utf8'));
  const tool = (id) => tools.find((t) => t.id === id);

  assert.deepEqual(tools.filter((t) => t.warning).map((t) => `${t.id}: ${t.warning}`), []);
  const keys = tools.flatMap((t) => t.steps).flatMap((s) => (s.kind === 'workflow' ? s.steps : [s])).flatMap((p) => p.agents);
  assert.deepEqual(keys.filter((a) => a.agent_type && !tool(`agent-${a.agent_type}`)).map((a) => a.label), []);
  assert.ok(keys.filter((a) => a.agent_type).length > 0);

  // The big workflow: the one it calls is drawn inside it, an agent per item is marked, a schema's fields are read
  const big = tool('workflow-cut-release');
  const called = big.steps.find((s) => s.kind === 'workflow');
  assert.equal(called.id, 'workflow-docs-page');
  assert.deepEqual(called.steps.map((p) => p.title), tool('workflow-docs-page').steps.map((p) => p.title));
  assert.ok(big.steps.some((s) => s.kind === 'phase' && s.agents.some((a) => a.many)));
  assert.deepEqual(big.steps.flatMap((s) => s.agents ?? []).find((a) => a.label === 'plan').returns, ['version', 'breaking', 'pages']);
  assert.deepEqual(big.args_blocks[0].items[0].fields.map((f) => f.key), ['bump', 'since', 'channels', 'dry']);

  // The skill the README shows: every part of its pane has something in it
  const release = tool('skill-release');
  assert.ok(release.when && release.call.includes('[') && release.mentions.length && release.mentioned_by.length);
  assert.ok(release.uses > 1 && release.last_used);
  assert.deepEqual(tools.filter((t) => !t.uses).map((t) => t.id), []);

  assert.deepEqual(openBoard(root).list().map((c) => `${c.slug} ${c.front.status}`), before);
});
