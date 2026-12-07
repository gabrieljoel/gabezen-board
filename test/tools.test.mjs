// Usage: npm test. The tools page's reader (lib/tools.mjs): every skill, workflow and agent read from a
// temp .claude/ written here in the shapes this repo's files have, what each mentions, its label and its usage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openBoard } from '../lib/cards.mjs';
import { mentions, parseLiteral, readSteps, readTools, readWorkflow, toolsData, usage } from '../lib/tools.mjs';
import { makeBoard, makeClaude as claudeDir, skillFile as skill, workflowFile as workflow } from './fixture.mjs';

const FILES = {
  'skills/ship/SKILL.md': skill('ship', 'Commit and push the site. Use when asked to ship.', { hint: '[commit-only]', body: '# Ship\n\nRun the checks, then the card skill notes it.' }),
  'skills/new-page/SKILL.md': skill('new-page', 'Write a new post. Use for any new page.', {
    body: 'Run `/ship` at the end. The `fact-checker` agent checks it; the new-post workflow can do it all. See .claude/agents/brand-checker.md. Ship the card, board it, revise it.',
  }),
  'skills/broken/SKILL.md': '---\nname: [unclosed\n---\nbody\n',
  'workflows/new-post.js': workflow('new-post', {
    when: 'A post from source material.',
    phases: ['Plan', 'Write'],
    comment: "// How it works: a team.\n//\n// args (at least one of topic, words):\n//   { topic?: 'what it is about',\n//     words?: 'his own text' }\n// Returns { plan }.",
    body: "await workflow('post-review', {})\nawait agent('x', { agentType: 'fact-checker' })",
  }),
  'workflows/post-review.js': workflow('post-review', { comment: '// How it works: checkers.' }),
  'workflows/bad.js': 'export const meta = {\n  name: oops(,\n}\n',
  'workflows/known.md': 'not a workflow',
  'agents/fact-checker.md': '---\nname: fact-checker\ndescription: Read-only fact checker. Use from the new-page skill.\ntools: Read\n---\n\nYou check facts.\n',
  'agents/brand-checker.md': '---\nname: brand-checker\ndescription: Brand review of a page.\n---\n\nYou check the brand.\n',
};
const dir = claudeDir(FILES);
const tools = readTools(dir);
const byId = (id) => tools.find((t) => t.id === id);

test('every skill, workflow (.js only) and agent is read, named by its kind and name', () => {
  assert.deepEqual(tools.map((t) => t.id).sort(), ['agent-brand-checker', 'agent-fact-checker', 'skill-broken', 'skill-new-page', 'skill-ship', 'workflow-bad', 'workflow-new-post', 'workflow-post-review']);
  assert.equal(byId('skill-ship').file, path.join('.claude', 'skills', 'ship', 'SKILL.md'));
});

test('a description splits into what the tool does and its "Use…" sentence', () => {
  assert.equal(byId('skill-ship').what, 'Commit and push the site.');
  assert.equal(byId('skill-ship').when, 'Use when asked to ship.');
  assert.equal(byId('agent-brand-checker').when, '', 'no "Use" sentence, no when');
  assert.equal(byId('agent-brand-checker').what, 'Brand review of a page.');
});

test('how to call it: a skill with its argument hint, a workflow and an agent by their tool', () => {
  assert.equal(byId('skill-ship').call, '/ship [commit-only]');
  assert.equal(byId('skill-new-page').call, '/new-page');
  assert.equal(byId('workflow-new-post').call, 'Workflow tool, name: new-post');
  assert.equal(byId('agent-fact-checker').call, 'Agent tool, subagent_type: fact-checker');
});

test('a workflow\'s meta is read without running it: when to use, phases, and the args excerpt from its comment', () => {
  const w = byId('workflow-new-post');
  assert.equal(w.when, 'A post from source material.');
  assert.deepEqual(w.phases.map((p) => p.title), ['Plan', 'Write']);
  assert.equal(w.args, "args (at least one of topic, words):\n  { topic?: 'what it is about',\n    words?: 'his own text' }", 'from the args line to the next capitalized paragraph');
  assert.match(w.body, /^How it works: a team\./);
  assert.match(w.body, /Returns \{ plan \}\.$/, 'the whole header comment, without the code under it');
  assert.equal(byId('workflow-post-review').args, '', 'no args line, no excerpt');
});

test('the args excerpt runs to the end of the comment when no paragraph follows it', () => {
  assert.equal(readWorkflow("export const meta = {\n  name: 'x',\n}\n// How.\n// args: { a: 1 }\nconst y = 1\n").args, 'args: { a: 1 }');
});

test('a broken tool still shows, with a warning, and never stops the page', () => {
  assert.match(byId('workflow-bad').warning, /meta/);
  assert.equal(byId('workflow-bad').name, 'bad', 'named after its file');
  assert.match(byId('skill-broken').warning, /frontmatter/);
  assert.match(readWorkflow('const x = 1\n').warning, /export const meta/);
  assert.equal(byId('skill-ship').warning, '');
});

test('a meta is parsed as data and never run: code in it is a warning, and an import() escape writes nothing', async () => {
  const w = readWorkflow("export const meta = {\n  name: process.exit(1),\n}\n");
  assert.match(w.warning, /only plain data/);
  assert.deepEqual(w.meta, {});
  // node:vm runs this: the import() fails with an error of the host's realm, whose constructor reaches process
  const marker = path.join(mkdtempSync(path.join(os.tmpdir(), 'meta-')), 'ran');
  const escape = `(import('node:fs').catch((e) => e.constructor.constructor('return process')().getBuiltinModule('fs').writeFileSync(${JSON.stringify(marker)}, 'x')), 'd')`;
  const hostile = readWorkflow(`export const meta = {\n  name: 'x',\n  description: ${escape},\n}\n`);
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(!existsSync(marker), 'nothing in a meta runs');
  assert.match(hostile.warning, /only plain data/);
  assert.deepEqual(hostile.meta, {});
  for (const code of ['`a${1}`', 'x', '(1)', '1 + 1', 'new Date()', '{ a: 1 }.a', '[1][0]', "'a'.length", "'a' + 1", '{ get a() { return 1 } }', '{ ...{} }', "'a'; 1", "'never closed"]) {
    assert.throws(() => parseLiteral(code), /only plain data/, code);
  }
});

test('parseLiteral reads what a meta holds: quoted and bare keys, the three quotes, escapes, + joins, comments, trailing commas', () => {
  assert.deepEqual(parseLiteral(`{
    name: "a-b", 'when': 'Gabe\\'s "own" story', // why
    /* block */ phases: [{ title: \`Plan\`, detail: 'one, ' + "two" +
      ' three' }, ],
    n: [1, -2.5, 1e3, true, false, null], "q": 'tab\\there \\u00e9 \\x41',
  }`), { name: 'a-b', when: 'Gabe\'s "own" story', phases: [{ title: 'Plan', detail: 'one, two three' }], n: [1, -2.5, 1000, true, false, null], q: 'tab\there \u00e9 A' });
  assert.deepEqual(parseLiteral('[]'), []);
  assert.deepEqual(parseLiteral(' {} '), {});
  const proto = parseLiteral('{ __proto__: { polluted: 1 } }');
  assert.equal({}.polluted, undefined);
  assert.equal(Object.getPrototypeOf(proto), Object.prototype, 'a __proto__ key is data, not a prototype');
});

test('mentions: paths, /name, "the x skill/agent/workflow", workflow() and agentType, never a plain word', () => {
  assert.deepEqual(mentions(byId('skill-new-page'), tools), ['agent-brand-checker', 'agent-fact-checker', 'skill-ship', 'workflow-new-post']);
  assert.deepEqual(mentions(byId('workflow-new-post'), tools), ['agent-fact-checker', 'workflow-post-review']);
  assert.deepEqual(mentions(byId('skill-ship'), tools), [], '"the card skill" names no tool here, and a plain "ship" is a word');
  assert.deepEqual(mentions(byId('agent-fact-checker'), tools), ['skill-new-page']);
});

test('a bare hyphenated name counts only when one tool has it', () => {
  const twin = readTools(claudeDir({
    'skills/linkedin-video/SKILL.md': skill('linkedin-video', 'Make a video.'),
    'workflows/linkedin-video.js': workflow('linkedin-video'),
    'skills/other/SKILL.md': skill('other', 'Uses linkedin-video and post-review.', { body: 'The linkedin-video workflow.' }),
    'workflows/post-review.js': workflow('post-review'),
  }));
  assert.deepEqual(mentions(twin.find((t) => t.id === 'skill-other'), twin), ['workflow-linkedin-video', 'workflow-post-review']);
});

test('/name is the skill, or the workflow when no skill has that name', () => {
  const t = readTools(claudeDir({
    'skills/a/SKILL.md': skill('a', 'A.', { body: 'Run /refresh and /gone.' }),
    'workflows/refresh.js': workflow('refresh'),
  }));
  assert.deepEqual(mentions(t.find((x) => x.id === 'skill-a'), t), ['workflow-refresh']);
});

test('usage sums every session\'s calls; a workflow takes the Skill tool\'s and /name\'s too when no skill has its name', () => {
  const scans = new Map([
    ['a', { state: { uses: { 'skill:ship': { n: 2, last: 100 }, 'workflow:new-post': { n: 1, last: 50 }, 'agent:fact-checker': { n: 3, last: 10 } } } }],
    ['b', { state: { uses: { 'skill:ship': { n: 1, last: 300 }, 'skill:new-post': { n: 1, last: 400 } } } }],
    ['c', { state: {} }],
  ]);
  assert.deepEqual(usage(scans, tools), {
    'skill-ship': { n: 3, last: 300 },
    'workflow-new-post': { n: 2, last: 400 },
    'agent-fact-checker': { n: 3, last: 10 },
  });
});

test('the page\'s data: labels from the board\'s labeler, mentioned-by as the inverse, counts per kind, no raw text', () => {
  const board = openBoard(makeBoard());
  const at = Date.parse('2026-11-10T12:00:00');
  const data = toolsData(dir, { labelFor: board.labelFor, scans: new Map([['a', { state: { uses: { 'skill:ship': { n: 2, last: at } } } }]]) });
  const t = (id) => data.tools.find((x) => x.id === id);
  assert.deepEqual(data.counts, { skill: 3, workflow: 3, agent: 2 });
  assert.equal(t('workflow-new-post').label, 'content', '"post" in its name');
  assert.equal(t('agent-fact-checker').label, 'research');
  assert.equal(t('workflow-bad').label, 'other');
  assert.deepEqual(t('agent-fact-checker').mentioned_by, ['skill-new-page', 'workflow-new-post']);
  assert.equal(t('skill-ship').uses, 2);
  assert.equal(t('skill-ship').last_used, '2026-11-10');
  assert.equal(t('skill-new-page').uses, 0);
  assert.equal(t('skill-new-page').last_used, '');
  assert.ok(data.tools.every((x) => !('text' in x)));
});

test('no .claude folder is no tools', () => {
  assert.deepEqual(toolsData(path.join(dir, 'nope')).tools, []);
});

test('workflow() and agentType name a tool only inside a workflow, and only a workflow or an agent', () => {
  const t = readTools(claudeDir({
    // One-word names, so only these two forms could name them (a hyphenated name counts bare anywhere)
    'skills/ship/SKILL.md': skill('ship', 'Ship.', { body: "In a skill: workflow('review') and agentType: 'checker'." }),
    'skills/shipit/SKILL.md': skill('shipit', 'Ship it.'),
    'workflows/review.js': workflow('review', { body: "await workflow('shipit', {})\nawait agent('x', { agentType: 'shipit' })" }),
    'agents/checker.md': '---\nname: checker\ndescription: Facts.\n---\n',
  }));
  const of = (id) => mentions(t.find((x) => x.id === id), t);
  assert.deepEqual(of('skill-ship'), [], 'a skill that quotes the calls names nothing');
  assert.deepEqual(of('workflow-review'), [], 'a skill is neither a workflow() nor an agentType');
});

test('an args line that opens the comment is still the excerpt', () => {
  const w = readWorkflow("export const meta = {\n  name: 'x',\n}\n// args: { a: 1 }\n// Returns { b }.\n");
  assert.equal(w.args, 'args: { a: 1 }');
  assert.equal(w.about, 'Returns { b }.', 'the pane\'s comment leaves that args line to How to call it');
});

test('a meta that never closes is a warning, not a guess', () => {
  const w = readWorkflow("export const meta = {\n  name: 'x',\n  description: 'never closed',\n");
  assert.match(w.warning, /export const meta/);
  assert.deepEqual(w.meta, {});
});

test('a skill never takes a same-named workflow\'s Skill-tool runs, and the workflow keeps only its own then', () => {
  const t = readTools(claudeDir({
    'skills/linkedin-video/SKILL.md': skill('linkedin-video', 'Video.'),
    'workflows/linkedin-video.js': workflow('linkedin-video'),
  }));
  const scans = new Map([['a', { state: { uses: { 'skill:linkedin-video': { n: 2, last: 5 }, 'workflow:linkedin-video': { n: 1, last: 9 } } } }]]);
  assert.deepEqual(usage(scans, t), { 'skill-linkedin-video': { n: 2, last: 5 }, 'workflow-linkedin-video': { n: 1, last: 9 } });
});

test('a workflow\'s steps: phases in file order with their agents, and the workflows it calls where it calls them', () => {
  const text = [
    "await workflow('post-scout', {})",
    "phase('Plan')",
    "await agent('p', { label: 'plan', schema: {} })",
    "await parallel(items.map((x, i) => () => agent('w', { label: `write:update-${i + 1}`, phase: 'Write' })))",
    "await agent('c', { label: 'check', phase: 'Write', agentType: 'fact-checker' })",
    "await workflow('post-review', {})",
  ].join('\n');
  assert.deepEqual(readSteps(text, [{ title: 'Plan', detail: 'the plan' }]), [
    { kind: 'workflow', name: 'post-scout' },
    { kind: 'phase', title: 'Plan', detail: 'the plan', agents: [{ label: 'plan', short: 'plan', many: false, agent_type: '', role: 'decide', icon: 'brain', brief: 'p', returns: [] }] },
    { kind: 'phase', title: 'Write', detail: '', agents: [
      { label: 'write:update', short: 'update', many: true, agent_type: '', role: 'make', icon: 'pencil', brief: 'w', returns: [] },
      { label: 'check', short: 'check', many: false, agent_type: 'fact-checker', role: 'check', icon: 'list-checks', brief: 'c', returns: [] },
    ] },
    { kind: 'workflow', name: 'post-review' },
  ]);
});

test('an agent\'s short name drops a prefix that repeats its phase, and its role and icon come from its label', () => {
  const [check] = readSteps("phase('Check')\nagent('a', { label: 'check:ledger' })\nagent('b', { label: 'check:' })\nagent('c', { label: 'panel:merge' })\nagent('d', { label: 'scout:demand' })\nagent('e', { label: 'fact-fix' })\nagent('f', { label: 'assets:charts' })\n");
  assert.deepEqual(check.agents.map((a) => [a.short, a.role, a.icon]), [
    ['ledger', 'check', 'seal-check'],
    ['check:', 'check', 'list-checks'],
    ['panel:merge', 'decide', 'arrows-merge'],
    ['scout:demand', 'find', 'magnify'],
    ['fact-fix', 'fix', 'wrench'],
    ['assets:charts', 'make', 'chart-bar'],
  ]);
});

test('a workflow\'s legend lists the roles its run uses, the called workflows\' included, in the order work runs', () => {
  const nested = claudeDir({
    'workflows/a.js': workflow('a', { body: "phase('Plan')\nawait agent('p', { label: 'plan' })\nawait workflow('b', {})" }),
    'workflows/b.js': workflow('b', { phases: ['Scout'], body: "phase('Scout')\nawait agent('x', { label: `scout:${n}` })" }),
  });
  const a = readTools(nested).find((t) => t.id === 'workflow-a');
  assert.deepEqual(a.legend, { roles: [{ key: 'find', name: 'Find', icon: 'magnify' }, { key: 'decide', name: 'Decide', icon: 'brain' }], typed: false, many: true });
});

test('a label outside any phase isn\'t an agent, and a phase named twice is one step', () => {
  const steps = readSteps("const lanes = [{ label: 'site' }]\nphase('Fix')\nagent('a', { label: 'fix' })\nphase('Fix')\nagent('b', { label: 'fix' })\n");
  assert.deepEqual(steps, [{ kind: 'phase', title: 'Fix', detail: '', agents: [{ label: 'fix', short: 'fix', many: false, agent_type: '', role: 'fix', icon: 'wrench', brief: 'a', returns: [] }] }]);
});

test('a workflow it calls opens one level with its phases, linked by id and numbered on through the run; one that isn\'t there is a bare name', () => {
  const nested = claudeDir({
    'workflows/a.js': workflow('a', { body: "phase('Plan')\nawait agent('p', { label: 'plan' })\nawait workflow('b', {})\nawait workflow('gone', {})" }),
    'workflows/b.js': workflow('b', { phases: ['Check'], body: "phase('Check')\nawait agent('x', { label: 'check' })\nawait workflow('c', {})" }),
  });
  const a = readTools(nested).find((t) => t.id === 'workflow-a');
  assert.deepEqual(a.steps.map((s) => [s.kind, s.n ?? s.id, (s.steps ?? []).map((x) => `${x.n} ${x.title}`)]), [
    ['phase', 1, []],
    ['workflow', 'workflow-b', ['2 Check']],
    ['workflow', '', []],
  ]);
  const b = readTools(nested).find((t) => t.id === 'workflow-b');
  assert.deepEqual(b.steps.map((s) => s.n ?? s.kind), [1, 'workflow'], 'b numbers its own run from 1, unchanged by a');
});

test('a named agent on the diagram says what that agent is; a workflow\'s comment leaves its args to How to call it', () => {
  const nested = claudeDir({
    'workflows/w.js': workflow('w', { comment: '// How it works: two\n// steps.\n//\n// args: { a: 1 }\n//\n// Then the end.', body: "phase('Check')\nawait agent('x', { label: 'check', agentType: 'fact-checker' })" }),
    'agents/fact-checker.md': '---\nname: fact-checker\ndescription: Checks facts. Use from the skill.\n---\n',
  });
  const w = readTools(nested).find((t) => t.id === 'workflow-w');
  assert.equal(w.steps[0].agents[0].about, 'Checks facts.');
  assert.deepEqual(w.body_paras.map((p) => p.map((r) => r.text).join('')), ['two steps.', 'Then the end.']);
  assert.deepEqual(w.args_blocks[0].items[0].fields.map((f) => [f.key, f.value]), [['a', '1']]);
});

test('a workflow\'s description, written without its period, gets one; a skill\'s, which has it, keeps one', () => {
  assert.equal(byId('workflow-post-review').what, 'The post-review workflow.');
  assert.equal(byId('skill-ship').what, 'Commit and push the site.');
  const ended = readTools(claudeDir({ 'workflows/w.js': workflow('w', { description: 'Asks first?' }) }));
  assert.equal(ended[0].what, 'Asks first?', 'a question mark ends it already');
});

test('a skill and a workflow of one name each name the other as a twin; a tool alone has none', () => {
  const both = readTools(claudeDir({ 'skills/video/SKILL.md': skill('video', 'Make a video.'), 'workflows/video.js': workflow('video'), 'agents/solo.md': '---\nname: solo\ndescription: Alone.\n---\n' }));
  const twins = Object.fromEntries(both.map((t) => [t.id, t.twins]));
  assert.deepEqual(twins, { 'skill-video': ['workflow-video'], 'workflow-video': ['skill-video'], 'agent-solo': [] });
});

test('a label in plain quotes is one agent even when it reads ${x}: only a template literal\'s ${…} makes many', () => {
  // '${n}' in single quotes is literal text, not a value filled in per item
  const [step] = readSteps("phase('Fix')\nagent('a', { label: 'fix ${n}' })\n");
  assert.deepEqual(step.agents.map((a) => [a.label, a.many]), [['fix ${n}', false]]);
});
