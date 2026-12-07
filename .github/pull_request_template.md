## What this changes

<!-- One change per pull request. What it does, and why. Link the issue if there is one ("Closes #12"). -->

## How you checked it

<!-- The commands you ran and what they printed, or what you clicked on `npm run demo`. -->

## Checklist

- [ ] `npm test` passes
- [ ] New behavior has a test that fails without it
- [ ] `npm run flow` passes, if this touches `layouts/`, `static/` or `serve.mjs`
- [ ] `static/board.css` is rebuilt (`npm run build:css`) and committed, if this touches `assets/`
- [ ] Docs updated (`README.md`, `docs/board.md`, a skill) if what a user sees or types changed
- [ ] A line under "Unreleased" in `CHANGELOG.md`
- [ ] Nothing here weakens the privacy rules in CONTRIBUTING.md (127.0.0.1 only, Host and Origin checks, no framing, no network calls, no telemetry)
