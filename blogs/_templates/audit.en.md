# {{TITLE}}

> **Abstract (standalone)**: Summarize the audited system, sample size, main empirical finding, and explicit boundary conditions in 3–4 crisp sentences.

## 01 — One Concrete Failure Slice Before Global Aggregates

Anchor the audit with one concrete episode or trace before showing aggregate numbers: state the input, the model's verbatim decision, the environment outcome, and the exact step where execution diverged.

- **Trace ID**: `<episode_id / run_id>`
- **Observed breakdown**: Describe the gap between the reasoning trace and physical or environment feedback.
- **Core diagnosis**: State in one sentence which structural failure mode this slice exposes.

<!-- Figure hint: place local images in assets/ and insert a standalone Markdown image paragraph to render a numbered lightbox figure. -->

## 02 — Global Distribution and Primary Metrics

Define the exact evaluation protocol and sample counts, and tell the reader which two columns to compare before presenting the table.

| Condition | Episodes $N$ | Success Rate | Mean Latency / Tokens | Primary Observation |
| :--- | ---: | ---: | ---: | :--- |
| Baseline | 0 | 0.0% | 0 | Reference baseline |
| Variant A | 0 | 0.0% | 0 | Primary difference |

## 03 — Failure Taxonomy with Minimal Verbatim Slices

Group failures into 2–4 distinct mechanisms rather than surface symptoms, pairing each category with its prevalence and minimal evidence.

1. **Failure Class A (X%)**: State the trigger condition and downstream failure mode.
2. **Failure Class B (Y%)**: State the trigger condition and downstream failure mode.

<details class="deep-dive">
<summary>Expand verbatim CoT slices and secondary ablation logs</summary>

Keep long verbatim transcripts, full prompts, and secondary controls here so the main narrative stays scannable while full detail remains one click away.

```text
[Step 01] Observation -> Thought -> Action -> Outcome
```

</details>

## 04 — Minimal Controlled Ablation and Falsifiable Next Steps

Isolate the root cause with matched controls (same initial state, same seed, single intervention) and state explicit stop conditions.

| Intervention | Held Fixed | Target Metric | Falsification Criterion |
| :--- | :--- | :--- | :--- |
| Intervention 1 | Initial state & seed | Direction and minimum delta | Abandon if gain falls below threshold |

## References

1. Author et al. (2026). *Paper Title*. [arXiv:XXXX.XXXXX](https://arxiv.org/abs/XXXX.XXXXX).
