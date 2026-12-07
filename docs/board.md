# How Zenboard works

Zenboard is a kanban of open work, kept as files: one Markdown file per card in the board's `cards/` folder, drawn by a small Hugo site that `zenboard serve` serves at http://localhost:1317. A board is either a repo's (`.board/` in the repo, written `.board/` below) or the global one for every project (`~/.zenboard`). It runs on your machine only: the server listens on 127.0.0.1, answers only requests addressed to its own host and port, and refuses a write from any other page ([SECURITY.md](../SECURITY.md) has the full list). Cards are plain files you can commit, and a card's title can be the first line of a prompt you typed, so read them before you push.

`zenboard init` creates `.board/` in the repo: `cards/`, `data/` with `flow.yaml` and `labels.yaml`, a `CLAUDE.md` for Claude sessions, and a `.gitignore` for `.build/` and the generated data files. Every `zenboard` command finds the board by walking up from the current folder, or reads `$BOARD_ROOT`.

`zenboard serve` needs Hugo 0.162 or later and says so if yours is missing or older.

## One board for every project

`zenboard init --global` makes `~/.zenboard`, and its `board.yaml` says `global: true`. Only `~/.zenboard` is ever the global board: the same file in a repo's `.board/` changes nothing. On every load, that board looks through `~/.claude/projects` (lib/projects.mjs). Each folder there is one project's sessions, and the project's path is the `cwd` its sessions record. It leaves out folders that are gone, folders under the system's temp folders (scratch folders, eval runs) and anything `board.yaml`'s `ignore:` names, either as a path or as a bare folder name. Every other project's sessions are synced the same way a repo board syncs its repo's. The cards they make carry `project: <path>`, which shows as a chip on the card and can be searched. A card's Open keys start Claude Code in that folder (on a repo board, Open always starts in the repo). `zenboard new` run from inside a project tags the card with the git root of the folder you're in. The Tools page lists the skills, agents and workflows in `~/.claude`. The global board has no plans page, because plans belong to a repo.

Every command finds its board the way git finds `.git/`: the nearest `.board/` above the current folder, else `~/.zenboard`, unless `$BOARD_ROOT` says otherwise. So the same skills work in every project. `zenboard path` prints which board a command will use.

## A card

A card is a project or an idea. Its frontmatter holds `title`, `status`, `created`, and when they apply `done`, `waiting`, `after` and `sessions` (the Claude sessions that worked on it). Its body holds notes and pointers to plans and reports, then the handoff prompts, newest last.

The columns (Ideas, Next, Doing, Waiting, Done), what each button does and which moves are allowed are all in `.board/data/flow.yaml`. The board refuses any move a column doesn't list, from the buttons and from `zenboard move` alike.

**Labels:** every new card is labeled from its title by `.board/data/labels.yaml` (its words, names, tints, help and the rule that picks one live there): the label with the most words that start a word in the title wins. `zenboard label <slug> <key>` sets one by hand, `zenboard relabel` fills in cards that have none. The defaults are generic; add words for your own work.

**Search and filters** run in the browser: the search box (`/` to focus, Esc to clear) matches titles, waiting reasons and project names; the label chips show only those labels; the Plans chip shows only cards with a plan. Past a column's `shown`, cards are on the page but hidden until a search or chip finds them. The filters are kept in your browser between visits.

## Claude sessions move cards on their own

On every load the server brings the board in line with Claude Code's sessions (this repo's, or every project's on the global board), read from Claude Code's own session files in `~/.claude/projects/`:

- A session with no card gets one, titled from the session's title or the first line of its first prompt, cut to 80 characters. Nothing else you typed is copied, since cards are committed and a prompt can hold anything pasted into it. Scripted runs (`claude -p`) and sessions with nothing typed get no card.
- A card in Ideas, Next or Done whose session was used in the last day moves to Doing.
- A card whose latest session ended with `/ship` or `/deploy` (Claude Code's built-in `/ship`, or your own deploy skill) moves to Done. A `/handoff` after it means the work goes on.
- A Doing card quiet for over a week moves to Done.
- Waiting cards are never moved, and a move by hand wins until the session is used again (the card's `moved:`).

Each session file is read once, then only its new lines (cached in `.build/sessions.json`). `zenboard sync-sessions [--dry-run]` does the same from a shell; `zenboard which` names the card a session is on.

## Prioritize and the ONE THING

The board keeps one sentence at the top, your ONE THING: the one goal that makes everything else easier or unnecessary. The Prioritize button asks Claude (`claude -p`, on your own login, with no tools, MCP servers or settings, in a temp folder) to rank the open cards against it, pick the next one and suggest a few to drop. The ranking sorts the Ideas, Next and Doing columns until the next run. The `prioritize` skill does the same from a session; `zenboard brief` prints what it ranks.

## The tools page

`/tools/` lists every skill, workflow and agent in this repo's `.claude/` (`~/.claude` on the global board), grouped by label, with a pane for the one picked: what it does, when to use it, how to call it, a workflow's steps (each phase with its agents, and the workflows it calls opened inline; each agent drawn by its role under a legend, and hovering one shows what it's told and hands back), its args as rows and its header comment as paragraphs, what it mentions and what mentions it, how often it ran, and its whole file.

The page reads the files on each load and runs none of them: a workflow's `meta` is parsed as plain data. Groups come from the same `labels.yaml` rules as cards, run on a tool's name and what it does; a tool under Other wants a word added there. Mentions are a text search, and usage counts typed commands and Claude's Skill, Workflow and Agent calls from the session scans, not a workflow another workflow starts.

## Plans

Optional. A plan in `plans/` at the repo root names its card in its front matter (the rules: [plans.md](plans.md)). `zenboard plans` lists every plan with its status, card, next step and flags, and `zenboard check` fails on a plan's problems.

On the board, a card with a plan has a plan key under its title: its status, a dot per step, "waiting on you" when a decision or a draft's approval waits on you, and a `!` for flags; the next step and the flags show on hover. It opens the plan's page at `/plans/<slug>/`: the summary, problems and flags, a row of dots with a diamond for each decision holding a step up, the next step with a key that copies its `/card` command beside what's waiting on you, the other steps as small windows, the settled decisions, a done plan's drift, then the whole plan with a contents list beside it. A plan with no card, or with problems, is listed above the columns under "Plans to set up".

## Opening a card in Claude Code

A card's **Open in Claude Code** key opens a terminal in this repo and resumes the card's latest session (`claude --resume`), or starts one on it with `/card`. A card with sessions also has **Start fresh**, a new `/card` session that reads the latest handoff, and each session in its notes has its own Open. `zenboard open <slug> [--fresh]` does the same from a shell, which is how the `handoff` skill starts the next session.

The terminal and its arguments are in a `terminal.yaml` in your home folder: `~/.zenboard/data/terminal.yaml` (the global board's), or `~/.config/zenboard/terminal.yaml`, or else the package's default (macOS Terminal.app). The header of the default has ready-made lines for Ghostty, iTerm2 and GNOME Terminal. A repo board's `.board/data/terminal.yaml` is never read: a repo you clone must not decide what runs on your machine when you click Open. The folder Open starts in must exist, be absolute and hold no control characters, or Open refuses it. If the terminal program isn't installed, the board says so and names the file to edit. The command first clears the opening session's Claude Code variables, which would otherwise turn off the new session's transcript, and it's built only from a session id the card holds (checked against Claude Code's id format) or a checked slug, never from the request.

## Undo and Restore

Drop and Merge hide cards, so each says what it did with an Undo key that puts back exactly the files it changed; any other change on the board clears it, and a file a Claude session wrote in between makes it refuse. The filter bar's Hidden cards key lists every dropped and merged card with Restore, which puts it back in the column it left (`was:`) and, for a merged card, takes back the sessions the merge gave the target (`merged_sessions:`) and its notes.

No card file is ever deleted: Drop sets `status: dropped`. Undo beyond that is git.

## Merging

One project often has several cards, one per session. Each column has its own Consolidate key: Claude groups that column's cards, never across columns, and the column shows each group with Merge and Dismiss. Merge into… on a card, or `zenboard merge <target> <slug...>`, does it by hand. The target keeps its column and takes every session and every note (under "Merged:" headings); the others become `status: merged`, hidden, with `merged_into:` naming the target. `/card` on a merged card points to the target.

## Config files

In the board's `data/` folder (`.board/data/` or `~/.zenboard/data/`), made by `zenboard init`, yours to edit:

| File | Holds |
|---|---|
| `flow.yaml` | The columns in page order, each one's caption, sort and `shown`, and the moves its buttons offer |
| `labels.yaml` | The labels, their words, tints and help text |
| `terminal.yaml` | How Open in Claude Code starts a terminal. Read only from your home folder: `~/.zenboard/data/` or `~/.config/zenboard/`, never from a repo board |

The board also writes `ranking.yaml`, `one-thing.yaml` and `merges.yaml` there as you use it, and generated `tools.json` and `plans.json` (gitignored).

## The look

The styles are in the package's `assets/` (`board.scss` for the board's layout and motion, `assets/site/` for the tokens, fonts and components it builds on). A move glides (a view transition) and a card's keys ease open; both stop under reduced motion.

## Commands

`zenboard help` lists them all. The ones a session uses most: `new`, `move`, `attach`, `handoff`, `which`, `open`, `list`, `check`, `plans`, `merge`, `brief`, `rank`.

`zenboard check` validates every card and plan. `zenboard check --hook` checks one hand-edited card and is meant for a Claude Code PostToolUse hook:

```json
{ "hooks": { "PostToolUse": [ { "matcher": "Edit|Write", "hooks": [ { "type": "command", "command": "zenboard check --hook" } ] } ] } }
```

## Tests

From a clone of the repo: `npm test` runs the core, the command, the templates, the server and the Prioritize runner against temp boards (under 10 seconds). `npm run flow` clicks through a real browser against a temp board and a fake Claude. `npm run mutants` breaks the code one line at a time in copies and lists the breaks no test caught (about half an hour).
