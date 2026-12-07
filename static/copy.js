// Copy buttons, on the board (static/board.js imports this) and a plan's page (layouts/plans/single.html): any
// [data-copy] button copies its value, then says Copied for a moment.
const COPIED_MS = 1200;

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  b.dataset.label ??= b.textContent; // kept once, so a second click before it resets doesn't keep "Copied"
  navigator.clipboard.writeText(b.dataset.copy).then(() => {
    b.textContent = 'Copied';
    clearTimeout(b.copiedTimer);
    b.copiedTimer = setTimeout(() => { b.textContent = b.dataset.label; }, COPIED_MS);
  }, () => { b.textContent = 'Copy failed'; });
});
