# Why Zenboard is built this way

Every choice here has a cost, and the costs are written down too, so you can disagree with a choice and know what you'd be trading. Most of these were decided on November 14, 2026, when I built the first version for my own site's repo. The rest came from using it every day after that.

## The problem it was built for

Before the board, the open work on [gabezen.com](https://gabezen.com) lived in four places: a `plans/OPEN.md` file and "Known gaps" or "Still open" sections in three different docs. Moving everything over turned 47 bullets into 44 cards, plus three that turned out to be standing facts and went back into the docs. None of those lists knew which Claude Code session had worked on what. Finding the session to resume meant scrolling `claude --resume` and guessing.

The first day, importing the repo's past sessions turned 157 of its 187 sessions into cards. The other 30 were scripted runs or had nothing typed into them. Since then the board has held 332 cards and 276 sessions.

## The board keeps itself

**The choice:** cards follow Claude Code's own session files. A new session gets a card, a session used today pulls its card into Doing, a session that ends with `/ship` or `/deploy` moves its card to Done, and a Doing card left alone for a week goes to Done.

**Why:** a board you have to update by hand goes stale within days, and then nobody trusts it. Claude Code already writes down every session as it runs, so the board reads that record instead of asking you to repeat it.

**What it costs:** the rules are guesses about intent. They also depend on Claude Code's session files, a format Anthropic doesn't document and can change. A session you opened just to ask a question still makes a card. The fixes are cheap (Drop it, or Merge it into the card it belongs to), and a move you make by hand always wins until you use that session again. Waiting cards never move on their own, because only you know when a wait is over.

**How it stays fast:** each session file is read once, and after that only the lines added since (Claude Code only ever appends). A page load reads a few new lines, not hundreds of files.

## Plain Markdown files, in git

**The choice:** one Markdown file per card, with YAML at the top. No database.

**Why:** a card should outlive the tool. You can grep cards, diff them, edit their notes by hand, and Claude can read them with nothing in between. For a repo board, git history is the undo for everything. No card file is ever deleted: Drop sets `status: dropped` and hides the card.

**What it costs:** two sessions writing the same card in the same second can lose one of the writes. Each write re-reads the card first and saves through a temp file and a rename, which keeps the window small. Git is the recovery for what's left, and nothing more is built for it.

## One set of rules for buttons and for Claude

**The choice:** every change goes through one module, `lib/cards.mjs`. The board's buttons call it through the server, and Claude sessions call it through the `zenboard` command. Nobody, Claude included, edits a card's YAML by hand.

**Why:** if a session could write a move the board would refuse, the board would end up in states it can't draw. With one module, a refused move gets the same reason wherever it came from, and one test suite covers both ways in.

## Few features, on purpose

**The choice:** no subtasks, tags, due dates, manual priority numbers, drag and drop, editing notes in the browser, accounts or hosting.

**Why:** every one of those is something to keep up, and upkeep is exactly what kills boards. Specifically:

- **No drag and drop.** Each column offers its moves as buttons (`data/flow.yaml`), so you can't make a move the rules don't allow, and the buttons work by keyboard.
- **No due dates.** A Waiting card can carry a "not before" date. That's the only date that has earned its place.
- **No manual priorities.** Prioritize ranks against one stated goal and says why for each card, which beats a number someone typed a month ago.
- **No editing in the browser.** Notes are Markdown in your editor, or Claude writes them. The board is for seeing and moving.

## Local, boring tech

**The choice:** Node's standard library, one YAML parser, Hugo to draw the pages and htmx for the buttons. About 2,700 lines of JavaScript (2,400 on the server, 270 in the browser), not counting the templates, the styles and 4,000 lines of tests.

**Why:** Hugo reports 0.04 seconds to build a 40-card board (about 0.08 with the time to start the process), so the server rebuilds after every change and sends back the whole page. htmx swaps in the board. There's no client state, no partial-page format and no build step for the browser. A broken card shows Hugo's error message and comes back as soon as you fix the file.

**What it costs:** you need Hugo installed, version 0.162 or later. That's one command: `brew install hugo` on macOS, `sudo snap install hugo` on Linux (the one in Ubuntu's and Debian's `apt` is too old). The CSS ships already compiled, so you don't need Sass.

## Private, with a test for each rule

**The choice:** the server binds to 127.0.0.1. It refuses any request whose Host isn't its own, refuses any write whose Origin isn't its own, and can't be framed. Card notes can't add htmx attributes to the page. A repo's `.board/`, `.claude/` and `plans/` are treated as files someone else may have written.

**Why:** a local server is still reachable from your browser, so any web page you visit could try to drive it. The Host check stops DNS rebinding, the Origin check stops cross-site form posts, and the framing headers stop clickjacking. An adversarial review in the first week found that a note's Markdown attribute block could put `hx-*` attributes on the page. Those are now off.

A second review, the day the board left my site's repo, asked a question the private board never had to: what can a repo you cloned do? It found that a workflow file could run code through `node:vm`, that a card file could put a shell command where a session id belonged, that a repo's board could claim to be the global one and bring its own terminal command, and that a committed build folder could hand Hugo a config. Each is fixed with a test, and [SECURITY.md](../SECURITY.md) lists them.

**What it costs:** the server has no login. Anything already running as you can read your session files without the board, so a password would protect nothing.

## Claude runs lean

**The choice:** Prioritize and Consolidate make one `claude -p` call each, from a temp folder, with no tools, no MCP servers, no slash commands and no settings, and with a JSON schema for the answer.

**Why:** in the first test, a plain `claude -p` read 137k tokens per run, because every MCP server, skill and setting loaded first. That's about $1.10 at API prices. With everything switched off it read 1.2k tokens, about a cent. What a run reads now is the instructions plus a few lines per open card. The answer is checked against the schema and against the cards that exist, so a made-up slug can't get onto the board.

**What it costs:** Claude only sees your ONE THING and each card's title, column, label, what it waits on and the first 300 characters of its notes. It can't open files to judge a card. For a ranking, that's enough.

## One goal to rank against

**The choice:** the board holds a single ONE THING, Gary Keller's question: what's the one thing you can do such that by doing it everything else will be easier or unnecessary?

**Why:** a ranking needs something to rank against. Several goals bring back the problem of deciding between them. One sentence that's out of date is easy to spot and quick to change. When it changes, the board marks the current ranking as stale.

## One board for every project, or one per repo

**The choice:** `zenboard init --global` tracks every project from one board, and `zenboard init` in a repo gives that repo a board of its own. Commands look for the nearest `.board/` first, then fall back to the global board.

**Why:** solo work runs across many repos, and one board shows all of it. A team repo wants its cards committed next to its code. The same lookup git uses for `.git/` makes the skills work either way.

**What it costs:** the global board learns a project's path from the `cwd` its sessions record, because Claude Code's folder names can't be turned back into paths. It leaves out folders under the system's temp folders and folders that are gone, which covers eval runs and removed worktrees. `board.yaml` can leave out more.

## Tests that can fail

**The choice:** about 300 tests run against temporary boards in under 10 seconds. A browser flow (`npm run flow`) clicks through a real page against a fake Claude. A mutation run (`npm run mutants`, about half an hour) breaks the code one line at a time and lists any break no test caught.

**Why:** the board moves your work around on its own. If a test suite passes no matter what the code does, it isn't protecting anything, and the mutation run is how you check.
