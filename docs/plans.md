# Plans

Plans are optional. A plan is a Markdown file in a `plans/` folder at your repo's root, for work that takes more than one session: the spec a fresh session builds from and the record of how far the build got. Work one session can finish needs no file there; plan mode is enough. Writing or revising a plan: the `project-plan` skill, which follows this file.

Zenboard reads `plans/` on every load: each plan gets a key on its card and a page at `/plans/<file name>/`, and `zenboard check` fails on a plan's problems. If your repo keeps its own rules in `plans/CLAUDE.md`, copy the parts of this file you want there.

The shape draws on Anthropic's guides on long-running agents, context and multi-agent work, Claude Code's best practices, and Addy Osmani's spec guide.

## What a plan holds

In this order. A small plan keeps the goal, the boundaries that apply and a build order, and drops the rest.

1. **Front matter:** `status`, `card` ("Status and tracking" below) and `summary`: one sentence for you on what changes when the plan is done, with no file names or jargon, at most about 25 words. The board leads the plan's page with it.
2. **Top block:** the goal in a few sentences; why, with evidence from the repo; what's out of scope; a Status line saying what's next in words; a reading guide (who reads which sections); and **Boundaries**: always, ask first, never. A boundary that can't bend says which script or hook enforces it, since a prompt alone doesn't. Repo-wide rules stay in the repo's `CLAUDE.md` and get a pointer, never a copy.
3. **Decisions:** under a `## Decisions` heading, a `**Open**` list and a `**Settled**` list (with who and when after it), one bullet each:

   ```
   **Open**
   - **D2. Try the new API first?** Spend 15 minutes on ... Blocks: step 2.

   **Settled** (me, 2026-11-21)
   - **D1. Start with the CLI, not the UI.** ...
   ```

   The bold part is the decision's label, at most about 8 words: the board shows it alone, without "D1.", so it has to make sense alone. An open decision's last sentence is `Blocks: step <id>.` or `Blocks: nothing.`, and the board marks that step as waiting on you. With nothing open, the Open list says `- None.`
4. **Fit with what exists:** what it reuses (scripts, helpers, data owners), which existing skills, agents, workflows and checks already do part of the job and how the work is split with them, and where any new rule or fact will live. A plan that adds a second home for something fails here.
5. **The design:** whatever the work needs, each term defined once and used the same way after.
6. **Tests and checks:** what's tested and where the tests run (CI, a hook, by hand), and mutation runs for code whose job is catching faults.
7. **Build order** ("Build steps" below).
8. **History** last: what each pass changed, dated. Agents building from the plan skip it.

A plan that cites a file, helper, heading or command has checked it exists and does what the plan says.

## Build steps

Each step is one session's work: it starts with `/card <slug>` and ends with its check passing. A numbered line under a "Build order" heading, so `zenboard plans` can read it:

```
1a. **Not started: the store's checker.** In short: check every claim against the store. Who: Claude. Read: section 3, section 7. Needs: 0. Does: ... Done when: <commands, or your named approval>.
```

- **State** before the colon: `Not started`, `In progress`, `Done (<commit>)` or `Skipped (<why>)`. The session that finishes a step changes it. Any other state and the board can't draw the plan's steps.
- **In short:** what happens, in plain words, at most about 15 words. **Who:** exactly one of `Claude`, `Me` or `Claude, I approve`. The board shows both on the step's card; a step with no In short shows the first sentence of its Does.
- A step's later lines are indented under it; an unindented paragraph after a blank line ends the step, so a note after the list isn't read as part of the last step.
- **Read:** only the sections the step needs. **Needs:** earlier steps and the decisions it waits on.
- **Done when:** something that passes or fails: a command, a test, a diff that must be empty, or your approval named as such. "Looks right" isn't one.
- A rule for every step (the suites that must pass) goes once above the list.
- The last step verifies the whole build: the gates, a code review of the diff, and a fresh subagent that reads the plan and the diff and lists every item not built, not tested or built differently.
- A step too big for one session is split in the plan first.

## Status and tracking

The front matter declares two things:

```yaml
---
status: draft   # draft | ready | building | done | dropped
card: add-csv-export
summary: You can download any report as a spreadsheet.
---
```

- `draft` until the plan has passed a revise and you agree to build it; then `ready`; `building` once a step is done; `done` when every step is Done or Skipped; `dropped` when abandoned, with a line saying why. The session that changes the steps changes the status.
- `card` is the board card the build runs on, which links the plan back in its notes.

What nobody declares, Zenboard works out (`zenboard plans` prints it, the board shows it on each plan's card and page; `zenboard check` fails on its problems):

- **Problems** (fail `zenboard check`): no status or card, a card that isn't on the board, and a `ready` or `building` plan with no build order or a step with no "Done when".
- **Problems for the plain words:** a Who that isn't one of the three; and in a `ready` or `building` plan, no summary, a step with no In short or Who, a Decisions section with no `**Open**` list, or an open decision with no `Blocks:` or one naming a step that isn't there. `zenboard plans` prints "no summary" under any open plan without one.
- **Flags** (shown, never failed): **stale**, a plan not done or dropped that neither it nor its card has changed for two weeks; a status its card disagrees with (card done, plan building, or the reverse); a `done` plan with a step not done; a `draft` with a step done.
- **Drift:** for a `done` plan, the paths it names that no longer exist, for you to judge. It isn't stale: plans name files they create, and code moves on after a plan is done.
