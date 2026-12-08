<a name="top"></a>

<p align="center">
  <img src="docs/img/banner.png" alt="Zenboard: every Claude Code session on one board. Nothing slips through the cracks." width="100%">
</p>

<p align="center">
  <b>A kanban board for Claude Code that keeps itself, so half-done work stops slipping through the cracks.</b><br>
  Every session becomes a card, cards move as you work, and any card reopens its session in a terminal.
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-FFAEFA?style=flat-square&labelColor=1E2136"></a>
  <a href="https://github.com/gabrieljoel/gabezen-board/actions"><img alt="Tests" src="https://img.shields.io/github/actions/workflow/status/gabrieljoel/gabezen-board/test.yml?style=flat-square&label=tests&labelColor=1E2136"></a>
  <img alt="Node 22+" src="https://img.shields.io/badge/node-22%2B-C4C8E8?style=flat-square&labelColor=1E2136">
  <img alt="No hooks, no MCP server" src="https://img.shields.io/badge/hooks%20%C2%B7%20MCP-none-C9EBD3?style=flat-square&labelColor=1E2136">
</p>

> **⚡ The 30-second version**
>
> - **What it is:** a kanban board on your machine that fills itself from the Claude Code sessions you already run.
> - **Who it's for:** ADHD brains, and anyone who starts ten things at once.
> - **How to start:** paste one prompt into Claude Code. [Jump to the prompt](#install).
> - **What it touches:** it reads your session files and writes only its own folder. No account, no telemetry, no hooks. [The details](#what-it-reads-writes-and-sends).

**The map.** Read top to bottom, or jump:

| Why | What | Start | Under the hood | Trust | More |
|---|---|---|---|---|---|
| 🌀 [The problem](#the-problem)<br>🙋 [Who it's for](#who-its-for) | 🎁 [What you get](#what-you-get) | 🚀 [Install](#install)<br>📋 [Quick reference](#quick-reference) | ⚙️ [How it works](#how-it-works)<br>⚖️ [How it compares](#how-it-compares) | 🔒 [Reads, writes, sends](#what-it-reads-writes-and-sends)<br>🛡️ [Security](#security)<br>🚧 [Limits](#limits) | 🛠️ [How I built it](#how-i-built-it-with-claude-code)<br>❓ [Questions](#questions)<br>📚 [Docs](docs/usage.md) |

<p align="center">
  <img src="docs/img/demo.gif" alt="Half a minute of the demo board: an idea typed in becomes a card, cards move to Next and Done, a card opens to show its handoff and its Claude sessions, Prioritize stars the card to do next, and the Tools page draws a workflow" width="100%">
</p>

<a name="the-problem"></a>

## 🌀 The problem


**I have ADHD.** I start a Claude Code session, get pulled into another, and half-done work piles up where I can't see it.

- **`claude --resume`** shows a long list of sessions I can't tell apart.
- **A TODO file** works until the day I forget to update it.

<p align="center"><img src="docs/img/head-vs-board.png" alt="Left, my head at 3pm: a dashed cloud of tilted cards (Stripe checkout for the Pro plan, Fix the flaky login test on CI, Rewrite the onboarding emails and more) between sticky notes that say wait, what was I doing, which session was that, and ooh, new idea. One card, Rate limits on the public API, slips through a crack at the bottom. In the middle the Return key mascot from gabezen.com sorts a fan of index cards. Right, the board: the same work in five columns, Ideas, Next, Doing, Waiting and Done, under the ONE THING, with one card starred do next and the card that slipped caught in Ideas." width="100%"></p>

**So I built a board that keeps itself.** It reads the sessions Claude Code already saves, so every piece of work gets a card even when I didn't think to make one, and the card moves when I work on it.

Since November 14, 2026, it has held **332 cards and 276 Claude Code sessions** of my work on [gabezen.com](https://gabezen.com).

<a name="who-its-for"></a>

## 🙋 Who it's for


- **ADHD brains, and anyone who starts ten things at once.** If work you can't see stops existing for you, the board keeps it in view without asking you to maintain it.
- **People who run several Claude Code sessions a day** and lose track of which one was which.
- **Anyone who wants one goal on screen.** Write your ONE THING at the top, press Prioritize, and one card gets a star: do this next.

It's not built for a team planning together, or for running agents in parallel. [How it compares](#how-it-compares) names better tools for both.

<a name="what-you-get"></a>

## 🎁 What you get


<p align="center"><img src="docs/img/flow.png" alt="1. You start a Claude Code session. 2. The session gets a card. 3. /handoff saves the next step. 4. /ship moves it to Done." width="100%"></p>

**Five things:**

1. ★ [One goal, one next card](#one-goal-one-next-card)
2. [A board that keeps itself](#a-board-that-keeps-itself)
3. [Pick any session back up](#pick-any-session-back-up)
4. [Every project, and plans for long work](#every-project-and-plans-for-long-work)
5. [Every skill, workflow and agent you've built](#every-skill-workflow-and-agent-youve-built)

### One goal, one next card

<p align="center"><img src="docs/img/one-thing.png" alt="1. You write your ONE THING: Get the first 100 paying Pro customers. 2. You press Prioritize: one claude -p call with no tools or MCP, about 1,200 tokens. 3. You get back every open card ranked with a reason: do next, Stripe checkout for the Pro plan, because nobody can pay for Pro until checkout works; then the onboarding emails and the flaky CI test; and Upgrade to Node 24 suggested as a drop. It moves no card; you decide." width="100%"></p>

**This is the part I use most on a scattered day.** Instead of choosing among forty cards, I look at one star.

- **You** write your ONE THING in the box above the columns and press **Prioritize**.
- **One `claude -p` call** ranks every open card against it, gives each a reason, stars the one card to do next and suggests up to three to drop.
- **It moves nothing:** the decision stays yours. When the ONE THING changes, the board says the ranking is stale.

**Consolidate** works the same way on one column: it groups the cards that are one piece of work, so you can merge them.

**Where the idea comes from.** Gary Keller's *The ONE Thing*: ask what single thing would make everything else easier or unnecessary, and do that first. A board full of open work makes that question hard to answer, so Zenboard keeps it at the top.

### A board that keeps itself

**No cards to type.**

- A new session gets a card.
- Use the session today and its card moves to **Doing**.
- End it with `/ship` or `/deploy` and it moves to **Done**, and a Doing card nobody touched for a week goes there too.
- A card you move by hand stays put until you use its session again.

The rules are guesses, and a session you opened for one question still gets a card. Drop it or merge it.

### Pick any session back up

<table>
<tr>
<td width="270" valign="top">
<img src="docs/img/card.png" alt="A card opened up: its plan, its latest handoff, its three Claude sessions with Open links, and its keys" width="250">
</td>
<td valign="top">

**One click resumes it.** Every card has an **Open in Claude Code** key. It opens a terminal in the card's project and runs `claude --resume` on the card's latest session.

Terminal.app works out of the box, and `terminal.yaml` has ready-made lines for Ghostty, iTerm2 and GNOME Terminal.

**The next session starts where this one stopped.** `/handoff` checks the repo, writes a short prompt for a fresh session (the goal, what's done, what's decided, the next steps) and saves it to the card. **Start fresh** opens the next session on it, so you don't paste anything.

**Every Drop and Merge has an Undo.** No card file is ever deleted. A dropped card is hidden and its file stays where it was.

**Waiting cards say what they wait on,** with an optional date before which there's no point looking.

</td>
</tr>
</table>

### Every project, and plans for long work

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/img/use-search.png" alt="The board filtered to one project by typing its name in the search box" width="100%">

**One board for every project.** `zenboard init --global` makes one board for every project you've used Claude Code in. Each card shows its project, and the search box filters by it. For a board you commit with the code, run `zenboard init` inside a repo.

</td>
<td width="50%" valign="top">
<img src="docs/img/plan.png" alt="A plan's page: a row of steps with a decision waiting, the next step with its copy key, and what's waiting on you" width="100%">

**Long work gets a plan you can see.** Write a plan in the repo's `plans/` folder and the board draws it: the steps done and left, the decisions still open, the next step and what's waiting on you. The format is in [docs/plans.md](docs/plans.md). Repo boards only.

</td>
</tr>
</table>

### Every skill, workflow and agent you've built

**I forget what my own workflows do a week after I write them.** So the board has a Tools page:

- **All of them on one page.** It reads `.claude/` on each load and lists every skill, agent and workflow, grouped by what it's for. Search by name or by what a tool does.
- **A workflow, drawn from its file.** Click one and the board draws its phases in the order they run, with each phase's agents as keys colored by the job each one does. Hover a key to see what that agent is told and what it hands back. The file is parsed as text and never run.
- **A skill, with how often you ran it.** When to use it, how to call it, what it mentions and what mentions it. Used is counted from your sessions.

<img src="docs/img/tools-workflow.png" alt="A release workflow drawn as eight numbered phases with an agent key under each, a dashed box around the three phases of a second workflow it calls, a hover card for one agent, and its four arguments in rows below" width="100%">

<details>
<summary><b>See two more pictures: the list and a skill</b></summary>
<br>

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/img/tools.png" alt="The Tools page: skills, workflows and agents listed in groups by label, each marked skill, workflow or agent, with a small workflow open on the right" width="100%">
</td>
<td width="50%" valign="top">
<img src="docs/img/tools-skill.png" alt="The /release skill's page: when to use it, how to call it with its argument, the four tools it mentions, the two that mention it, used 9 times, and the skill's own text below" width="100%">
</td>
</tr>
</table>

</details>

<a name="install"></a>

## 🚀 Install


<p align="center"><img src="docs/img/start.png" alt="1. You paste one prompt into Claude Code. 2. Claude installs it, asking before each install, and the board opens at localhost:1317. 3. You type /tour: about ten minutes on your own board, one step at a time. The Return key mascot from gabezen.com points at the three steps." width="100%"></p>

**The easy way: paste this into Claude Code.** It installs everything, starts the board and tells you what to type next.

```text
Install Zenboard (github.com/gabrieljoel/gabezen-board) for me. Check `hugo version` first: if Hugo is missing or older than 0.162, install it (brew install hugo on macOS, sudo snap install hugo on Linux, not apt). Then run `npm install -g github:gabrieljoel/gabezen-board#v0.1.2` and `zenboard init --global`, start it in the background with `nohup zenboard serve > /tmp/zenboard-1317.log 2>&1 &`, and open http://localhost:1317 once the log says the board is up. Ask me before each install. When it's running, tell me to type these two lines myself, then /tour for a walkthrough:
/plugin marketplace add gabrieljoel/gabezen-board
/plugin install zenboard@gabezen
```

**Then type `/tour`.** It's a hands-on walkthrough on your own board: set your ONE THING, add an idea, press Prioritize, pick a card back up, hand off. About ten minutes, one step at a time.

**Or by hand:**

```bash
brew install hugo           # Linux: sudo snap install hugo
npm install -g github:gabrieljoel/gabezen-board#v0.1.2
zenboard init --global      # one board for all your projects, in ~/.zenboard
zenboard serve              # runs in the foreground; open http://localhost:1317
```

That's a working board. The first load reads your existing sessions, so the cards are already there.

**You need** [Node](https://nodejs.org) 22+, [Hugo](https://gohugo.io/installation/) 0.162+ (the first line above), [Claude Code](https://claude.com/claude-code), and macOS or Linux.

<details>
<summary><b>Why Hugo?</b></summary>

It turns the card files into the page in about 0.04 seconds, so the server rebuilds the whole board after every click, with no front-end build and no state in the browser. ([The longer answer](docs/rationale.md).)

</details>

<details>
<summary><b>Notes on the requirements</b></summary>

- Hugo draws the pages. On Linux use the snap (`sudo snap install hugo`): the version in Ubuntu's and Debian's `apt` is older than 0.162. Already have Hugo? `hugo version` shows it, and `zenboard serve` tells you if yours is missing or too old.
- Windows is untested.
- The package isn't on npm yet, so the install comes from GitHub, pinned to a release tag. It's named `gabezen-board` and the command it installs is `zenboard`. It has one direct dependency, `js-yaml`.

</details>

<details>
<summary><b>Optional: make Claude sessions use the board</b> (two steps)</summary>

First, add the skills (`/tour`, `/card`, `/handoff`, `/board`, `/prioritize`, `/project-plan`) in Claude Code:

```
/plugin marketplace add gabrieljoel/gabezen-board
/plugin install zenboard@gabezen
```

Second, add one line to `~/.claude/CLAUDE.md`, so every session knows the board is there:

```
The kanban board of open work is Zenboard; run `zenboard path` to find it and read its CLAUDE.md before changing a card.
```

</details>

<details>
<summary><b>Look around first, with sample cards</b></summary>

`git clone https://github.com/gabrieljoel/gabezen-board`, `npm install`, then `npm run demo` serves a board of sample cards at http://127.0.0.1:1399. It reads none of your sessions.

</details>

<details>
<summary><b>Remove it</b></summary>

`npm uninstall -g gabezen-board`, delete `~/.zenboard` (or the repo's `.board/`), and `/plugin uninstall zenboard@gabezen`. Nothing else was written.

</details>

<a name="quick-reference"></a>

### 📋 Quick reference

| You want to | Run |
|---|---|
| Work on a card | `/card <slug>` in Claude Code, or **Open in Claude Code** on the board |
| Add an idea | Type it in the box at the top of the board, or `zenboard new "Title"` |
| Stop for now and continue later | `/handoff` |
| Finish | `/ship` (Claude Code's own) or a `/deploy` skill of yours, or **Mark done** on the card |
| Rank the board | **Prioritize** on the board, or `/prioritize` |
| See every command | `zenboard help` |

The step-by-step walkthrough and the config files are in **[docs/usage.md](docs/usage.md)**.

<a name="how-it-works"></a>

## ⚙️ How it works


<p align="center"><img src="docs/img/how.png" alt="1. Claude Code writes each session to a .jsonl file under ~/.claude/projects. 2. Zenboard reads the new lines on each page load and never writes to those files. 3. Each card is one Markdown file that lists its sessions. 4. Open runs claude --resume on a card's session in a new terminal, in its project. No hooks, no MCP server, nothing changed in ~/.claude." width="100%"></p>

The board's buttons and the `zenboard` commands go through the same module (`lib/cards.mjs`), so a move the board refuses is refused from a Claude session too. The details are in [docs/board.md](docs/board.md).

<details>
<summary><b>Why it's built this way</b></summary>

The long version, with what each choice costs, is in [docs/rationale.md](docs/rationale.md).

- **The board keeps itself.** Every board I had to update by hand went stale within a week. Claude Code already records every session, so the board reads that record instead of asking me.
- **Plain files.** One Markdown file per card with YAML on top, so the cards outlive the tool and Claude can read them with no API. A repo board's cards can go in git with the code.
- **Few features, on purpose.** No subtasks, tags, due dates, manual priorities or drag and drop. Each move is a button the column's rules allow, so a click and a Claude session follow the same rules.
- **Local and boring tech.** Node's standard library, one YAML parser, Hugo and htmx. That's about 2,700 lines of JavaScript (2,400 on the server, 270 in the browser) with 4,000 lines of tests. Hugo reports 0.04 seconds to build a 40-card board, so the server rebuilds the whole page after every change.
- **Claude runs lean.** My first Prioritize run read 137k tokens, because `claude -p` loaded every MCP server, skill and setting first. With all of that turned off, the same run read 1.2k, about a cent at API prices.

</details>

<a name="how-it-compares"></a>

## ⚖️ How it compares


Other tools cover some of this, and a few do much more. I read each one's docs on December 8, 2026.

✅ yes · ❌ no, or not in its docs

| | Zenboard | [Resume picker](https://code.claude.com/docs/en/sessions) | [Task list](https://code.claude.com/docs/en/interactive-mode) | [Vibe Kanban](https://github.com/BloopAI/vibe-kanban) | [Kanban Code](https://github.com/langwatch/kanban-code) | [GitHub Projects](https://docs.github.com/en/issues/planning-and-tracking-with-projects/learning-about-projects/about-projects) |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Shows the Claude Code sessions you already ran | ✅ | ✅ | ❌ | ❌ only its own | ✅ | ❌ |
| A card for each piece of work, on a board | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ |
| Cards move on their own | ✅ on page load | ❌ | ❌ | ❌ you drag them | ✅ live, via hooks | ✅ built-in automation |
| Resume a session from its card | ✅ | ✅ | ❌ | ✅ its own | ✅ | ❌ |
| Starts and runs agents for you | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ |
| Git worktrees and pull requests | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ pull requests |
| Nothing to install in Claude Code (no hooks) | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ |
| Lists your skills, workflows and agents, with diagrams | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Ranks open work against one goal | ✅ | ❌ | ❌ | ❌ you set priority | ❌ | ❌ |
| Runs on | macOS, Linux | anywhere Claude Code runs | anywhere Claude Code runs | `npx`, or self-hosted | macOS 26, Windows | the web |

Sources for the other two: Vibe Kanban's docs on [issues](https://vibekanban.com/docs/issue-management) and [sessions](https://vibekanban.com/docs/workspaces/sessions), and Kanban Code's [README](https://github.com/langwatch/kanban-code#readme).

**Zenboard is the small one.** It starts no agents, installs no hooks and never talks to GitHub.

**The cost of that choice:** it learns a session changed when you load the page, and it knows nothing about your branches or pull requests.

<details>
<summary><b>When to pick one of the others</b></summary>

- **Resume picker (`claude --resume`):** finding a session is all you need. It's already installed: `/` searches, Space previews, and Ctrl+A widens it to every project.
- **Claude Code's task list:** you want the steps inside one job (Ctrl+T). Zenboard tracks the jobs.
- **Vibe Kanban:** you want the board to run the agents, with a workspace, branch and dev server each. Its README says the project is sunsetting, so read the announcement first.
- **Kanban Code:** you want live status, worktrees, tmux terminals and pull requests managed from the board, plus phone notifications. It's the closest to Zenboard and does more.
- **GitHub Projects:** a team plans its work on GitHub.

</details>

<a name="what-it-reads-writes-and-sends"></a>

## 🔒 What it reads, writes and sends


<p align="center"><img src="docs/img/privacy.png" alt="Reads: your session files in ~/.claude/projects, and from each only the title, timestamps, folder, slash commands and the names of the skills, agents and workflows it called. Writes: only its own folder, ~/.zenboard or a repo's .board. Sends: only when you press Prioritize or Consolidate, through your own claude CLI: your ONE THING and each open card's title, column, label, what it waits on and the first 300 characters of its notes. No account, no telemetry, no network code of its own." width="100%"></p>

**Before you commit a repo's `.board/`, read the cards:** a card's title can be the first line of a prompt you typed.

<details>
<summary><b>The full list, path by path</b></summary>

| | Where | What |
|---|---|---|
| Reads | `~/.claude/projects/*/*.jsonl` | Claude Code's session files. From each it takes the session's title (or the first line of your first prompt, cut to 80 characters), its timestamps, the folder it ran in, the slash commands you typed and the names of the skills, agents and workflows it called. Nothing else in a transcript is kept. |
| Reads | `.claude/` and `plans/` | A repo board reads the repo's own. The global board reads `~/.claude` and no plans. |
| Writes | `~/.zenboard/` or the repo's `.board/` | One Markdown file per card in `cards/`, your settings and the last ranking in `data/`, and a cache in `.build/`. |
| Runs | `hugo` | Draws the pages. Its config turns off Hugo's network, exec and environment access. |
| Runs | your terminal and `claude` | Only when you press Open, with a command built from a session id or a card's slug. |
| Sends | to Anthropic, through your `claude` CLI | Only when you press Prioritize or Consolidate: your ONE THING and, for each open card, its title, column, label, what it waits on and the first 300 characters of its notes. |

It writes nothing to `~/.claude` and nothing in a repo outside `.board/`.

</details>

<a name="security"></a>

## 🛡️ Security


The board is a web server that can open a terminal, so I treat a web page in your browser and a repo you cloned as attackers.

- **Local only.** It listens on 127.0.0.1 and answers only requests addressed to `localhost` or `127.0.0.1` on its own port.
- **No other site can drive it.** A write must carry the board's own Origin, and the board can't be framed.
- **A cloned repo's `.board/` is untrusted.** It can't set what the Open key runs or where, and its workflow files are parsed, never executed.
- **Open runs a fixed command.** It's built from a session id in Claude Code's format or from a card's slug, never from text in a request or a card.
- **Prioritize runs with every tool off,** so the worst a hostile card title can do is skew a ranking.

Each of these has a test in `test/`. A review before this release found five holes, and all five are fixed with a test each. [SECURITY.md](SECURITY.md) has the full list, what's out of scope and how to report a problem.

<a name="limits"></a>

## 🚧 Limits


- **It depends on a file format Anthropic doesn't document.** A Claude Code update can change the session files.
  - The board skips any line it can't read, so it fails quietly: cards stop moving until I catch up, and nothing breaks.
  - It can't damage your sessions, because it never writes to them.
- **macOS is where it's used.** CI must pass on Ubuntu, and on Linux the Open key needs one line of config. Windows is untested.
- **It's version 0.1.** The global board is the newest part and has had the least use.
- **One person, one machine.** There are no accounts and no sync. A repo board is shared through git.
- **The server has no login.** Anything running as you can already read your sessions.

Zenboard is not affiliated with Anthropic.

<details>
<summary><b>More on each limit</b></summary>

- **CI.** It must pass on Ubuntu with Node 22 and 24. It also runs on macOS in a separate workflow, because GitHub's macOS runners sometimes never start and a test badge shouldn't wait on them.
- **Version.** The board ran for three weeks inside my site's repo and was made into a standalone tool on December 7, 2026. The global board came with that step.
- **Linux.** The line for the Open key is under [Questions](#questions).

</details>

<a name="how-i-built-it-with-claude-code"></a>

## 🛠️ How I built it with Claude Code


<p align="center"><img src="docs/img/numbers.png" alt="23 days on my own work before I released it. 300 tests that run in under 10 seconds. 20 steps clicked through in a real browser. 5 security holes found by a review before release, all fixed. 12 breaks no test caught, until each got a test." width="100%"></p>

**Claude Code wrote this code,** one session at a time, and I directed it and read what came back. The commits carry its co-author line.

- **It lived in another repo first.** The first commit is from November 14, 2026, in my site's repo, where it replaced an `OPEN.md` file. Most features exist because I needed them that week.
- **Tests from the first commit.** That commit came with 159 tests. Today `npm test` runs 300, and `npm run flow` clicks through 20 steps in a real browser against a fake Claude.
- **Mutation testing caught the test suite lying.** `npm run mutants` breaks the code one line at a time. At first it reported every break caught, because one test failed in any copy outside the repo's folder. With that fixed, 12 breaks had slipped through, and each got a test.
- **A security review before release found five holes.** Three let a cloned repo run commands on your machine, and two let it hand Hugo its own config or templates.
- **The browser test earned its keep.** `npm run flow` failed 7 of 12 runs on one step: an Enter within 20 milliseconds of a redraw reloaded the page and saved nothing. After the fix it passed 10 runs in a row.

**What I took from it:** Claude writes a passing test quickly, and a passing test proves little. The mutation run and the browser loop told me which tests could fail.

<details>
<summary><b>The longer story</b></summary>

- I ran my own work on the board for 23 days before taking it out of my site's repo on December 7.
- `npm test` runs against temporary boards in under 10 seconds. The rule in [CONTRIBUTING.md](CONTRIBUTING.md) is the one I gave Claude: a new behavior comes with a test that fails without it.
- The mutation run is [test/mutants.mjs](test/mutants.mjs). The 19 breaks no input can tell apart are listed in the file with a reason each.
- Each security hole is fixed with a test that fails without the fix. [SECURITY.md](SECURITY.md) lists them.
- The flow failure showed up while I prepared this release. htmx wires up a redrawn form 20 milliseconds after it draws it. A real person rarely types that fast, and a script always does.

</details>

<a name="questions"></a>

## ❓ Questions


<details>
<summary><b>Do I have to change how I use Claude Code?</b></summary>

No. Cards come from the sessions you already run. The skills are optional. They add working from a card and handing off between sessions.

</details>

<details>
<summary><b>Does anything leave my machine?</b></summary>

Only when you press Prioritize or Consolidate. That one call goes through your own `claude` CLI and login, and carries card titles and the start of their notes. Nothing else makes a network request. See <a href="#what-it-reads-writes-and-sends">What it reads, writes and sends</a>.

</details>

<details>
<summary><b>Does it work on Linux and Windows?</b></summary>

**Linux:** the board runs, and Open in Claude Code needs one step: copy the GNOME Terminal line from the header of `data/terminal.yaml` into `~/.config/zenboard/terminal.yaml` (or write the line for your own terminal). Until you do, Open says it couldn't start `osascript` and names that file.

**Windows** is untested. The board is Node and Hugo and may run, but nobody has tried it.

A pull request with a `terminal.yaml` line for another terminal is welcome.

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
<summary><b>I have months of old sessions. Does the first load bury me in cards?</b></summary>

Every session gets a card, but old ones land out of the way. A session that ended with `/ship` or `/deploy`, or that nobody touched for a week, starts in Done. One you used in the last day starts in Doing, and the rest start in Ideas. The Done column shows the newest few, and search reaches all of them.

</details>

<details>
<summary><b>I run several sessions in parallel, some in worktrees. How do they map to cards?</b></summary>

Each session gets its own card, so eight parallel sessions on one feature make eight cards. **Consolidate** on a column groups the cards that are one piece of work so you can merge them, and a merged card keeps every session. Claude Code files a session under the folder it ran in, so on the global board a worktree is its own project, named after its folder. Once a worktree's folder is deleted, the board stops reading its sessions; the cards it already made stay. A repo board reads only sessions run in the repo's own folder.

</details>

<details>
<summary><b>What happens when Claude Code changes its session format?</b></summary>

The board skips any line it can't read, so it fails quietly: cards stop moving, and nothing breaks or gets written to your sessions. It doesn't warn you yet. A warning when a scan finds sessions but can't read any of them is a fair ask, and the next thing I'd add.

</details>

<details>
<summary><b>What happens to a session I only used for a quick question?</b></summary>

It gets a card like any other. Scripted runs (`claude -p`) and sessions with nothing typed into them don't. Drop the card, or use Consolidate to fold a column's strays into the cards they belong to.

</details>

## 🤝 Contributing

Bug reports, terminal presets, label sets and docs fixes are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. It covers the setup (`npm test` runs about 300 tests in under 10 seconds) and what fits the project's scope. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## 👋 Who made this

I'm Gabe. I set up Claude for firms that bill clients, and I build my own tools with Claude Code every day. Zenboard is the board I run my own work on. I write about how I work with Claude at **[gabezen.com](https://gabezen.com)**.

## 📄 License

[MIT](LICENSE). The fonts (Inter, JetBrains Mono) are under the SIL Open Font License, and the icons are [Phosphor](https://phosphoricons.com) (MIT). The mascot (the Return key in `docs/brand/kip/` and the pictures that show him) is gabezen.com's brand art and isn't under the MIT license. Details in [NOTICE.md](NOTICE.md).

<p align="center"><a href="https://gabezen.com">gabezen.com</a></p>
