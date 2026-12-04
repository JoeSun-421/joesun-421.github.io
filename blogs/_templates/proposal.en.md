# {{TITLE}}

> **Abstract (standalone)**: State the concrete system bottleneck, the proposed mechanism, the training/evaluation setup, and the falsifiable endpoint in 3–4 sentences using proposal tense for unexecuted work.

## 01 — Concrete Bottleneck and Problem Statement

State the measured cost (latency, tokens, or failure rate) in under 150 words, identify why standard heuristics pull the wrong lever, and specify the exact operating regime of this proposal.

<!-- Figure hint: place the end-to-end pipeline figure in assets/ and insert a standalone Markdown image paragraph to render a numbered lightbox figure. -->

## 02 — Hand-Computable Toy Intuition Before the Equation

Walk through a 3–5 line concrete numerical or physical example before introducing formal notation so the reader can verify the trade-off mentally.

- **State $s$**: Specify one concrete decision point (e.g., final 5 cm pre-grasp alignment).
- **Low budget $b_0$ vs. high budget $b_1$**: Compare execution outcome and compute cost side by side.
- **Takeaway**: Extra deliberation pays off only when expected execution gain exceeds $\lambda \Delta c$.

## 03 — Core Formulation and Training Recipe

Translate the toy example directly into the objective and define every symbol at first use:

$$
J(\theta) = \mathbb{E}_{(s, b) \sim \pi_\theta}\!\left[ R(s, b) - \lambda \, C(s, b) \right]
$$

Here $s$ is the decision state, $b \in \mathcal{B}$ is the discrete reasoning budget, $R(s, b)$ is execution-grounded task return, $C(s, b)$ is the measured inference cost, and $\lambda > 0$ sets the accuracy–latency trade-off.

<details class="deep-dive">
<summary>Expand full derivation, hyperparameters, and secondary baselines</summary>

Place extended algebraic derivations, optimizer configurations, and secondary baseline breakdowns here to keep the core narrative crisp.

```text
Hyperparameters / derivation notes
```

</details>

## 04 — Pre-Committed Falsification Criteria and Budget

Commit upfront to the compute budget, matched controls, and exact observations that would falsify the proposal.

| Hypothesis | Experiment | Held Fixed | Falsification Criterion |
| :--- | :--- | :--- | :--- |
| H1 | Controlled paired ablation | Base model & initial states | Gain stays within noise band |
| H2 | End-to-end closed-loop eval | Equal latency ceiling | Loses to simple fixed-budget heuristic |

## References

1. Author et al. (2026). *Paper Title*. [arXiv:XXXX.XXXXX](https://arxiv.org/abs/XXXX.XXXXX).
