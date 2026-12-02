# Observations on Qwen3.8-27B's Chain of Thought in LIBERO Simulation

## TL;DR

To see how an untrained reasoning model behaves when controlling a robot arm directly through text, we evaluated zero-shot Qwen3.8-27B in LIBERO using structured JSON commands. Centering on **LIBERO-40** (40 standard tasks across four suites), we ran **399 episodes** (14,420 decision rounds, 15.07M reasoning tokens, **4 wins / 1.00%**), alongside 270 LIBERO-90 `nothink` episodes (1 win) and 36 exploratory checks in the Appendix—totaling **705 zero-shot episodes, 26,164 rounds, 15.30M reasoning tokens, and 5 wins (0.71%)**.

Reading through these chain-of-thought (CoT) traces reveals three clear issues:
- **Most runs never reach the object**: In **88.4%** of episodes, the gripper never comes within 5 cm of the target. Enabling thinking reliably improves movement direction (median closest approach tightens from 23.1 cm to 16.5 cm), yet still falls short of the 8 cm finger span needed to grasp.
- **Compute drains into coordinate arithmetic and stalls**: **98.4%** of reasoning tokens are spent converting camera views into robot base axes; the longest **18.8%** of thinking rounds eat **68.2%** of all tokens; **45.3%** occur on stalled turns; and under our own custom adaptive mode (`adaptive_b`), the model still locks onto slow thinking **96.4%** of the time.
- **Useful thinking looks nothing like stalled churn**: Of the 5 wins, the 3 `nothink` successes were accidental contact or verbatim repeated pushing. Both genuine pick-and-place completions relied on thinking for error diagnosis, grasp checks, and active probing—while staying concise on routine steps.

## 1. Experimental Setup: LIBERO-40 Evaluation and LLM Control

### 1.1 What We Evaluated

Our main experiments focus on **LIBERO-40**, a standard benchmark of 40 tabletop manipulation tasks grouped into four 10-task suites covering spatial relations, object recognition, diverse goals, and long-horizon sequences. Using the same low-level controller throughout, we compared three modes:
- **`nothink` (built-in thinking toggle OFF)**: Thinking disabled on every turn; outputs the status line and action JSON directly.
- **`think` (built-in thinking toggle ON)**: Native thinking enabled on every turn for paired comparison against `nothink`.
- **`adaptive_b` (custom self-routing mode designed by us)**: Importantly, **`adaptive_b` is not a native Qwen3.8-27B mode—it is a routing wrapper we built ourselves on top of Qwen's thinking toggle**. We added a `next_mode` field to the JSON output so the model decides at the end of each round whether the next turn should run `fast` (thinking off) or `slow` (thinking on), paired with our own forced-slow guards: round 1 always thinks, and any controller `stopped` stall, post-grasp verification step, JSON parse failure, or streak of 4 consecutive fast turns automatically forces slow thinking on the next round.

Beyond LIBERO-40, we ran a 270-episode `nothink` sweep on **LIBERO-90** (90 tasks × 3 trials) to verify the broader zero-shot floor. Custom exploratory checks—short-distance simplified scenes, expert handover trials, a 150-round diagnostic, and our attempt to elicit expert-trajectory CoT from Claude Opus 5.5—are separated into the Appendix.

### 1.2 How the LLM Controls the Robot Arm

Control stays fully LLM-native with no separate continuous action head. Each closed-loop decision round runs in four steps:

1. **Dual-view observation and state**: MuJoCo renders two 512×512 RGB frames—a fixed third-person view showing tabletop layout and a wrist camera showing close-range geometry near the fingers—alongside the task instruction, current arm pose, gripper width, and short replies from previous turns (past native CoT is omitted to keep context bounded).
2. **Reasoning and JSON output**: On thinking rounds, the model generates native CoT first, followed by a brief status line and one JSON action block.
3. **Smooth low-level execution**: A parser passes the 7-D relative command to MuJoCo's Operational Space Controller (OSC), which executes smoothly over dozens of velocity-capped physics steps until returning one of five outcomes: `reached`, `stopped` (collision or joint limit), `timeout`, `budget` (episode step limit hit), or `done` (task solved).
4. **Feedback loop**: Updated camera images, robot state, and controller status return to the model for the next turn.

### 1.3 JSON Output Pattern

Qwen3.8-27B drives the arm through **7-D relative pose deltas** (centimetres for translation and gripper width, radians for rotation). Below is an actual output from round 28 of a successful salad-dressing pick-and-place (`nextmode200`):

```json
{
  "arm": { "x": 0.0, "y": 0.0, "z": 0.0, "roll": 0.0, "pitch": 0.0, "yaw": 0.0 },
  "gripper": { "width": -6.5 },
  "next_mode": "slow"
}
```

Two rules govern this output: all six `arm` fields are **deltas relative to the current pose**, not absolute targets; and `gripper.width` acts by sign—**negative values close the gripper, positive values open it, and `0.0` holds**. `next_mode` is active only in our custom `adaptive_b` mode to declare the next turn's thinking setting.

![Qwen3.8-27B's closed-loop JSON control pipeline on LIBERO, contrasting the built-in think/nothink toggle with our custom adaptive_b self-routing setup.](assets/control-loop-comparison.png)

## 2. Data Volume, Task Composition, and Success Rates

### 2.1 Experiment Batches and Scale

Across standard LIBERO, we ran 5 LIBERO-40 batches (399 episodes) and 1 LIBERO-90 scale check (270 episodes). All zero-shot runs were deterministically replayed in MuJoCo without model calls to verify outcomes:

| Batch | Scope | Mode | Episodes | Rounds | Thinking Rounds | Reasoning Tokens | Wins | Success Rate |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `full40` | LIBERO-40 (40 paired tasks, temp=0) | `think` + `nothink` | 80 | 1,290 | 604 | 645,714 | 1 | 1.25% |
| `nextmode40` | LIBERO-40 (40 tasks, random trials) | `adaptive_b` (custom) | 40 | 1,638 | 1,580 | 2,414,755 | 1 | 2.50% |
| `nextmode200` | LIBERO-40 (40 tasks × 5 trials) | `adaptive_b` (custom) | 199\* | 8,078 | 8,004 | 10,155,701 | 1 | 0.50% |
| `easy_work40` | Easier LIBERO-40 subset (Goal 25 / Obj 8 / Long 7) | `adaptive_b` (custom) | 40 | 1,712 | 1,606 | 1,851,704 | 0 | 0.00% |
| `easy_work40_fast` | Matched 40-episode control | `nothink` | 40 | 1,702 | 0 | 0 | 1 | 2.50% |
| **LIBERO-40 Subtotal** | **4 suites × 10 tasks** | **Mixed** | **399** | **14,420** | **11,794** | **15,067,874** | **4** | **1.00%** |
| `libero90` | LIBERO-90 (90 tasks × 3 trials) | `nothink` | 270 | 10,650 | 0 | 0 | 1 | 0.37% |
| **Standard LIBERO Total** | **LIBERO-40 + LIBERO-90** | **Mixed** | **669** | **25,070** | **11,794** | **15,067,874** | **5** | **0.75%** |

> \*`nextmode200` had 1 additional gate-stopped episode with zero rounds. Including the 36 exploratory runs in the Appendix (`easy_custom` 35 + `long_unbounded2` 1) brings the full zero-shot pool to **705 episodes, 26,164 rounds, 11,976 thinking rounds, 15,299,060 reasoning tokens, and 5 wins (0.71%)**.

![Episode volume, total native reasoning tokens, and zero-shot task wins across all six standard LIBERO batches, color-coded by thinking mode.](assets/libero-batch-scale.png)

### 2.2 Breakdown of LIBERO-40 Task Types

Splitting the 399 LIBERO-40 runs across the four task suites highlights how each category behaves and terminates:

| Task Type | Suite & Size | What It Tests & Representative Tasks | Episodes | Rounds | Reasoning Tokens | Wins | Dominant Terminations |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| **Spatial** | `libero_spatial` (10 tasks) | Relative placement among look-alike bowls (e.g., bowl between plate and ramekin → plate) | 80 | 2,384 | 3.23M | 0 (0.0%) | Step budget exhausted (75) |
| **Object** | `libero_object` (10 tasks) | Identifying varied items on a cluttered table (salad dressing, soup, ketchup → basket) | 95 | 3,459 | 2.97M | 1 (1.1%) | Step budget (45), round cap (37) |
| **Goal** | `libero_goal` (10 tasks) | Diverse interactions: turn on stove, open drawer, wine bottle onto cabinet, bowl onto stove | 130 | 4,731 | 4.28M | 3 (2.3%) | Step budget (60), round cap (44) |
| **Long** | `libero_10` (10 tasks) | Multi-step sequences (put two items in basket, turn on stove then place moka pot) | 94 | 3,846 | 4.59M | 0 (0.0%) | Round cap (49), controller blocked (28) |

![Termination outcomes and reasoning token consumption across the four LIBERO-40 suites (Spatial, Object, Goal, and Long).](assets/libero40-suite-breakdown.png)

Looking past the sub-1% win rate via deterministic replay gives a clearer view of physical progress:
- **Most runs stall before grasping**: In **623 of 705 runs (88.4%)**, the gripper never comes within 5 cm of the target; only 37 runs (5.2%) achieve finger contact or a grasp, and just 9 (1.3%) lift the object by at least 3 cm.
- **Thinking improves approach direction, not precision**: On the 80-episode matched-start `full40` baseline, `think` won 0/40 versus 1/40 for `nothink` (the accidental stove bump below); yet across its 33 paired pick-and-place tasks, `think` achieves a median closest approach of **16.5 cm** versus **23.1 cm** for `nothink`, getting at least 1 cm closer in **26 pairs versus 6** ($p = 0.0005$). Because the gripper opens only 8 cm wide, however, a 16.5 cm miss still closes on empty air.

![Left: highest physical stage reached across all 705 zero-shot replays. Right: paired full40 closest approach distance for think vs. nothink against the 8 cm gripper opening reference.](assets/experiment-scale-and-funnel.png)

## 3. CoT Analysis

### 3.1 Where Reasoning Compute Is Wasted

Across all 11,976 turns containing native CoT (98.5% from LIBERO-40), trace length is heavily skewed: the median is **467 tokens** and the mean is **1,278**, while the longest **18.8%** of turns (>2,000 tokens) consume **68.2%** of total reasoning compute, peaking at **56,137 tokens** in one round.

![Left: round share vs. token share across length buckets (red band marks the >2,000-token heavy tail). Right: share of 15.30M tokens covered by recurring CoT patterns, plus custom adaptive_b lock-in and absolute-roll errors.](assets/cot-waste-heavy-tail.png)

Four patterns absorb most of this budget:

1. **Mental coordinate conversion**: **90.5%** of thinking turns (**98.4%** of tokens, ~15.05M) deliberate how third-person and wrist views map onto robot base `x/y/z` axes and centimetre scales. In the worst case (`full40` BBQ sauce, round 1), the model spends **56,137 tokens** checking object identity and axis signs, breaks off mid-coordinate with empty final output, and executes **0 steps**. Across all runs, **32 thinking turns** produced zero motion (134.5k tokens).
2. **Hesitation and re-checking loops**: Turns containing `"Wait"` cover **95.0%** of all reasoning tokens; turns with three or more `"Hmm"` markers (23.6% of turns) consume **73.4%**; and 269 turns repeat the exact same numerical equation at least twice within a single trace.
3. **Deliberating after controller stalls**: **8,405 of 26,164 turns (32.1%)** end with `stopped`, absorbing **45.3%** (6.93M tokens) of all thinking. In one `nextmode200` run stuck at 55.5 cm height, the model spent **24,828 tokens** questioning what the $z$ axis meant before issuing another move that stalled after 7 steps.
4. **Custom adaptive mode locks onto slow thinking**: Across 11,578 turns of our custom `adaptive_b` mode, Qwen requested `"next_mode": "slow"` **96.4%** of the time (only 3.5% `fast`), rising to **97.1%** effective slow rounds after our escalation guards. Under ongoing spatial uncertainty, an untrained model rarely commits to fast mode on its own.

### 3.2 Why Most Runs Fail

Beyond running out of physics steps or rounds, three recurring errors dominate the traces:

- **Large anchor drift and absolute-angle mistakes**: Geometric reasoning often sounds coherent while starting from a badly shifted coordinate estimate. In two traces stating explicit XY targets, estimates missed ground truth by **9.8 cm** (cream cheese) and **21.0 cm** (ketchup), leaving subsequent turns refining empty tabletop space. Meanwhile, **817 turns** pasted the observed absolute wrist roll ($\approx \pm 3.14\text{ rad}$) into a relative delta field, twisting the gripper sideways.
- **CoT intent contradicted by JSON signs**: On round 3 of the `nextmode40` milk carton run, the CoT clearly states, *"Width is still 7.9 (open). Let me close it."*—yet the JSON outputs `"width": 3.0`, which commands opening and leaves the fingers stuck at 7.9 cm. As shown in the Appendix handover trials, similar unintended releases persist even when gripper signs are stated explicitly.
- **Repeated stalls on cluttered or multi-step tasks**: On `Long` (`libero_10`), nearly 30% of episodes (28/94) ended due to repeated controller blocking, while `Spatial` spent 75/80 episodes exhausting its step budget on small exploratory moves among identical bowls.

### 3.3 How All 5 Successes Happened

Inspecting every round of the 5 zero-shot wins separates them sharply into two groups:

| Winning Episode | Task | Mode | Turns | Reasoning Tokens | What Actually Happened |
| --- | --- | --- | ---: | ---: | --- |
| `full40` / `goal t7 tr0` | Turn on stove | `nothink` | 4 | 0 | **Accidental contact**: tried to press the burner, never mentioned the knob, bumped it while descending |
| `easy_work40_fast` / `goal t7 tr49` | Turn on stove | `nothink` | 13 | 0 | **Contact trial-and-error**: spotted the black dial and toggled yaw across 8 stalled turns until it clicked |
| `libero90` / `t0 tr7` | Close top drawer | `nothink` | 22 | 0 | **Repeated pushing**: emitted verbatim `[5, 15, 0, ...]` for 18 consecutive stalled turns until it shut |
| `nextmode200` / `object t2 tr49` | Salad dressing into basket | `adaptive_b` | 32 | 10,142 | **Complete pick, place & release**: fixed offset and grasp height across 7 misses, held the bulb, placed and released it in basket |
| `nextmode40` / `goal t2 tr23` | Wine bottle onto cabinet | `adaptive_b` | 28 | 26,323 | **Pick & place (still held at end)**: ran a single-axis probe for wrist X-axis sign, carried the bottle onto cabinet top (predicate met while fingers still closed) |

All 3 `nothink` wins came from single-contact bumps or repetitive pushing with zero grasping; **both genuine multi-stage pick-and-place wins occurred only with thinking enabled**. The replay clip below shows how the first `nothink` stove win actually happened:

<figure class="video-figure">
  <div class="video-frame">
    <video controls playsinline muted preload="metadata" poster="assets/stove_accidental_bump_poster.jpg">
      <source src="assets/stove_accidental_bump.mp4" type="video/mp4">
    </video>
  </div>
  <figcaption><span class="fig-num">Video 01</span><span class="fig-caption">Accidental hit (<code>full40 · goal t7 tr0</code>, <code>nothink</code>, 4 rounds / 0 tokens): aiming straight down at the burner, the arm inadvertently brushes the stove knob on round 4 and triggers the switch.</span></figcaption>
</figure>

### 3.4 What Genuine Successful CoT Looks Like

Comparing the two genuine pick-and-place wins side-by-side with a failed trial on the exact same salad-dressing task (`nextmode200 · object t2 tr4`: 32 rounds, 30 stalls, 95,090 tokens) highlights three defining traits:

![Per-round reasoning token profiles for the two genuine wins (A, B in green) versus a failed trial on the exact same salad-dressing task (C in red). Successful runs stay calm (29–86 tokens) on routine steps and spike only during grounding and recovery; the failed run burns thousands of tokens across stalled turns.](assets/success-vs-failure-token-profile.png)

1. **Effort rises for hard steps and stays brief on routine ones**: Although the two wins totaled 10,142 and 26,323 tokens, their medians were only **159** and **108 tokens**. Routine close and lift checks often took **29–86 tokens**—for instance, round 28 of the salad-dressing run used just 62 tokens:
   > *"The wrist view now shows the gripper is low and the wide glass bulb of the bottle is right between the two open fingers... Now close the gripper to grasp the bulb firmly."*
   Long bursts clustered strictly around initial localization, diagnosing repeated misses, and obstacle avoidance. By contrast, the same-task failure (Track C) had a median of **2,576 tokens** with 17 turns over 2,000 tokens and never converged.
2. **Closed-loop grasp verification before transport**: Neither win jumped straight into moving after closing. When finger width dropped to `0.1–0.4 cm` and the bottle stayed on the table, the model recognized an empty grasp and reopened; transport began only after fingers held at **`3.4 cm`** (salad dressing) and **`1.5 cm`** (wine bottle) through a 12 cm test lift confirmed visually.
3. **Hypothesis revision and active single-axis probing**: After repeated slips on the dressing bottle's narrow neck, the model corrected `+3 cm` forward on round 16 and lowered another 7 cm on round 27 to grab the wider bulb. On round 20 of the wine-bottle run, unable to tell from earlier combined moves whether the wrist view's vertical axis mapped to $+x$ or $-x$, it designed a clean single-axis test:
   > *"Let me just do a clean test: from current (x=42, y=-3.5), move x by +3 only, open gripper, inspect... If bottle moves down (toward fingers) → correct direction is +x... I'll just pick +3 and observe. Decisive."*
   Once axis direction was settled, it picked up the bottle and finished the task four turns later.

The three MuJoCo replay videos below show the genuine salad-dressing win, the 95k-token failure on the exact same task, and the wine-bottle win featuring the round 20 single-axis probe:

<div class="video-grid">
  <figure class="video-figure">
    <div class="video-frame">
      <video controls playsinline muted preload="metadata" poster="assets/salad_dressing_win_poster.jpg">
        <source src="assets/salad_dressing_win.mp4" type="video/mp4">
      </video>
    </div>
    <figcaption><span class="fig-num">Video 02</span><span class="fig-caption">Genuine Win 1 (<code>nextmode200 · object t2 tr49</code>, 32 rounds / 10,142 tokens / median 159): after slipping on the narrow neck, Qwen lowers 7 cm to grasp the wider glass bulb, verifies lift, and places it in the basket.</span></figcaption>
  </figure>

  <figure class="video-figure">
    <div class="video-frame">
      <video controls playsinline muted preload="metadata" poster="assets/salad_dressing_fail_poster.jpg">
        <source src="assets/salad_dressing_fail.mp4" type="video/mp4">
      </video>
    </div>
    <figcaption><span class="fig-num">Video 03</span><span class="fig-caption">Same-Task Failure Contrast (<code>nextmode200 · object t2 tr4</code>, 32 rounds / 95,090 tokens / 30 stalls): on the exact same task as Video 02, the arm stalls repeatedly and burns thousands of tokens per turn without lifting the bottle.</span></figcaption>
  </figure>

  <figure class="video-figure">
    <div class="video-frame">
      <video controls playsinline muted preload="metadata" poster="assets/wine_bottle_win_poster.jpg">
        <source src="assets/wine_bottle_win.mp4" type="video/mp4">
      </video>
    </div>
    <figcaption><span class="fig-num">Video 04</span><span class="fig-caption">Genuine Win 2 (<code>nextmode40 · goal t2 tr23</code>, 28 rounds / 26,323 tokens / median 108): round 20 runs a deliberate <code>+3 cm</code> single-axis probe to resolve wrist orientation, then carries the bottle onto the cabinet top to satisfy the official predicate (note the fingers remain closed around the bottle at termination, unlike Video 02's full release).</span></figcaption>
  </figure>
</div>

Even in these two best runs, however, Qwen still needed 28–32 rounds (7–17 minutes), spending most of its effort translating camera images into 7-D pose deltas.

## Appendix: Exploratory Tests and the Opus 5.5 CoT Attempt

Alongside the standard LIBERO-40 and LIBERO-90 runs above, we carried out three supplementary exploratory checks:

- **A.1 Short-distance scenes and extended round cap (`easy_custom`, `long_unbounded2`)**: To test whether failures stemmed from tabletop clutter or tight step limits, we built simplified scenes placing the bowl just 6 cm from the plate (30 `nothink` + 5 `think` episodes) and still saw **0/35 successes**. Raising a long-horizon episode cap to 150 rounds (`long_unbounded2`) likewise ended in drift and exhaustion—showing the bottleneck is zero-shot 3D localization rather than horizon length.
- **A.2 Expert intermediate handover checks (`hand32`, `grip16`)**: To isolate post-grasp control, a scripted expert lifted the bowl first (`lifted`) and handed control to Qwen3.8-27B for 4 turns. In `hand32`, thinking branches recognized the held bowl and moved toward the plate, yet issued `+1.0` or `+1.2` width changes that **dropped 4 of 4 bowls**. Even after making the gripper sign rule explicit (`grip16`), thinking branches still dropped **6 of 8** while doubling average reasoning length to 12k–14k tokens.
- **A.3 Attempting to elicit expert-trajectory CoT from Claude Opus 5.5**: While exploring ways to collect concise reasoning traces, we also tried asking Claude Opus 5.5 to write CoT rationales for privileged expert trajectories in simulation (as well as run brief interactive trials). Due to model behavior and output constraints, Opus 5.5 was reluctant to produce full, natural step-by-step CoT: in practice, it only generated brief, templated summaries (for instance, ~35-word notes per step across 100 expert episodes derived from projected coordinates without inspecting raw frames, and only 5 turns in live interactive testing). Those outputs therefore serve at most as formatting references rather than natural closed-loop CoT data.
