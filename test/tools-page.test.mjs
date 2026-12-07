// Usage: npm test. What Hugo draws on the tools page (layouts/tools.html) from data/tools.json, and what
// the server does with /tools/: read from data- attributes, so the look can change without breaking a test.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openBoard } from '../lib/cards.mjs';
import { toolsData } from '../lib/tools.mjs';
import { startServer } from '../serve.mjs';
import { BASIC, buildHtml, makeBoard, makeClaude, skillFile, workflowFile } from './fixture.mjs';

const FILES = {
  'skills/ship/SKILL.md': skillFile('ship', 'Commit and push. Use when asked to ship.', { hint: '[commit-only]', body: '## Steps\n\nRun the checks.' }),
  'skills/revise/SKILL.md': skillFile('revise', 'Revise a blog post. Use to tighten one.', { body: 'Then `/ship`.' }),
  'workflows/new-post.js': workflowFile('new-post', { phases: ['Plan', 'Write'], comment: '// How it works: a team.\n// args: { topic }',
    body: "phase('Plan')\nawait agent('p', { label: 'plan' })\nawait agent('c', { label: `check:${k}`, phase: 'Write', agentType: 'fact-checker' })\nawait workflow('post-review', {})" }),
  'workflows/post-review.js': workflowFile('post-review', { phases: ['Fix'], body: "phase('Fix')\nawait agent('f', { label: 'fix' })" }),
  'workflows/bad.js': 'export const meta = {\n  name: oops(,\n}\n',
  'agents/fact-checker.md': '---\nname: fact-checker\ndescription: Checks facts against sources.\n---\n\nYou check.\n',
};

const root = makeBoard(BASIC);
writeFileSync(path.join(root, 'data', 'tools.json'), JSON.stringify(toolsData(makeClaude(FILES), { labelFor: openBoard(root).labelFor })));
const html = buildHtml(root, 'tools/index.html');
const rows = [...html.matchAll(/<li data-tool="([^"]+)" data-kind="([^"]+)" data-label="([^"]+)"/g)].map((m) => ({ id: m[1], kind: m[2], label: m[3] }));
const detail = (id) => html.match(new RegExp(`<article class="tool" data-tool-detail="${id}">([\\s\\S]*?)</article>`))[1];

test('every tool has a row, grouped by label in labels.yaml order, alphabetical inside a group', () => {
  assert.deepEqual(rows.map((r) => r.id), ['workflow-new-post', 'workflow-post-review', 'skill-revise', 'agent-fact-checker', 'skill-ship', 'workflow-bad']);
  assert.deepEqual([...html.matchAll(/data-tool-group="([a-z]+)"/g)].map((m) => m[1]), ['content', 'research', 'tooling', 'other']);
  assert.deepEqual(rows.find((r) => r.id === 'workflow-new-post'), { id: 'workflow-new-post', kind: 'workflow', label: 'content' });
});

test('a row links to its tool, a skill named as its /command', () => {
  assert.match(html, /<a href="#skill-ship"><span class="tool-name">\/ship<\/span>/);
  assert.match(html, /<a href="#workflow-new-post"><span class="tool-name">new-post<\/span>/);
});

test('a tool\'s pane: what, when, how to call it, phases, mentions both ways, usage, file and the whole file', () => {
  const ship = detail('skill-ship');
  assert.match(ship, /Commit and push\./);
  assert.match(ship, /Use when asked to ship\./);
  assert.match(ship, /<code>\/ship \[commit-only\]<\/code>/);
  assert.match(ship, /Mentioned by<\/dt>\s*<dd class="links"><a href="#skill-revise">\/revise<\/a>/);
  assert.match(ship, /No recorded use/);
  assert.match(ship, /\.claude\/skills\/ship\/SKILL\.md/);
  assert.match(ship, /<h2[^>]*>Steps<\/h2>/, 'the SKILL.md body as Markdown');
  const post = detail('workflow-new-post');
  assert.match(post, /<dt>Steps<\/dt>\s*<dd><div class="night flow">/);
  assert.match(post, /<p class="flow-title"><span class="flow-n">1<\/span>Plan<\/p>\s*<span class="flow-agent" data-role="decide" tabindex="0"><svg[^]*?<\/svg>plan<span class="flow-tip"/, 'a key with its role\'s color and icon, focusable for its card');
  assert.match(post, /<a class="flow-agent typed" data-role="check" href="#agent-fact-checker"><svg[^]*?<\/svg>check <b>×n<\/b><span class="flow-tip"[^]*?one agent per item[^]*?The fact-checker agent<\/span>Checks facts against sources\./);
  assert.match(post, /class="flow-group">\s*<p class="flow-cap">runs workflow <a href="#workflow-post-review">post-review<\/a><\/p>\s*<div class="flow-step">\s*<p class="flow-title"><span class="flow-n">3<\/span>Fix/, 'the called workflow inline, numbered on');
  assert.match(post, /<p class="flow-legend"><span><span class="flow-swatch" data-role="decide"><svg[^]*?<\/svg><\/span>Decide<\/span>[^]*?a named agent, opens it[^]*?one per item<\/span>\s*<\/p>/, 'the legend: the roles it uses, then its marks');
  assert.doesNotMatch(post, /class="phases"/, 'the steps replace the plain phase list');
  assert.doesNotMatch(detail('workflow-bad'), /class="night flow"/, 'no steps, no diagram');
  assert.match(post, /<ul class="args-fields">\s*<li><span class="args-key"><code>topic<\/code><\/span>/, 'the args as rows');
  assert.match(post, /<summary>How it works<\/summary><div class="notes"><p>a team\.<\/p><\/div>/, 'the comment as paragraphs, without its args');
  assert.match(post, /<span class="flow-tip" role="tooltip">\s*<span class="flow-tip-head"><code>plan<\/code><\/span><span class="flow-tip-row"><span class="label">Told<\/span>p<\/span>/, 'a key\'s hover card');
});

test('a broken tool shows its warning, in the list and the pane', () => {
  assert.match(html, /href="#workflow-bad">[\s\S]*?class="warn"/);
  assert.match(detail('workflow-bad'), /class="tool-warning"[^>]*>Its meta doesn&#39;t evaluate/);
});

test('the filter bar has a chip per kind with its count, and the switch marks Tools', () => {
  assert.match(html, /data-filter-kind="skill"[^>]*>Skills <span class="count">2<\/span>/);
  assert.match(html, /data-filter-kind="agent"[^>]*>Agents <span class="count">1<\/span>/);
  assert.match(html, /<a href="\/tools\/" class="nav-link" aria-current="page">Tools<\/a>/);
  assert.match(buildHtml(root), /<a href="\/" class="nav-link" aria-current="page">Board<\/a>/, 'and Board on the board');
});

test('with no tools the page says where it looks', () => {
  const empty = makeBoard(BASIC);
  assert.match(buildHtml(empty, 'tools/index.html'), /No tools found/);
});

// The server: /tools/ writes data/tools.json from the .claude folder it's given, and only when it changed
function get(port, pathname) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: pathname, headers: { host: `localhost:${port}` } }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
  });
}
const open = [];
after(() => Promise.all(open.map((s) => s.close())));
async function serve(tools) {
  const r = makeBoard(BASIC);
  const s = await startServer({ root: r, port: 0, tools });
  open.push(s);
  return { root: r, port: s.server.address().port };
}

test('/tools/ serves the page with the board\'s headers, and an edited tool shows on the next load', async () => {
  const claude = makeClaude(FILES);
  const { root: r, port } = await serve(claude);
  const first = await get(port, '/tools/');
  assert.equal(first.status, 200);
  assert.equal(first.headers['x-frame-options'], 'DENY');
  assert.match(first.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.match(first.body, /Commit and push\./);
  assert.equal((await get(port, '/tools')).status, 200, 'without the slash too');
  writeFileSync(path.join(claude, 'skills', 'ship', 'SKILL.md'), skillFile('ship', 'Ship it all now.'));
  assert.match((await get(port, '/tools/')).body, /Ship it all now\./);
  assert.ok(existsSync(path.join(r, 'data', 'tools.json')));
});

test('an unchanged tools load leaves data/tools.json alone, so nothing rebuilds; the board page never writes it', async () => {
  const { root: r, port } = await serve(makeClaude(FILES));
  const file = path.join(r, 'data', 'tools.json');
  await get(port, '/');
  assert.ok(!existsSync(file), 'the board page doesn\'t read the tools');
  await get(port, '/tools/');
  const old = Date.now() / 1000 - 60;
  utimesSync(file, old, old);
  const before = statSync(file).mtimeMs;
  const text = readFileSync(file, 'utf8');
  await get(port, '/tools/');
  assert.equal(statSync(file).mtimeMs, before);
  assert.equal(readFileSync(file, 'utf8'), text);
});

test('a board given no .claude folder serves an empty tools page', async () => {
  const { port } = await serve(null);
  const page = await get(port, '/tools/');
  assert.equal(page.status, 200);
  assert.match(page.body, /No tools found/);
});
