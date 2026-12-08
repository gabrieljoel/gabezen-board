# Contributing to Zenboard

Thanks for looking. Zenboard is small on purpose, and the best contributions keep it that way. Read this page before you open a pull request. It's short.

## What fits

- **Bug fixes.** Anything that breaks the board, the CLI, the session sync or the skills. Include a test that fails without your fix.
- **Terminal presets.** The default `data/terminal.yaml` runs Terminal.app and has lines for Ghostty, iTerm2 and GNOME Terminal in its header. Yours (WezTerm, Kitty, Alacritty, Windows Terminal) is welcome if you tested it on your own machine.
- **Label sets.** Better default words in `data/labels.yaml`, or a ready-made set for one kind of work (a docs team, a data team) under `docs/`.
- **Docs.** Anything that confused you is worth fixing, since the next person will be confused by it too.
- **Small features that keep the scope.** If it fits in a card, a column, a key or a command, and it makes the board easier to use without adding a new concept, it probably fits.

## What doesn't fit

These come up often, so here are the answers up front. The longer reasons are in [docs/rationale.md](docs/rationale.md).

- **Drag and drop.** Moves are buttons, because every move has a rule (only a Doing card can wait, a Waiting card needs a reason), and a button can show only the moves that are allowed.
- **Accounts or multiple users.** It's one person's board of their own Claude sessions. Sharing happens through git, because the cards are plain files.
- **A hosted version.** The board reads your session transcripts. Those should never leave your machine.
- **A database.** Cards are Markdown files you can grep, diff and commit. A database would take that away and give nothing back at this size.
- **Subtasks, tags or due dates.** A card is one piece of work. Anything bigger becomes a plan in `plans/`. The one date a card has is a Waiting card's "not before".
- **Telemetry or analytics.** None, ever. The board makes no network calls of its own. The one outside call is Prioritize or Consolidate, when you press it, through your own `claude` CLI.

If you're not sure, open an issue and ask before you build it. A "no" in an issue costs you five minutes, while a "no" on a finished pull request costs you a weekend.

## Proposing a big change

Open an issue first. Say which problem it solves, who has that problem, and what the smallest version looks like. Changes to the card format, the session-sync rules or the server's privacy checks always need an issue first, because other people's boards and habits depend on them.

## Set up

You need Node 22 or newer, [Hugo](https://gohugo.io/installation/) 0.162 or newer (`brew install hugo` on macOS, `sudo snap install hugo` on Linux) and git. Claude Code is only needed to try the skills and Prioritize by hand. The tests use a fake `claude`.

```bash
git clone https://github.com/gabrieljoel/gabezen-board
cd gabezen-board
npm install
npm test             # about 300 tests against temp boards, under 10 seconds
npm run demo         # a sample board at http://127.0.0.1:1399, nothing of yours touched
```

Other commands:

- `npm run flow`: clicks through the board in a real browser against a temp board and a fake Claude. It needs Playwright's browser, once: `npx playwright install chromium`. Run it after changing layouts, the server or the htmx attributes.
- `npm run mutants`: breaks the code one line at a time in copies and lists the breaks no test caught. It takes about half an hour, so run it in the background after changing tests or the code they guard. A new survivor is a missing test.
- `npm run build:css`: compiles `assets/*.scss` into `static/board.css`. Run it after editing any stylesheet and commit the compiled `static/board.css` with your change, so users never need Sass.

To try your changes on a real board, run `node bin/zenboard.mjs serve --port 1318` from a repo that has a `.board/`, or with `BOARD_ROOT` pointing at one.

## Code map

| Path | What lives there |
|---|---|
| `bin/zenboard.mjs` | The `zenboard` command: `init`, `serve`, `projects`, then everything else goes to `cli.mjs` |
| `cli.mjs` | The card commands Claude sessions run (`new`, `move`, `attach`, `handoff`, `open`, `merge`, `check`, …) |
| `serve.mjs` | The local server: builds the site with Hugo, answers the buttons, refuses everyone else |
| `lib/cards.mjs` | The rules for cards. Every write goes through here |
| `lib/sessions.mjs` | Reads Claude Code's session files and moves cards to match |
| `lib/projects.mjs` | The global board: finds every project in `~/.claude/projects` |
| `lib/site.mjs` | The Hugo config for one board, and how a command finds its board |
| `lib/tools.mjs`, `lib/workflow-docs.mjs` | The Tools page: skills, workflows and agents read from `.claude/` |
| `lib/plans.mjs` | Reads `plans/` and works out each plan's status, next step and problems |
| `lib/terminal.mjs` | Opens Claude Code in a terminal, from a `terminal.yaml` in your home folder (never a board's own) |
| `lib/claude.mjs` | Runs `claude -p` for Prioritize and Consolidate, with no tools |
| `prioritize.md`, `consolidate.md` | The instructions those two runs give Claude |
| `layouts/`, `static/`, `assets/` | The pages (Hugo templates), the browser scripts and the styles |
| `plugin/skills/` | The Claude Code skills: `card`, `handoff`, `board`, `prioritize`, `project-plan` |
| `data/` | The defaults `zenboard init` copies: columns, labels, terminal |
| `.board-template/`, `.claude-plugin/` | The `CLAUDE.md` a new board gets, and the plugin marketplace file |
| `scripts/demo.mjs`, `scripts/demo-tools.mjs` | `npm run demo`: a board of sample cards, with a sample `.claude/` and the sample sessions that used it |
| `scripts/record.mjs` | `npm run record`: films the demo board into `docs/img/demo.gif` (needs ffmpeg) |
| `scripts/shots.mjs` | `npm run shots`: takes the README's Tools pictures (`docs/img/tools*.png`) from the demo board |
| `test/` | The tests, one file per part, all against temp boards |

## Rules for the code

- **Every card change goes through `lib/cards.mjs`.** The buttons and the CLI share one set of rules, so a move the board refuses is also refused from a shell. Never write a card file from anywhere else.
- **A new behavior comes with a test that fails without it.** Check by reverting your fix and running the test. `npm run mutants` will catch the ones that slip through.
- **Comments say why, not what.** The code says what it does. A comment explains the reason a reader can't see: a bug it avoids, a rule it enforces, a decision and who made it.
- **The privacy rules don't bend.** The server binds to 127.0.0.1 only, refuses any request whose Host isn't its own (DNS rebinding), refuses any write whose Origin isn't its own (CSRF), and can't be framed. Each of those has a test in `test/server.test.mjs`. The board makes no network calls of its own and has no telemetry. A pull request that weakens any of this won't be merged.
- **A board's folder is untrusted input.** A `.board/`, `.claude/` or `plans/` can come from a repo someone else wrote. Nothing read from them may reach a shell, be evaluated as code, or go into the page without escaping. [SECURITY.md](SECURITY.md) lists what's guarded and how.
- **Fonts stay under the SIL Open Font License.** Never add a paid or unlicensed font, and add the license file next to any new font in `static/fonts/`.
- **No new runtime dependencies without an issue first.** Today there's one (`js-yaml`), plus Hugo.

## Pull requests

Keep each one to one change. Before you open it:

- [ ] `npm test` passes
- [ ] New behavior has a test that fails without it
- [ ] `npm run flow` passes, if you touched `layouts/`, `static/` or `serve.mjs`
- [ ] `static/board.css` is rebuilt and committed, if you touched `assets/`
- [ ] Docs updated (`README.md`, `docs/board.md`, a skill) if what a user sees or types changed
- [ ] A line under "Unreleased" in `CHANGELOG.md`

**Commit messages:** a short summary in the imperative, under about 70 characters ("Add a WezTerm preset", "Fix Undo after a merge into a merged card"), then a blank line and the why if it isn't obvious.

## Conduct

Be kind and assume good faith. The [Code of Conduct](CODE_OF_CONDUCT.md) applies everywhere in this project. Found a security problem? Don't open an issue. See [SECURITY.md](SECURITY.md).
