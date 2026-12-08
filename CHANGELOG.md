# Changelog

Every change worth knowing about, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `/tour`, a hands-on first walkthrough of the board in Claude Code, one step at a time on your own sessions.
- A prompt in the README to paste into Claude Code: it installs Hugo and Zenboard, starts the board and points to `/tour`.

### Changed

- The README is laid out for a reader with ADHD: a 30-second version and a map at the top, short blocks with bold lead words, a line under each heading that says where you are, and the Tools pictures folded away. Two new pictures: my head next to the board, and the three steps to start.

## [0.1.2] - 2026-12-08

### Changed

- Installing Hugo is the install's first line, and a missing or old Hugo names the command: `brew install hugo` on macOS, `sudo snap install hugo` on Linux.

## [0.1.1] - 2026-12-08

### Fixed

- `zenboard serve` on a port that's taken says so in one line and names the next port to try. It printed Node's stack trace.
- Pressing Enter in a form within 20 milliseconds of the board redrawing reloaded the page and saved nothing. htmx now wires a redrawn form at once.

### Changed

- CI must pass on Ubuntu with Node 22 and 24, with Hugo pinned. macOS runs in its own workflow (macos.yml), so a runner that never starts can't hold the tests badge.
- `npm run record` films the demo board into the README's GIF.
- The README is shorter and leads with pictures. Its step-by-step walkthrough and the config files moved to `docs/usage.md`.
- The demo board has a fuller sample `.claude/`: a release workflow that calls a second one, skills that name each other, and sample sessions, so the Tools page shows use counts. `npm run shots` takes the README's Tools pictures from it.

## [0.1.0] - 2026-12-07

The first public release, taken out of the board I run gabezen.com's own work on.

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

### Security

Found by a review before release and fixed in this version. [SECURITY.md](SECURITY.md) has the details.

- A workflow file's `meta` is parsed as data. It was evaluated with `node:vm`, which a file in a cloned repo's `.claude/` could escape.
- Open uses only session ids in Claude Code's format. A card file could put a shell command in its place.
- Only `~/.zenboard` is the global board, and `terminal.yaml` is read only from your home folder. A cloned repo's board could claim to be global and bring its own terminal command.
- Hugo reads only `cards/*.md` from a board, starts from an empty build folder, and runs with network, exec and environment access off.
- `zenboard serve` checks for Hugo 0.162 or later and says what to install.
- Open reports a terminal program that isn't installed. The unhandled error used to stop the server.

[Unreleased]: https://github.com/gabrieljoel/gabezen-board/compare/v0.1.2...HEAD
[0.1.2]: https://github.com/gabrieljoel/gabezen-board/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/gabrieljoel/gabezen-board/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/gabrieljoel/gabezen-board/releases/tag/v0.1.0
