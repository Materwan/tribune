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
