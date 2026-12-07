# Changelog

Every change worth knowing about, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-07

The first public release, taken out of the board that runs gabezen.com's own work.

### Added

- **Two kinds of board.** `zenboard init --global` makes one board for every project you've used Claude Code in (`~/.zenboard`). `zenboard init` makes a board for a single repo (`.board/`). Every command finds the nearest `.board/` and falls back to the global board.
- **Session sync.** On every load, each Claude Code session gets a card. A card whose session you used in the last day moves to Doing. A session that ends with `/ship` or `/deploy` moves its card to Done. On the global board, each card carries its project and shows it as a chip.
- **Open in Claude Code.** Each card resumes its latest session in a new terminal, opened in the card's project folder, or starts a fresh session on the card. Presets for Terminal.app, Ghostty, iTerm2 and GNOME Terminal.
- **Handoffs.** `zenboard handoff` saves the next session's prompt to the card, and `zenboard open --fresh` starts that session.
- **Prioritize, Consolidate and Merge.** Rank the open cards against your ONE THING, group duplicate cards in a column, and fold cards together. Drop and Merge come with Undo, and hidden cards can be restored.
- **The Tools page.** Every skill, workflow and agent in `.claude/` (or `~/.claude` on the global board), with what each does, how to call it, a workflow's phases and agents, what it mentions, and how often your sessions used it.
- **Plans.** Multi-session plans in `plans/`, each shown on the board and drawn as a page with its steps, open decisions and next step.
- **Claude Code plugin.** The `card`, `handoff`, `board`, `prioritize` and `project-plan` skills, installable from this repo's marketplace.
- **`npm run demo`.** A sample board to try Zenboard without touching your own sessions.

[Unreleased]: https://github.com/gabrieljoel/gabezen-board/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/gabrieljoel/gabezen-board/releases/tag/v0.1.0
