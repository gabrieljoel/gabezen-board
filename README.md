# Zenboard

A local kanban board for your Claude Code work. Cards follow your sessions on their own, and a Tools page shows every skill, workflow and agent in your repo. Free and open source, by [gabezen](https://gabezen.com).

![The board](docs/img/board.png)

## What it does

- **Cards follow your sessions.** Each time the board loads, it reads this repo's Claude Code sessions (`~/.claude/projects/…`). A session with no card gets one. A card whose session you used today moves to Doing. A session that ends with `/ship` or `/deploy` moves its card to Done.
- **Open in Claude Code.** Each card has a key that resumes its latest session in a new terminal (`claude --resume`). Or start fresh on the card, and the new session reads the last handoff.
- **Handoffs between sessions.** The `/handoff` skill writes a checked, paste-ready prompt for the next session. It saves the prompt to the card and can open that next session for you.
- **Prioritize.** Set your ONE THING and press Prioritize. One `claude -p` call ranks the open cards against it, running with no tools and on your own login.
- **Consolidate and merge.** Claude groups cards in a column that are the same piece of work, and Merge folds them into one card. Drop and Merge both have Undo.
- **Tools page.** Lists every skill, workflow and agent in `.claude/`. For each one it shows what it does, how to call it, a workflow's phases and agents, what it mentions and is mentioned by, and how often your sessions used it.
- **Plans.** Optional multi-session plans in `plans/`, each drawn as a page with its steps, open decisions and next step ([docs/plans.md](docs/plans.md)).
- **Every project, or just one.** One global board (`~/.zenboard`) covers every project you've used Claude Code in, and each card shows which project it belongs to. "Open in Claude Code" opens in that project's folder. Or give a single repo its own board in `.board/`.
- **Plain files.** One Markdown file per card. Commit them, grep them, or edit their notes by hand.

![The tools page](docs/img/tools.png)

## Install

You need Node 20+, [Hugo](https://gohugo.io/installation/) (`brew install hugo`) and Claude Code.

```bash
npm install -g github:gabrieljoel/gabezen-board
zenboard init --global   # one board for all your projects, in ~/.zenboard
zenboard serve           # http://localhost:1317
```

The global board finds your projects in `~/.claude/projects`, using the folder each session ran in. It skips temp folders and folders that no longer exist. To leave out more, list them under `ignore:` in `~/.zenboard/board.yaml`. `zenboard projects` shows what it tracks.

Want a repo to have its own board instead? Run `zenboard init` inside the repo. That makes `.board/`, which you can commit with the code. Inside that repo, commands use `.board/`. Everywhere else they use the global board.

Then, in Claude Code, install the skills (`/card`, `/handoff`, `/board`, `/prioritize`, `/project-plan`):

```
/plugin marketplace add gabrieljoel/gabezen-board
/plugin install zenboard@gabezen
```

Add one line to `~/.claude/CLAUDE.md` (or to a repo's `CLAUDE.md` for a repo board) so sessions know the board exists:

```
The kanban board of open work is Zenboard; run `zenboard path` to find it and read its CLAUDE.md before changing a card.
```

## Use it

- `/card <slug>` starts a session on a card. `/card new <title>` makes a card first.
- `/handoff` ends a session with work left. It saves the next prompt to the card and opens the next session.
- `zenboard help` lists the card commands (`new`, `move`, `attach`, `open`, `merge`, `check`, …). Sessions run these too, so they follow the same rules as the buttons.

## Configure

Each file lives in the board's `data/` folder (`~/.zenboard/data/` or `.board/data/`):

| File | What it sets |
|---|---|
| `flow.yaml` | The columns, their captions, and which moves each card's buttons offer |
| `labels.yaml` | Card and tool labels: the words that pick each one, and its color |
| `terminal.yaml` | How "Open in Claude Code" opens a terminal. It ships with Terminal.app and has presets for Ghostty, iTerm2 and GNOME Terminal |

## Private by design

The server listens on 127.0.0.1 only. It answers only requests addressed to its own host and port, refuses writes from any other origin, and can't be framed. The board never sends anything anywhere. Prioritize and Consolidate run your local `claude` CLI on a short brief of card titles.

## Develop

```bash
npm install
npm test             # ~250 tests against temp boards, a few seconds
npm run flow         # clicks through a real browser against a fake Claude (needs Playwright)
npm run build:css    # assets/*.scss → static/board.css
```

More detail: [docs/board.md](docs/board.md).

## License

MIT. Fonts are under the SIL OFL and icons are Phosphor (MIT). See [LICENSE](LICENSE).
