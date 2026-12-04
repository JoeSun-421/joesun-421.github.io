# {{TITLE}}

> **Abstract (standalone)**: Define the target system interface, the mechanistic axes organizing the reviewed papers, the key divergence across approaches, and the primary transfer hypotheses to validate.

## 01 — Target Interface and Unified Mechanism Map

Establish the target domain's observation space, action interface, and primary bottleneck first, then align all candidate methods along shared axes before reviewing individual papers.

| Method | Decision Signal | Control Lever | Training Regime | Key Assumption / Blind Spot |
| :--- | :--- | :--- | :--- | :--- |
| Method A | Signal source | Controlled quantity | SFT / RL / Inference | Implicit assumption |
| Method B | Signal source | Controlled quantity | SFT / RL / Inference | Implicit assumption |

<!-- Figure hint: place the mechanism map figure in assets/ and insert a standalone Markdown image paragraph to render a numbered lightbox figure. -->

## 02 — Reconstructable Recipes by Mechanism

Unpack each representative paper into a reconstructable recipe, keeping published claims cleanly separated from your own transfer analysis.

### Method A — One-Line Core Mechanism

*Author et al., Venue 2026 · [arXiv](https://arxiv.org/abs/XXXX.XXXXX)*

- **Formulation**: What state is observed and what decision is emitted.
- **Core mechanism**: Intuition first, followed by the exact objective and symbol definitions.
- **Failure boundary**: Conditions where the paper's assumptions break down.

<details class="deep-dive">
<summary>Expand paper-vs-code implementation notes</summary>

Track any discrepancy between the paper's equations and the official repository implementation here.

</details>

## 03 — Consolidated Transfer Analysis and Falsification Checklist

Consolidate all target-domain transfer judgments at the end, specifying what transfers directly, what breaks under closed-loop feedback, and the cheapest test to run first.

| Transfer Hypothesis | Source Method | Target-Domain Risk | Cheapest Validation Test |
| :--- | :--- | :--- | :--- |
| Transfer 1 | Method A | Delayed or sparse feedback | Minimal matched control |

## References

1. Author et al. (2026). *Paper Title*. [arXiv:XXXX.XXXXX](https://arxiv.org/abs/XXXX.XXXXX).
