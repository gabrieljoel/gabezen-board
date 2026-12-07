---
name: handoff
description: Write a paste-ready prompt that starts a fresh Claude Code session on the next piece of this work, with what's done, what was decided, what's open and the next steps, every claim checked against the repo first, and save it to the session's Zenboard card. Use when asked for a handoff, a prompt for a new context window or session, to "hand this off", "continue in a fresh chat", or when the context is running long. Takes the next goal as its argument.
argument-hint: "[the goal for the next session]"
---

# Handoff: a prompt for the next session

A new session knows nothing about this one. The prompt you write is all it gets, plus the files it reads. Write it for the next agent, not for the user.

Three rules from the prior art (Amp's Handoff, Matt Pocock's `/handoff`, Anthropic's "Effective harnesses for long-running agents"):

1. **Goal first.** The prompt is for one goal, the argument or the next step of the plan, not a summary of the whole conversation. Ask for the goal if neither says it.
2. **Point, don't copy.** Anything already in a file (a plan, a `CLAUDE.md`, a report, a commit) is named by path, never restated. The prompt carries only what lives nowhere but this conversation: decisions, open questions, dead ends.
3. **Check, don't remember.** This runs when the context is longest and memory least reliable. Every claim in the prompt comes from a command or a file read during this handoff, or is marked unverified.

## 1. Put the conversation's decisions where they belong

Before writing the prompt, write down anything decided in this conversation that no file holds yet, in the file that owns it: a plan's "Decisions" section, the repo's or a folder's `CLAUDE.md`, a card on the board for what's unfinished. Say who decided and when ("the user, 2026-12-07"). Then the prompt can point to it, and the decision survives even if the prompt is lost.

If the work has a plan in `plans/`, update it: the finished step's state and the front matter's `status` (the zenboard package's `docs/plans.md`, "Build steps" and "Status and tracking"; `zenboard help` prints where it is), and what each check showed; `zenboard check` must pass. The plan is the durable handoff; the prompt is the way in, and its next steps start from the step `zenboard plans --card <slug>` names.

## 2. Check the state

```bash
git status --short
git diff --stat
git log --oneline -8
```

- **Sort the files:** this session's (you edited them), other sessions' (they may share this checkout), never (build output, scratchpad, caches). Only this session's go in the prompt.
- **Re-read every file the prompt will name.** A path that isn't where you remember is a caught mistake; fix it.
- **Re-run the checks** the prompt will cite ("42 tests pass", "`data.csv` unchanged"). Cite only output from this run. Anything else is marked "not re-checked".
- **Background agents or servers still running:** name them, or stop them. Never report a result that hasn't arrived.

## 3. Write the prompt

Use this shape. Leave out a section with nothing in it.

```
<Goal: one or two sentences, what the next session builds or decides, and why.>

Read first: <plan or main file>, then <CLAUDE.md files and others, in order>.

Done (uncommitted unless a commit is named):
- <what exists now, with the check that proves it>

Decided (don't reopen): <decision, who, date; or "see <plan> Decisions">
Open (ask the user before deciding): <question, with your recommendation>
Dead ends (don't retry): <what was tried, why it failed>

Next, in order, each with its check:
1. <step> Check: <command and the expected result>
2. ...

Rules: <only the traps this work hits that its files don't already say>
When done: report what each check printed, and anything that didn't go as expected.
```

- **Length:** under about 60 lines. If it needs more, the detail belongs in the plan, and the prompt points there.
- **Concrete:** paths, commands, numbers and expected outputs, not "the usual checks".
- **Self-contained:** the next session can't see this chat. No "as discussed" or "the file from before".
- **No secrets,** no personal data beyond what the repo already holds. Cards are usually committed.

## 4. Deliver it

1. Print the prompt in one code block.
2. On macOS, copy it to the clipboard: write it to a file in the scratchpad, then `pbcopy < <file>`, and say it's on the clipboard (elsewhere, skip this).
3. **Keep the card going.** `zenboard which` names this session's card (with none, make one with `zenboard new "<title>"` and attach this session). The prompt's first line is `/card <slug>`, so the next session joins the same card, and the prompt is saved to it with `zenboard handoff <slug> <file>`. A handoff keeps the card open: only a session that ends with `/ship` or `/deploy` moves it to Done.
4. **Start the next session.** Once the prompt is on the card, run `zenboard open <slug> --fresh`: a new terminal opens with a fresh session on `/card <slug>`, which reads the handoff and starts on it, so the user never pastes or clears. Skip it when the user says not to open one, or the goal waits on them first; then say the prompt is on the card (and the clipboard). This session stays open until they close it.
5. Below the block, in two or three lines: whether the next session was started, what was written down in step 1, what's uncommitted (the card itself counts: `zenboard handoff` just wrote it), and anything you couldn't check.

Don't commit or push unless asked. Don't start the next goal's work in this session.

## Suggesting a handoff

When this session shows it's running long (you re-derived something already settled, misremembered a file, or the user says it's getting confused), suggest it once in one sentence: "This session is getting long; want a handoff prompt for a fresh one?" Then wait. Don't write it unasked.
