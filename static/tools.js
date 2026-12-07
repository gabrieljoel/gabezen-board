// The tools page's browser code (layouts/tools.html): the filter bar, and showing the tool the URL's #id names, in the
// pane and as the marked row. A link to a tool changes the #id without the jump a plain anchor makes, so the list
// stays where it was. The filters are kept in this browser between visits.
import { shows, words as wordsOf } from './filter.js';

const STORE = 'tools-filters';

const search = document.getElementById('search');
const labelChips = [...document.querySelectorAll('[data-filter-label]')];
const kindChips = [...document.querySelectorAll('[data-filter-kind]')];
const pressed = (chips, key) => chips.filter((c) => c.getAttribute('aria-pressed') === 'true').map((c) => c.dataset[key]);

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
    search.value = saved.q || '';
    for (const c of labelChips) c.setAttribute('aria-pressed', String((saved.labels || []).includes(c.dataset.filterLabel)));
    for (const c of kindChips) c.setAttribute('aria-pressed', String((saved.kinds || []).includes(c.dataset.filterKind)));
  } catch {
    // private window or blocked storage: start with no filters
  }
}

function apply() {
  const words = wordsOf(search.value);
  const labels = pressed(labelChips, 'filterLabel');
  const kinds = pressed(kindChips, 'filterKind');
  let any = false;
  for (const group of document.querySelectorAll('[data-tool-group]')) {
    let shown = 0;
    for (const row of group.querySelectorAll('[data-tool]')) {
      row.hidden = !shows({ search: row.dataset.search, label: row.dataset.label, kind: row.dataset.kind }, { words, labels, kinds });
      if (!row.hidden) shown++;
    }
    group.hidden = shown === 0;
    any ||= shown > 0;
  }
  document.querySelector('[data-none]').hidden = any;
  try {
    localStorage.setItem(STORE, JSON.stringify({ q: search.value, labels, kinds }));
  } catch {
    // not saved; the filter still works on this page
  }
}

function select() {
  const id = decodeURIComponent(location.hash.slice(1));
  for (const tool of document.querySelectorAll('[data-tool-detail]')) tool.toggleAttribute('data-current', tool.dataset.toolDetail === id);
  for (const row of document.querySelectorAll('[data-tool]')) {
    const link = row.querySelector('a');
    if (row.dataset.tool === id) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
  const pane = document.querySelector('.tool-detail');
  pane.scrollTop = 0;
  // On a phone the pane sits under the list (board.scss), so bring it into view
  if (id && getComputedStyle(pane).position !== 'sticky') pane.scrollIntoView();
}

search.addEventListener('input', apply);
search.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  search.value = '';
  apply();
  search.blur();
});
for (const c of [...labelChips, ...kindChips]) {
  c.addEventListener('click', () => {
    c.setAttribute('aria-pressed', String(c.getAttribute('aria-pressed') !== 'true'));
    apply();
  });
}
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.target.closest('input, textarea, select')) {
    e.preventDefault();
    search.focus();
  }
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  history.pushState(null, '', a.getAttribute('href'));
  select();
});
window.addEventListener('popstate', select);
// An agent key's hover card opens under the key; one that would run past the pane's right edge opens to the left
function placeTip(e) {
  const tip = e.target.closest?.('.flow-agent')?.querySelector('.flow-tip');
  if (!tip) return;
  tip.classList.remove('flip');
  if (tip.getBoundingClientRect().right > document.querySelector('.tool-detail').getBoundingClientRect().right) tip.classList.add('flip');
}
document.addEventListener('pointerover', placeTip);
document.addEventListener('focusin', placeTip);

restore();
apply();
select();
