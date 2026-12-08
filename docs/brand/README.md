# The README's pictures

`banner.html` and `flow.html` are the README's banner and its "how it works" strip, drawn with the board's own colors and fonts. To redraw them, run `npm run demo` (port 1399; set `PORT` to change it), take `docs/img/board.png` from it at 1440x860, then open each HTML file at its size (1280x640 and 1280x300) and screenshot it at 2x into `docs/img/`. Use `banner.png` as the repo's social preview too (Settings > General > Social preview).

`how.html`, `privacy.html`, `numbers.html` and `one-thing.html` are the README's "How it works" diagram, its reads/writes/sends picture, the build's numbers and the ONE THING picture (its cards and reasons are the demo board's). They share `base.css` and are 880px wide, about the width GitHub draws a README at. `node docs/brand/render.mjs` redraws them all into `docs/img/` at 2x (`node docs/brand/render.mjs how` for one). Every number in `numbers.html` and every item in `privacy.html` is in the README's text too, so change both together.

`head-vs-board.html` and `start.html` are the "my head vs. the board" picture under The problem and the three-step strip above the install prompt. `render.mjs` draws them with the rest. The jobs in the first are the demo board's cards, and each step in the second is in the README's Install text, so change both together.

## The mascot

The keycap in those two pictures is Kip, the Return key, the mascot of [gabezen.com](https://gabezen.com). The poses in `kip/` (`index-cards.png`, `present-palm.png`) are copies of Gabe's own brand art, from the site repo's `themes/gabe-theme/assets/images/art/poses/`.

The site's rules for him apply here too:

- Use a pose PNG as it is. Never redraw him in CSS or SVG, and never mirror a pose (the ⏎ would flip).
- At most one Kip in a picture, standing still, beside the work.
- He never wears pink or glasses, and he never stands in for Claude. He acts, and the window says the words.
- The site's 3D brain with glasses is a different character and stays out of this repo.
