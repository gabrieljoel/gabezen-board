// The board's browser code (layouts/home.html): copy buttons (copy.js), the filter bar, and the run timer for the busy note
// and the Prioritize and Consolidate bars. Filtering runs here, not on the
// server, so it's instant, and it re-applies after htmx swaps #board. The filters are kept in this browser between
// visits; anything else lives in the cards.
import { shows, words as wordsOf } from './filter.js';
import './copy.js'; // a card's start command and each session's resume command

const STORE = 'board-filters';

const search = document.getElementById('search');
const chips = [...document.querySelectorAll('[data-filter-label]')];
const showHidden = document.querySelector('[data-show-hidden]');
// The Plans chip: only cards with a plan in plans/ (their data-kind, layouts/_partials/card.html)
const planChip = document.querySelector('[data-filter-kind="plan"]');
const isOn = (chip) => chip.getAttribute('aria-pressed') === 'true';
const pressed = () => chips.filter((c) => c.getAttribute('aria-pressed') === 'true').map((c) => c.dataset.filterLabel);

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
    search.value = saved.q || '';
    for (const c of chips) c.setAttribute('aria-pressed', String((saved.labels || []).includes(c.dataset.filterLabel)));
    showHidden.setAttribute('aria-pressed', String(Boolean(saved.hidden)));
    planChip.setAttribute('aria-pressed', String(Boolean(saved.plans)));
  } catch {
    // private window or blocked storage: start with no filters
  }
}

function apply() {
  const words = wordsOf(search.value);
  const labels = pressed();
  const kinds = isOn(planChip) ? ['plan'] : [];
  const on = words.length > 0 || labels.length > 0 || kinds.length > 0;
  document.body.classList.toggle('filtering', on);
  const hidden = isOn(showHidden);
  document.body.classList.toggle('show-hidden', hidden);
  for (const col of document.querySelectorAll('[data-column]')) {
    let shown = 0;
    for (const card of col.querySelectorAll('article[data-slug]')) {
      const match = shows({ search: card.dataset.search, label: card.dataset.label, kind: card.dataset.kind }, { words, labels, kinds });
      card.hidden = on && !match;
      if (on && match) shown++;
    }
    const note = col.querySelector('[data-filtered]');
    note.hidden = !on;
    note.textContent = `${shown} shown`;
  }
  try {
    localStorage.setItem(STORE, JSON.stringify({ q: search.value, labels, hidden, plans: kinds.length > 0 }));
  } catch {
    // not saved; the filter still works on this page
  }
}

search.addEventListener('input', apply);
search.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  search.value = '';
  apply();
  search.blur();
});
for (const c of [showHidden, planChip, ...chips]) {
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
document.body.addEventListener('htmx:afterSwap', apply);

// How long Claude has run (the busy note serve.mjs adds, and the Prioritize and Consolidate indicators), against how
// long it usually takes (serve.mjs times the runs and puts the usual times in #usual), so a stuck run is plain to
// see: the bar fills toward the usual time, then the note turns late. An indicator's clock starts when its button sends
const TICK_MS = 1000;
const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / TICK_MS));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
function tick() {
  for (const run of document.querySelectorAll('[data-since]')) {
    const took = Date.now() - Number(run.dataset.since);
    const usual = Number(run.dataset.usual);
    const late = took > usual;
    run.classList.toggle('late', late);
    const fill = run.querySelector('.run-bar > span');
    if (fill) fill.style.width = `${Math.min(100, (took / usual) * 100)}%`;
    const text = run.querySelector('[data-elapsed]');
    if (text) text.textContent = late ? `${clock(took)}, longer than the usual ${clock(usual)}` : `${clock(took)} of about ${clock(usual)}`;
  }
}
document.body.addEventListener('htmx:beforeRequest', (e) => {
  const sel = e.detail.elt.getAttribute('hx-indicator');
  const run = sel && document.querySelector(sel);
  if (!run?.dataset.run) return;
  run.dataset.since = String(Date.now());
  run.dataset.usual = document.getElementById('usual')?.dataset[`${run.dataset.run}Ms`];
  tick();
});
setInterval(tick, TICK_MS);
tick();

restore();
apply();

// The new-idea box: after a save, empty it and keep the cursor there for the next one. Here rather than in an hx-on
// attribute, so htmx runs with eval off under the board's Content-Security-Policy (serve.mjs)
document.body.addEventListener('htmx:afterRequest', (e) => {
  const form = e.detail.elt;
  if (form?.id !== 'add' || !e.detail.successful) return;
  form.reset();
  form.elements.title.focus();
});
