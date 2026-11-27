"""Simulated cost benchmark: ModelMesh smart routing vs. calling one model directly.

Why a simulation?  Running the same prompts through Opus / Sonnet / Haiku for
real costs money.  Instead, this script:

* runs the REAL ModelMesh decision + routing code (heuristic decision provider,
  ``SmartClefStrategy.rank``, need/bar maths, selector) on a fixed set of 24
  prompts, so the routing choices are the ones the project would really make;
* ESTIMATES the output length of each answer (seeded random draw per task type,
  identical for every arm, so the comparison is paired);
* prices every request at published LIST prices (nothing is billed).

Arms
----
A  Everyone on the flagship        always Claude Opus 5.5
B  Everyone on the mid model       always Claude Sonnet 5.5
C  Everyone on the cheapest model  always Claude Haiku 5.5
D  ModelMesh smart routing         router picks per prompt (no cache)
E  ModelMesh + response cache      D, with an ASSUMED share of exact repeats
O  Oracle (reference only)         cheapest model that clears a hand-labelled bar

"Quality bar met" is a PROXY, not measured accuracy: each prompt carries a
hand-labelled (difficulty, precision, benefit) triple, which is turned into a
quality bar with the project's own formula.  A request counts as met if the
chosen model's normalised benchmark score q is at or above that bar.

Usage::

    python scripts/router_cost_benchmark.py                 # defaults
    python scripts/router_cost_benchmark.py --trials 5000 --cache-hit-rate 0.3
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np

REPO_ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = REPO_ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from modelmesh.core.config.routing_config import load_routing_config  # noqa: E402
from modelmesh.core.cost import estimate_tokens  # noqa: E402
from modelmesh.core.routing.smart.decision.base import DecisionRequest  # noqa: E402
from modelmesh.core.routing.smart.decision.cloudflare import CloudflareDecisionAdapter  # noqa: E402
from modelmesh.core.routing.smart.decision.heuristic import HeuristicDecisionProvider  # noqa: E402
from modelmesh.core.routing.smart.rubric import build_rubric_questions  # noqa: E402
from modelmesh.core.routing.smart.state_builder import build_decision_state  # noqa: E402
from modelmesh.core.routing.smart.scoring import compute_bar, compute_need  # noqa: E402
from modelmesh.core.routing.smart.selector import select_smart_candidate  # noqa: E402
from modelmesh.core.routing.smart.strategy import SmartClefStrategy  # noqa: E402
from modelmesh.core.scores.snapshots import resolve_effective_scores  # noqa: E402
from modelmesh.core.types import (  # noqa: E402
    Candidate,
    ChatRequest,
    EndpointConfig,
    Message,
    ModelConfig,
    ModelScoresConfig,
    ManualScoresConfig,
    ProviderConfig,
)

# --------------------------------------------------------------------------- #
# 1. Model pool: list prices (USD / 1M tokens) and Artificial Analysis
#    Intelligence Index, as published in Sept-Oct 2026.  Edit freely.
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class PoolModel:
    id: str
    provider: str
    price_in: float
    price_out: float
    aa_index: float
    tokens_per_s: Optional[float]  # output speed for the latency estimate
    cheap_tier: bool = False  # gets the "verbose cheap model" stress multiplier


POOL: List[PoolModel] = [
    PoolModel("claude-opus-5.5", "anthropic", 4.00, 20.00, 58.0, 95.8),
    PoolModel("claude-sonnet-5.5", "anthropic", 2.00, 10.00, 56.0, 138.6),
    PoolModel("claude-haiku-5.5", "anthropic", 0.10, 0.50, 43.0, 240.5, True),
    PoolModel("gemini-3.8-flash", "gemini", 0.75, 3.75, 41.0, None, True),
    PoolModel("gpt-6-luna", "openai", 0.10, 0.50, 38.0, None, True),
]
BY_ID = {m.id: m for m in POOL}

FLAGSHIP, MID, CHEAP = "claude-opus-5.5", "claude-sonnet-5.5", "claude-haiku-5.5"

ROUTER_OVERHEAD_S = 0.039  # Clef-flash median decision latency (project slide)
CACHE_HIT_S = 0.0001  # measured exact-hit latency in results/cache_eval.md (~0.1 ms)


def build_candidates() -> List[Candidate]:
    out: List[Candidate] = []
    for m in POOL:
        model = ModelConfig(
            id=m.id,
            display_name=m.id,
            capabilities=["streaming", "reasoning"],
            scores=ModelScoresConfig(manual=ManualScoresConfig(intelligence=m.aa_index)),
        )
        ep = EndpointConfig(
            id=f"{m.id}@{m.provider}",
            provider=m.provider,
            api_model=m.id,
            price_in_per_mtok=m.price_in,
            price_out_per_mtok=m.price_out,
        )
        out.append(Candidate.resolve(model=model, endpoint=ep, provider=ProviderConfig(id=m.provider, protocol="mock")))
    return out


# --------------------------------------------------------------------------- #
# 2. The 24-prompt workload.  Hand labels (diff 0-4, prec 0-3, benefit 0-3) are
#    OUR judgement of what a prompt really needs; they are independent of the
#    heuristic router.  out = (low, high) plausible answer length in tokens.
# --------------------------------------------------------------------------- #

_CODE_DEADLOCK = (
    "My asyncio service deadlocks under load. Two coroutines each hold a lock and then await a queue the other "
    "one drains:\n```python\nasync def a():\n    async with lock_a:\n        await q.put(1)\n        async with lock_b:\n"
    "            ...\nasync def b():\n    async with lock_b:\n        await q.get()\n        async with lock_a:\n"
    "            ...\n```\nFind the root cause and give a fix that does not hurt throughput."
)
_CODE_QUADRATIC = (
    "Optimize this O(n^2) function to O(n log n) and prove the complexity:\n```python\ndef pairs(xs, t):\n"
    "    return [(a, b) for a in xs for b in xs if a + b == t]\n```"
)
_CODE_LOCKFREE = (
    "Review this lock-free queue for race conditions and explain any memory-ordering bugs:\n```cpp\n"
    "void push(Node* n) {\n  Node* t = tail.load(std::memory_order_relaxed);\n  n->next.store(nullptr);\n"
    "  t->next.store(n, std::memory_order_relaxed);\n  tail.store(n, std::memory_order_relaxed);\n}\n```"
)

PROMPTS: List[Dict[str, Any]] = [
    # ---- easy / everyday (10) -------------------------------------------------
    dict(id=1, cls="easy", text="Hi", gold=(0, 0, 0), out=(10, 40)),
    dict(id=2, cls="easy", text="Thanks, that helps!", gold=(0, 0, 0), out=(10, 30)),
    dict(id=3, cls="easy", text="Reword this email to sound more polite: 'Send me the report by Friday or I will escalate.'", gold=(1, 1, 0), out=(60, 150)),
    dict(id=4, cls="easy", text="What is the capital of Australia?", gold=(0, 1, 0), out=(10, 40)),
    dict(id=5, cls="easy", text="Fix the grammar: 'Their going to the meeting tomorow and we has not prepared'", gold=(1, 1, 0), out=(30, 80)),
    dict(id=6, cls="easy", text="Write a two-line thank-you note to a colleague who covered my shift.", gold=(1, 0, 0), out=(40, 100)),
    dict(id=7, cls="easy", text="Translate 'The meeting has been moved to 3 pm' into Hindi.", gold=(1, 2, 0), out=(20, 60)),
    dict(id=8, cls="easy", text="Summarize in 3 bullet points: our Q3 sales rose 8%, driven by the north region, while costs grew 3% due to logistics and the support backlog doubled after the product launch.", gold=(1, 1, 0), out=(60, 120)),
    dict(id=9, cls="easy", text="Convert 72 degrees Fahrenheit to Celsius.", gold=(0, 2, 0), out=(15, 50)),
    dict(id=10, cls="easy", text="Suggest five names for our internal expense-tracking tool.", gold=(1, 0, 0), out=(40, 100)),
    # ---- moderate (8) ---------------------------------------------------------
    dict(id=11, cls="moderate", text="Write a Python function that removes duplicate rows from a CSV file based on the email column.", gold=(2, 2, 1), out=(250, 500)),
    dict(id=12, cls="moderate", text="Explain the difference between a mutex and a semaphore with a short example.", gold=(2, 2, 1), out=(300, 600)),
    dict(id=13, cls="moderate", text="Write a SQL query to find the top 5 customers by total order value in the last 90 days.", gold=(2, 2, 1), out=(150, 350)),
    dict(id=14, cls="moderate", text="Compare PostgreSQL and MongoDB for a small e-commerce app and recommend one.", gold=(2, 2, 1), out=(400, 800)),
    dict(id=15, cls="moderate", text="Draft a one-page project status update for the leadership team covering delays in the payments integration and the revised launch date.", gold=(2, 1, 1), out=(350, 700)),
    dict(id=16, cls="moderate", text="Write a regex that validates Indian mobile numbers with an optional +91 prefix and explain each part.", gold=(2, 3, 1), out=(200, 450)),
    dict(id=17, cls="moderate", text="Summarize the key trade-offs of microservices versus a monolith for a team of six engineers.", gold=(2, 1, 1), out=(400, 700)),
    dict(id=18, cls="moderate", text="Write a 600-word blog post about remote work productivity.", gold=(2, 0, 1), out=(700, 1000)),
    # ---- hard (6) -------------------------------------------------------------
    dict(id=19, cls="hard", text=_CODE_DEADLOCK, gold=(3, 3, 3), out=(600, 1400)),
    dict(id=20, cls="hard", text="Prove that the sum of the first n odd numbers is n squared, then generalise to a proof about the sum of any arithmetic progression.", gold=(3, 3, 2), out=(400, 900)),
    dict(id=21, cls="hard", text="Design a rate-limiting architecture for a multi-region API gateway handling 50k requests per second. Evaluate token bucket versus sliding window, consistency trade-offs and failure modes.", gold=(4, 2, 3), out=(900, 1600)),
    dict(id=22, cls="hard", text=_CODE_QUADRATIC, gold=(3, 3, 2), out=(500, 1000)),
    dict(id=23, cls="hard", text=_CODE_LOCKFREE, gold=(4, 3, 3), out=(700, 1400)),
    dict(id=24, cls="hard", text="Derive the gradient of the cross-entropy loss with a softmax output step by step and show why it simplifies to p minus y.", gold=(3, 3, 2), out=(500, 900)),
]
CLASSES = ("easy", "moderate", "hard")


# --------------------------------------------------------------------------- #
# 3. Routing with the REAL project code
# --------------------------------------------------------------------------- #


def route_prompts(cands: List[Candidate], decision_mode: str = "heuristic") -> List[Dict[str, Any]]:
    """decision_mode: 'heuristic' (offline) or 'clef' (live Cloudflare Clef-flash, heuristic on failure)."""
    cfg = load_routing_config()
    strategy = SmartClefStrategy(config=cfg)  # no snapshot: scores come from manual overrides
    provider = HeuristicDecisionProvider()
    rubric_questions = build_rubric_questions(cfg.rubric)
    rows: List[Dict[str, Any]] = []
    clef = None
    if decision_mode == "clef":
        pcfg = next(pc for pc in cfg.decision.providers if pc.id == cfg.decision.active)
        clef = (CloudflareDecisionAdapter.from_config(pcfg), pcfg)
        if not (clef[0].account_id and clef[0].auth_token):
            raise SystemExit("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AUTH_TOKEN (env vars or .env) for --decision clef")

    for p in PROMPTS:
        req = ChatRequest(messages=[Message.from_text("user", p["text"])], temperature=0.0)

        # Decision (what Clef-flash would answer; here the local heuristic fallback)
        error = None
        if clef is not None:
            adapter, pcfg = clef
            msgs = req.messages
            state_text, _ = build_decision_state(messages=msgs, max_tokens=cfg.decision.max_state_tokens, tools_enabled=False, tools_count=0)
            try:
                dec = adapter.decide(DecisionRequest(state=state_text, questions=rubric_questions, timeout_s=cfg.decision.timeout_s,
                                                     model=pcfg.model, provider_id=pcfg.id))
            except Exception as exc:  # same fail-open behaviour as DecisionService
                error = str(exc)
                dec = provider.decide(DecisionRequest(state=p["text"], questions=rubric_questions, latest_text=p["text"]))
                dec.source = "heuristic_fallback"
        else:
            dec = provider.decide(DecisionRequest(state=p["text"], questions=rubric_questions, latest_text=p["text"]))
        features = {"smart_decision": {"answers": dec.answers, "source": dec.source, "latency_ms": dec.latency_ms}}
        ranked = strategy.rank(cands, req, features)
        chosen = ranked.chosen_candidate.model_id
        meta = ranked.request_features

        # Oracle: same selector, but fed our hand labels instead of the router's guess.
        d, pr, b = p["gold"]
        gold_answers = {
            "difficulty": {"score": d, "confidence": 1.0},
            "precision": {"score": pr},
            "larger_model_benefit": {"score": b},
        }
        g_need = compute_need(gold_answers, cfg.need, bias_override=0.0)
        g_bar = compute_bar(g_need, cfg.need.slack)
        eff = {c.model_id: resolve_effective_scores(c.model_config) for c in cands}
        oracle, _, ometa = select_smart_candidate(
            candidates=cands, effective_scores=eff, metric="intelligence", need=g_need, bar=g_bar,
            pool_exclude=cfg.pool.exclude, min_coverage=cfg.min_metric_coverage,
        )
        q = ometa["q_scores"]

        rows.append(dict(
            id=p["id"], cls=p["cls"], text=p["text"], heuristic_task=meta["task"], decision_source=dec.source, decision_latency_ms=dec.latency_ms, decision_error=error,
            decision_answers=dec.answers,
            router_need=round(meta["need"], 3), router_bar=round(meta["bar"], 3),
            gold_need=round(g_need, 3), gold_bar=round(g_bar, 3),
            router_model=chosen, oracle_model=oracle.model_id, q=q,
            in_tokens=estimate_tokens(p["text"]) + 4,  # project's own estimator + message framing
        ))
    return rows


# --------------------------------------------------------------------------- #
# 4. Monte-Carlo cost / latency simulation
# --------------------------------------------------------------------------- #

ARMS = [
    ("A", "Opus 5.5 for every prompt"),
    ("B", "Sonnet 5.5 for every prompt"),
    ("C", "Haiku 5.5 for every prompt"),
    ("D", "ModelMesh smart routing"),
    ("E", "ModelMesh + response cache"),
    ("O", "Oracle routing (reference)"),
]


def assignment(rows: List[Dict[str, Any]]) -> Dict[str, List[str]]:
    return {
        "A": [FLAGSHIP] * len(rows),
        "B": [MID] * len(rows),
        "C": [CHEAP] * len(rows),
        "D": [r["router_model"] for r in rows],
        "E": [r["router_model"] for r in rows],
        "O": [r["oracle_model"] for r in rows],
    }


def simulate(
    rows: List[Dict[str, Any]],
    trials: int,
    n_req: int,
    cache_hit_rate: float,
    seed: int,
    weights: Optional[Sequence[float]] = None,
    cheap_verbosity: float = 1.0,
    router_overhead_s: float = ROUTER_OVERHEAD_S,
) -> Dict[str, Dict[str, Any]]:
    rng = np.random.default_rng(seed)
    n = len(rows)
    w = np.asarray(weights if weights is not None else [1.0] * n, dtype=float)
    w = w / w.sum()
    assign = assignment(rows)
    in_tok = np.array([r["in_tokens"] for r in rows], dtype=float)
    lo = np.array([p["out"][0] for p in PROMPTS], dtype=float)
    hi = np.array([p["out"][1] for p in PROMPTS], dtype=float)
    mu = np.log(np.sqrt(lo * hi))
    sigma = np.log(hi / lo) / (2 * 1.2816)  # lo / hi ~ 10th / 90th percentile
    q_ok = {arm: np.array([r["q"][m] >= r["gold_bar"] for r, m in zip(rows, assign[arm])], dtype=float) for arm in assign}

    acc: Dict[str, Dict[str, List[float]]] = {a: {k: [] for k in ("cost", "tin", "tout", "lat_mean", "lat_p95", "quality")} for a, _ in ARMS}
    for _ in range(trials):
        idx = rng.choice(n, size=n_req, p=w)  # the request stream
        base_out = np.clip(rng.lognormal(mu[idx], sigma[idx]), lo[idx] / 2, hi[idx] * 2)  # same answer length in every arm
        hits = rng.random(n_req) < cache_hit_rate  # which requests are exact repeats (arm E)
        for arm, _label in ARMS:
            models = [BY_ID[assign[arm][i]] for i in idx]
            mult = np.array([cheap_verbosity if m.cheap_tier else 1.0 for m in models])
            out = base_out * mult
            p_in = np.array([m.price_in for m in models])
            p_out = np.array([m.price_out for m in models])
            billed = ~hits if arm == "E" else np.ones(n_req, bool)
            cost = ((in_tok[idx] * p_in + out * p_out) / 1e6) * billed
            lat = np.zeros(n_req)
            for j, m in enumerate(models):
                if not billed[j]:
                    lat[j] = CACHE_HIT_S
                    continue
                if m.tokens_per_s is None:
                    raise RuntimeError(f"No speed figure for {m.id}; add tokens_per_s to POOL.")
                lat[j] = out[j] / m.tokens_per_s + (router_overhead_s if arm in ("D", "E") else 0.0)
            a = acc[arm]
            a["cost"].append(cost.sum())
            a["tin"].append((in_tok[idx] * billed).sum())
            a["tout"].append((out * billed).sum())
            a["lat_mean"].append(lat.mean())
            a["lat_p95"].append(np.percentile(lat, 95))
            a["quality"].append(q_ok[arm][idx].mean())

    summary: Dict[str, Dict[str, Any]] = {}
    for arm, label in ARMS:
        a = acc[arm]
        c = np.array(a["cost"])
        summary[arm] = dict(
            label=label, cost_mean=float(c.mean()), cost_lo=float(np.percentile(c, 2.5)), cost_hi=float(np.percentile(c, 97.5)),
            tokens_in=float(np.mean(a["tin"])), tokens_out=float(np.mean(a["tout"])),
            lat_mean=float(np.mean(a["lat_mean"])), lat_p95=float(np.mean(a["lat_p95"])),
            quality=float(np.mean(a["quality"])),
        )
    base = summary["A"]["cost_mean"]
    for arm in summary:
        summary[arm]["saving_vs_A"] = 1 - summary[arm]["cost_mean"] / base
    return summary


# --------------------------------------------------------------------------- #
# 5. Reporting
# --------------------------------------------------------------------------- #


def fmt_tok(x: float) -> str:
    return f"{x / 1000:.1f}k"


def render_markdown(args: argparse.Namespace, rows, main, sens_cache, sens_mix, sens_verb) -> str:
    L: List[str] = []
    L.append("# ModelMesh cost benchmark (simulated)\n")
    L.append(f"- Prompts: {len(PROMPTS)} (easy {sum(p['cls']=='easy' for p in PROMPTS)}, moderate {sum(p['cls']=='moderate' for p in PROMPTS)}, hard {sum(p['cls']=='hard' for p in PROMPTS)}), sampled uniformly into a stream of {args.requests} requests")
    L.append(f"- Monte-Carlo trials: {args.trials} (seed {args.seed}); intervals are 2.5th-97.5th percentile across trials")
    L.append("- Pricing: published list prices, USD per 1M tokens; nothing was billed. Output length is a seeded random estimate per task type, identical in every arm")
    srcs = {src: sum(r["decision_source"] == src for r in rows) for src in sorted({r["decision_source"] for r in rows})}
    L.append(f"- Routing: real ModelMesh code (`SmartClefStrategy`); decision source per prompt: {srcs}; Artificial Analysis Intelligence Index as the quality metric")
    L.append(f"- Arm E assumes {args.cache_hit_rate:.0%} of requests are exact repeats served from the response cache at $0\n")
    L.append("## Model pool\n")
    L.append("| Model | Input $/M | Output $/M | AA index | Output speed (tok/s) |\n|---|---|---|---|---|")
    for m in POOL:
        L.append(f"| {m.id} | {m.price_in:.2f} | {m.price_out:.2f} | {m.aa_index:.0f} | {m.tokens_per_s or 'n/a'} |")
    L.append("\n## Main result\n")
    L.append("| Arm | Setup | Quality bar met* | Est. mean gen. time | Est. p95 gen. time | Tokens in / out (per 100 req) | Cost / 100 req | Saving vs A |\n|---|---|---|---|---|---|---|---|")
    for arm, _ in ARMS:
        s = main[arm]
        L.append(
            f"| {arm} | {s['label']} | {s['quality']:.1%} | {s['lat_mean']:.2f} s | {s['lat_p95']:.2f} s | "
            f"{fmt_tok(s['tokens_in'])} / {fmt_tok(s['tokens_out'])} | ${s['cost_mean']:.3f} (${s['cost_lo']:.3f}-${s['cost_hi']:.3f}) | {s['saving_vs_A']:.1%} |"
        )
    L.append("\n\\* Proxy, not measured accuracy: share of requests where the chosen model's normalised benchmark score clears a bar derived from hand-labelled difficulty/precision/benefit. Generation time = output tokens / published output speed (+39 ms router call for D/E); network latency and time-to-first-token are not modelled.\n")

    L.append("## Sensitivity 1: cache hit rate (arm E)\n")
    L.append("| Repeat rate | Cost / 100 req (E) | Saving vs A | Saving vs D |\n|---|---|---|---|")
    d_cost = main["D"]["cost_mean"]
    for h, s in sens_cache:
        L.append(f"| {h:.0%} | ${s['E']['cost_mean']:.3f} | {s['E']['saving_vs_A']:.1%} | {1 - s['E']['cost_mean'] / d_cost:.1%} |")

    L.append("\n## Sensitivity 2: workload mix (arm A vs D)\n")
    L.append("| Mix easy/moderate/hard | A cost / 100 | D cost / 100 | D saving vs A | D quality bar met |\n|---|---|---|---|---|")
    for name, s in sens_mix:
        L.append(f"| {name} | ${s['A']['cost_mean']:.3f} | ${s['D']['cost_mean']:.3f} | {s['D']['saving_vs_A']:.1%} | {s['D']['quality']:.1%} |")

    L.append("\n## Sensitivity 3: cheap models write longer answers (e.g. reasoning-heavy)\n")
    L.append("| Output multiplier on cheap-tier models | C cost / 100 | D cost / 100 | D saving vs A |\n|---|---|---|---|")
    for k, s in sens_verb:
        L.append(f"| x{k:g} | ${s['C']['cost_mean']:.3f} | ${s['D']['cost_mean']:.3f} | {s['D']['saving_vs_A']:.1%} |")

    L.append("\n## Per-prompt routing (what the router actually chose)\n")
    L.append("| # | Class | Router bar | Hand-labelled bar | Router pick | Oracle pick | Met | Prompt |\n|---|---|---|---|---|---|---|---|")
    for r in rows:
        ok = "yes" if r["q"][r["router_model"]] >= r["gold_bar"] else "**NO**"
        t = r["text"].replace("\n", " ")
        t = (t[:70] + "...") if len(t) > 70 else t
        L.append(f"| {r['id']} | {r['cls']} | {r['router_bar']:.2f} | {r['gold_bar']:.2f} | {r['router_model']} | {r['oracle_model']} | {ok} | {t.replace('|', '/')} |")
    return "\n".join(L) + "\n"


def make_chart(path: Path, main: Dict[str, Dict[str, Any]]) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    arms = ["A", "B", "C", "D", "E"]
    names = ["A\nOpus 5.5\nfor all", "B\nSonnet 5.5\nfor all", "C\nHaiku 5.5\nfor all", "D\nModelMesh\nrouting", "E\nModelMesh\n+ cache"]
    vals = [main[a]["cost_mean"] for a in arms]
    colors = ["#A5522F", "#A5522F", "#A5522F", "#34442F", "#34442F"]
    fig, ax = plt.subplots(figsize=(9, 4.8), dpi=200)
    fig.patch.set_facecolor("#F3EFE2")
    ax.set_facecolor("#F3EFE2")
    bars = ax.bar(names, vals, color=colors, width=0.62)
    for b, a in zip(bars, arms):
        s = main[a]
        ax.text(b.get_x() + b.get_width() / 2, b.get_height(), f"${s['cost_mean']:.2f}\n{s['quality']:.0%} bar met", ha="center", va="bottom", fontsize=9, color="#2B3526")
    ax.set_ylabel("Cost per 100 requests (USD, list price)", color="#2B3526")
    ax.set_ylim(0, max(vals) * 1.22)
    for sp in ("top", "right"):
        ax.spines[sp].set_visible(False)
    ax.tick_params(colors="#2B3526")
    fig.tight_layout()
    fig.savefig(path, facecolor=fig.get_facecolor())


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--trials", type=int, default=2000)
    ap.add_argument("--requests", type=int, default=100, help="requests per simulated stream")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--cache-hit-rate", type=float, default=0.20, help="ASSUMED share of exact repeats (arm E)")
    ap.add_argument("--decision", choices=["heuristic", "clef"], default="heuristic",
                    help="clef = live Cloudflare Clef-flash (needs CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_AUTH_TOKEN env vars)")
    ap.add_argument("--out-dir", type=Path, default=REPO_ROOT / "results")
    args = ap.parse_args()

    cands = build_candidates()
    rows = route_prompts(cands, args.decision)
    live = [r["decision_latency_ms"] for r in rows if r["decision_source"] == "clef"]
    overhead = float(np.median(live)) / 1000 if live else ROUTER_OVERHEAD_S  # measured when live, else slide figure
    print(f"decision sources: { {src: sum(r['decision_source'] == src for r in rows) for src in sorted({r['decision_source'] for r in rows})} }; router overhead used: {overhead * 1000:.0f} ms")
    for r in rows:
        if r["decision_error"]:
            print(f"  prompt {r['id']}: fell back to heuristic ({r['decision_error']})")
    args.out_dir.mkdir(parents=True, exist_ok=True)

    main_res = simulate(rows, args.trials, args.requests, args.cache_hit_rate, args.seed, router_overhead_s=overhead)

    sens_cache = [(h, simulate(rows, args.trials, args.requests, h, args.seed, router_overhead_s=overhead)) for h in (0.0, 0.10, 0.20, 0.30, 0.40)]

    mixes = {"60 / 30 / 10 (light users)": (0.60, 0.30, 0.10), "42 / 33 / 25 (this benchmark)": (10 / 24, 8 / 24, 6 / 24),
             "20 / 30 / 50 (heavy users)": (0.20, 0.30, 0.50), "0 / 0 / 100 (all hard)": (0.0, 0.0, 1.0)}
    sens_mix = []
    for name, share in mixes.items():
        per_class = {c: sum(1 for p in PROMPTS if p["cls"] == c) for c in CLASSES}
        w = [share[CLASSES.index(p["cls"])] / per_class[p["cls"]] for p in PROMPTS]
        sens_mix.append((name, simulate(rows, args.trials, args.requests, args.cache_hit_rate, args.seed, weights=w, router_overhead_s=overhead)))

    sens_verb = [(k, simulate(rows, args.trials, args.requests, args.cache_hit_rate, args.seed, cheap_verbosity=k, router_overhead_s=overhead)) for k in (1.0, 2.0, 3.0)]

    md = render_markdown(args, rows, main_res, sens_cache, sens_mix, sens_verb)
    (args.out_dir / "router_cost_benchmark.md").write_text(md, encoding="utf-8")
    (args.out_dir / "router_cost_benchmark.json").write_text(json.dumps(dict(
        settings=dict(trials=args.trials, requests=args.requests, seed=args.seed, cache_hit_rate=args.cache_hit_rate),
        pool=[m.__dict__ for m in POOL], main=main_res, per_prompt=rows,
        sens_cache={f"{h}": s for h, s in sens_cache}, sens_mix={n: s for n, s in sens_mix}, sens_verbosity={f"{k}": s for k, s in sens_verb},
    ), indent=2), encoding="utf-8")
    try:
        make_chart(args.out_dir / "router_cost_benchmark.png", main_res)
    except ImportError:
        print("matplotlib not installed; skipping chart")
    print(md)


if __name__ == "__main__":
    main()