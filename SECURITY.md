# Security

## Supported versions

Zenboard is at 0.x. Only the latest release gets fixes, so update before you report.

| Version | Supported |
|---|---|
| Latest 0.x | Yes |
| Older | No |

## What the board defends against

Zenboard is a server on your own machine. It reads your Claude Code session files and can open a terminal running `claude`. That makes it worth attacking from the one place an attacker can reach it: a web page open in your browser.

The board defends against:

- **Cross-site requests (CSRF).** A page on another site can't press the board's buttons. Every write must carry the board's own Origin.
- **DNS rebinding.** A domain pointed at 127.0.0.1 gets nothing. The server answers only requests whose Host is `localhost:<port>` or `127.0.0.1:<port>`.
- **Framing (clickjacking).** No other site can put the board in a frame and steer your clicks.
- **Network exposure.** The server listens on 127.0.0.1 only, so other machines on your network can't reach it.
- **Commands from requests.** The command a card's Open key runs is built only from a session id the card already holds or a checked card slug, never from text in the request.
- **Outside content in notes.** Card notes are Markdown with raw HTML and attribute blocks turned off, so a note can't add tags, scripts or htmx attributes to the page. On top of that, a strict Content-Security-Policy (`default-src 'self'`, `script-src 'self'`, `connect-src 'self'`, no `unsafe-eval`) means that even a note that got past the escaping couldn't load code or send a card anywhere. htmx runs with eval turned off.
- **A hostile repo board.** A repo you clone can carry a `.board/` folder. Its cards and labels are only displayed. Its `terminal.yaml` is never read, because the command the Open key runs comes only from your own config (`~/.zenboard/data/` or `~/.config/zenboard/`). A card's `project:` folder must be absolute, real, and free of control characters before Open starts anything in it.
- **Prompt injection through cards.** Prioritize and Consolidate send card titles to `claude -p` with every tool, MCP server and setting turned off. The worst a hostile title can do is skew a ranking, and the answer is checked against the cards that exist before it's saved.

Every item above has a test in `test/`.

Out of scope: anyone who can already run code or read files as you on your machine. They can read your session files directly, so the board has nothing extra to protect from them. The same goes for the contents of your cards. They're plain files, so keep secrets out of them.

## Reporting a vulnerability

Please don't open a public issue. Use GitHub's private vulnerability reporting instead: go to the [Security tab](https://github.com/gabrieljoel/gabezen-board/security) and click **Report a vulnerability**. Include what you did, what happened, and the version (`zenboard --version`).

## What happens next

- I'll confirm I got it within a week.
- If it's real, I'll fix it, add a test that would have caught it, and release a new version. I'll tell you before it goes out.
- The advisory goes public with the release, and you get credit unless you'd rather not.
