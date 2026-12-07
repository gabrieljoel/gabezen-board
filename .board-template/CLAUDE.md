# The board

The kanban of open work, kept by Zenboard (a repo's `.board/`, or `~/.zenboard` for every project): one Markdown file per card in `cards/`, served by `zenboard serve` at http://localhost:1317. The columns and allowed moves are in `data/flow.yaml`. How it all works: the zenboard package's `docs/board.md` (the last line of `zenboard help` prints its folder).

## What a session does here

- **Make or move a card, or attach a session, only through `zenboard <command>`** (`zenboard help` lists them), so the board's buttons and the command share one set of rules. A card's notes, its title and its `waiting:` text may be edited by hand; `zenboard check` (or `zenboard check --hook` as a PostToolUse hook) checks the file.
- **Start, restart or stop the board:** the `board` skill (`/board`). **Work on a card:** the `card` skill (`/card <slug>`). **Rank the board:** the `prioritize` skill, or the board's Prioritize button. **Hand work to the next session:** the `handoff` skill saves its prompt to the card. The skills come with the zenboard Claude Code plugin.
- **Move a card only when the user says so.** The session sync moves cards on its own; a session never moves one by hand to tidy up.
- **Undo is git.** No card file is ever deleted: Drop sets `status: dropped`, which hides it. Commit card changes on their own, apart from code.
- **Don't run Hugo on this folder yourself.** Only the server builds, into `.build/` (gitignored), and it rebuilds when it sees a changed card.
