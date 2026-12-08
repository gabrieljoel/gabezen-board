#!/usr/bin/env node
// `npm run record`: films the demo board (scripts/demo.mjs) in a real browser and writes the README's
// docs/img/demo.gif, plus .launch/demo.mp4 (gitignored) for posts that take a video. Every card is a sample and
// Prioritize is answered by a canned ranking, so it reads no real session and spends no Claude usage.
// Needs ffmpeg on the PATH, or its path in FFMPEG.
/* global document, window -- the addInitScript and evaluate callbacks run in the browser */
import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PKG } from '../lib/site.mjs';
import { startDemo } from './demo.mjs';

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const SIZE = { width: 1280, height: 800 }; // a laptop window; the five columns fit without scrolling sideways
const GIF = path.join(PKG, 'docs', 'img', 'demo.gif');
const MP4 = path.join(PKG, '.launch', 'demo.mp4');
const GIF_MAX_BYTES = 5_000_000; // GitHub shows a README GIF up to 10 MB; half of that loads fast on a phone
// Tried in order until the GIF fits: [width in px, frames a second, colors]. Few colors on purpose: the page is flat
// color, and a small palette folds the video's compression noise into it, so a still region costs nothing
const GIF_TRIES = [[960, 10, 64], [960, 10, 48], [880, 10, 48], [800, 8, 32]];
const FAKE_CLAUDE_MS = 1800; // long enough to see the Ranking bar fill
const KEY_MS = 45; // between typed keys: fast, but each letter still shows
const GLIDE_MS = 420; // the pointer's trip to its next target
const GLIDE_STEP_MS = 16; // one move per video frame
const IDEA = 'Add a CSV export';
const IDEA_SLUG = 'add-a-csv-export';

const { url, close, slugs, oneThing, ranking } = await startDemo({
  port: 0,
  ranked: false,
  // The demo's own ranking, with the idea typed on camera placed in it; the server keeps only cards still open
  runClaude: () => new Promise((resolve) => setTimeout(() => resolve({
    next: ranking.next,
    order: [...ranking.order.slice(0, 4), { slug: IDEA_SLUG, why: 'Two trial users asked for it this week.' }, ...ranking.order.slice(4)],
    drop: ranking.drop,
  }), FAKE_CLAUDE_MS)),
});

const shots = mkdtempSync(path.join(os.tmpdir(), 'zenboard-record-'));
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1, recordVideo: { dir: shots, size: SIZE } });
// A recording shows no pointer and no narration, so the page gets both: a dot that follows the mouse and one line of
// caption in the bottom left corner, clear of the Doing column the film opens a card in. Both sit outside #board, so a swap leaves them alone
await context.addInitScript(() => {
  window.addEventListener('DOMContentLoaded', () => {
    const dot = document.createElement('div');
    dot.id = 'rec-pointer';
    dot.style.cssText = 'position:fixed;z-index:99999;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(255,174,250,.55);border:2px solid #1E2136;pointer-events:none;transition:transform .12s;display:none';
    const caption = document.createElement('div');
    caption.id = 'rec-caption';
    caption.style.cssText = 'position:fixed;z-index:99998;left:24px;bottom:24px;max-width:440px;padding:12px 20px;border-radius:12px;background:#1E2136;color:#fff;font:600 21px/1.3 Inter,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3);pointer-events:none;display:none';
    document.body.append(dot, caption);
    window.addEventListener('mousemove', (e) => { dot.style.display = 'block'; dot.style.left = `${e.clientX}px`; dot.style.top = `${e.clientY}px`; });
    window.addEventListener('mousedown', () => { dot.style.transform = 'scale(.6)'; });
    window.addEventListener('mouseup', () => { dot.style.transform = ''; });
  });
});
const opened = Date.now(); // the video starts with the page
const page = await context.newPage();

const pause = (ms) => page.waitForTimeout(ms);
const say = (text) => page.evaluate((t) => {
  const c = document.getElementById('rec-caption');
  c.textContent = t;
  c.style.display = t ? 'block' : 'none';
}, text);
let at = { x: SIZE.width / 2, y: SIZE.height / 2 };
/** Moves the pointer to the middle of `target` in a straight, eased line, and leaves it there. */
async function glide(target) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const steps = Math.round(GLIDE_MS / GLIDE_STEP_MS);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ease = t * t * (3 - 2 * t);
    await page.mouse.move(at.x + (to.x - at.x) * ease, at.y + (to.y - at.y) * ease);
    await pause(GLIDE_STEP_MS);
  }
  at = to;
}
const click = async (target) => {
  await glide(target);
  await pause(200);
  await page.mouse.down();
  await pause(90);
  await page.mouse.up();
};
const card = (slug) => page.locator(`article[data-slug="${slug}"]`);
const inColumn = (status, slug) => page.locator(`section[data-column="${status}"] article[data-slug="${slug}"]`).waitFor({ timeout: 5000 });

await page.goto(url);
await page.locator('.columns').waitFor();
await page.evaluate(() => document.fonts.ready);
const start = Date.now(); // everything before this is the page loading, cut from the film

// 1. An idea becomes a card
await say('Zenboard: a kanban board for your Claude Code sessions');
await pause(1500);
await say('Type an idea and press Enter');
await page.keyboard.type(IDEA, { delay: KEY_MS });
await pause(300);
await page.keyboard.press('Enter');
await inColumn('idea', IDEA_SLUG);
await pause(1100);

// 2. Cards move with one key
await say('Move a card with one key');
await glide(card(IDEA_SLUG));
await click(card(IDEA_SLUG).locator('[data-move="next"]'));
await inColumn('next', IDEA_SLUG);
await pause(700);
await glide(card(slugs.flaky));
await click(card(slugs.flaky).locator('[data-move="done"]'));
await inColumn('done', slugs.flaky);
await pause(1000);

// 3. A card keeps its sessions and its handoff
await say('A card keeps its Claude sessions and the handoff for the next one →');
await glide(card(slugs.checkout));
await click(card(slugs.checkout).locator('details:not(.ask) > summary'));
await pause(2800);

// 4. The ONE THING, then Prioritize
await say('Write your ONE THING. Claude ranks the board against it');
await click(page.locator('#one-thing'));
await page.keyboard.type(oneThing, { delay: KEY_MS });
await pause(300);
await Promise.all([page.waitForResponse((r) => r.url().endsWith('/one-thing')), page.keyboard.press('Enter')]);
await pause(400);
await click(page.locator('[data-prioritize]'));
await page.locator('article[data-star]').waitFor({ timeout: 10_000 });
await say('★ is the card to do next. Each card says why it ranks where it does');
await pause(3200);

// 5. The Tools page
await click(page.locator('.switch a[href="/tools/"]'));
await page.locator('.tool-intro').waitFor();
await page.mouse.move(at.x, at.y + 1); // the new page draws its pointer on the first move
await say('Tools: every skill, workflow and agent in .claude/');
await pause(1200);
await click(page.locator('[data-tool="workflow-ship-feature"] a'));
await pause(2800);
const seconds = (Date.now() - start) / 1000;

const video = page.video();
await context.close();
await browser.close();
await close();

// The film, cut to start when the board was drawn: an mp4 for posts, and a GIF for the README
const ffmpeg = (...args) => {
  const r = spawnSync(FFMPEG, ['-y', '-loglevel', 'error', ...args], { encoding: 'utf8' });
  if (r.error) throw new Error(`Couldn't run ffmpeg (${r.error.code}). Install it, or set FFMPEG to its path`);
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr}`);
};
const webm = await video.path();
const cut = ['-ss', ((start - opened) / 1000).toFixed(2), '-i', webm];
mkdirSync(path.dirname(MP4), { recursive: true });
ffmpeg(...cut, '-an', '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', MP4);
const draft = path.join(shots, 'demo.gif');
let fit = null;
for (const [width, fps, colors] of GIF_TRIES) {
  ffmpeg(...cut, '-filter_complex', `fps=${fps},hqdn3d=4:4:8:8,scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`, draft);
  if (statSync(draft).size <= GIF_MAX_BYTES) { fit = { width, fps, colors }; break; }
}
if (!fit) throw new Error(`The GIF is over ${GIF_MAX_BYTES / 1e6} MB at every size tried: shorten the film or add a smaller try to GIF_TRIES`);
renameSync(draft, GIF);
const mb = (file) => `${(statSync(file).size / 1e6).toFixed(1)} MB`;
console.log(`${seconds.toFixed(1)} seconds\n${GIF} (${fit.width}px, ${fit.fps} fps, ${fit.colors} colors, ${mb(GIF)})\n${MP4} (${mb(MP4)})`);
process.exit(0);
