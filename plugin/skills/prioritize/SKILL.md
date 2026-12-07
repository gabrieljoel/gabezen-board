---
name: prioritize
description: Rank the open cards on the Zenboard kanban against the user's ONE THING and save the ranking the board shows, the same one its Prioritize button makes. Use when the user asks what to work on next, to prioritize or re-rank the board, or after the ONE THING changes.
---

# Prioritize the board

The board's Prioritize button and this skill rank the same way: both follow the zenboard package's `prioritize.md` (summed up in step 2) and save through `zenboard rank`, which keeps only open cards it knows.

1. `zenboard brief` prints the ONE THING and every open card. If it says `ONE THING: (not set)`, ask the user for it, save it with `zenboard one-thing "<text>"`, and print the brief again.
2. Rank every card in the brief, most important first, by how directly it moves the ONE THING (the answer to "What's the ONE thing I can do such that by doing it everything else will be easier or unnecessary?"):
   - A card that makes other cards easier or unnecessary ranks high.
   - A Waiting card is blocked: rank it by what finishing it would do, and say what unblocks it.
   - A Doing card has work under way; finishing it usually beats starting something new.
   - `next` is the one slug to work on now, and it must be in `order`. `drop` lists at most 3 cards that don't serve the ONE THING and would be fine never done; empty when none qualify.
   - Each `why` is one plain sentence of at most 20 words. Use only the slugs in the brief.
3. Save it: pipe `{"order":[{"slug":"…","why":"…"}],"next":"…","drop":[{"slug":"…","why":"…"}]}` to `zenboard rank -`. It prints nothing when it worked.
4. Tell the user the top three, the card to do next and any drops, in a few lines, and that the board shows the rest at http://localhost:1317. Never move a card yourself.
