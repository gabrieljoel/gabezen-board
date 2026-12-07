// A plan page's contents list (layouts/plans/single.html): marks the section being read with aria-current, which
// assets/board.scss draws as the magenta rail. The section being read is the last h2 above the top third of the window.
const toc = document.querySelector('[data-plan-toc]');
if (toc) {
  const links = [...toc.querySelectorAll('a[href^="#"]')];
  const heads = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1))));
  const READ_LINE = 1 / 3; // of the window's height, from its top

  const mark = () => {
    const line = window.innerHeight * READ_LINE;
    let at = -1;
    heads.forEach((h, i) => { if (h && h.offsetParent && h.getBoundingClientRect().top <= line) at = i; });
    links.forEach((a, i) => {
      if (i === at) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  };
  let queued = false;
  window.addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; mark(); });
  }, { passive: true });
  document.querySelector('[data-plan-full]')?.addEventListener('toggle', mark);
  mark();
}
