# The README's pictures

`banner.html` and `flow.html` are the README's banner and its "how it works" strip, drawn with the board's own colors and fonts. To redraw them, run `npm run demo` (port 1399; set `PORT` to change it), take `docs/img/board.png` from it at 1440x860, then open each HTML file at its size (1280x640 and 1280x300) and screenshot it at 2x into `docs/img/`. Use `banner.png` as the repo's social preview too (Settings > General > Social preview).

`how.html`, `privacy.html` and `numbers.html` are the README's "How it works" diagram, its reads/writes/sends picture and the build's numbers. They share `base.css` and are 880px wide, about the width GitHub draws a README at. `node docs/brand/render.mjs` redraws all three into `docs/img/` at 2x (`node docs/brand/render.mjs how` for one). Every number in `numbers.html` and every item in `privacy.html` is in the README's text too, so change both together.
