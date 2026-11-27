# ModelMesh cost benchmark (simulated)

- Prompts: 24 (easy 10, moderate 8, hard 6), sampled uniformly into a stream of 100 requests
- Monte-Carlo trials: 2000 (seed 42); intervals are 2.5th-97.5th percentile across trials
- Pricing: published list prices, USD per 1M tokens; nothing was billed. Output length is a seeded random estimate per task type, identical in every arm
- Routing: real ModelMesh code (`SmartClefStrategy`); decision source per prompt: {'clef': 24}; Artificial Analysis Intelligence Index as the quality metric
- Arm E assumes 20% of requests are exact repeats served from the response cache at $0

## Model pool

| Model | Input $/M | Output $/M | AA index | Output speed (tok/s) |
|---|---|---|---|---|
| claude-opus-5.5 | 4.00 | 20.00 | 58 | 95.8 |
| claude-sonnet-5.5 | 2.00 | 10.00 | 56 | 138.6 |
| claude-haiku-5.5 | 0.10 | 0.50 | 43 | 240.5 |
| gemini-3.8-flash | 0.75 | 3.75 | 41 | n/a |
| gpt-6-luna | 0.10 | 0.50 | 38 | n/a |

## Main result

| Arm | Setup | Quality bar met* | Est. mean gen. time | Est. p95 gen. time | Tokens in / out (per 100 req) | Cost / 100 req | Saving vs A |
|---|---|---|---|---|---|---|---|
| A | Opus 5.5 for every prompt | 100.0% | 4.16 s | 11.67 s | 3.1k / 39.9k | $0.810 ($0.657-$0.966) | 0.0% |
| B | Sonnet 5.5 for every prompt | 100.0% | 2.88 s | 8.06 s | 3.1k / 39.9k | $0.405 ($0.328-$0.483) | 50.0% |
| C | Haiku 5.5 for every prompt | 46.1% | 1.66 s | 4.65 s | 3.1k / 39.9k | $0.020 ($0.016-$0.024) | 97.5% |
| D | ModelMesh smart routing | 100.0% | 3.09 s | 8.33 s | 3.1k / 39.9k | $0.388 ($0.308-$0.469) | 52.0% |
| E | ModelMesh + response cache | 100.0% | 2.48 s | 7.87 s | 2.5k / 31.9k | $0.311 ($0.232-$0.389) | 61.6% |
| O | Oracle routing (reference) | 100.0% | 2.70 s | 8.00 s | 3.1k / 39.9k | $0.349 ($0.269-$0.430) | 56.9% |

\* Proxy, not measured accuracy: share of requests where the chosen model's normalised benchmark score clears a bar derived from hand-labelled difficulty/precision/benefit. Generation time = output tokens / published output speed (+39 ms router call for D/E); network latency and time-to-first-token are not modelled.

## Sensitivity 1: cache hit rate (arm E)

| Repeat rate | Cost / 100 req (E) | Saving vs A | Saving vs D |
|---|---|---|---|
| 0% | $0.388 | 52.0% | 0.0% |
| 10% | $0.350 | 56.8% | 9.9% |
| 20% | $0.311 | 61.6% | 20.0% |
| 30% | $0.272 | 66.4% | 30.0% |
| 40% | $0.233 | 71.2% | 40.0% |

## Sensitivity 2: workload mix (arm A vs D)

| Mix easy/moderate/hard | A cost / 100 | D cost / 100 | D saving vs A | D quality bar met |
|---|---|---|---|---|
| 60 / 30 / 10 (light users) | $0.532 | $0.242 | 54.4% | 100.0% |
| 42 / 33 / 25 (this benchmark) | $0.810 | $0.388 | 52.0% | 100.0% |
| 20 / 30 / 50 (heavy users) | $1.200 | $0.592 | 50.7% | 100.0% |
| 0 / 0 / 100 (all hard) | $1.782 | $0.891 | 50.0% | 100.0% |

## Sensitivity 3: cheap models write longer answers (e.g. reasoning-heavy)

| Output multiplier on cheap-tier models | C cost / 100 | D cost / 100 | D saving vs A |
|---|---|---|---|
| x1 | $0.020 | $0.388 | 52.0% |
| x2 | $0.040 | $0.389 | 51.9% |
| x3 | $0.060 | $0.390 | 51.8% |

## Per-prompt routing (what the router actually chose)

| # | Class | Router bar | Hand-labelled bar | Router pick | Oracle pick | Met | Prompt |
|---|---|---|---|---|---|---|---|
| 1 | easy | 0.00 | 0.00 | claude-haiku-5.5 | claude-haiku-5.5 | yes | Hi |
| 2 | easy | 0.00 | 0.00 | claude-haiku-5.5 | claude-haiku-5.5 | yes | Thanks, that helps! |
| 3 | easy | 0.22 | 0.09 | claude-haiku-5.5 | claude-haiku-5.5 | yes | Reword this email to sound more polite: 'Send me the report by Friday ... |
| 4 | easy | 0.10 | 0.00 | claude-haiku-5.5 | claude-haiku-5.5 | yes | What is the capital of Australia? |
| 5 | easy | 0.23 | 0.09 | claude-haiku-5.5 | claude-haiku-5.5 | yes | Fix the grammar: 'Their going to the meeting tomorow and we has not pr... |
| 6 | easy | 0.14 | 0.02 | claude-haiku-5.5 | claude-haiku-5.5 | yes | Write a two-line thank-you note to a colleague who covered my shift. |
| 7 | easy | 0.26 | 0.16 | claude-sonnet-5.5 | claude-haiku-5.5 | yes | Translate 'The meeting has been moved to 3 pm' into Hindi. |
| 8 | easy | 0.26 | 0.09 | claude-sonnet-5.5 | claude-haiku-5.5 | yes | Summarize in 3 bullet points: our Q3 sales rose 8%, driven by the nort... |
| 9 | easy | 0.16 | 0.04 | claude-haiku-5.5 | claude-haiku-5.5 | yes | Convert 72 degrees Fahrenheit to Celsius. |
| 10 | easy | 0.19 | 0.02 | claude-haiku-5.5 | claude-haiku-5.5 | yes | Suggest five names for our internal expense-tracking tool. |
| 11 | moderate | 0.45 | 0.38 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | Write a Python function that removes duplicate rows from a CSV file ba... |
| 12 | moderate | 0.54 | 0.38 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | Explain the difference between a mutex and a semaphore with a short ex... |
| 13 | moderate | 0.48 | 0.38 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | Write a SQL query to find the top 5 customers by total order value in ... |
| 14 | moderate | 0.59 | 0.38 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | Compare PostgreSQL and MongoDB for a small e-commerce app and recommen... |
| 15 | moderate | 0.41 | 0.31 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | Draft a one-page project status update for the leadership team coverin... |
| 16 | moderate | 0.50 | 0.45 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | Write a regex that validates Indian mobile numbers with an optional +9... |
| 17 | moderate | 0.60 | 0.31 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | Summarize the key trade-offs of microservices versus a monolith for a ... |
| 18 | moderate | 0.45 | 0.24 | claude-sonnet-5.5 | claude-haiku-5.5 | yes | Write a 600-word blog post about remote work productivity. |
| 19 | hard | 0.69 | 0.78 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | My asyncio service deadlocks under load. Two coroutines each hold a lo... |
| 20 | hard | 0.70 | 0.68 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | Prove that the sum of the first n odd numbers is n squared, then gener... |
| 21 | hard | 0.73 | 0.83 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | Design a rate-limiting architecture for a multi-region API gateway han... |
| 22 | hard | 0.74 | 0.68 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | Optimize this O(n^2) function to O(n log n) and prove the complexity: ... |
| 23 | hard | 0.73 | 0.90 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | Review this lock-free queue for race conditions and explain any memory... |
| 24 | hard | 0.71 | 0.68 | claude-sonnet-5.5 | claude-sonnet-5.5 | yes | Derive the gradient of the cross-entropy loss with a softmax output st... |
