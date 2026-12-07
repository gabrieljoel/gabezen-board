<p align="center">
  <img src="docs/img/banner.png" alt="Zenboard: every Claude Code session on one kanban board. It moves the cards for you." width="100%">
</p>

<p align="center">
  <b>A free, open-source kanban board for Claude Code, by <a href="https://gabezen.com">gabezen.com</a>.</b><br>
  Your sessions become cards on their own. Any card reopens in Claude Code in one click.
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-FFAEFA?style=flat-square&labelColor=1E2136"></a>
  <a href="https://github.com/gabrieljoel/gabezen-board/actions"><img alt="Tests" src="https://img.shields.io/github/actions/workflow/status/gabrieljoel/gabezen-board/test.yml?style=flat-square&label=tests&labelColor=1E2136"></a>
  <img alt="Node 20+" src="https://img.shields.io/badge/node-20%2B-C4C8E8?style=flat-square&labelColor=1E2136">
  <img alt="Runs on your machine" src="https://img.shields.io/badge/runs-on%20your%20machine-68C685?style=flat-square&labelColor=1E2136">
  <a href="https://gabezen.com"><img alt="gabezen.com" src="https://img.shields.io/badge/made%20by-gabezen.com-FBBF45?style=flat-square&labelColor=1E2136"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#why-its-built-this-way">Why it's built this way</a> ·
  <a href="docs/board.md">Docs</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

## The problem

If you use Claude Code every day, you end up with dozens of sessions across a handful of repos. Some are finished, some are half done, and a few were waiting on somebody else. `claude --resume` shows you a long list, and you have to remember which one was which. A TODO file helps until the day you forget to update it, which is usually the second day.

I hit this on my own site. Open work lived in an `OPEN.md` and in "Known gaps" lists spread across three docs, and none of them knew which Claude session had touched what. So I built a board that reads the sessions Claude Code already saves and keeps itself up to date. Since November 14, 2026, that board has held **332 cards and 276 Claude Code sessions** of my work on [gabezen.com](https://gabezen.com). Zenboard is that same board, made to work for any repo, or for all of them at once.

| What you do today | What Zenboard does instead |
|---|---|
| Scroll `claude --resume` looking for the right session | Every session is a card with a title, a project and notes. **Open in Claude Code** resumes it in a new terminal. |
| Keep a TODO file that drifts out of date | Cards move on their own: a session you used today goes to Doing, and one that ended with `/ship` goes to Done. |
| Re-explain the context to every new session | `/handoff` saves a checked prompt to the card, and the next session starts from it. |
| Forget which skills, agents and workflows you already built | The Tools page lists all of them, with how to call each one and how often you used it. |
| Guess what to work on next | Set your ONE THING and press Prioritize. Claude ranks the open cards against it and says why. |

## How it works

<p align="center"><img src="docs/img/flow.png" alt="1. You start a Claude Code session. 2. The session gets a card. 3. /handoff saves the next step. 4. /ship moves it to Done." width="100%"></p>

Claude Code writes every session to `~/.claude/projects/` as it runs. Zenboard reads those files (only the new lines, each time the page loads) and brings the cards in line with them. You don't have to change how you work.

## No cards to type

<img src="docs/img/board.png" alt="The board: Ideas, Next, Doing, Waiting and Done columns, a ONE THING above them, and a starred card to do next" width="100%">

A new session gets a card, titled from its first prompt. A card whose session you used in the last day moves to Doing, and a session that ends with `/ship` or `/deploy` moves its card to Done. A card nobody has touched for a week goes to Done too. Waiting cards stay put and say what they're waiting on, with an optional date before which there's no point looking. If you move a card by hand, it stays where you put it until you use its session again.

## Pick up any session in one click

<img src="docs/img/card.png" alt="A card opened up: its plan, its latest handoff, its three Claude sessions with Open links, and its keys" align="right" width="280">

Every card has an **Open in Claude Code** key. It opens a terminal in the card's project and runs `claude --resume` on the card's latest session. Each session in the card's notes has its own Open link too, and **Start fresh** begins a new session on the card that reads its latest handoff.

It works with Terminal.app out of the box, and `terminal.yaml` has ready-made settings for Ghostty, iTerm2 and GNOME Terminal. That file is always your own, never a repo's, so a repo you clone can't choose what the Open key runs.

**Drop** and **Merge** each come with an Undo key, and no card file is ever deleted. A dropped card is hidden and stays in git.

<br clear="right">

## The next session starts where this one stopped

When a session runs long or the work isn't finished, run `/handoff`. It checks the repo's state (git status, the files it will name, the tests it will cite) and writes a short prompt for a fresh session: the goal, what's done, what's decided, and the next steps, each with a check. The prompt is saved to the card, and Zenboard can open the next session on it straight away. Nobody pastes anything.

## One board for every project

`zenboard init --global` makes one board at `~/.zenboard` for every project you've used Claude Code in. It finds them from the folder each session ran in. Each card shows its project, the search box filters by project, and Open starts Claude Code in the right folder. It skips temp folders, such as worktrees and eval runs, and folders that no longer exist. To leave out more, list them in `board.yaml`.

Prefer a board per repo? `zenboard init` inside a repo makes a `.board/` folder you can commit with the code. Every command finds the nearest `.board/` first, the way git finds `.git/`, and falls back to the global board.

## See every skill, workflow and agent you've built

<img src="docs/img/tools.png" alt="The Tools page: skills, workflows and agents grouped by label, with a workflow's phases and agents drawn as a diagram" width="100%">

The Tools page reads `.claude/` and lists every skill, agent and workflow, grouped by what it's for. Click one to see what it does, when to use it and how to call it, plus the tools it mentions and the ones that mention it, and how often your sessions actually used it. A workflow's phases and agents are drawn from its own source file, so the diagram is always current.

## Long work gets a plan you can see

<img src="docs/img/plan.png" alt="A plan's page: a row of steps with a decision waiting, the next step with its copy key, and what's waiting on you" width="100%">

For work that takes more than one session, write a plan in `plans/` (the `/project-plan` skill does this for you). The board draws it as a page showing the steps done and left, the decisions still open, the next step with a key that copies its `/card` command, and what's waiting on you. The card shows the plan's progress as a row of dots.

## Ask Claude what matters most

Type your ONE THING into the box at the top (from Gary Keller: the one thing that makes everything else easier or unnecessary). Then press **Prioritize**. One `claude -p` call ranks the open cards against it, gives each one a reason, picks the card to do next, and suggests what to drop. It runs on your own Claude login, with no tools, no MCP servers and no settings loaded, so a run reads about 1,200 tokens. **Consolidate** works the same way: it groups the cards in a column that are really one piece of work, so you can merge them.

## Install

You need [Node](https://nodejs.org) 20 or later, [Hugo](https://gohugo.io/installation/) (`brew install hugo`) and [Claude Code](https://claude.com/claude-code).

```bash
npm install -g github:gabrieljoel/gabezen-board
zenboard init --global      # one board for all your projects, in ~/.zenboard
zenboard serve              # then open http://localhost:1317
```

Then add the skills (`/card`, `/handoff`, `/board`, `/prioritize`, `/project-plan`) in Claude Code:

```
/plugin marketplace add gabrieljoel/gabezen-board
/plugin install zenboard@gabezen
```

Last, add one line to `~/.claude/CLAUDE.md`, so every session knows the board is there:

```
The kanban board of open work is Zenboard; run `zenboard path` to find it and read its CLAUDE.md before changing a card.
```

Want to look around first? `git clone`, `npm install`, then `npm run demo` serves a board of sample cards at http://127.0.0.1:1399. It doesn't touch your own sessions.

## How to use it, step by step

### 1. Start the board

```bash
zenboard serve
```

Open http://localhost:1317. The first load reads your sessions, so if you've used Claude Code before, cards are already waiting in Doing and Done. You can also ask any Claude session to "start the board" (the `/board` skill), and it starts the server in the background and opens the page.

### 2. Add an idea

<img src="docs/img/use-add.png" alt="The box at the top of the board with a new idea typed in" width="100%">

Type in the box at the top and press Enter. The card lands in Ideas, with a label picked from its title. Nothing else to fill in. From a terminal, `zenboard new "Add a CSV export"` does the same.

### 3. Work on a card

Press **Open in Claude Code** on any card. If the card has a session, that session resumes in a new terminal. If not, a new session starts with `/card <slug>`, which records itself on the card, reads the card's notes and its latest handoff, and starts working from there.

Already inside a session? Type `/card <slug>`. To start a new card from a session, use `/card new Fix the signup redirect`.

### 4. Move cards when things change

<img src="docs/img/use-waiting.png" alt="A card's keys: Open in Claude Code, Start fresh, Mark done, and Waiting on… open with a reason and a date" align="right" width="260">

Hover a card to see its keys. Each column offers only the moves that make sense from it:

- **Mark done** when it's finished.
- **Waiting on…** when it's blocked. Say on what or whom, and optionally pick a date before which there's no point looking. When the date comes, the card shows "Ready since".
- **Pause** sends it back to Next and frees a spot in Doing.
- **Drop** hides it. The file stays in git.

You can also just tell Claude: "this is waiting on the designer until Friday", "close this card". The `/card` skill runs the same move the button would.

<br clear="right">

### 5. Find any card

<img src="docs/img/use-search.png" alt="The board filtered to one project by typing its name in the search box" width="100%">

Press `/` to jump to the search box. It matches titles, what a card waits on, and project names, so typing `acme-api` shows that project's cards and nothing else. The label chips filter by label, and **Plans** shows only cards that have a plan. The board remembers your filters between visits.

### 6. Undo a mistake

<img src="docs/img/use-undo.png" alt="A message after dropping a card, with an Undo key" width="100%">

Drop and Merge both say what they did, with an **Undo** key that puts back exactly the files they changed. Dropped and merged cards also stay under **Hidden cards**, each with a Restore key.

### 7. Hand off before you stop

Out of context, or done for the day with work left? Run `/handoff` (with the next goal, if you know it). Claude checks the repo, writes the next session's prompt and saves it to the card under a dated heading:

```
/card stripe-checkout-for-the-pro-plan

Goal: finish the failed-payment emails, then run checkout end to end in test mode.
Read first: plans/2026-12-01-pro-checkout.md, step 3.
Done: webhooks (tests pass, commit a1b2c3d), checkout page (test payment upgrades an account).
Open (ask before deciding): how often to retry a failed payment. I'd go with 3 tries over a week.
Next: 1. The email and its trigger. Check: npm test -- emails
```

Then it opens the next session on the card in a new terminal, already pointed at that prompt.

### 8. Decide what's next

Write your ONE THING in the box above the columns and press **Prioritize**. In about half a minute the columns re-sort, each card shows why it sits where it does, the card to do next gets a ★, and cards worth dropping say so. Nothing moves on its own: you decide.

### Quick reference

| You want to | Run |
|---|---|
| Work on a card | `/card <slug>` in Claude Code, or **Open in Claude Code** on the board |
| Add an idea | Type it in the box at the top of the board, or `zenboard new "Title"` |
| Stop for now and continue later | `/handoff` |
| Finish | `/ship` (Claude Code's own), or move the card to Done |
| Rank the board | **Prioritize** on the board, or `/prioritize` |
| See every command | `zenboard help` |

The board's buttons and the `zenboard` commands go through the same code, so a Claude session can't make a move the board would refuse.

## Configure

Each file lives in the board's `data/` folder (`~/.zenboard/data/`, or `.board/data/` for a repo board), except `terminal.yaml`, which is always yours.

| File | What it sets |
|---|---|
| `flow.yaml` | The columns, their captions, which moves each one offers, and how each sorts |
| `labels.yaml` | The labels cards and tools get: the words that pick each one, and its color |
| `terminal.yaml` | How Open in Claude Code starts a terminal (Terminal.app, Ghostty, iTerm2, GNOME Terminal). It lives in `~/.zenboard/data/` or `~/.config/zenboard/`, never in a repo |
| `board.yaml` | The global board only: the projects to leave out |

## Private by design

Zenboard runs on your machine and talks to nothing else.

- The server listens on 127.0.0.1 only. It answers only requests addressed to its own host and port, so a web page that points a DNS name at your machine gets nothing.
- Any change has to come from the board's own pages: writes from another origin are refused, and no other site can frame the board.
- A strict Content-Security-Policy lets the page run only the board's own scripts and talk only to the board, with htmx's eval turned off.
- A repo board can't decide what the Open key runs. The terminal command comes from your own config, and a card's project folder has to be a real folder.
- No telemetry and no network calls. Prioritize and Consolidate run your local `claude` CLI on a short brief of card titles.
- Cards are plain Markdown files. Read them, grep them, commit them, or delete the folder.

Each of these has a test. See [SECURITY.md](SECURITY.md) for how to report a problem.

## Why it's built this way

The short version is below. The long one, with what each choice costs, is in [docs/rationale.md](docs/rationale.md).

- **The board keeps itself.** A board you have to update dies within a week. Claude Code already records every session, so the board reads that record instead of asking you.
- **Plain files in git.** One Markdown file per card, so cards survive the tool, diff cleanly, and Claude can read them with no API.
- **Few features, on purpose.** No subtasks, tags, due dates, manual priorities or drag and drop. Each move is a button that the column's rules allow, so a click and a Claude session follow the same rules.
- **Local and boring tech.** Node's standard library, Hugo and htmx, about 2,200 lines plus tests. Hugo rebuilds a 40-card board in 0.04 seconds, so every change simply redraws the page.
- **Claude runs lean.** Prioritize started out reading 137k tokens of MCP servers and settings per run. Turning all of that off brought it down to 1.2k, about a cent at API prices.

## Questions

<details>
<summary><b>Do I have to change how I use Claude Code?</b></summary>

No. Cards come from the sessions you already run. The skills are optional extras for working from a card and handing off between sessions.
</details>

<details>
<summary><b>Does anything leave my machine?</b></summary>

No. The only outside call is the one you start yourself with Prioritize or Consolidate, through your own `claude` CLI and login. See <a href="#private-by-design">Private by design</a>.
</details>

<details>
<summary><b>Does it work on Linux and Windows?</b></summary>

Linux, yes: put the GNOME Terminal line in `~/.config/zenboard/terminal.yaml`. Windows is untested. The board itself is Node and Hugo and should run, but Open in Claude Code needs a `terminal.yaml` for your terminal. A pull request with one is welcome.
</details>

<details>
<summary><b>Why does it need Hugo?</b></summary>

Hugo draws every page from the card files in a few hundredths of a second, so the server can simply rebuild after each change. It's one binary to install, and there's no JavaScript build step.
</details>

<details>
<summary><b>What does it cost?</b></summary>

Nothing. It's MIT licensed. Prioritize and Consolidate use your own Claude plan, about 1,200 tokens a run.
</details>

## Contributing

Bug reports, terminal presets, label sets and docs fixes are all welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: it explains the setup (`npm test` runs 260+ tests in a few seconds) and what fits the project's scope. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Who made this

I'm Gabe. I set up Claude for firms that bill clients, and I build my own tools with Claude Code every day. Zenboard is the board I run my own work on, opened up for anyone to use. More of how I work with Claude is at **[gabezen.com](https://gabezen.com)**.

## License

[MIT](LICENSE). The fonts (Inter, JetBrains Mono) are under the SIL Open Font License, and the icons are [Phosphor](https://phosphoricons.com) (MIT).

<p align="center"><a href="https://gabezen.com"><img src="https://img.shields.io/badge/gabezen.com-1E2136?style=for-the-badge" alt="gabezen.com"></a></p>
