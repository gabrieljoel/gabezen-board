// The Hugo site the server builds, put together for one board. The pages, styles and scripts ship with Zenboard (this
// package); the cards and data are the board's own (<repo>/.board). Hugo reads both through absolute mounts in a config
// written to the board's .build/, so nothing of the package is copied into a repo. Tests: test/server.test.mjs.
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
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
        { source: path.join(abs, 'cards'), target: 'content/cards' },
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
  };
}

/** Writes the config into the board's .build/src and returns that folder, for `hugo -s`. */
export function writeSite(root) {
  const src = path.join(path.resolve(root), '.build', 'src');
  mkdirSync(src, { recursive: true });
  writeFileSync(path.join(src, 'hugo.yaml'), `# Written by Zenboard (lib/site.mjs) on every start; edits are lost\n${yaml.dump(siteConfig(root))}`);
  return src;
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
