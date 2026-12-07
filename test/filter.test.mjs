// Usage: npm test. The filter bar's rule (static/filter.js), which board.js and tools.js run in the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shows, words } from '../static/filter.js';

const card = { search: 'señal post for linkedin', label: 'marketing' };

test('no search and no chip shows every card', () => {
  assert.equal(shows(card, { words: [], labels: [] }), true);
  assert.equal(shows({ label: undefined }, { words: [], labels: [] }), true);
});

test('every searched word must be there, whatever its case or accents', () => {
  assert.equal(shows(card, { words: words('SENAL  LinkedIn'), labels: [] }), true);
  assert.equal(shows(card, { words: words('señal tiktok'), labels: [] }), false);
  assert.deepEqual(words('  Señal   POST '), ['senal', 'post']);
});

test('chips show any of their labels, and combine with the search', () => {
  assert.equal(shows(card, { words: [], labels: ['offers', 'marketing'] }), true);
  assert.equal(shows(card, { words: [], labels: ['offers'] }), false);
  assert.equal(shows(card, { words: words('post'), labels: ['offers'] }), false);
  assert.equal(shows({ search: 'x' }, { words: [], labels: ['offers'] }), false, 'an unlabeled card hides under any chip');
});

test('kind chips (the tools page) show any of their kinds, and combine with labels and the search', () => {
  const tool = { search: 'ship commit and push', label: 'tooling', kind: 'skill' };
  assert.equal(shows(tool, { words: [], labels: [], kinds: [] }), true);
  assert.equal(shows(tool, { words: [], labels: [], kinds: ['workflow', 'skill'] }), true);
  assert.equal(shows(tool, { words: [], labels: [], kinds: ['agent'] }), false);
  assert.equal(shows(tool, { words: [], labels: ['content'], kinds: ['skill'] }), false);
  assert.equal(shows(tool, { words: words('push'), labels: ['tooling'], kinds: ['skill'] }), true);
  assert.equal(shows(card, { words: [], labels: [] }), true, 'a card has no kind, and the board passes none');
});
