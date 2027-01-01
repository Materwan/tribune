# Changelog

## v1.0.0 — 2027-01-01

Tribune can now be shared: each person uses their own AI provider and key, and has a private history.

**Breaking changes when upgrading from v0.3.0 or earlier**

- **All saved debates are permanently deleted** at the first start, without a backup. They were shared by everyone and belong to no browser. To keep a copy, save `tribune.db` first.
- Each user brings their own AI and Brave Search keys, kept in a cookie. `OPENCODE_API_KEY` and `BRAVE_API_KEY` are no longer read, even for the installer. The server never stores or logs keys.
- The single-account Tailscale check and the `OWNER` variable are removed. Anyone who can reach the port can use Tribune.
- Debates with no reply or guess for 30 days are permanently deleted.

**Added**

- Add a key form on the site, opened by the key button in the header: choose a provider and save or forget your keys. On narrow screens the history button shows its icon only.
- Add OpenAI, Mistral, OpenRouter, Groq and DeepSeek as providers next to OpenCode Go, and optional `PROVIDER_URL` and `PROVIDER_NAME` variables for another OpenAI-compatible provider, such as a local model.
- Add SearXNG, hosted by the installer, as a second search source: set `SEARXNG_URL` to offer fact-checking to users without a Brave Search key. A saved Brave key always wins, with no fallback.
- Give each browser its own private history, identified by an `HttpOnly`, `Secure`, `SameSite=Strict` cookie that lasts 30 days from its last use. The database stores only a hash of it.
- Add fixed caps: 30 saved debates, 60 AI requests an hour and one at a time per browser; 2,000 debates and 10 AI requests at once on the server; 120 AI requests and 120 model lists an hour and 3 AI requests at once per IP address, kept in memory only.
- Tell users in the key dialog and the help page what is stored, who can read it and for how long.
- Add a `PUBLIC_URL` variable for serving the site behind a proxy, and a guide to open it to the internet with Tailscale Funnel, on a Tailscale device of its own.
- Add the MIT licence and a security policy.

**Changed**

- Empty the message box as soon as a message is sent, and give the text back if the reply fails.
- Report a model list that cannot be loaded as an error instead of replacing it with a built-in model.

## v0.3.0 — 2026-12-31

- Count AP fact-check articles (`apnews.com/article/fact-check-…`) as a fact-checking source in English debates.
- Add a French/English picker in the header. A first visit follows the browser language and the choice is remembered. The idea cards are now global subjects, different in each language.
- Add English debates: a debate keeps its language for replies, the observer, `/bilan` and fact-checking, which searches in English with added UK and US reliable sources. Server error messages exist in English, and `/check` and `/review` work like `/vérifie` and `/bilan`.
- Add an optional "guess first" mode (**Deviner avant de voir**) in the observer: answer whether a claim is true before seeing its verdict and sources. Answers are saved with the debate, and unanswered verdicts are withheld from `/bilan` and observer prompts.
- `/bilan` now checks up to two important unchecked claims per side across the whole debate, takes earlier verdicts into account, and shows the new checks under the review. If checking fails, the review is still produced and says so. The AI opponent still sees no verdicts.
- Fix a crash when the fact-checker returns JSON without a list of claims.
- Add short transitions for the theme switch, the observer panel, and moving between home and debate. Browsers without the View Transitions API, and reduced motion, switch instantly.
- Show placeholders while the history, a resumed debate and the model list load, with a retry button on failure. The history no longer waits for the model catalog, now served by `GET /api/models`.
- Add tests for malformed fact-checker replies, unknown verdicts, invalid evidence indices and stale debate versions.
- Cache Tailscale access checks for 5 seconds, find `.env`, `public/` and the database from the project folder, and add a `PORT` variable.

## v0.2.0 — 2026-12-28

- Stream debate and observer replies as they are generated.
- Add an observer conversation for questions, research, sources, fact-checking, and debate reviews, with visible search activity and saved history.
- Add a collapsible observer tab, a default dark theme with a theme switch, a sticky footer, and a favicon.
- Fix HTTPS origin validation for debate requests.

## v0.1.1 — 2026-12-27

- Added optional HTTPS via `TLS_CERT` and `TLS_KEY`. The example systemd service now uses a Tailscale MagicDNS hostname and certificate. Local development defaults to HTTP.
- Improved `/vérifie` to search for evidence that supports and contradicts each claim and label sources by type. The **Confirmé** and **Faux** verdicts now require a cited official or fact-checking source. With insufficient evidence, the verdict is **Introuvable**.
- Removed the `../llm_api/.env` fallback for the OpenCode Go API key. Set `OPENCODE_API_KEY` in the process environment or the project’s `.env`.
- Added contributor guidelines and automated tests for fact-check verdicts.

## v0.1 — 2026-12-21

- Released Tribune, a French-language political debate game. Choose a topic and a position for the AI to defend, then challenge its arguments. You can switch OpenCode Go models during a debate.
- Added `/vérifie` to check factual claims from both sides with Brave Search and `/bilan` to review arguments, weaknesses, and possible fallacies.
- Added SQLite-backed debate history so players can resume saved debates from authorized devices.
- Included an optional systemd user service for private access over Tailscale.
