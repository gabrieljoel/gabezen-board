# Using Zenboard, step by step

This page walks through a day on the board, from starting it to deciding what's next, and then lists the files that configure it. To install it, see the [README](../README.md#install). How each part works underneath is in [board.md](board.md).

## 1. Start the board

```bash
zenboard serve
```

Open http://localhost:1317. The first load reads your sessions, so if you've used Claude Code before, cards are already waiting in Doing and Done. With the skills installed you can also ask any Claude session to "start the board" (the `/board` skill). It starts the server in the background and opens the page.

## 2. Add an idea

<img src="img/use-add.png" alt="The box at the top of the board with a new idea typed in" width="100%">

Type in the box at the top and press Enter. The card lands in Ideas, with a label picked from the words in its title. There's nothing else to fill in. From a terminal, `zenboard new "Add a CSV export"` does the same.

## 3. Work on a card

Press **Open in Claude Code** on any card. If the card has a session, that session resumes in a new terminal. If not, a new session starts with `/card <slug>`, which records itself on the card, reads the card's notes and its latest handoff, and starts working from there.

From inside a session, type `/card <slug>`. To start a new card from a session, use `/card new Fix the signup redirect`.

## 4. Move cards when things change

<img src="img/use-waiting.png" alt="A card's keys: Open in Claude Code, Start fresh, Mark done, and Waiting on… open with a reason and a date" align="right" width="260">

Hover a card to see its keys. Each column offers only the moves that make sense from it:

- **Mark done** when it's finished.
- **Waiting on…** when it's blocked. Say on what or whom, and optionally pick a date before which there's no point looking. When the date comes, the card shows "Ready since".
- **Pause** sends it back to Next and frees a spot in Doing.
- **Drop** hides it. The file stays on disk.

You can also tell Claude "this is waiting on the designer until Friday" or "close this card". The `/card` skill runs the same move the button would.

<br clear="right">

## 5. Find any card

<img src="img/use-search.png" alt="The board filtered to one project by typing its name in the search box" width="100%">

Press `/` to jump to the search box. It matches titles, what a card waits on, and project names, so typing `acme-api` shows that project's cards and nothing else. The label chips filter by label, and **Plans** shows only cards that have a plan. The board remembers your filters between visits.

## 6. Undo a mistake

<img src="img/use-undo.png" alt="A message after dropping a card, with an Undo key" width="100%">

Drop and Merge both say what they did, with an **Undo** key that puts back exactly the files they changed. Dropped and merged cards also stay under **Hidden cards**, each with a Restore key.

## 7. Hand off before you stop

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

## 8. Decide what's next

Write your ONE THING in the box above the columns and press **Prioritize**. In about half a minute the columns re-sort, each card shows why it sits where it does, the card to do next gets a ★, and cards worth dropping say so. No card changes column. You decide what to do with the ranking.

## Quick reference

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

The full rules for each file are in [board.md](board.md#config-files).
