---
name: board
description: Start the Zenboard kanban (this repo's .board/, or the global ~/.zenboard) at http://localhost:1317 and open it in the browser, or restart or stop it. Use when the user asks to start, open, show, launch, restart or stop the board, or types /board.
argument-hint: "[restart | stop]"
---

# Start the board

Arguments: none to start it, `restart` after a change to the board's code or config, `stop` to end it.

0. **Is there a board?** `zenboard path` prints the board it would use. If it says there's no board, ask the user whether they want one board for all their projects (`zenboard init --global`, recommended) or one for this repo alone (`zenboard init`), and run it.
1. **See what holds the port:** `lsof -nP -iTCP:1317 -sTCP:LISTEN`, then `ps -o command= -p <pid>` for its command.
   - Nothing: go to 2.
   - `zenboard serve` (or `node .../serve.mjs`): it's already up. Skip to 3, unless the argument is `restart` or `stop`: then `kill <pid>`, and for `stop` tell the user it's stopped and end here.
   - Anything else: tell the user what holds 1317 and stop. Never kill a process the board didn't start.
2. **Start it detached,** so it outlives this session: `nohup zenboard serve > /tmp/zenboard-1317.log 2>&1 &`. Read the log until it prints `The board is at http://localhost:1317` (the first build takes a few seconds). An `EADDRINUSE`, a missing `hugo` or a Hugo error there is why it didn't start: tell the user and stop (Hugo installs with `brew install hugo` on macOS).
3. **Open it:** `open http://localhost:1317` (macOS; `xdg-open` on Linux), and tell the user it's up. Every load brings the board in line with this repo's Claude Code sessions (`docs/board.md` "Claude sessions move cards on their own"), so cards may have moved since they last looked.
