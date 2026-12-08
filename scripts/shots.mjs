#!/usr/bin/env node
// `npm run shots`: the README's pictures of the Tools page (docs/img/tools*.png), taken from the demo board
// (scripts/demo.mjs) in a real browser. Every tool and use count in them is a sample.
/* global document -- the evaluate callbacks run in the browser */
import { chromium } from 'playwright';
import path from 'node:path';
import { PKG } from '../lib/site.mjs';
import { startDemo } from './demo.mjs';

const WIDTH = 1440; // the width of every full-page picture in docs/img
const HEIGHT = 860;
const MARGIN = 24; // page left under a pane that had to grow, so its shadow isn't cut
const IMG = path.join(PKG, 'docs', 'img');
// Each picture: the tool it opens, whether the window grows until the whole pane shows, the agent key the pointer
// rests on (one whose card covers no other key), and whether the file under the facts is open
const SHOTS = [
  { file: 'tools.png', tool: 'workflow-ship-feature' },
  { file: 'tools-workflow.png', tool: 'workflow-cut-release', whole: true, hover: '.flow-group .flow-agent:has-text("fix")' },
  { file: 'tools-skill.png', tool: 'skill-release', whole: true, open: true },
];

const { url, close } = await startDemo({ port: 0 });
const browser = await chromium.launch();
try {
  for (const shot of SHOTS) {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await page.goto(`${url}/tools/#${shot.tool}`);
    const pane = page.locator(`[data-tool-detail="${shot.tool}"]`);
    await pane.waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (shot.open) await pane.locator('details.tool-body > summary').click(); // the skill's own file, under its facts
    if (shot.whole) {
      // The pane scrolls inside the window, so the window grows until the pane ends above its bottom edge
      const bottom = await page.locator('.tool-detail').evaluate((el) => el.getBoundingClientRect().top + el.scrollHeight);
      await page.setViewportSize({ width: WIDTH, height: Math.max(HEIGHT, Math.ceil(bottom) + MARGIN) });
    }
    if (shot.hover) await pane.locator(shot.hover).hover(); // its card: what it's told, what it hands back
    await page.screenshot({ path: path.join(IMG, shot.file) });
    console.log(path.join(IMG, shot.file));
    await page.close();
  }
} finally {
  await browser.close();
  await close();
}
process.exit(0);
