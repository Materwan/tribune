# Political debate game with an LLM

> The application itself is in **French or English** (interface, prompts and debates). A first visit follows the browser language.

## Idea

I would like to create a small political game with an LLM. The idea is to have a political debate with an AI on a topic of my choice. I start by choosing the opinion the AI will defend on that topic, then it begins by stating its opinion, and after that it is a discussion: I give my opinion / an idea / an argument / a question / ... and the AI answers while keeping its opinion. The goal is to develop my critical thinking, my political culture and my knowledge of certain subjects.

## Problems and proposed solutions

| # | Priority | Problem | Impact | Proposed solution |
|---|----------|---------|--------|-------------------|
| 1 | Critical | The LLM can invent figures, studies or quotes, especially when defending a side. | I memorise false information while believing I am learning. | Forbid uncertain figures, separate facts from opinions, add a `/vérifie` command. Web search would reduce the risk without removing it. |
| 2 | High | "Keeping its opinion" is not well defined: the AI may give in, or repeat itself without listening. | The debate stops teaching anything. | It keeps its position but acknowledges good arguments and answers mine precisely. |
| 3 | High | No review at the end: debating does not say whether I reasoned well. | Little progress in critical thinking. | A `/bilan` command: my best arguments, my flaws and fallacies, the AI's, and points to check. The AI steps out of its role. |
| 4 | Medium | The position can be too vague ("pro nuclear" can mean many things). | The position drifts during the discussion. | The AI opens with its thesis in one sentence, three arguments and the values behind them. |
| 5 | Medium | The model may defend some positions weakly or caricature them. | The opponent is too easy. | Ask for the strongest version of the side, as its serious defenders would put it. |

## Fact-checker agent (after the first version)

A separate agent that checks the facts and arguments brought by **both sides**, with web access and reliable sources.

### Design

- It defends no position and only sees the claim to check. The opponent does not correct itself.
- Only checkable facts: "nuclear emits little CO2" can be checked, "nuclear is too risky" is partly a judgement.
- Nuanced verdicts: confirmed, false, misleading (true but out of context), debated, not found.
- Each verdict comes with a source and an excerpt I can open myself.
- Sources: primary ones first (INSEE, Eurostat, Légifrance, official reports), then recognised fact-checking services (AFP Factuel, Les Décodeurs). Always show which one was used.

### Risks

- It can be wrong too, e.g. citing a page that does not say what it claims. The verdict helps to check, it does not settle the matter.
- The choice of sources influences the result.
- Searching on every message slows the debate and multiplies calls (cost).
- If everything is checked automatically, I stop asking myself whether it is true.

### Rollout

1. On demand: `/vérifie` on the last exchange.
2. Then: check the important claims in `/bilan`.
3. Optional "guess first" mode: I say whether the claim seems true before seeing the verdict.

## Status (v1.0.0)

`node --test` passes (56 tests). Real debates in French and English were run in Chromium for v0.3.0. The v1.0.0 changes were checked in Chromium with a fake AI, also from the internet through Funnel. Firefox, Safari and a screen reader were not tried.

**Done**
- All the points of the design: thesis and three arguments at the opening, `/bilan`, `/vérifie` (also without the accent), and a prompt that forbids switching sides.
- Fact-checker reliability: sources are labelled by domain (official, fact-checking service, other), a second query looks for a refutation, and "Confirmé" and "Faux" are refused without a reliable source. A recognised fact-checking service counts as one, not only a primary source.
- A verdict is shown only if it cites an existing excerpt.
- The OpenCode Go key is no longer read from another project.
- `/bilan` checks up to two new claims per side and reuses earlier verdicts (rollout step 2).
- Optional "guess first" mode (rollout step 3).
- French/English picker for the interface, the replies and the prompts.
- Added since v0.1: observer conversation, streaming replies, optional HTTPS.

## Opening to more users: bring your own AI provider

Anyone should be able to use Tribune with their own AI account, by picking a provider and giving their API key. When this item was written, `ai.mjs` only called OpenCode Go with a key from the environment or `.env`, and until this item started `server.mjs` let in a single Tailscale account that shared one history.

What the owner decided:

- **Hosting:** self-hosting only, with several people using one instance. No central public site.
- **Access (done, v1.0.0):** through Tailscale Funnel, open to everyone. Tribune gets its own Tailscale device, so its cookies never reach the server’s other services.
- **Keys (done, v1.0.0):** each user enters their AI key and Brave key on the site, kept in a cookie. Neither comes from `.env` any more, for the installer too.
- **No Brave key (done, v1.0.0):** the debate and `/bilan` work. Fact-checking works without a Brave key when the installer hosts SearXNG (this replaces the earlier rule that fact-checking needs a Brave key).
- **Providers (done, v1.0.0):** a list offered on the site. Only the installer can add a free URL, in `.env` (local models included). The AI providers use the OpenAI chat/completions format, and LiteLLM is not used.
- **Search sources (done, v1.0.0):** a fixed list of two, SearXNG and Brave Search. SearXNG is the default source when the installer hosts it. Brave is used with the user's own key. Hosting SearXNG is optional. The two are never queried together and neither falls back to the other: a saved Brave key always wins, and its errors are shown.
- **History (done, v1.0.0):** stored on the server, with an anonymous identity per browser. No sharing between devices.
- **Abuse (done, v1.0.0):** caps on debates and requests, and purge of inactive debates. Per browser: 30 debates, 60 AI requests an hour, 1 at a time. Server: 2,000 debates, 10 AI requests at once. Per IP: 120 AI requests and 120 model lists an hour, 3 AI requests at once, in memory only. Purge after 30 days without activity. Without Funnel (localhost or a tailnet), the same code applies.
- **Existing debates (done, v1.0.0):** permanently deleted, without a backup.

What I corrected or added to the owner's plan:

- **Cookie:** set by the server with `HttpOnly`, `Secure` and `SameSite=Strict`, so page scripts cannot read it. Keys are never stored or logged by the server. It needs HTTPS (or `localhost`).
- **Access control (done, v1.0.0):** the Tailscale account check is removed. Anyone who can reach the port gets their own identity, and `PUBLIC_URL` names the address served through a proxy. Funnel was tried on 2027-01-01 with a fake AI: streaming works, and Tailscale replaces any `X-Forwarded-For` a visitor sends with their real address.
- **Other people's data (done, v1.0.0):** the installer stores strangers' political opinions, which are sensitive data under GDPR. The page must say what is kept and for how long.
- **Rule to change (done, v1.0.0):** `AGENTS.md`, "Keep credentials and provider calls on the server". Calls stay on the server, keys come from the browser.
- **SearXNG has no key.** Whether it is used is set by the installer in `.env`, as for any URL the installer adds.
- **The verdict rule applies to every search source.** "Confirmé" and "Faux" need an official or fact-checking source, and the label comes from the domain of each URL, whether the result came from SearXNG or Brave. Check it on SearXNG results before relying on it.
- **Possible split in two phases:** first the list of AI providers, then the search sources. Each can ship on its own.

Not decided:

- Tavily and Exa: not in this item. A separate item would add them later, each with its own key and source check.

Left for the implementation (the owner asked to see a proposal first):

- The design of the key and provider form, and how providers are plugged into `ask()` and `models()` (done, v1.0.0).
- How the search sources plug into `search()` (done, v1.0.0).
- The SearXNG setup the installer runs (done, v1.0.0): a settings file and one container command.

What the current design already sets:

- Debates are stored in a `debates` table whose `owner` column holds a hash of the browser’s identity cookie.
- Funnel only listens on ports 443, 8443 and 10000 and is in beta (checked on 2026-12-31); Tribune listens on 8768 and Funnel publishes it on 443.
- Most providers accept the OpenAI "chat/completions" format already used in `ai.mjs`, with some parameter differences. Anthropic presents its compatibility layer as mainly for testing. Check each provider's documentation before coding.
- "Confirmé" and "Faux" still need a reliable source, whatever the provider.
- `ai.mjs` `search()` calls Brave Search or SearXNG, and `verify()` throws `noSearch` without either.
- SearXNG returns results only when its JSON output format is enabled. `searxng/settings.yml` does this; fact-checking was tried on a real instance, where results carry about 160 characters of text.
