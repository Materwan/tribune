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

## Review of v0.1

Review of the code (`server.mjs`, `ai.mjs`, `public/app.js`, README, AGENTS.md). Only syntax was checked: no real debate was run, to avoid using quota and sending data. `index.html`, `style.css` and `art.js` were not read in detail.

**Verdict:** a clean v0.1, faithful to the design above and small (about 350 lines, no dependencies). The main thing to improve is the reliability of the fact-checker verdicts: it is problem #1 of the design, and a verdict can look more certain than it is.

**What works**
- All the points of the design are covered: thesis and three arguments at the opening, `/bilan`, `/vérifie`, and a prompt that forbids switching sides (`ai.mjs:44`).
- Verdicts are traceable: a verdict is shown only if it cites an existing excerpt, otherwise it becomes "Introuvable" (`ai.mjs:70-73`).
- The opponent does not see the fact-checks, so it is not influenced by them.
- Access is well protected: `Host` and `Origin` checks, Tailscale check, CSP, `textContent` rendering, request size limit, version check between devices.
- Secrets stay out of the repository (`.env`, database and `tribune.service` are git-ignored), and the README is honest about the limits.

### To fix (by priority)

1. **A verdict can look more reliable than it is** (High)
   - Problem: a single query, built from the claim itself (`ai.mjs:63`), feeds a judgement on 650-character excerpts (`ai.mjs:58`). The model is only *asked* to prefer primary sources (`ai.mjs:70`); nothing enforces a reliable domain.
   - Impact: a false but widespread claim can come out "Confirmé" with a blog excerpt, and I remember it as verified.
   - Fix: classify each source by domain (primary, fact-checking service, other) and display it. Refuse "Confirmé" and "Faux" without a primary source (use something like "not confirmed by a reliable source"). Add a second query looking for the refutation.
2. **Most claims stay unchecked** (Medium)
   - Problem: `/vérifie` only covers the last exchange and one fact per side (`ai.mjs:43`). Since the opponent does not see verdicts, it can repeat a refuted fact.
   - Impact: I may believe a debate was checked when most facts were not.
   - Fix: make `/bilan` list the unchecked facts (already in its prompt). Consider a "confront the AI" option: it receives a "Faux" verdict and must answer it.
3. **No tests on the fragile parts** (Medium)
   - Problem: AGENTS.md states there is no test suite. The parsing of the model's JSON (`ai.mjs:48-52`), verdict validation and the server protections (`pending`, `version`) are never exercised.
   - Impact: a model change or a format change can break fact-checking silently.
   - Fix: 3 or 4 `node --test` tests with a stubbed `fetch`: malformed JSON, verdict outside the list, invalid index, stale version.
4. **OpenCode key read from another project** (Low)
   - Problem: `ai.mjs:24` falls back to `../llm_api/.env`. The local `.env` has no `OPENCODE_API_KEY`, and that file exists and is group-readable (`-rw-rw-r--`), so the key most likely comes from there.
   - Impact: the service depends on a folder outside the repository and breaks without a clear message if it moves. A group-readable key is also a risk.
   - Fix: copy the key into Tribune's own `.env` (already `chmod 600`), remove the fallback line, and `chmod 600` the other file.

### Minor
- `/verifie` without the accent does not clear the input box (`app.js:107` compares `/vérifie` with what was typed).
- `tailscale whois` runs on every request (`server.mjs:19`): cache it for a few seconds.
- `.env`, `public/` and the database paths depend on the launch directory.

### Open questions
- Should the opponent see "Faux" verdicts? It changes the answer to point 2.
- The "guess first" mode is still to do: it is probably what would train critical thinking the most.
