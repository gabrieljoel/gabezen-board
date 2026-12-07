---
name: card
description: Work on a card from the Zenboard kanban (a repo's .board/, or the global ~/.zenboard). Records this session on the card, reads its notes and latest handoff, and works from there. Also moves a card when the user says so ("close this card", "mark it done", "it's waiting on X") and adds a card when they say "add idea" and name it. Use when a prompt starts with /card <slug>, or the user asks to put something on the board or change a card.
argument-hint: "<slug> | new <title>"
---

# Card: work from the board

Arguments: $ARGUMENTS

Every change to a card goes through `zenboard <command>` (`zenboard help` lists them), never a hand edit of its frontmatter. A refused command prints why and changes nothing: tell the user the reason.

## 1. Attach this session

- **A slug:** `zenboard attach <slug> --id ${CLAUDE_SESSION_ID} --note "<what this session is for, in a few words>"`. It records this session on the card and moves the card to Doing.
- **`new <title>`:** `zenboard new "<title>"` prints the slug; attach that.
- **Nothing:** `zenboard list doing` and `zenboard list next`, then ask the user which card.

## 2. Read the card

Read the card's file (`zenboard path <slug>` prints where it is). The latest `## Handoff` section is the brief, written by the session before this one; the notes above it are the background. Read the files it points to before you start.

If a plan builds on this card, `zenboard plans --card <slug>` names it and its next step: that step is this session's work, unless the handoff or the user says otherwise. Read only the sections the step lists, and finish with its "Done when" (the zenboard package's `docs/plans.md`, "Build steps"; `zenboard help` prints where it is).

## 3. Work, then move the card only when the user says so

| The user says | Run |
|---|---|
| it's done, close it | `zenboard move <slug> done` |
| it's waiting on X (until a date) | `zenboard move <slug> waiting --waiting "X" [--after YYYY-MM-DD]`; only a Doing card can wait (the board's `data/flow.yaml`), so a card in Next or Ideas takes `move <slug> doing` first, the board's own two keys, and you say so. `--after` only sorts the Waiting column and puts a "Not before" chip on the card; nothing hides it |
| back to it | `zenboard move <slug> doing` |
| not now | `zenboard move <slug> next` |
| drop it | `zenboard move <slug> dropped` (the file stays) |
| add idea: X | `zenboard new "X" [--body "<one line of context>"]` |
| merge these | `zenboard merge <slug to keep> <slug...> [--title "<title>"]` |

Notes that belong to the card (a decision, a dead end, a pointer to a plan) go in its body, below the frontmatter, by hand.

## 4. Before the session ends with work left

Run the `handoff` skill. It saves the prompt to this card under a dated `## Handoff` heading and starts it with `/card <slug>`, so the next session picks up here.
