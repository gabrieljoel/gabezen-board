<p align="center">
  <img src="docs/img/banner.png" alt="Zenboard: every Claude Code session on one kanban board. It moves the cards for you." width="100%">
</p>

<p align="center">
  <b>A local kanban board that reads the session files Claude Code already writes.</b><br>
  Every session becomes a card, cards move as you work, and any card reopens its session in a terminal.<br>
  It needs no hooks and no MCP server, and it runs on your machine. MIT, by <a href="https://gabezen.com">gabezen.com</a>.
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-FFAEFA?style=flat-square&labelColor=1E2136"></a>
  <a href="https://github.com/gabrieljoel/gabezen-board/actions"><img alt="Tests" src="https://img.shields.io/github/actions/workflow/status/gabrieljoel/gabezen-board/test.yml?style=flat-square&label=tests&labelColor=1E2136"></a>
  <img alt="Node 22+" src="https://img.shields.io/badge/node-22%2B-C4C8E8?style=flat-square&labelColor=1E2136">
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#what-it-reads-and-writes">What it reads and writes</a> ·
  <a href="#limits">Limits</a> ·
  <a href="#why-its-built-this-way">Why it's built this way</a> ·
  <a href="#how-it-compares">How it compares</a> ·
  <a href="docs/board.md">Docs</a>
</p>

<p align="center">
  <img src="docs/img/demo.gif" alt="Half a minute of the demo board: an idea typed in becomes a card, cards move to Next and Done, a card opens to show its handoff and its Claude sessions, Prioritize stars the card to do next, and the Tools page draws a workflow" width="100%">
</p>

---

## The problem

If you use Claude Code every day, you end up with dozens of sessions across a handful of repos. Some are finished, some are half done, and a few are waiting on somebody else. `claude --resume` shows a long list, and you have to remember which one was which. A TODO file helps until the day you forget to update it.

I hit this on my own site. Open work lived in an `OPEN.md` and in "Known gaps" lists spread across three docs, and none of them knew which Claude session had touched what. So I built a board that reads the sessions Claude Code already saves and keeps itself up to date. Since November 14, 2026, that board has held **332 cards and 276 Claude Code sessions** of my work on [gabezen.com](https://gabezen.com). Zenboard is that board, taken out of my site's repo and made to work for any repo, or for all of them at once.

| What you do today | What Zenboard does instead |
|---|---|
| Scroll `claude --resume` looking for the right session | Every session is a card with a title, a project and notes. **Open in Claude Code** resumes it in a new terminal. |
| Keep a TODO file that drifts out of date | Cards move on their own: a session you used today goes to Doing, and one that ended with `/ship` or `/deploy` goes to Done. |
| Re-explain the context to every new session | `/handoff` writes the next session's prompt, checks it against the repo and saves it to the card. The next session starts from it. |
| Forget which skills, agents and workflows you already built | The Tools page lists all of them, with how to call each one and how often you used it. |
| Guess what to work on next | Write down your ONE THING and press Prioritize. Claude ranks the open cards against it and gives a reason for each. |

## How it works

<p align="center"><img src="docs/img/flow.png" alt="1. You start a Claude Code session. 2. The session gets a card. 3. /handoff saves the next step. 4. /ship moves it to Done." width="100%"></p>

Claude Code writes every session to a `.jsonl` file under `~/.claude/projects/` as it runs. Each time the board's page loads, Zenboard reads the lines added since the last load and brings the cards in line with them. It only reads those files. It installs no hook and changes nothing in `~/.claude`, so you keep using Claude Code the way you do now.

## No cards to type

<img src="docs/img/board.png" alt="The board: Ideas, Next, Doing, Waiting and Done columns, a ONE THING above them, and a starred card to do next" width="100%">

A new session gets a card, titled with the session's own title or the first line of its first prompt. A card whose session you used in the last day moves to Doing, and a session that ends with `/ship` or `/deploy` moves its card to Done. A Doing card nobody has touched for a week goes to Done too. Waiting cards stay put and say what they're waiting on, with an optional date before which there's no point looking. If you move a card by hand, it stays where you put it until you use its session again.

The rules are guesses, and some are wrong: a session you opened to ask one question still gets a card. Drop it or merge it into the card it belongs to. Both can be undone.

## Pick up any session in one click

<img src="docs/img/card.png" alt="A card opened up: its plan, its latest handoff, its three Claude sessions with Open links, and its keys" align="right" width="280">

Every card has an **Open in Claude Code** key. It opens a terminal in the card's project and runs `claude --resume` on the card's latest session. Each session in the card's notes has its own Open link too, and **Start fresh** begins a new session on the card that reads its latest handoff.

It works with macOS's Terminal.app out of the box, and `terminal.yaml` has ready-made lines for Ghostty, iTerm2 and GNOME Terminal. That file is read only from your home folder, so a repo you clone can't choose what the Open key runs.

**Drop** and **Merge** each come with an Undo key, and no card file is ever deleted. A dropped card is hidden and its file stays where it was.

<br clear="right">

## The next session starts where this one stopped

When a session runs long or the work isn't finished, run `/handoff`. It checks the repo's state (git status, the files it will name, the tests it will cite) and writes a short prompt for a fresh session: the goal, what's done, what's decided, and the next steps, each with a check. The prompt is saved to the card, and `zenboard open --fresh` starts the next session on it, so you don't paste anything.

## One board for every project

`zenboard init --global` makes one board at `~/.zenboard` for every project you've used Claude Code in. It finds them from the folder each session ran in. Each card shows its project, the search box filters by project, and Open starts Claude Code in that project's folder. It skips temp folders and folders that no longer exist. To leave out more, list them in `~/.zenboard/board.yaml`.

For a board per repo, run `zenboard init` inside the repo. It makes a `.board/` folder you can commit with the code. Every command finds the nearest `.board/` first, the way git finds `.git/`, and falls back to the global board.

## See every skill, workflow and agent you've built

<img src="docs/img/tools.png" alt="The Tools page: skills, workflows and agents listed in groups by label, each marked skill, workflow or agent, with a small workflow open on the right" width="100%">

The Tools page reads `.claude/` (the repo's, or `~/.claude` on the global board) and lists every skill, agent and workflow, grouped by what it's for. Search by name or by what a tool does, or filter by kind and label. The page is read from the files on each load, so a tool you added a minute ago is already on it.

<img src="docs/img/tools-workflow.png" alt="A release workflow drawn as eight numbered phases with an agent key under each, a dashed box around the three phases of a second workflow it calls, a hover card for one agent, and its four arguments in rows below" width="100%">

**A workflow, drawn from its file.** I forget what my own workflows do a week after I write them. Click one and the board draws it: the phases in the order they run, and under each phase its agents as keys, colored by the job each one does (find, decide, make, check, fix). An agent that runs once per item is marked ×n. A workflow it calls opens inline with its own phases, one level deep. Hover a key to see what that agent is told and what it hands back. Below the diagram are the arguments from the file's header comment, one per row. The workflow's file is parsed as text on each load and never run.

<img src="docs/img/tools-skill.png" alt="The /release skill's page: when to use it, how to call it with its argument, the four tools it mentions, the two that mention it, used 9 times, and the skill's own text below" width="100%">

**A skill, with how often you ran it.** A skill's page shows when to use it, how to call it with its arguments, the tools it mentions and the ones that mention it, with the skill's own text underneath. Used is counted from your sessions: each time you typed its `/command` or Claude called it, and the day of the last one.

## Long work gets a plan you can see

<img src="docs/img/plan.png" alt="A plan's page: a row of steps with a decision waiting, the next step with its copy key, and what's waiting on you" width="100%">

For work that takes more than one session, write a plan in the repo's `plans/` folder (the `/project-plan` skill writes one in the format the board reads, described in [docs/plans.md](docs/plans.md)). The board draws it as a page showing the steps done and left, the decisions still open, the next step with a key that copies its `/card` command, and what's waiting on you. The card shows the plan's progress as a row of dots. Plans are a repo board's feature. The global board doesn't show them.

## Ask Claude what matters most

Type your ONE THING into the box at the top (from Gary Keller: the one thing that makes everything else easier or unnecessary). Then press **Prioritize**. One `claude -p` call ranks the open cards against it, gives each one a reason, picks the card to do next, and suggests up to three to drop. It moves nothing. The call runs on your own Claude login with no tools, no MCP servers and no settings loaded, so Claude reads the instructions and a few lines per open card. In my test that came to about 1,200 tokens. **Consolidate** works the same way: it groups the cards in a column that are one piece of work, so you can merge them.

## Install

You need:

- [Node](https://nodejs.org) 22 or later.
- [Hugo](https://gohugo.io/installation/) 0.162 or later, which draws the pages (`brew install hugo`). The version in Ubuntu's and Debian's `apt` is older than that, so on Linux take a release from Hugo's site. `zenboard serve` tells you if yours is missing or too old.
- [Claude Code](https://claude.com/claude-code), since its sessions are what the board shows.
- macOS or Linux. Windows is untested.

```bash
npm install -g github:gabrieljoel/gabezen-board
zenboard init --global      # one board for all your projects, in ~/.zenboard
zenboard serve              # runs in the foreground; open http://localhost:1317
```

The package isn't on npm yet, so the install comes from GitHub. It's named `gabezen-board` and the command it installs is `zenboard`. It has one direct dependency, `js-yaml`.

That's a working board. The first load reads your existing sessions, so the cards are already there.

Two optional steps make Claude sessions use the board. First, add the skills (`/card`, `/handoff`, `/board`, `/prioritize`, `/project-plan`) in Claude Code:

```
/plugin marketplace add gabrieljoel/gabezen-board
/plugin install zenboard@gabezen
```

Second, add one line to `~/.claude/CLAUDE.md`, so every session knows the board is there:

```
The kanban board of open work is Zenboard; run `zenboard path` to find it and read its CLAUDE.md before changing a card.
```

**To look around first:** `git clone https://github.com/gabrieljoel/gabezen-board`, `npm install`, then `npm run demo` serves a board of sample cards at http://127.0.0.1:1399. It reads none of your sessions.

**To remove it:** `npm uninstall -g gabezen-board`, delete `~/.zenboard` (or the repo's `.board/`), and `/plugin uninstall zenboard@gabezen`. Nothing else was written.

## How to use it, step by step

### 1. Start the board

```bash
zenboard serve
```

Open http://localhost:1317. The first load reads your sessions, so if you've used Claude Code before, cards are already waiting in Doing and Done. With the skills installed you can also ask any Claude session to "start the board" (the `/board` skill). It starts the server in the background and opens the page.

### 2. Add an idea

<img src="docs/img/use-add.png" alt="The box at the top of the board with a new idea typed in" width="100%">

Type in the box at the top and press Enter. The card lands in Ideas, with a label picked from the words in its title. There's nothing else to fill in. From a terminal, `zenboard new "Add a CSV export"` does the same.

### 3. Work on a card

Press **Open in Claude Code** on any card. If the card has a session, that session resumes in a new terminal. If not, a new session starts with `/card <slug>`, which records itself on the card, reads the card's notes and its latest handoff, and starts working from there.

From inside a session, type `/card <slug>`. To start a new card from a session, use `/card new Fix the signup redirect`.

### 4. Move cards when things change

<img src="docs/img/use-waiting.png" alt="A card's keys: Open in Claude Code, Start fresh, Mark done, and Waiting on… open with a reason and a date" align="right" width="260">

Hover a card to see its keys. Each column offers only the moves that make sense from it:

- **Mark done** when it's finished.
- **Waiting on…** when it's blocked. Say on what or whom, and optionally pick a date before which there's no point looking. When the date comes, the card shows "Ready since".
- **Pause** sends it back to Next and frees a spot in Doing.
- **Drop** hides it. The file stays on disk.

You can also tell Claude "this is waiting on the designer until Friday" or "close this card". The `/card` skill runs the same move the button would.

<br clear="right">

### 5. Find any card

<img src="docs/img/use-search.png" alt="The board filtered to one project by typing its name in the search box" width="100%">

Press `/` to jump to the search box. It matches titles, what a card waits on, and project names, so typing `acme-api` shows that project's cards and nothing else. The label chips filter by label, and **Plans** shows only cards that have a plan. The board remembers your filters between visits.

### 6. Undo a mistake

<img src="docs/img/use-undo.png" alt="A message after dropping a card, with an Undo key" width="100%">

Drop and Merge both say what they did, with an **Undo** key that puts back exactly the files they changed. Dropped and merged cards also stay under **Hidden cards**, each with a Restore key.

### 7. Hand off before you stop

When the context is running out, or you're done for the day with work left, run `/handoff` (with the next goal, if you know it). Claude checks the repo, writes the next session's prompt and saves it to the card under a dated heading:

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

Write your ONE THING in the box above the columns and press **Prioritize**. In about half a minute the columns re-sort, each card shows why it sits where it does, the card to do next gets a ★, and cards worth dropping say so. No card changes column. You decide what to do with the ranking.

### Quick reference

| You want to | Run |
|---|---|
| Work on a card | `/card <slug>` in Claude Code, or **Open in Claude Code** on the board |
| Add an idea | Type it in the box at the top of the board, or `zenboard new "Title"` |
| Stop for now and continue later | `/handoff` |
| Finish | `/ship` (Claude Code's own) or a `/deploy` skill of yours, or **Mark done** on the card |
| Rank the board | **Prioritize** on the board, or `/prioritize` |
| See every command | `zenboard help` |

The board's buttons and the `zenboard` commands go through the same module (`lib/cards.mjs`), so a move the board refuses is refused from a Claude session too.

## Configure

Each file lives in the board's `data/` folder (`~/.zenboard/data/`, or `.board/data/` for a repo board), except `terminal.yaml`, which is read only from your home folder.

| File | What it sets |
|---|---|
| `flow.yaml` | The columns, their captions, which moves each one offers, and how each sorts |
| `labels.yaml` | The labels cards and tools get: the words that pick each one, and its color |
| `terminal.yaml` | How Open in Claude Code starts a terminal (Terminal.app, Ghostty, iTerm2, GNOME Terminal). It's read from `~/.zenboard/data/` or `~/.config/zenboard/`, never from a repo |
| `board.yaml` | The global board only (`~/.zenboard/board.yaml`): the projects to leave out |

## What it reads and writes

Zenboard runs on your machine. It has no account, no telemetry and no network code of its own.

| | Where | What |
|---|---|---|
| Reads | `~/.claude/projects/*/*.jsonl` | Claude Code's session files. From each it takes the session's title (or the first line of your first prompt, cut to 80 characters), its timestamps, the folder it ran in, the slash commands you typed and the names of the skills, agents and workflows it called. Nothing else in a transcript is kept. |
| Reads | `.claude/` and `plans/` | A repo board reads the repo's own. The global board reads `~/.claude` and no plans. |
| Writes | `~/.zenboard/` or the repo's `.board/` | One Markdown file per card in `cards/`, your settings and the last ranking in `data/`, and a cache in `.build/`. |
| Runs | `hugo` | Draws the pages. Its config turns off Hugo's network, exec and environment access. |
| Runs | your terminal and `claude` | Only when you press Open, with a command built from a session id or a card's slug. |
| Sends | to Anthropic, through your `claude` CLI | Only when you press Prioritize or Consolidate: your ONE THING and, for each open card, its title, column, label, what it waits on and the first 300 characters of its notes. |

It writes nothing to `~/.claude` and nothing in a repo outside `.board/`.

One thing to know before you commit a repo's `.board/`: a card's title can be the first line of a prompt you typed. Read the cards before you push them, the same as any other file.

## Security

The board is a web server that can open a terminal, so I treat a web page in your browser and a repo you cloned as attackers.

- The server listens on 127.0.0.1 only and answers only requests whose Host is `localhost` or `127.0.0.1` on its own port, so a DNS name pointed at your machine gets nothing.
- A write must carry the board's own Origin, and no other site can frame the board.
- A Content-Security-Policy lets the page run only the board's own script files and talk only to the board. htmx runs with eval turned off.
- A cloned repo's `.board/` is treated as untrusted. Its cards are drawn as Markdown with raw HTML off. It can't set what the Open key runs or where, can't claim to be the global board, and can't hand Hugo a template or a config. A workflow file in its `.claude/` is parsed, never executed.
- The command Open runs is built from a session id that matches Claude Code's id format or from a card's slug, never from text in a request or a card.
- Prioritize and Consolidate run `claude -p` with every tool off, so the worst a hostile card title can do is skew a ranking.

Each of these has a test in `test/`. A review before this release found three ways a cloned repo could have run commands on your machine and two ways it could have handed Hugo its own config or templates. All five are fixed, each with a test, and [SECURITY.md](SECURITY.md) lists them along with what's out of scope and how to report a problem.

## Limits

- **It depends on a file format Anthropic doesn't document.** Zenboard reads Claude Code's session files, and a Claude Code update can change them. If that happens the board stops updating cards until I catch up. It can't damage your sessions, because it never writes to them. Zenboard is not affiliated with Anthropic.
- **macOS is where it's used.** I run it on macOS every day. CI must pass on Ubuntu with Node 22 and 24. It also runs them on macOS in a separate workflow, because GitHub's macOS runners sometimes never start and a test badge shouldn't wait on them. On Linux, Open in Claude Code needs one line of config (see Questions). Windows is untested.
- **It's version 0.1.0.** It ran for three weeks inside my site's repo and was made into a standalone tool on December 7, 2026. The global board came with that step, so it has had the least use.
- **One person, one machine.** There are no accounts and no sync. A repo board is shared the way the code is, through git.
- **The server has no login.** Anything running as you on your machine can already read your sessions, so the board doesn't defend against it.

## Why it's built this way

The short version is below. The long one, with what each choice costs, is in [docs/rationale.md](docs/rationale.md).

- **The board keeps itself.** Every board I had to update by hand went stale within a week. Claude Code already records every session, so the board reads that record instead of asking me.
- **Plain files.** One Markdown file per card with YAML on top, so the cards outlive the tool and Claude can read them with no API. A repo board's cards can go in git with the code.
- **Few features, on purpose.** No subtasks, tags, due dates, manual priorities or drag and drop. Each move is a button the column's rules allow, so a click and a Claude session follow the same rules.
- **Local and boring tech.** Node's standard library, one YAML parser, Hugo and htmx. That's about 2,700 lines of JavaScript (2,400 on the server, 270 in the browser) with 4,000 lines of tests. Hugo reports 0.04 seconds to build a 40-card board, so the server rebuilds the whole page after every change.
- **Claude runs lean.** My first Prioritize run read 137k tokens, because `claude -p` loaded every MCP server, skill and setting first. With all of that turned off, the same run read 1.2k, about a cent at API prices.

## How I built it with Claude Code

Claude Code wrote this code, one session at a time, and I directed it and read what came back. The commits carry its co-author line. Here is how that went, with the numbers.

- **It lived in another repo first.** The board's first commit is from November 14, 2026, in my site's repo, where it replaced an `OPEN.md` file. I ran my own work on it for 23 days before taking it out on December 7. Most features exist because I needed them that week.
- **Tests from the first commit.** That commit came with 159 tests. Today `npm test` runs 300 tests against temporary boards in under 10 seconds, and `npm run flow` clicks through 20 steps in a real browser against a fake Claude. The rule in [CONTRIBUTING.md](CONTRIBUTING.md) is the one I gave Claude: a new behavior comes with a test that fails without it.
- **Mutation testing caught the test suite lying.** `npm run mutants` ([test/mutants.mjs](test/mutants.mjs)) breaks the code one line at a time and runs the tests against each break. At first it reported every break caught. One test failed in any copy outside the repo's folder, so every break looked caught. With that fixed, 12 breaks had slipped through. Each got a test, and the 19 breaks no input can tell apart are listed in the file with a reason each.
- **A security review before release found five holes.** Three let a cloned repo run commands on your machine, and two let it hand Hugo its own config or templates. Each is fixed with a test that fails without the fix. [SECURITY.md](SECURITY.md) lists them.
- **The browser test earned its keep.** While I prepared this release, `npm run flow` failed 7 of 12 runs on one step. htmx wires up a redrawn form 20 milliseconds after it draws it, and an Enter inside that gap reloaded the page and saved nothing. A real person rarely types that fast, and a script always does. After the fix it passed 10 runs in a row.

What I'd tell someone doing the same: Claude writes a passing test quickly, and a passing test proves little. The mutation run and the browser loop told me which tests could fail.

## How it compares

Other tools cover some of this, and a few do much more. I read each one's docs on December 8, 2026.

✅ yes · ❌ no · ➖ not in the docs I read

| | Zenboard | [Resume picker](https://code.claude.com/docs/en/sessions) | [Task list](https://code.claude.com/docs/en/interactive-mode) | [Vibe Kanban](https://github.com/BloopAI/vibe-kanban) | [Kanban Code](https://github.com/langwatch/kanban-code) | [GitHub Projects](https://docs.github.com/en/issues/planning-and-tracking-with-projects/learning-about-projects/about-projects) |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Shows the Claude Code sessions you already ran | ✅ | ✅ | ❌ | ➖ | ✅ | ❌ |
| A card for each piece of work, on a board | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ |
| Cards move on their own | ✅ on page load | ❌ | ❌ | ➖ | ✅ live, via hooks | ✅ built-in automation |
| Resume a session from its card | ✅ | ✅ | ❌ | ➖ | ✅ | ❌ |
| Starts and runs agents for you | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ |
| Git worktrees and pull requests | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ pull requests |
| Nothing to install in Claude Code (no hooks) | ✅ | ✅ | ✅ | ➖ | ❌ | ✅ |
| Lists your skills, workflows and agents, with diagrams | ✅ | ❌ | ❌ | ➖ | ➖ | ❌ |
| Ranks open work against one goal | ✅ | ❌ | ❌ | ➖ | ➖ | ❌ |
| Runs on | macOS, Linux | anywhere Claude Code runs | anywhere Claude Code runs | `npx`, or self-hosted | macOS 26, Windows | the web |

**Pick another one when:**

- **Resume picker (`claude --resume`):** finding a session is all you need. It's already installed: `/` searches, Space previews, and Ctrl+A widens it to every project.
- **Claude Code's task list:** you want the steps inside one job (Ctrl+T). Zenboard tracks the jobs.
- **Vibe Kanban:** you want the board to run the agents, with a workspace, branch and dev server each. Its README says the project is sunsetting, so read the announcement first.
- **Kanban Code:** you want live status, worktrees, tmux terminals and pull requests managed from the board, plus phone notifications. It's the closest to Zenboard and does more.
- **GitHub Projects:** a team plans its work on GitHub.

Zenboard is the small one. It reads the session files Claude Code already writes and starts no agents. It installs no hooks, never talks to GitHub and sends no telemetry. The cost of that choice: it learns a session changed when you load the page, and it knows nothing about your branches or pull requests.

## Questions

<details>
<summary><b>Do I have to change how I use Claude Code?</b></summary>

No. Cards come from the sessions you already run. The skills are optional. They add working from a card and handing off between sessions.

</details>

<details>
<summary><b>Does anything leave my machine?</b></summary>

Only when you press Prioritize or Consolidate. That one call goes through your own `claude` CLI and login, and carries card titles and the start of their notes. Nothing else makes a network request. See <a href="#what-it-reads-and-writes">What it reads and writes</a>.

</details>

<details>
<summary><b>Does it work on Linux and Windows?</b></summary>

On Linux the board runs, and Open in Claude Code needs one step: copy the GNOME Terminal line from the header of `data/terminal.yaml` into `~/.config/zenboard/terminal.yaml` (or write the line for your own terminal). Until you do, Open says it couldn't start `osascript` and names that file. Windows is untested. The board is Node and Hugo and may run, but nobody has tried it. A pull request with a `terminal.yaml` line for another terminal is welcome.

</details>

<details>
<summary><b>Why does it need Hugo?</b></summary>

Hugo draws every page from the card files in a few hundredths of a second, so the server rebuilds after each change and there's no JavaScript build step or client state. The cost is one more binary to install. The reasoning is in [docs/rationale.md](docs/rationale.md).

</details>

<details>
<summary><b>What does it cost?</b></summary>

Nothing. It's MIT licensed. Prioritize and Consolidate use your own Claude plan: the instructions plus a few lines per open card, which was about 1,200 tokens a run in my test.

</details>

<details>
<summary><b>Does it use hooks or an MCP server?</b></summary>

Neither. It reads the session files from disk. `zenboard check --hook` exists if you want a PostToolUse hook that checks hand-edited cards, and it's optional ([docs/board.md](docs/board.md)).

</details>

<details>
<summary><b>What happens to a session I only used for a quick question?</b></summary>

It gets a card like any other. Scripted runs (`claude -p`) and sessions with nothing typed into them don't. Drop the card, or use Consolidate to fold a column's strays into the cards they belong to.

</details>

## Contributing

Bug reports, terminal presets, label sets and docs fixes are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. It covers the setup (`npm test` runs about 300 tests in under 10 seconds) and what fits the project's scope. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Who made this

I'm Gabe. I set up Claude for firms that bill clients, and I build my own tools with Claude Code every day. Zenboard is the board I run my own work on. I write about how I work with Claude at **[gabezen.com](https://gabezen.com)**.

## License

[MIT](LICENSE). The fonts (Inter, JetBrains Mono) are under the SIL Open Font License, and the icons are [Phosphor](https://phosphoricons.com) (MIT).

<p align="center"><a href="https://gabezen.com">gabezen.com</a></p>
