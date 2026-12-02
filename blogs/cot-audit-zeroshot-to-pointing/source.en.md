# Observations on Qwen3.8-27B's Chain of Thought in LIBERO Simulation

## TL;DR

To see how a reasoning model without robot-specific fine-tuning behaves when controlling a robot arm directly through text, we evaluated zero-shot Qwen3.8-27B in LIBERO using structured JSON commands. Centering on **LIBERO-40** (40 standard tasks across four suites), we ran **399 episodes** (14,420 decision rounds, 15.07M native reasoning tokens, **4 wins / 1.00% pooled empirical rate**), alongside 270 LIBERO-90 `nothink` episodes (1 win) and 36 exploratory checks in the Appendix—totaling **705 zero-shot episodes, 26,164 rounds, 15.30M native reasoning tokens, and 5 official wins (0.71%)** (pooled across runs with different modes, budgets, and task sampling rather than a single uniform-config benchmark score).

Combining fine-grained round dynamics with close reading of the native chain-of-thought (CoT) text surfaces three main observations:
- **Most episodes stay at Stage 0, and mid-to-late approach gains are small**: Across all 705 runs, **88.4%** (623/705) remain at physical Stage 0 (never within 5 cm of the object root without two-finger contact on pick-and-place predicates, or no finger contact on articulated tasks). Within a duration-selected subset of 50-round-cap `adaptive_b` runs lasting ≥30 rounds (`n = 217` pick-and-place), the group median proximity proxy `d_eef` drops from 30.9 cm to 22.0 cm over rounds 1–5 (within-episode median change −9.3 cm), then flattens across rounds 12–30 (19.0 → 18.9 cm; within-episode median −0.4 cm), while failed never-lifted runs still spend 32%–40% of rounds after their closest point (note, however, that both pick-and-place wins themselves took 28 and 32 rounds, so a 20-round cap was not sufficient).
- **Reasoning length drops then rebounds, and correlates strongly with stalls and large opening roll deltas**: In the same 229-episode ≥30-round subset, median per-turn CoT drops to 133 tokens in rounds 2–5, then rebounds **4.5×** to 593 tokens by rounds 21–30. Under `adaptive_b`, turns after `stopped` show a **4.7×** higher median than turns after `reached` (largely reflecting forced effort escalation plus harder states), while the **24.4%** of 50-round-cap `adaptive_b` runs (68/279; 82/399 or 20.6% across LIBERO-40) emitting `|droll| ≥ 1.5 rad` win 0/68 and record a **75.8%** stall rate (vs. 17.2% without).
- **Verbatim CoT shows four recurring error patterns and high retry overhead even in wins**: Long failing traces are fluent rather than garbled—lapsing from deltas back to absolute targets, applying over-precise arithmetic to uncalibrated 2D scales, fitting spurious rules after stalls, and entering false-completion zero-action loops. Even in the **2 official pick-and-place wins**, **75%–78%** of rounds go to retries and probing (including 5 straight rounds with forgotten closed jaws), while the final grasp-and-carry push occupies the last 5–6 rounds.

## 1. Experimental Setup: LIBERO-40 Evaluation and LLM Control

### 1.1 What We Evaluated

Our main experiments focus on **LIBERO-40**, a standard benchmark of 40 tabletop manipulation tasks grouped into four 10-task suites covering spatial relations, object recognition, diverse goals, and long-horizon sequences. Using the same low-level controller throughout, we compared three modes:
- **`nothink` (built-in thinking toggle OFF)**: Native thinking disabled on every turn; outputs the brief status line and action JSON directly.
- **`think` (built-in thinking toggle ON)**: Native thinking enabled on every turn for strict paired comparison against `nothink` on identical tasks and initial states.
- **`adaptive_b` (custom self-routing mode designed by us)**: Importantly, **`adaptive_b` is not a native Qwen3.8-27B mode—it is a routing wrapper we built ourselves on top of Qwen's thinking toggle**. We added a `next_mode` field to the JSON output so the model decides at the end of each round whether the next turn should run `fast` (native thinking off) or `slow` (native thinking on), backed by forced-slow guardrails: round 1 always thinks (at `xhigh` effort), and any controller `stopped` stall, post-grasp verification step, JSON parse failure, or streak of 4 consecutive fast turns automatically forces slow thinking on the next round (escalating effort from default `medium` to `xhigh` after stalls, verification triggers, or parse failures).

Beyond LIBERO-40, we ran a 270-episode `nothink` sweep on **LIBERO-90** (90 tasks × 3 trials) to verify the broader zero-shot floor. Custom exploratory checks—short-distance simplified scenes, expert handover trials, a 150-round diagnostic, and our attempt to elicit expert-trajectory CoT from Claude Opus 5.5—are separated into the Appendix.

### 1.2 How the LLM Controls the Robot Arm

Control stays fully LLM-native with no separate continuous action head. Each closed-loop decision round runs in four steps:

1. **Dual-view observation and state**: MuJoCo renders two 512×512 RGB frames—a fixed third-person view showing tabletop layout and a wrist camera showing close-range geometry near the fingers—alongside the task instruction, current arm pose, gripper width, and short replies from previous turns (past native CoT is omitted to keep context bounded).
2. **Reasoning and JSON output**: On thinking rounds, the model generates native CoT first, followed by a brief status line and one JSON action block; disabling native thinking still produces status text and JSON rather than zero text output.
3. **Smooth low-level execution**: A parser passes the 7-D command to MuJoCo's Operational Space Controller (OSC), which executes smoothly over dozens of velocity-capped physics steps until returning one of five outcomes: `reached`, `stopped` (collision or joint limit), `timeout`, `budget` (episode step limit hit), or `done` (task solved).
4. **Feedback loop**: Updated camera images, robot state, and controller status return to the model for the next turn.

### 1.3 JSON Output Pattern

Qwen3.8-27B drives the arm through 6-D relative end-effector pose deltas plus a sign-controlled gripper command (centimetres for translation and gripper width readings, radians for rotation). Below is an actual output from round 28 of a successful salad-dressing pick-and-place (`nextmode200`):

```json
{
  "arm": { "x": 0.0, "y": 0.0, "z": 0.0, "roll": 0.0, "pitch": 0.0, "yaw": 0.0 },
  "gripper": { "width": -6.5 },
  "next_mode": "slow"
}
```

Two rules govern this output: all six `arm` fields are **deltas relative to the current pose**, not absolute targets; and `gripper.width` acts strictly **by sign** rather than adjusting width by an exact centimetre increment—**any negative value commands full close, any positive value commands full open, and `0.0` holds the current gripper command**. `next_mode` is active only in `adaptive_b` to declare the next turn's thinking setting.

![Qwen3.8-27B's closed-loop JSON control pipeline on LIBERO, contrasting the built-in think/nothink toggle with our custom adaptive_b self-routing setup.](assets/control-loop-comparison.png)

## 2. Data Volume, Task Composition, and Success Rates

### 2.1 Experiment Batches and Scale

Across standard LIBERO, we ran 5 LIBERO-40 batches (399 episodes) and 1 LIBERO-90 scale check (270 episodes). All zero-shot runs were deterministically replayed in MuJoCo without model calls to verify outcomes:

| Batch | Scope | Mode | Episodes | Rounds | Non-Empty CoT Rounds | Native Reasoning Tokens | Wins | Empirical Rate |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `full40` | LIBERO-40 (40 paired tasks, temp=0) | `think` + `nothink` | 80 | 1,290 | 604 | 645,714 | 1 | 1.25% |
| `nextmode40` | LIBERO-40 (40 tasks, random trials) | `adaptive_b` (custom) | 40 | 1,638 | 1,580 | 2,414,755 | 1 | 2.50% |
| `nextmode200` | LIBERO-40 (40 tasks × 5 trials) | `adaptive_b` (custom) | 199\* | 8,078 | 8,004 | 10,155,701 | 1 | 0.50% |
| `easy_work40` | Easier LIBERO-40 subset (Goal 25 / Obj 8 / Long 7) | `adaptive_b` | 40 | 1,712 | 1,606 | 1,851,704 | 0 | 0.00% |
| `easy_work40_fast` | Matched-start supplementary control | `nothink` | 40 | 1,702 | 0 | 0 | 1 | 2.50% |
| **LIBERO-40 Subtotal** | **4 suites × 10 tasks (pooled logs)** | **Mixed** | **399** | **14,420** | **11,794** | **15,067,874** | **4** | **1.00%** |
| `libero90` | LIBERO-90 (90 tasks × 3 trials) | `nothink` | 270 | 10,650 | 0 | 0 | 1 | 0.37% |
| **Standard LIBERO Total** | **LIBERO-40 + LIBERO-90** | **Mixed** | **669** | **25,070** | **11,794** | **15,067,874** | **5** | **0.75%** |

> \*`nextmode200` had 1 additional gate-stopped episode with zero rounds. Including the 36 exploratory runs in the Appendix (`easy_custom` 35 + `long_unbounded2` 1) brings the full zero-shot pool to **705 episodes, 26,164 rounds, 11,976 non-empty CoT rounds, 15,299,060 native reasoning tokens, and 5 official wins (0.71%)**. The "Non-Empty CoT Rounds" column counts turns with non-empty native reasoning text; 2 additional thinking-enabled turns produced empty CoT text (giving 11,796 thinking-enabled turns in LIBERO-40 and 11,978 across the full pool). Batches also differ in budgets: `full40` uses a 20-round cap and 1× each suite's native physics-step horizon (~280–520 steps depending on suite), whereas `nextmode` and `easy_work40` use a 50-round cap and 2× native horizon. Strict temperature- and start-matched cross-mode comparisons across all 40 tasks use `full40`; `easy_work40` vs. `easy_work40_fast` provides a supplementary start-matched comparison on 40 easier starts (`adaptive_b` vs. `nothink` sampling settings).

![Episode volume, total native reasoning tokens, and zero-shot task wins across all six standard LIBERO batches, color-coded by thinking mode.](assets/libero-batch-scale.png)

### 2.2 Breakdown of LIBERO-40 Task Types

**[Scope: 399 LIBERO-40 episodes]** Splitting the 399 LIBERO-40 runs across the four task suites highlights distinct round pacing, stall rates, and termination causes:

| Task Type | Suite & Size | What It Tests & Representative Tasks | Episodes | Median / Mean Rounds | Stall Rate | Native Reasoning Tokens | Wins | Dominant Terminations |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| **Spatial** | `libero_spatial` (10 tasks) | Relative placement among look-alike bowls (e.g., bowl between plate and ramekin → plate) | 80 | 34.0 / 29.8 | 25.1% | 3.23M | 0 (0.0%) | Step budget exhausted (75) |
| **Object** | `libero_object` (10 tasks) | Identifying varied items on a cluttered table (salad dressing, soup, ketchup → basket) | 95 | 43.0 / 36.4 | 21.3% | 2.97M | 1 (1.1%) | Step budget (45), round cap (37) |
| **Goal** | `libero_goal` (10 tasks) | Diverse interactions: turn on stove, open drawer, wine bottle onto cabinet, bowl onto stove | 130 | 42.0 / 36.4 | 30.3% | 4.28M | 3 (2.3%) | Step budget (60), round cap (44) |
| **Long** | `libero_10` (10 tasks) | Multi-step sequences (put two items in basket, turn on stove then place moka pot) | 94 | **50.0** / 40.9 | **34.5%** | 4.59M | 0 (0.0%) | Round cap (49), controller blocked (28) |

![Termination outcomes and reasoning token consumption across the four LIBERO-40 suites (Spatial, Object, Goal, and Long).](assets/libero40-suite-breakdown.png)

**[Scope: Full 705-episode deterministic replays]** Replaying all 705 zero-shot runs in MuJoCo evaluates each episode's highest physical stage across task BDDL goal predicates. On pick-and-place predicates (`637` episodes), `d_eef` measures the Euclidean distance from the gripper tool point to the target object's body root (taking the minimum across target predicates in multi-object tasks)—a **proximity proxy, not grasp truth** (for example, the wine-bottle win finishes at `d_eef = 14.6 cm` while still in two-finger contact). Articulated predicates such as turning on a stove or closing a drawer (`68` episodes without `d_eef`) track finger contact and predicate satisfaction (Stages 0, 2, 4, 5):
- **Most episodes remain at Stage 0**: Across all 705 runs, **623 episodes (88.4%)** finish at Stage 0 (never within 5 cm of the object root without two-finger contact on pick-and-place tasks, or no finger contact on articulated tasks); 37 runs (5.2%) reach finger contact or grasp, 9 (1.3%) grasp and lift the object by at least 3 cm, and 5 (0.71%) satisfy official task success.

**[Scope: 80-episode matched-start `full40` baseline]** In `full40`, `think` won 0/40 versus 1/40 for `nothink` (the accidental stove bump below). Yet across its 33 paired pick-and-place tasks where both modes produced valid actions, `think` achieves a group median closest `d_eef` proxy of **16.5 cm** versus **23.1 cm** for `nothink` (paired difference median **−9.42 cm**). Excluding the 1 pair within 1 cm, a two-sided exact sign test on the remaining 32 pairs shows `think` getting **more than 1 cm closer** in **26 pairs versus 6** ($p = 0.0005$). Even so, this proximity proxy stays well outside the 8 cm finger opening shown as a scale reference and yields no pick-and-place wins within `full40`'s 20-round cap. (A similar gap appears on the 32 start-matched pick-and-place pairs in `easy_work40`: 13.1 cm for `adaptive_b` vs. 20.2 cm for `nothink`.)

![Left: highest physical stage reached across all 705 zero-shot replays. Right: paired full40 closest tool-to-root distance proxy for think vs. nothink against the 8 cm gripper opening reference.](assets/experiment-scale-and-funnel.png)

## 3. Fine-Grained Round Dynamics and Deep CoT Analysis

### 3.1 Where Reasoning Compute Is Concentrated

Across all 11,976 turns containing non-empty native CoT (98.5% from LIBERO-40), trace length is heavily skewed: the median is **467 tokens** and the mean is **1,277** (p95 = 5,422), while the longest **18.8%** of turns (>2,000 tokens, 2,253 turns) consume **68.3%** of total native reasoning compute, peaking at **56,137 tokens** in one round.

![Left: round share vs. token share across length buckets (red band marks the >2,000-token heavy tail). Right: share of 15.30M tokens covered by overlapping whole-turn CoT patterns, plus adaptive_b slow share and large-roll counts.](assets/cot-waste-heavy-tail.png)

Four aggregate sinks dominate compute (note: marker percentages below sum **whole-turn reasoning tokens** across overlapping keyword categories—they index recurring long-trace patterns rather than token-level waste labels):
1. **Repeated coordinate and axis references**: Using a text pattern matching axis/camera mentions (`+x/-x/+y/-y`, `camera`, `axis`, `coordinate`, `wrist view`, `fixed view`—which captures both from-scratch derivation and brief axis references), **90.5%** of all non-empty thinking turns (**98.4%** of tokens, ~15.05M) reference camera-to-base axes. Omitting past native CoT from the prompt history is one plausible contributor to this repetition (not yet tested via an ablation retaining past CoT). Across 312 LIBERO-40 episodes with ≥5 non-empty thinking turns, the median episode mentions axes on **94.9%** of thinking turns; strictly within **LIBERO-40's 11,794 non-empty thinking turns, 13.8% (1,630 turns)** contain a mid-turn self-reversal pattern (`wait` followed by `actually / opposite / wrong / reversed`). In the worst case (`full40` BBQ sauce, round 1), Qwen writes **56,137 tokens**, cuts off mid-coordinate with empty final output, and executes **0 steps** (32 zero-step thinking rounds across the full pool, totaling **134.5k** native reasoning tokens: 134,501).
2. **Hesitation and re-checking loops**: Turns containing `"Wait"` cover 95.0% of tokens, turns with ≥3 `"Hmm"` markers cover 73.4%, and 269 turns repeat the exact same numerical equation twice within a single trace.
3. **High compute during stalled turns**: 32.1% of all turns end in `stopped`, accounting for **45.3%** (6.93M tokens) of all native reasoning compute.
4. **`adaptive_b` stays almost entirely in slow mode**: Across 11,578 `adaptive_b` turns, Qwen self-requested `"next_mode": "slow"` **96.4%** of the time (only 3.5% `fast`), reaching **97.1%** thinking-enabled turns after guardrails (11,239/11,578, including 2 empty-text turns).

### 3.2 Round Dynamics: Drop-Then-Rebound, Distance Plateau, and Two Strong Associations

Episode-level totals hide how trajectories evolve across rounds. To avoid composition turnover between 20-round (`full40`) and 50-round (`nextmode`) batches across rounds 1–30, we track a **fixed set of 50-round-cap `adaptive_b` episodes that actually lasted at least 30 rounds (`n = 229` for CoT/stalls; `n = 217` pick-and-place episodes for MuJoCo `d_eef` proximity proxy)**. Note that selecting on realized duration ≥30 rounds describes this long-horizon subset and retains duration-based selection bias (for instance, the 28-round wine-bottle win is excluded):

| Long-Horizon Subset Round Window (same 229 eps) | Turns | Median / Mean CoT | Stall Rate (`stopped`) | Tiny Motion (<1 cm) | Axis Mention Share | Median `d_eef` Proxy (217 PnP eps) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Round 1** | 229 | **2,313** / 3,463 | 16.6% | 0.0% | **100.0%** | Start 30.9 → r1 27.6 cm |
| **Rounds 2–5** | 916 | **133** / 399 | 20.9% | 8.4% | 85.5% | r5 **22.0 cm** (group −8.9, paired med −9.3 cm) |
| **Rounds 6–10** | 1,145 | **241** / 707 | 21.0% | 11.3% | 85.6% | r10 **20.0 cm** |
| **Rounds 11–20** | 2,290 | **416** / 1,237 | 22.4% | 9.0% | 92.4% | r12 **19.0 cm** → r20 19.5 cm |
| **Rounds 21–30** | 2,290 | **593** / 1,456 | **27.8%** | 6.7% | **95.5%** | r30 **18.9 cm** (r12→30 paired med −0.4 cm) |

![Long-horizon subset round dynamics (50-round-cap adaptive_b runs lasting ≥30 rounds, n=229 / 217): left, reasoning tokens rebound 4.5× from r2–5 to r21–30 as axis mentions climb back to 95.5%; right, median tool-to-root distance proxy flatlines near 19 cm after round 12; bottom cards summarize post-stall token association, large roll deltas, and post-closest rounds on failed never-lifted runs.](assets/round-dynamics-evolution.png)

Three temporal patterns stand out:
1. **Thinking follows a drop-then-rebound curve rather than tapering down**: After Round 1's localization burst (median 2,313 tok), rounds 2–5 drop sharply to 133 tok. Once misses and stalls accumulate from round 6 onward, median reasoning rebounds **4.5×** to 593 tok by rounds 21–30, while axis mentions climb back to **95.5%**. Extending to the **208 LIBERO-40 episodes** that actually reach rounds 41–50 (`nextmode200` 124, `easy_work40` 30, `easy_work40_fast` 28, `nextmode40` 26; 1,735 turns total, with 1,432 non-empty thinking turns still at median 593 tok and 26.1% stalls), tiny-motion turns (<1 cm) rise to 15.3% (20.4% at round 50) and verbatim repeated actions rise to 11.5%.
2. **Most approach occurs in rounds 1–5; median distance flatlines after round 12**: In the 217-episode ≥30-round subset, rounds 1–5 reduce group median `d_eef` from 30.9 to 22.0 cm (within-episode paired median change **−9.3 cm**), whereas rounds 12–30 change by only **−0.4 cm** within-episode (group medians 19.0 → 18.9 cm). Rounds occurring after an episode's closest approach are not automatically wasted—lifting, carrying, and placing also follow closest approach—so we specifically inspect **failed pick-and-place episodes that never lifted the target by 5 cm**: across the **245 such failures** in 50-round-cap `adaptive_b` (95.0% of all 258 PnP runs), a median of **14 rounds (32.4%)** occur after closest approach (matching the all-258 median of 14.0 rounds / 32.5%, where median closest approach is 12.9 cm vs. 20.8 cm at exit); across the **343 failed never-lifted runs** in LIBERO-40 (96.1% of 357 PnP runs), the post-closest median is likewise **13 rounds (40.0%)**.
3. **Two strong round-level associations (observational, not causally isolated)**:
   - **Post-stall token increase under `adaptive_b`**: Across non-empty CoT turns in the 279 50-round-cap `adaptive_b` episodes, turns after `reached` (`n = 7,761`) use a median of **282 tokens** (mean 811), whereas turns after `stopped` (`n = 3,132`) reach **1,326 tokens** (mean 2,298; **4.7×**; within-episode median ratio **3.61×** across the 202 episodes containing both). Stratifying by effort tier reveals that **most of this jump reflects our guardrail escalating `medium` to `xhigh` after a stall**: `reached → slow(medium)` (`n = 5,478`) has median **180 tokens**, `reached → slow(xhigh)` (`n = 2,283`) already sits at **1,087 tokens**, and `stopped → slow(xhigh)` (`n = 3,132`) adds another **+22%** to **1,326 tokens**, alongside harder physical states.
   - **Large opening roll deltas strongly co-occur with high stall rates**: Within the 279 50-round-cap `adaptive_b` runs, **68 episodes (24.4%)** emit `|droll| ≥ 1.5 rad` (66 near $\pm\pi$; **64 / 94.1% first on Round 1, 66 / 97.1% by Round 2**). Those 68 runs win **0/68**, record a **75.8%** stall rate versus **17.2%** on the remaining 211 runs (**4.4×**), and show a **3.2×** higher median-of-episode-medians token count (**1,136** vs. 353). Across all 399 LIBERO-40 runs, the rate is **82/399 (20.6%; 79 near $\pm\pi$, 86.6% on Round 1)** with a **76.1%** vs. 19.5% stall rate and all 4 wins in the non-flip group.

### 3.3 Inside the Verbatim CoT: Four Recurring Error Case Categories

Reading failing CoT line-by-line highlights four recurring failure categories (presented as qualitative case categories illustrating how errors unfold and chain together rather than four independent population estimates—`object t2 tr4` spans the first three):

1. **Lapsing from relative deltas back to absolute targets**: In CoT, Qwen frequently reasons in absolute target widths and poses, then copies them directly into delta fields—affecting both the sign-controlled gripper and the 6-D arm command:
   - *Gripper sign inversions*: On `full40 · spatial t3` round 3, Qwen writes *"lower by 1-2 cm and **close to 11**. decision: x=83.3, y=5.4, z=40, **gripper width 11**"*—emitting positive `width: +11.0`, which commands full open. On `full40 · spatial t8` round 2 it writes *"try **closing to a smaller value like 3.0**"* (`width: +3.0`); on `nextmode40` milk carton round 3 it states *"Let me close it"* and outputs `width: 3.0`.
   - *Round-1 full-state absolute copy*: On Video 03's failed salad-dressing run (`nextmode200 · object t2 tr4`), Round 1 emits `dx=+48.0, dy=-8.0, dz=+18.0, dr=-3.14, gw=+7.7`—writing target pose and observed `roll` straight into the delta fields. The arm rises to `z = 46.4 cm` and stalls repeatedly; Qwen only notices on **Round 22** (*"I realize my earlier commands were being applied as large position deltas (not absolute targets)"*).
2. **Uncalibrated pixel-scale estimates with false numerical precision**: While dual views and rough object sizes provide coarse visual cues, Qwen routinely performs arithmetic far more precise than those uncalibrated cues support, starting from anchors off by 10–21 cm (9.8 cm cream cheese, 21.0 cm ketchup). On `object t2 tr4` round 14 (**7,913 tokens**), Qwen derives a three-decimal pixel scale: *"maybe 0.113 is too small... The bottle is ~30px wide; a salad dressing bottle is ~4-5cm wide. So scale ≈ 4.5cm/30px ≈ 0.15 cm/px. Then 39px≈6cm, 36px≈5.4cm."* Similarly, on `spatial t0 tr0`, round 1 spends 10,970 tokens estimating coordinates, rounds 2–3 spend just 76 and 53 tokens closing on empty air, and only round 4 (`width = 0.4`) reveals the miss.
3. **Spurious inductive rules after persistent stalls**: On `object t2 tr4` round 31 (**10,227 tokens**), repeatedly stalled near `z = 55.6 cm` (after Round 1's large translation and roll command, though logs alone cannot isolate whether roll, workspace bounds, or contact caused each stall), Qwen fits a spurious historical correlation between `x` and `z`:
   > *"when x was ~75-80, z was 25-37 (lower); when x is ~45, z is 55 (higher). YES that's consistent! ... more forward (larger x) = lower height (smaller z). Wait but that's a weird arm — usually reaching forward raises then lowers. But whatever, empirically: x=45→z=55, x=75→z=27. So to lower z I must increase x... +30 → 71, should lower... it's the only lever for lowering."*
   It then sends `x: +30, y: -3, z: 0` and the controller again returns `stopped`.
4. **False-completion beliefs and all-zero action loops**: Here it helps to separate false completion claims, all-zero actions, and the executed thinking mode. Strictly within **LIBERO-40 (399 episodes)**, **23 episodes** enter ≥3 consecutive all-zero `[0,0,0,0,0,0,0]` turns (**563 all-zero turns** in LIBERO-40; 1,985 across the full 705-episode pool), and **17 LIBERO-40 episodes (259 turns)** explicitly declare the task complete while failing. On `easy_work40 · goal t7 tr24` (`adaptive_b`), round 6 declares *"The stove knob has been turned on and the arm is retracted; the task is complete"* while the stove is still off, then emits all-zero commands across **36 consecutive rounds (r06–r41)** while requesting `"next_mode": "fast"` every time. Consistent with §1.1's guardrail, **27 turns** ran in `effective_mode = fast` (0 native reasoning tokens), while **9 turns** (`r9, 14, 19, 24, 25, 30, 35, 36, 41`) were **forced back to `slow`** (7 via `fast_streak_cap`, 2 via `parse_recovery`, totaling 791 native reasoning tokens)—yet even inside those forced slow turns Qwen reaffirmed completion and kept sending zeros, resuming motion only on round 42 (2,732 tokens). The same pattern appears in the 150-round Appendix run `long_unbounded2` (105 straight all-zero turns on r46–150 with 950 native reasoning tokens while both predicates remained false, and up to 49/50 straight all-zero turns in `nothink`).

### 3.4 How All 5 Official Successes Happened

Inspecting every round of the 5 zero-shot official successes separates them into contact manipulation versus pick-and-place:

| Winning Episode | Task | Mode | Turns | Native Reasoning Tokens | What Actually Happened |
| --- | --- | --- | ---: | ---: | --- |
| `full40` / `goal t7 tr0` | Turn on stove | `nothink` | 4 | 0 | **Accidental contact**: tried to press the burner, never mentioned the knob, bumped it while descending |
| `easy_work40_fast` / `goal t7 tr49` | Turn on stove | `nothink` | 13 | 0 | **Contact trial-and-error**: spotted the black dial and toggled yaw across 8 `stopped` turns until it clicked |
| `libero90` / `t0 tr7` | Close top drawer | `nothink` | 22 | 0 | **Repeated pushing**: 19 consecutive `stopped` turns (r3–21), emitting verbatim `[5, 15, 0, ...]` across r5–22 (18 turns) until it shut |
| `nextmode200` / `object t2 tr49` | Salad dressing into basket | `adaptive_b` | 32 | 10,142 | **Pick & carry to basket (no open-jaw command)**: fixed height across retries, closed jaws on r28 and carried to basket, where the bottle separated from the gripper and met the predicate (r29–32 all sent `width=0.0`; final width 0.4 cm, `touch=0`) |
| `nextmode40` / `goal t2 tr23` | Wine bottle onto cabinet | `adaptive_b` | 28 | 26,323 | **Pick & carry to cabinet (still held at end)**: probed `+x` while opening on r20, retried r21–23, then carried onto cabinet across r24–28 (predicate met with two-finger contact, final width 1.7 cm) |

All 3 `nothink` official wins came from single-contact bumps or repetitive pushing with zero grasping; **both official pick-and-place wins occurred with native thinking enabled**—and in both `adaptive_b` wins, **100% of turns (32/32 and 28/28) stayed in `slow` mode** without ever switching to `fast`. What we observe in these two wins is internal CoT length expanding and contracting within `slow` rather than switching the outer toggle to `fast`. Video 01 shows how the first `nothink` stove win happened:

<figure class="video-figure">
  <div class="video-frame">
    <video controls playsinline muted preload="metadata" poster="assets/stove_accidental_bump_poster.jpg">
      <source src="assets/stove_accidental_bump.mp4" type="video/mp4">
    </video>
  </div>
  <figcaption><span class="fig-num">Video 01</span><span class="fig-caption">Accidental hit (<code>full40 · goal t7 tr0</code>, <code>nothink</code>, 4 rounds / 0 native reasoning tokens): aiming straight down at the burner, the arm inadvertently brushes the stove knob on round 4 and triggers the switch.</span></figcaption>
</figure>

### 3.5 Observed Behaviors and Round-by-Round Breakdown of the Two Pick-and-Place Wins

Comparing the two official pick-and-place wins side-by-side with the failed trial on the exact same salad-dressing task (`nextmode200 · object t2 tr4`: 32 rounds, 30 `stopped` turns, 95,090 native reasoning tokens) highlights both useful behaviors observed in these two wins and substantial retry overhead:

![Per-round native reasoning token profiles for the two official pick-and-place wins (A, B in green) versus a failed trial on the same salad-dressing task (C in red). Both wins stay brief (29–86 tokens) on routine steps and spike during grounding and recovery; the failed run burns thousands of tokens across stalled turns.](assets/success-vs-failure-token-profile.png)

Three concrete behaviors observed in these two wins:
1. **CoT length adapts to step difficulty, staying brief on routine moves**: Although the two wins totaled 10,142 and 26,323 native reasoning tokens, their medians were only **159** and **108 tokens**. Routine close and lift checks often took **29–86 tokens**—round 28 of the salad-dressing win used 62 tokens:
   > *"The wrist view now shows the gripper is low and the wide glass bulb of the bottle is right between the two open fingers... Now close the gripper to grasp the bulb firmly."*
   Long bursts clustered around localization, diagnosing misses, and obstacle avoidance, whereas Track C averaged thousands of tokens per turn (median 2,576, 17 turns >2,000 tok) without converging.
2. **Closed-loop grasp verification before transport**: Neither win carried blindly after closing. When finger width collapsed to `0.1–0.4 cm` and the bottle remained on the table, Qwen recognized an empty grasp and retried; transport began only after fingers held at **`3.4 cm`** (salad dressing) and **`1.5 cm`** (wine bottle) through a 12 cm test lift confirmed visually.
3. **Hypothesis revision and active directional probing**: After slipping on the dressing bottle's neck, Qwen shifted `+3 cm` forward on round 16 and lowered 7 cm further on round 27 to grasp the wide bulb. On round 20 of the wine-bottle win, unable to infer wrist axis sign from earlier combined moves, it ran a deliberate probe **changing only `x` translation (`+3.0 cm`) while opening the gripper (`+6.7 cm`)**:
   > *"Let me just do a clean test: from current (x=42, y=-3.5), move x by +3 only, open gripper, inspect... If bottle moves down (toward fingers) → correct direction is +x... I'll just pick +3 and observe. Decisive."*
   After one further grasp-lift-reposition retry across rounds 21–23, rounds 24–28 completed the grasp, lift, and carry to satisfy the cabinet predicate on round 28.

Classifying every round by recorded actions and gripper width also exposes the high retry overhead of the pose-delta interface (noting that phase counts measure overhead without proving every earlier exploratory round could simply be removed):

![Round-by-round action phase breakdown of Win 1, Win 2, and Fail 1: Win 1 spends 25/32 rounds (78%) in 8 missed-grasp loops before its final 6-round push; Win 2 spends 21/28 rounds (75%) on retries, 5 rounds with forgotten closed jaws, and round 20's probe before its final 5-round push; Fail 1 stalls on 30/32 rounds after Round 1's absolute-target and roll delta error.](assets/round-anatomy-breakdown.png)

- **Win 1 (`salad_dressing_win`, 32 rounds)**: After approaching on round 1, **rounds 2–26 (25 rounds, 78%)** go to 8 failed grasp-lift-reopen loops—on 5 of them, Qwen still spent an extra lift round even after `width` had already collapsed to `0.4 cm`. The final lower → grasp (`3.4 cm`) → lift → carry sequence occupies the **final 6 rounds (r27–r32, 19%)**—with `gripper.width = 0.0` on r29–r32 (no explicit open-jaw command recorded before the bottle separated into the basket).
- **Win 2 (`wine_bottle_win`, 28 rounds)**: **Rounds 3–23 (21 rounds, 75%)** go to retries and probing—including **rounds 5–9 (5 straight rounds)** where Qwen forgot to reopen closed jaws (`width = 0.1 cm`) before noticing *"jaws closed"* on round 10, followed by round 20's `x = +3.0` (+ open) probe and rounds 21–23's final retry. The winning grasp → lift → carry onto the cabinet occupies the **final 5 rounds (r24–r28, 18%)** (ending with two-finger contact at `1.7 cm`).

The three MuJoCo replay videos below show Win 1, the 95k-token failure on the exact same task, and Win 2 live:

<div class="video-grid">
  <figure class="video-figure">
    <div class="video-frame">
      <video controls playsinline muted preload="metadata" poster="assets/salad_dressing_win_poster.jpg">
        <source src="assets/salad_dressing_win.mp4" type="video/mp4">
      </video>
    </div>
    <figcaption><span class="fig-num">Video 02</span><span class="fig-caption">Pick-and-Place Win 1 (<code>nextmode200 · object t2 tr49</code>, 32 rounds / 10,142 tokens / median 159): 25 rounds (r2–26) go to retries before lowering 7 cm onto the wider glass bulb on round 27 finishes the carry across r27–32 (bottle separates into basket with no open-jaw command recorded).</span></figcaption>
  </figure>

  <figure class="video-figure">
    <div class="video-frame">
      <video controls playsinline muted preload="metadata" poster="assets/salad_dressing_fail_poster.jpg">
        <source src="assets/salad_dressing_fail.mp4" type="video/mp4">
      </video>
    </div>
    <figcaption><span class="fig-num">Video 03</span><span class="fig-caption">Same-Task Failure Contrast (<code>nextmode200 · object t2 tr4</code>, 32 rounds / 95,090 tokens / 30 stalls): Round 1 writes absolute targets and <code>roll=-3.14</code> into delta fields, leading to 30 stalled turns; Qwen realizes the delta mistake on round 22 and fits a spurious <code>x→z</code> rule on round 31 (10,227 tokens) before returning <code>stopped</code> again.</span></figcaption>
  </figure>

  <figure class="video-figure">
    <div class="video-frame">
      <video controls playsinline muted preload="metadata" poster="assets/wine_bottle_win_poster.jpg">
        <source src="assets/wine_bottle_win.mp4" type="video/mp4">
      </video>
    </div>
    <figcaption><span class="fig-num">Video 04</span><span class="fig-caption">Pick-and-Place Win 2 (<code>nextmode40 · goal t2 tr23</code>, 28 rounds / 26,323 tokens / median 108): after 5 rounds with forgotten closed jaws, round 20's <code>+3 cm</code> (plus open) probe, and r21–23 retry, r24–28 carry the bottle onto the cabinet top (fingers remain in two-finger contact at termination, unlike Video 02).</span></figcaption>
  </figure>
</div>

## Appendix: Exploratory Tests and the Opus 5.5 CoT Attempt

Alongside the standard LIBERO-40 and LIBERO-90 runs above, we carried out four supplementary exploratory checks:

- **A.1 Short-distance scenes and extended round cap (`easy_custom`, `long_unbounded2`)**: To check whether reducing clutter or raising the round cap would yield wins, we built simplified scenes placing the bowl 6 cm from the plate (30 `nothink` + 5 `think` episodes) and observed **0/35 successes**. Raising a long-horizon episode cap to 150 rounds (`long_unbounded2`) likewise ended in 105 consecutive all-zero turns (r46–150, 950 native reasoning tokens, final predicates still false). Neither intervention resolved the zero-shot control bottleneck in these probes.
- **A.2 Expert intermediate handover checks (`hand32`, `grip16`)**: To isolate post-grasp control, a scripted expert lifted the bowl first (`lifted`) and handed control to Qwen3.8-27B for 4 turns. In `hand32`, thinking branches recognized the held bowl and moved toward the plate, yet issued `+1.0` or `+1.2` width changes that **dropped 4 of 4 bowls**. Even after making the gripper sign rule explicit in `grip16`, thinking branches still dropped **6 of 8** while average reasoning length rose to 12k–14k tokens, showing that these prompt edits did not eliminate gripper sign errors.
- **A.3 Attempting to elicit expert-trajectory CoT from Claude Opus 5.5**: While exploring ways to collect concise reasoning traces, we also asked Claude Opus 5.5 to write CoT rationales for privileged expert trajectories in simulation and ran brief live interactive checks. Under our prompt and data pipeline, Opus 5.5 returned only brief, templated summaries (~35-word notes per step across 100 expert episodes derived from projected coordinates without inspecting raw frames, and 5 steps in live interactive testing). Those outputs therefore serve at most as formatting references rather than natural closed-loop CoT data.
- **A.4 Single-episode detailed system-prompt ablation (`prompt_guide1`, `prompt_guide2`)**: Keeping the exact same 7-D end-effector pose-delta controller, mode (`adaptive_b`), budget (50-round cap / 560 native physics steps), and starting state as Video 03 (`libero_object:2:4`), we ran a single-variable (`n = 1`) prompt ablation. Version `v1` supplied simulator-verified camera-to-base axes, strict relative-delta and zero-roll rules, and sign-controlled gripper semantics; `v2` added dual-camera wrist-parallax alignment (noting the true grasp point sits at the bottom edge between the black fingers rather than the vertical center of Image 2), decisive high-altitude approach steps, and empty-grasp recovery rules:

| Single-Episode Probe (`libero_object:2:4`) | Rounds | Native Reasoning Tokens (Avg/r) | `stopped` Stalls | `|droll| ≥ 1.5` | Highest Physical Progress |
| --- | ---: | ---: | ---: | ---: | --- |
| Baseline (Video 03) | 32 | 95,090 (2,972) | 30/32 (93.8%) | 1 (r1 `-3.14`) | Stalled high above table; never grasped |
| `prompt_guide1` (v1) | 47 | 28,686 (610) | 19/47 (40.4%) | 0 | Grasped bottle body on r44 (`1.9 cm`), slipped on r45 lift |
| `prompt_guide2` (v2) | 47 | 26,769 (570) | 15/47 (31.9%) | 0 | Grasped on r37 (`2.9 cm`), lifted 16 cm on r38 (`2.2 cm` held), carried `+18 cm` toward basket on r39 before slipping |

> As an `n = 1` single-episode probe, this does not establish suite-level success rates. Still, it illustrates both sides clearly: calibrated system-prompt guidance eliminated roll/format errors on this episode, cut mean reasoning tokens per turn by ~5×, and advanced a high-altitude failure into an actual grasp, 16 cm lift, and 18 cm carry; yet sub-2 cm 3D grasp alignment under the pose-delta interface still required dozens of corrective rounds and remained brittle during transport.
