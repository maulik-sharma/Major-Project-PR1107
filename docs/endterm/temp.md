# How Smart (Clef) routing works

Smart routing ("Clef routing") is what the router does when the strategy is `smart_clef` (or `auto`, which is an alias for it). It works in two halves. First, a small decision model called Clef-flash judges how demanding the prompt is. Then a pure, no-I/O selector picks the cheapest model that is good enough for that level.

## 1. Filtering (before any decision is made)
`Router.route` in `core/routing/router.py`:
- Starts from every enabled candidate, meaning a model plus one endpoint.
- Drops any that can't serve the request: missing capability (vision, tools), context too small, endpoint cooling down after failures, or a bad key.
- On automatic strategies, mock providers are dropped if real ones exist.

## 2. The decision: Clef-flash answers six questions
`DecisionService.get_decision` (`core/routing/smart/decision/service.py`) sends the conversation, cut to fit `max_state_tokens: 2000`, to Clef-flash on Cloudflare Workers AI. The questions come from the rubric in `config/routing.yaml`:

| Question | Answer type |
|---|---|
| `task` | one of: coding, math_reasoning, writing_creative, summarization_extraction, translation_language, analysis_research, agentic_tool_use, chat_general |
| `difficulty` | 0 (trivial) to 4 (expert), with a confidence |
| `precision` | 0 (casual) to 3 (exact) |
| `larger_model_benefit` | 0 (none) to 3 (a small model would likely fail) |
| `needs_reasoning` | probability from 0 to 1 |
| `task_changed` | probability (used only by the stickiness option) |

The answers are validated against the rubric. Several things wrap this call:
- **Decision cache:** the key is provider + model + rubric hash + conversation hash. A repeated conversation reuses the answers at no cost. This is the mid-term decision cache, separate from the response cache.
- **Circuit breaker:** after 3 failures, Clef-flash is skipped for 60 seconds, then one probe request is allowed.
- **Timeout:** 1.5 seconds.
- **Privacy switch:** if `send_prompt_text` is false, no text is sent and the local heuristic answers instead.
- **Fails open (rule 17):** any error, timeout, invalid output, missing credentials or open breaker means the local heuristic (`decision/heuristic.py`) answers the same questions with keyword rules. The turn is logged with `decision_source=heuristic_fallback`. Smart routing never fails a chat because Clef-flash is down.

## 3. From answers to a "need" and a "bar"
`compute_need` in `smart/scoring.py`:

```
need = w_d·(difficulty/4) + w_p·(precision/3) + w_b·(benefit/3)
       + bias + uncertainty_k·(1 − difficulty_confidence)·scale
bar  = need − slack
```

The weights are 0.45, 0.20 and 0.30, rescaled to sum to 1, so 0.474, 0.211 and 0.316. Other settings: `uncertainty_k` is 0.15 and `slack` is 0.1. The bias comes from the profile: frugal −0.15, balanced 0, quality +0.15. The uncertainty term means that when Clef-flash is unsure how hard a prompt is, the need is nudged up, which is the safe direction.

Two worked examples with the default settings:
- **A greeting** (all scores 0): need is about 0.00 and the bar is 0, so every model qualifies.
- **A hard debugging request** (difficulty 3, precision 2, benefit 2, confidence 0.8): 0.355 + 0.140 + 0.211 + 0.03 gives a need of about 0.74 and a bar of about 0.64.

## 4. Scoring the candidates
`select_smart_candidate` in `smart/selector.py`:
1. **Pool:** keep models that are routable, accept this task, and pass `pool.include`/`exclude`. `mock-*` is excluded by default.
2. **One metric per task:** `metric_by_task` lists preferences. For example, coding uses `arena_coding`, then `coding`, then `intelligence`. The first metric that at least 75% of scored models have (`min_metric_coverage`) is used for the whole pool. Metrics are never mixed. The scores come from the Artificial Analysis and LMArena snapshots in SQLite.
3. **Unscored models are excluded** (`unscored_policy: exclude`). The alternative setting, `tier_default`, estimates their score from their tier.
4. **Normalise:** `q = (score − min) / (max − min)` within this pool. The strongest model always gets q = 1 and the weakest q = 0.

## 5. Picking the model
- **Admitted** means q is at or above the bar.
- If `needs_reasoning` is at least 0.5 and some admitted models have the `reasoning` capability, only those are kept as the first choice.
- **The cheapest admitted candidate wins.** Cost is the estimated input and output tokens times the endpoint's configured prices. Ties, such as several free models, go to the higher q.
- **Fallback chain:** other endpoints of the same model, then the other admitted models from cheapest up, then the models below the bar from strongest down. The engine works through this chain if the chosen endpoint fails.
- If no model has a score at all, it falls back to cheapest-first and shows a notice.
- **Stickiness** (off by default) keeps a conversation on its previous model unless the topic changed or the new pick is 4× cheaper.

Everything is recorded in the routing log and shown in the message footer: need, bar, q, task, metric used, decision source and the reason text. An example reason is "Smart routed to X (need=0.74, bar=0.64, q=0.81, task=coding, source=clef)".

## A side effect worth knowing
Because q is min-max normalised within the pool, **the bar is relative to the models you currently have enabled.** If you add a very weak model, every other model's q rises and more of them clear a given bar. If you add a very strong one, the others' q falls. The same prompt can therefore route differently after a pool change, even though nothing about the prompt changed. This would be a good question to be ready for in the review.

Model scores: Artificial Analysis
