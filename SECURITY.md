# Security

## Supported versions

Zenboard is at 0.x. Only the latest release gets fixes, so update before you report.

| Version | Supported |
|---|---|
| Latest 0.x | Yes |
| Older | No |

## What the board defends against

Zenboard is a server on your own machine. It reads your Claude Code session files and can open a terminal running `claude`. Two things can reach it that you don't control: a web page open in your browser, and the files of a repo you cloned (its `.board/`, `.claude/` and `plans/` folders).

**Against a web page:**

- **Cross-site requests (CSRF).** A page on another site can't press the board's buttons. Every write must carry the board's own Origin.
- **DNS rebinding.** A domain pointed at 127.0.0.1 gets nothing. The server answers only requests whose Host is `localhost:<port>` or `127.0.0.1:<port>`.
- **Framing (clickjacking).** No other site can put the board in a frame.
- **Network exposure.** The server listens on 127.0.0.1 only, so other machines on your network can't reach it.
- **Commands from requests.** The command a card's Open key runs is built only from a session id the card holds, checked against Claude Code's id format, or from a checked card slug. No text from a request reaches it.

**Against a repo you cloned:**

- **What Open runs.** The terminal program comes only from a `terminal.yaml` in your home folder (`~/.zenboard/data/` or `~/.config/zenboard/`) or the package's default. A board's own folder is never asked. A repo board's card can't send Open to another folder either: it starts in the repo the board sits in.
- **Claiming to be the global board.** Only `~/.zenboard` is the global board. A `.board/board.yaml` that says `global: true` changes nothing, so a repo can't pull your other projects' sessions into its cards.
- **Session ids in card files.** A card's `sessions:` entry that isn't a Claude session id is never put in a command, on the page or in the terminal.
- **Markup in cards.** Card notes are Markdown with raw HTML and attribute blocks turned off, and a card can't declare itself HTML. The Content-Security-Policy (`default-src 'self'`, `script-src 'self'`, `connect-src 'self'`, no `unsafe-eval`, htmx's eval off) is the second line: markup that got through still couldn't load a script or send a card anywhere.
- **What Hugo does.** Hugo reads only the card files (`cards/*.md`) and the data files of a board. Templates, HTML pages and folders in `cards/` are ignored. The build folder is emptied before every start, so a committed `.build/` can't supply a Hugo config, a theme or a page. The config the server writes turns off Hugo's network requests, external programs and environment access.
- **Workflow files.** The Tools page reads a workflow's `meta` with a parser that accepts only plain data. The file is never evaluated or imported.
- **Prompt injection through cards.** Prioritize and Consolidate send card titles and the start of their notes to `claude -p` with every tool, MCP server and setting turned off. The worst a hostile card can do is skew a ranking, and the answer is checked against the cards that exist before it's saved.

Every item above has a test in `test/`.

## Found before the first release

A review on December 7, 2026, before anything was published, found these. All are fixed in 0.1.0, each with a test that fails without the fix.

| Severity | What could happen | Fix |
|---|---|---|
| High | A cloned repo could run code when you opened the Tools page: a workflow's `meta` was evaluated with `node:vm`, which is not a sandbox | The meta is parsed as data (`parseLiteral` in `lib/tools.mjs`) |
| High | A cloned repo could run a shell command when you pressed Open on one of its cards: a card's latest session id went into the command unchecked | Only ids in Claude Code's format are used (`openCommand` in `lib/cards.mjs`) |
| High | A cloned repo could choose the program Open runs, by shipping a `board.yaml` with `global: true` and its own `terminal.yaml` | Only `~/.zenboard` is global, and `terminal.yaml` is read only from your home folder |
| High | A cloned repo could give Hugo its own config or templates through a committed `.build/` or a `cards/_content.gotmpl`, which could turn on raw HTML and let templates run with Hugo's default permissions | The build folder is emptied on start, only `cards/*.md` is mounted, and the written config denies exec, network and environment access |
| Medium | A cloned repo could put its own markup on the page through a planted `.build/runs.json`, including htmx attributes that press a button on load | The timings are kept only if they are numbers |
| Low | Pressing Open with a terminal program that isn't installed (the default, on Linux) stopped the server with an unhandled spawn error | Open reports the error on the board and the server keeps running |
| Low | A card titled "Index" got the file name `index.md`, which Hugo reads as the folder's own page, and the board drew no cards | The slug is reserved and the file is skipped |

## Out of scope

- Anyone who can already run code or read files as you. They can read your session files directly, so the board has nothing extra to protect from them. The server has no login for the same reason.
- The contents of your own cards. They're plain files, and a card's title can be the first line of a prompt you typed, so read a repo's `.board/cards/` before you push it.
- Running Claude Code itself in a repo you don't trust. Open starts `claude` in the card's folder, and Claude Code asks you there whether you trust it.
- Zenboard needs Hugo 0.162 or later, because the content and exec rules above rely on its security settings. `zenboard serve` refuses to start on an older one.

## Reporting a vulnerability

Please don't open a public issue. Use GitHub's private vulnerability reporting instead: go to the [Security tab](https://github.com/gabrieljoel/gabezen-board/security) and click **Report a vulnerability**. Include what you did, what happened, and the version (`zenboard --version`).

## What happens next

- I'll confirm I got it within a week.
- If it's real, I'll fix it, add a test that would have caught it, and release a new version. I'll tell you before it goes out.
- The advisory goes public with the release, and you get credit unless you'd rather not.
