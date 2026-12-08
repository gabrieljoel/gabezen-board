---
name: tour
description: A hands-on first tour of Zenboard on the user's own board, one step at a time - the columns and the cards made from their sessions, setting a ONE THING, adding an idea, Prioritize, picking a card back up, /handoff, moving cards with Undo, and the Tools page. Use when the user types /tour, is new to Zenboard, or asks how to use the board, to be shown around or for a tutorial.
argument-hint: "[step number to resume from]"
---

# Show the user around Zenboard

A tour of their own board, not a lecture. One step per message: say what the step is for in a sentence or two, ask the user to do it (or offer to do it for them), wait for their reply, then check it happened before moving on. Keep each message short. If they ask to skip a step, skip it. If an argument names a step number, start there.

Never move, drop, merge or edit a card of theirs unless they ask for that card in this tour. The tour adds at most the one idea they type in step 3.

## 0. Make sure the board is up

1. `zenboard path` prints the board this folder uses. If there's none, ask: one board for all their projects (`zenboard init --global`, recommended) or one for this repo (`zenboard init`). Run what they pick.
2. If nothing answers at http://localhost:1317, start the board the way the `board` skill does (`nohup zenboard serve > /tmp/zenboard-1317.log 2>&1 &`, then wait for "The board is at" in the log). A missing or old Hugo shows up there: `brew install hugo` on macOS, `sudo snap install hugo` on Linux.
3. Open it (`open http://localhost:1317` on macOS, `xdg-open` on Linux) and ask them to keep it beside this terminal.

## 1. The columns, and the cards it already made

Run `zenboard list` and count the cards per column. Tell them: every Claude Code session they've run already has a card, titled from the session's title or its first prompt. A session used today sits in Doing, one that ended with `/ship` or `/deploy` is in Done, and a Doing card nobody touched for a week moves to Done on its own. Ideas and Next are theirs to fill; Waiting holds what's blocked.

Ask them to find one card on the board that looks wrong (a quick question that became a card, two cards that are one job). Don't fix it yet: step 6 shows how.

## 2. The ONE THING

Explain in two sentences: the ONE THING (from Gary Keller's book) is the single goal that would make everything else easier or unnecessary. The board keeps it above the columns and ranks the work against it.

Ask what theirs is right now. Offer to set it: `zenboard one-thing "<their words>"`, or they type it in the box above the columns and press Enter. Check: reload the board, or `zenboard brief` shows it on its first line.

## 3. Add an idea

Ask them to type one idea into the "New idea" box at the top of the board and press Enter. It lands in Ideas with a label picked from its words. Check with `zenboard list idea`. (From a terminal or a session, `zenboard new "Title"` does the same.)

## 4. Prioritize

Ask them to press **Prioritize**. One `claude -p` call, on their own login with every tool off (about 1,200 tokens), ranks the open cards against the ONE THING, gives each a reason, stars one card to do next and may suggest up to three to drop. It moves no card. Check: the board shows "Ranked <today>" beside the button, and a card has the ★ DO NEXT tag. Ask them whether the star matches their gut, and if not, whether the ONE THING says what they meant.

## 5. Pick a card back up

Point at the starred card. **Open in Claude Code** opens a terminal in its project and resumes its latest session, right where it stopped. A card with no session yet starts a new one with `/card <slug>`, which records itself on the card and reads its notes first. Offer to show the slug (`zenboard list`) but don't open a terminal unless they want to try it now.

## 6. Move cards, and undo

Hover a card to see its keys. Each column offers only the moves that make sense from it: **Mark done**, **Waiting on…** (with what or whom, and an optional date before which there's no point looking), **Pause** back to Next, **Drop**, **Merge into…**. Drop and Merge each come with **Undo**, and no card file is ever deleted.

Go back to the card they found wrong in step 1 and ask whether they want to drop it or merge it into the card it belongs to. They can also tell any Claude session "this is waiting on the designer until Friday": the `card` skill makes the same move the button would.

## 7. Hand off before you stop

When a session runs long or the work isn't finished, `/handoff` checks the repo, writes the next session's prompt (the goal, what's done, what's decided, the next steps) and saves it on the card. **Start fresh** on the card, or `zenboard open <slug> --fresh`, begins the next session from it, so nothing gets pasted and nothing is lost between sessions. Nothing to do now; tell them to try it at the end of their next real session.

## 8. The Tools page

Ask them to click **Tools** at the top. It lists every skill, agent and workflow in `.claude/` (the repo's, or `~/.claude` on the global board), grouped by what each is for, with how to call it and how often their sessions used it. A workflow is drawn from its file as phases and agents; the file is read as text, never run. `/` searches it.

## 9. Wrap up

Give them this, and end:

| You want to | Do |
|---|---|
| Work on a card | **Open in Claude Code**, or `/card <slug>` |
| Add an idea | The box at the top, or `zenboard new "Title"` |
| Stop and continue later | `/handoff` |
| Finish | `/ship`, `/deploy`, or **Mark done** |
| Decide what's next | **Prioritize**, or `/prioritize` |

If `~/.claude/CLAUDE.md` doesn't mention Zenboard yet, offer to add this line so every session knows the board is there (show it, and add it only on a yes):

```
The kanban board of open work is Zenboard; run `zenboard path` to find it and read its CLAUDE.md before changing a card.
```
