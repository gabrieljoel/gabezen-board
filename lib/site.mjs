// The Hugo site the server builds, put together for one board. The pages, styles and scripts ship with Zenboard (this
// package); the cards and data are the board's own (<repo>/.board). Hugo reads both through absolute mounts in a config
// written to the board's .build/, so nothing of the package is copied into a repo. A board's folder can come from a
// repo someone else wrote, so the config also says what Hugo may do with it: draw Markdown cards, and nothing else.
// Tests: test/server.test.mjs.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

/** Where Zenboard itself is installed: its layouts, static files, default data and prompts. */
export const PKG = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** The Hugo config for the board at `root`, as an object. A board's data/ overrides the package's defaults, file by file. */
export function siteConfig(root) {
  const abs = path.resolve(root);
  return {
    disableKinds: ['taxonomy', 'term', 'rss', 'sitemap', 'robotstxt', '404', 'section'],
    module: {
      mounts: [
        // Only the card files themselves. A cards/_content.gotmpl would be a template Hugo runs, an index.md would
        // turn every other card into its attachment, and a folder could hold either
        { source: path.join(abs, 'cards'), target: 'content/cards', files: ['! index.md', '! _index.md', '*.md'] },
        { source: path.join(PKG, 'pages'), target: 'content' },
        { source: path.join(PKG, 'layouts'), target: 'layouts' },
        { source: path.join(PKG, 'static'), target: 'static' },
        { source: path.join(abs, 'data'), target: 'data' },
        { source: path.join(PKG, 'data'), target: 'data' },
      ],
    },
    // A card's notes are plain Markdown: attribute blocks ({data-hx-get=...}) would put htmx attributes on the page
    markup: { goldmark: { parser: { attribute: { title: false, block: false } } } },
    cascade: [{ build: { render: 'never', list: 'always' }, target: { path: '/cards/**' } }],
    // The board's pages need none of these, so a card or a plan can't ask for them: no content but Markdown (a card
    // that says `markup: html` would put its own tags on the page), no program run, no environment read, no request
    security: {
      enableInlineShortcodes: false,
      allowContent: ['^text/markdown$'],
      exec: { allow: 'none', osEnv: 'none' },
      funcs: { getenv: 'none' },
      http: { methods: 'none', urls: 'none' },
    },
  };
}

/**
 * Writes the config into the board's .build/src and returns that folder, for `hugo -s`. Both it and the built site
 * start empty every time: Hugo also reads a config/ folder, themes and layouts beside its config, and the server
 * hands out any file in the site, so nothing left there (or committed there, in a repo you cloned) may survive.
 */
export function writeSite(root) {
  const build = path.join(path.resolve(root), '.build');
  const src = path.join(build, 'src');
  for (const dir of [src, path.join(build, 'site')]) rmSync(dir, { recursive: true, force: true });
  mkdirSync(src, { recursive: true });
  writeFileSync(path.join(src, 'hugo.yaml'), `# Written by Zenboard (lib/site.mjs) on every start; edits are lost\n${yaml.dump(siteConfig(root))}`);
  return src;
}

/** The oldest Hugo the pages and the config above work with: hugo.Data (0.156) and security.allowContent (0.162). */
export const MIN_HUGO = [0, 162, 0];

/** Why `zenboard serve` can't draw the board with the Hugo on this machine, or '' when it can. */
export function hugoProblem(run = () => spawnSync('hugo', ['version'], { encoding: 'utf8' })) {
  const install = 'brew install hugo on macOS, sudo snap install hugo on Linux';
  const r = run();
  if (r.error || r.status !== 0) return `Zenboard needs Hugo to draw the board, and there's no hugo on your PATH. Install it (${install}), then run zenboard serve again.`;
  const found = r.stdout.match(/v(\d+)\.(\d+)\.(\d+)/)?.slice(1).map(Number);
  if (!found) return ''; // a build that names no version: let it try
  const differs = found.findIndex((n, i) => n !== MIN_HUGO[i]);
  if (differs < 0 || found[differs] > MIN_HUGO[differs]) return '';
  return `Zenboard needs Hugo ${MIN_HUGO.join('.')} or later, and this is ${found.join('.')}. Update it (${install}), then run zenboard serve again.`;
}

/** The global board's folder (`zenboard init --global`): one board for every project. */
export const globalRoot = (home = os.homedir()) => path.join(home, '.zenboard');

/**
 * The board's folder: $BOARD_ROOT, or the nearest .board/ from `from` upward (as git finds .git/), or else the global
 * board when there is one, so the same commands and skills work in every project.
 */
export function findRoot(from = process.cwd(), env = process.env, home = os.homedir()) {
  if (env.BOARD_ROOT) return path.resolve(env.BOARD_ROOT);
  for (let dir = path.resolve(from); ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, '.board');
    if (existsSync(candidate) && statSync(candidate).isDirectory() && candidate !== globalRoot(home)) return candidate;
    if (path.dirname(dir) === dir) break;
  }
  if (existsSync(globalRoot(home))) return globalRoot(home);
  throw new Error('No board here. Run zenboard init --global for one board across all your projects, or zenboard init in a repo for that repo alone');
}
