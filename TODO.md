# Political debate game with an LLM

> The application itself will be in **French** (interface, prompts and debates).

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

## Status (v0.2.0)

Based on reading the code and running `node --test` (4 tests pass). No real debate was run and the interface was not checked in a browser.

**Done**
- All the points of the design: thesis and three arguments at the opening, `/bilan`, `/vérifie` (also without the accent), and a prompt that forbids switching sides.
- Fact-checker reliability: sources are labelled by domain (official, fact-checking service, other), a second query looks for a refutation, and "Confirmé" and "Faux" are refused without a reliable source. A recognised fact-checking service counts as one, not only a primary source.
- A verdict is shown only if it cites an existing excerpt.
- The OpenCode Go key is no longer read from another project.
- Added since v0.1: observer conversation, streaming replies, optional HTTPS.

### To do (by priority)

1. **Most claims stay unchecked** (Medium)
   - `/vérifie` only covers the last exchange and one fact per side.
   - `/bilan` does not receive the earlier fact-checks, so it cannot tell which claims are still unchecked.
   - Check the important claims in `/bilan` (rollout step 2).
   - Consider a "confront the AI" option: it receives a "Faux" verdict and must answer it.
2. **Tests are partial** (Medium)
   - Covered: official source kept, unreliable source refused, streaming, cut-off stream.
   - Missing: malformed JSON, verdict outside the list, invalid index, stale version.
3. **"Guess first" mode** (rollout step 3): I say whether the claim seems true before seeing the verdict. Probably what would train critical thinking the most.
4. **Loading previews** (Low): show placeholders while something takes time to load.
   - Decided: the debate history, a resumed debate and the model list (not deletion).
   - Decided: also fix the cause, so that the history no longer waits for the model catalog (today one `GET /api` returns both, and a catalog refresh can take up to 6 s).
   - Decided: on failure, a message and a "Réessayer" button, without reloading the page.
   - Accessibility: announce loading to screen readers; any pulsing respects `prefers-reduced-motion`.
   - Left for the implementation: the look of the placeholders (show a proposal first).
   - Depends on: with "Opening to more users", the model list depends on the user's provider and key; loading must cover that change too.
5. **Small animations** (Low): subtle transitions, about 0.2 to 0.3 s.
   - Decided: the light/dark theme switch, opening and closing the observer panel, and moving between home and debate (not the dialogs or new messages).
   - An animation never delays a click or typing. None with `prefers-reduced-motion`, and no transition when the saved theme is applied on page load.
   - Constraints: `[hidden]{display:none!important}` makes exit animations harder; on mobile the observer replaces the debate; no dependency (CSS and browser features).
   - Left for the implementation: the effects (show a proposal first).
6. **Language picker** (Low): a button to choose French or English, for the interface, the model's replies and the prompts.
   - Decided: on first visit, follow the browser (French if it is in French, English otherwise).
   - Decided: each debate keeps its language, including the observer, `/bilan` and fact-checking.
   - Decided: for an English debate, search in English and add reliable English sources.
   - Decided: `/check` and `/review` are added next to `/vérifie` and `/bilan`.
   - Decided: the English idea cards are other subjects, not translations.
   - Added: server error messages need English too; the owner validates the list of English sources, since it decides which "Confirmé" and "Faux" verdicts are accepted.
   - Added: update the French-only rule in `AGENTS.md` and the note at the top of this file.
   - Not decided: the list of reliable English sources, and the subjects of the English cards.
   - Constraints: French text is hard-coded in the pages, scripts and server; `ai.mjs` searches in French and its reliable sources are mostly French and institutional; French verdict labels are stored with debates.

### Minor
- `tailscale whois` runs on every request from another device: cache it for a few seconds.
- `.env`, `public/` and the database paths depend on the launch directory.

### Open question
- Should the opponent see "Faux" verdicts? Today it does not. The answer changes point 1.

## Opening to more users: bring your own AI provider

Anyone should be able to use Tribune with their own AI account, by picking a provider and giving their API key. Today `ai.mjs` only calls OpenCode Go with a key from the environment or `.env`, and `server.mjs` lets in a single Tailscale account that shares one history.

What the owner decided:

- **Hosting:** self-hosting only, with several people using one instance. No central public site.
- **Access:** through Tailscale Funnel, open to everyone.
- **Keys:** each user enters their AI key and Brave key on the site, kept in a cookie. Neither comes from `.env` any more, for the installer too.
- **No Brave key:** the debate and `/bilan` work, fact-checking does not.
- **Providers:** a list offered on the site. Only the installer can add a free URL, in `.env` (local models included).
- **History:** stored on the server, with an anonymous identity per browser. No sharing between devices.
- **Abuse:** caps on debates and requests, and purge of inactive debates.
- **Existing debates:** permanently deleted, without a backup.

What I corrected or added to the owner's plan:

- **Cookie:** set by the server with `HttpOnly`, `Secure` and `SameSite=Strict`, so page scripts cannot read it. Keys are never stored or logged by the server. It needs HTTPS (or `localhost`).
- **Access control:** replace it before enabling Funnel. Funnel forwards requests from the machine itself, and `server.mjs` trusts its own address, so visitors would likely be let in as the owner (read from the code, not tested).
- **Other people's data:** the installer stores strangers' political opinions, which are sensitive data under GDPR. The page must say what is kept and for how long.
- **Rule to change:** `AGENTS.md`, "Keep credentials and provider calls on the server". Calls stay on the server, keys come from the browser.

Not decided:

- The values of the caps and how long a debate stays before being purged.
- The list of providers offered.
- Whether use without Funnel (local, or Tailscale only) stays supported.

Left for the implementation (the owner asked to see a proposal first):

- The design of the key and provider form, and how providers are plugged into `ask()` and `models()`.

What the current design already sets:

- Debates are stored in a `debates` table with no owner column.
- Funnel only listens on ports 443, 8443 and 10000 and is in beta (checked on 2026-12-31); Tribune uses 8768.
- Most providers accept the OpenAI "chat/completions" format already used in `ai.mjs`, with some parameter differences. Anthropic presents its compatibility layer as mainly for testing. Check each provider's documentation before coding.
- "Confirmé" and "Faux" still need a reliable source, whatever the provider.
