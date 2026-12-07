// The workflow's own words made readable (lib/workflow-docs.mjs): comments as paragraphs, args as rows, an agent's
// prompt opening and what it hands back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brief, inline, paragraphs, readArgs, returnsOf } from '../lib/workflow-docs.mjs';

const text = (runs) => runs.map((r) => (r.code ? `\`${r.text}\`` : r.text)).join('');
const rows = (blocks) => blocks.flatMap((b) => b.items.filter((i) => i.kind === 'fields').flatMap((i) => i.fields))
  .map((f) => `${f.key}${f.optional ? '?' : ''}${f.required ? '!' : ''}${f.value ? `=${f.value}` : ''} ${text(f.about)}`.trim());

test('paths, file names, { } literals and npm commands read as code; the rest as text', () => {
  assert.equal(text(inline('Writes marketing/linkedin/videos/<name>.md, returns { plan, post } and runs npm run check:docs.')),
    'Writes `marketing/linkedin/videos/<name>.md`, returns `{ plan, post }` and runs `npm run check:docs`.');
  assert.equal(text(inline('Saves <name>/facts.yaml.')), 'Saves `<name>/facts.yaml`.', 'a path ending a sentence leaves its period');
});

test('hard-wrapped lines are paragraphs: split at a blank line, and where indented lines end', () => {
  assert.deepEqual(paragraphs('One line\nwraps here.\n\nTwo:\n  args { a }\n    more\nBack at the margin.'),
    ['One line wraps here.', 'Two: args { a } more', 'Back at the margin.']);
});

test('args: a quoted sentence describes its argument, a literal stays code, and an apostrophe outside quotes is a word', () => {
  assert.deepEqual(rows(readArgs("args (at least one of topic, slug):\n  { topic?: 'what the post is about', slug?: '<slug>',\n    dir?: 'notes/<Title>' (default: note's folder), n?: number }")), [
    'topic? what the post is about', 'slug?=<slug>', "dir?=notes/<Title> default: note's folder", 'n?=number']);
  assert.equal(readArgs('args (at least one of topic, slug):\n  { topic }')[0].lead, 'at least one of topic, slug');
});

test('args: one-argument objects take the prose after them, to a ; or the sentence end; (required) is a tag', () => {
  assert.deepEqual(rows(readArgs("args: { lane: '<id>' } (required; ids in lanes.mjs); { quick: true } skips the critic.")), [
    'lane!=<id> ids in `lanes.mjs`', 'quick=true skips the critic.']);
  assert.deepEqual(rows(readArgs("args: { report: '<path>', pick: [] } (both required).")), ['report!=<path>', 'pick!=[]']);
});

test('args: bare names described after the object take their stretch; Returns { } stays prose; each args line a block', () => {
  const blocks = readArgs('args { mode: "script", name, ask }  name: the folder, ask: his words. Returns { plan }: show it.\n  args { mode: "build", name }  after the plan.');
  assert.deepEqual(blocks.map((b) => b.mode), ['script', 'build'], 'a mode heads its block');
  assert.deepEqual(rows([blocks[0]]), ['name the folder', 'ask his words.']);
  assert.equal(text(blocks[0].items.at(-1).runs), 'Returns `{ plan }`: show it.');
  assert.equal(text(blocks[1].items.at(-1).runs), 'after the plan.');
});

test('args with no object are one paragraph of prose', () => {
  assert.deepEqual(readArgs('args: none, it reads the repo.'), [{ lead: '', mode: '', items: [{ kind: 'prose', runs: [{ text: 'none, it reads the repo.', code: false }] }] }]);
});

test('an agent\'s brief: its prompt\'s opening, ${…} (nested templates too) as …, run past a short first sentence', () => {
  const src = "await agent(`You are the fixer for ${pages}. ${opts.x ? `Also ${opts.x}.` : ''} Fix each finding in its own file. Then stop.`, { label: 'fix' })";
  assert.equal(brief(src, src.indexOf('label')), 'You are the fixer for …. … Fix each finding in its own file.');
  const built = "await agent(PROMPT, { label: 'x' })";
  assert.equal(brief(built, built.indexOf('label')), '', 'a prompt built elsewhere');
});

test('what an agent hands back: the top-level required fields of the schema on its line, or of the const it names', () => {
  const src = "const FINDINGS = { type: 'object', properties: { f: { items: { required: ['line'] } } }, required: ['findings', 'checked'] }\n" +
    "agent('a', { label: 'a', schema: FINDINGS })\nagent('b', { label: 'b', schema: { required: ['files'] } })\nagent('c', { label: 'c', schema: MISSING })";
  assert.deepEqual(returnsOf(src, src.indexOf("label: 'a'")), ['findings', 'checked']);
  assert.deepEqual(returnsOf(src, src.indexOf("label: 'b'")), ['files']);
  assert.deepEqual(returnsOf(src, src.indexOf("label: 'c'")), []);
});
