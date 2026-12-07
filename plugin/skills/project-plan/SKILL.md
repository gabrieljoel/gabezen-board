---
name: project-plan
description: Write or revise a plan file in plans/ for work that spans several sessions, following Zenboard's plan rules (docs/plans.md) with a board card, fit with existing systems, and build steps that each say when they're done. Revise has a fresh read-only reviewer check the plan against the repo. Use when the user asks for a plan, spec or design doc for multi-session work, to "plan this out", or to review or revise a plan in plans/. For work one session can finish, use plan mode instead.
argument-hint: "new <what it's for> | revise <plans/file.md>"
---

# Project plan: write or revise one

Arguments: $ARGUMENTS

Zenboard's `docs/plans.md` says what a plan holds, how build steps are written and how status is tracked. It ships with the zenboard package, not with this repo: the last line of `zenboard help` prints its folder. Read it first (if the repo has its own `plans/CLAUDE.md`, that wins), and never restate it in a plan or here. No mode given: a path in `plans/` means **revise**, anything else **new**; ask only if neither fits.

## new

Copy this and check it off:

```
- [ ] 1. Card: on this session's card, or a new one; plan front matter names it, status: draft
- [ ] 2. Interview the user until goal, scope and their decisions are clear
- [ ] 3. Read prior art, owners, existing tools and the code it reuses
- [ ] 4. Write plans/<today>-<slug>.md
- [ ] 5. Revise (below), until the validator is clean
- [ ] 6. The user's yes: status ready, card points to the plan, its key shows on the card
```

1. **Card.** `zenboard which` names this session's card. With none, `zenboard new "<title>"`, then attach this session (`card` skill, step 1).
2. **Interview** in rounds of a few multiple-choice questions (AskUserQuestion), each with a recommended answer. Stop when the answers add up to a spec. Don't ask what the repo answers.
3. **Read before writing:** any reports or research the repo keeps; the repo's `CLAUDE.md` files (where each new rule or fact should live); the skills, agents and workflows in `.claude/` that already do part of this (the board's `/tools/` page lists them); the scripts and data the plan reuses. Keep file:line for each. A wide search goes to an Explore agent.
4. **Write** in the order of `docs/plans.md` "What a plan holds", sized to the work, checking each file, helper, heading and command as you cite it.
5. **Revise** (below).
6. **Show the user** the open decisions and the build order. On their yes, set `status: ready`, add a line to the card naming the plan, and check the board shows it: `zenboard plans --card <slug>` reads its steps, and with the board running its card has the plan key, not a line under "Plans to set up". Give the user the plan's page, http://localhost:1317/plans/<file name without .md>/, and stop: the build starts in a fresh session with `/card <slug>`.

## revise

Copy this and check it off:

```
- [ ] 1. Reviewer (read-only, fresh) returns findings
- [ ] 2. Each finding re-checked in the repo; unbacked ones dropped
- [ ] 3. Confirmed fixes applied; the user's choices become open decisions
- [ ] 4. Validator loop: zenboard check clean
- [ ] 5. History line, card note, summary to the user
```

1. **Reviewer.** One Agent call, `subagent_type: Plan` (it can't edit), that never saw the plan written. Brief: the plan's path; read `docs/plans.md` and every file the plan cites; return a YAML list, one item per finding, `{ kind, where, evidence, fix }`, where `kind` is one of:
   - `repo`: a file, helper, heading or command the plan names is missing or does something else
   - `consistency`: a term used two ways; a file written and never read or kept; steps, tests, file lists and build order disagreeing; counts that don't add up
   - `checklist`: a part of "What a plan holds" missing for the plan's size, or a build step not written as "Build steps" says
   - `overlap`: an existing skill, agent, workflow or check that already does part of the work
   - `simpler`: a repeat that can be a pointer, or a part whose cost outruns its value

   `evidence` is file:line with the quoted text, or a command and what it printed. Nothing in the plan's settled decisions is reopened without a concrete defect.
2. **Re-check** each finding: open the cited line or rerun the command. Drop what the repo doesn't back.
3. **Apply** the confirmed fixes, unless the user asked for a report only. A choice that's theirs becomes an open decision naming the step it blocks.
4. **Validate, fix, repeat:** `zenboard plans --card <slug>` shows no problem, and `zenboard check` passes. Fix what they name and run them again until they do.
5. **Record:** a dated line in the plan's History, a one-line note on its card, and a summary to the user by kind, with what's theirs to decide and the plan's page on the board (new, step 6).
