// Usage: node docs/brand/render.mjs [name...]. Redraws the README's 880px graphics (docs/brand/<name>.html) into
// docs/img/<name>.png: each page's <body>, as tall as its content, at 2x so it stays sharp on a retina screen.
// With no names it draws them all. banner.html and flow.html have fixed sizes and are drawn by hand
// (docs/brand/README.md).
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ALL = ['how', 'privacy', 'numbers', 'one-thing', 'head-vs-board', 'start'];
const WIDTH = 880; // the body width in base.css, about the width GitHub draws a README at
const SCALE = 2;

const names = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: WIDTH, height: WIDTH }, deviceScaleFactor: SCALE });
for (const name of names) {
  await page.goto(pathToFileURL(path.join(HERE, `${name}.html`)).href);
  await page.evaluate(() => document.fonts.ready);
  const out = path.join(HERE, '..', 'img', `${name}.png`);
  await page.locator('body').screenshot({ path: out });
  console.log(path.relative(process.cwd(), out));
}
await browser.close();
