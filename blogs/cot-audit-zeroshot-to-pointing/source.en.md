# Reading 705 Robot Traces: How LLMs Control an Arm, Waste Tokens, and Succeed

## Abstract

We ran Qwen3.8-27B zero-shot on LIBERO—reading camera frames and writing JSON commands directly—for 705 episodes, 26,164 turns, and 15.30M chain-of-thought (CoT) tokens. Only 5 episodes succeeded (0.71%), and in 88.4% of runs the gripper never got within 5 cm of the target object. After reading through the actual CoT logs, this post covers four things: how the LLM drives the arm via JSON, how much data we collected, where tokens go to waste and what the only two real pick-and-place wins look like, and why we are switching to a pointing interface to train smaller Qwen3.5 models.

## 1. How the LLM Controls the Arm

We do not attach a separate action head. A general vision-language model controls the robot through text in a four-step loop:

1. **Read images and state**: MuJoCo renders two 512×512 views (a fixed third-person view and a wrist camera) and passes them with the instruction, arm pose, gripper width, and brief replies from prior turns (old thinking traces are omitted from history).
2. **Think and emit JSON**: Depending on the mode (`nothink`, fixed `think`, or self-switched `adaptive_b`), the model optionally writes CoT, then outputs a short status line and one JSON action block.
3. **Run the controller**: A parser sends the JSON to MuJoCo's Operational Space Controller (OSC), which moves smoothly over dozens of physics steps and returns `reached`, `stopped` (collision or joint limit), `timeout`, `budget` (step cap hit), or `done` (task succeeded).
4. **Loop on fresh frames**.

![Two control interfaces sharing the same dual-camera views and OSC controller: left, the 7-D pose-delta interface used in the 705 zero-shot runs; right, the new image-pointing and discrete gripper interface.](assets/control-loop-comparison.png)

### JSON Output Format

The 705 zero-shot runs used **7-D relative deltas** (cm for position and gripper width, radians for angles). Here is a verbatim turn from a winning salad-dressing run (`nextmode200`, round 28):

```json
{
  "arm": { "x": 0.0, "y": 0.0, "z": 0.0, "roll": 0.0, "pitch": 0.0, "yaw": 0.0 },
  "gripper": { "width": -6.5 },
  "next_mode": "slow"
}
```

Two rules matter: every `arm` value is a **relative delta**, and `gripper.width` acts by sign—**negative closes, positive opens, `0.0` holds**. In `adaptive_b`, `next_mode` requests `fast` or `slow` for the next turn.

Asking an LLM to convert camera pixels into base-frame centimetres and remember gripper signs every step turned out to be the main bottleneck. Our new interface simplifies control to **pointing on the image plus discrete open/close**, prefixed by a budget tag (`[none]` or `[short]`):

```text
<think>
[short] Two black bowls. Plate at (772, 726), ramekin at (707, 518);
the bowl at (743, 621) sits between them. Hover over its right rim.
</think>
```

```json
{"op": "move", "cam": "agent", "x": 794.5, "y": 600.8, "h": 9.9}
```

```text
<think>[none]</think>
```

```json
{"op": "grip", "state": "close"}
```

There are just three commands: `move` (point on a 0–1000 grid; the controller uses depth and calibration to back-project a 3-D point plus height `h` cm), `lift` (vertical move `dz` cm), and `grip` (`"open"` or `"close"`). A 10 cm pointed move lands within 0.05 cm, and gripper sign mix-ups disappear.

## 2. Experiments, Data Volume, and Success Rates

We ran three groups of experiments on LIBERO: 9 zero-shot pose batches, 2 handover pilots starting partway through an expert rollout (`hand32` / `grip16`), and pointing-interface expert datasets (`expert_spatial` / `opus100`).

| Batch / Dataset | Mode | Episodes | Turns | Thinking Turns | Reasoning Tokens | Wins | Success Rate |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `full40` (40 paired tasks) | `think` + `nothink` | 80 | 1,290 | 604 | 645,714 | 1 | 1.25% |
| `nextmode40` (40 tasks) | `adaptive_b` | 40 | 1,638 | 1,580 | 2,414,755 | 1 | 2.50% |
| `nextmode200` (40 × 5) | `adaptive_b` | 199\* | 8,078 | 8,004 | 10,155,701 | 1 | 0.50% |
| `easy_work40` / `_fast` | `adaptive_b` / `nothink` | 80 | 3,414 | 1,606 | 1,851,704 | 1 | 1.25% |
| `libero90` (90 × 3) | `nothink` | 270 | 10,650 | 0 | 0 | 1 | 0.37% |
| `easy_custom` + `long_unbounded2` | `nothink` / `think` / `adaptive_b` | 36 | 1,094 | 182 | 231,186 | 0 | 0.00% |
| **Zero-Shot Total** | **Qwen3.8-27B pose control** | **705** | **26,164** | **11,976** | **15,299,060** | **5** | **0.71%** |
| `hand32` / `grip16` (handover) | `think` / `nothink` | 48 | 192 | 96 | — | 1 | 2.08% |
| `expert_spatial` (pointing expert) | `[short]` / `[none]` / `[long]` | 200 | 1,399 | — | — | 174 | 87.0% |
| `opus100` (concise CoT overlay) | `[short]` / `[none]` | 100 | 700 | 200 `[short]` | — | 100 | 100%\*\* |

> \*Excludes 1 gate-stopped run and 10 hand-authored `ref10` demos.  
> \*\*20 of the 26 failures in `expert_spatial` are task 4 (bowl inside a drawer); the other 9 tasks succeed 174/180 times (96.7%). `opus100` keeps 100 winning action sequences and rewrites only their brief reasoning.

Replaying all 705 zero-shot runs in MuJoCo against ground truth shows where they actually break down:

![Left: episode volume and success rate across batches. Right: furthest physical stage reached across 705 zero-shot replays and the paired full40 closest-approach comparison.](assets/experiment-scale-and-funnel.png)

- **88.4% (623/705) never reach the object**: the arm never comes within 5 cm. Only 37 runs (5.2%) touch or grasp it, and just 9 (1.3%) lift it at least 3 cm.
- **Thinking does help direction, just not enough to grasp**: on 33 paired pick-and-place tasks in `full40`, thinking reaches a median closest distance of **16.5 cm** vs. **23.1 cm** without thinking—closer in **26 pairs vs. 6** ($p = 0.0005$). With an 8 cm gripper opening, 16.5 cm still grabs empty air; even 6 cm bowl-to-plate scenes (`easy_custom`) went 0/35.

## 3. What We Found in the CoT Logs

### 3.1 Where 15.30M Reasoning Tokens Go

Across 11,976 thinking turns, trace length is heavily skewed: median **467 tokens**, mean **1,278**, top 18.8% (>2,000 tokens) burning **68.2%** of all tokens, and a single-turn peak of **56,137 tokens**.

![Left: share of thinking turns vs. share of total reasoning tokens by length bucket. Right: share of the 15.30M tokens spent in overlapping deliberation patterns, plus adaptive routing lock-in and roll-delta errors.](assets/cot-waste-heavy-tail.png)

Four habits absorb almost all of the compute:
1. **98.4% goes to mental coordinate math**: 90.5% of thinking turns debate camera-to-base axes and cm scales. In the worst turn (`full40` BBQ sauce, round 1), the model wrote **56,137 tokens**, broke off mid-coordinate, emitted no JSON, and moved the arm **0 steps** (32 zero-step thinking turns total).
2. **Self-doubt loops**: Turns with `"Wait"` take **95.0%** of all reasoning tokens; turns with three or more `"Hmm"`s take **73.4%**; 269 turns repeat the exact same arithmetic equation twice or more in one trace.
3. **Thinking while stuck**: 32.1% of all turns stalled (`stopped`), and **45.3%** (6.93M tokens) of thinking went into stalled turns. One arm locked at 55.5 cm burned **24,828 tokens** questioning whether $z$ even meant height before stalling again.
4. **Refusing to switch to `fast`**: Across `adaptive_b`, the model asked for `slow` **96.4%** of the time (3.5% `fast`), ending up at **97.1%** effective `slow` after safety guards.

### 3.2 Why Most Runs Fail

Three concrete bugs stand out:
- **Wrong coordinates, tidy logic**: In two checked traces stating explicit XY coordinates, estimates missed by **9.8 cm** (cream cheese) and **21.0 cm** (ketchup), and later turns kept tweaking around the wrong spot. On **817 turns**, the model also copied absolute roll ($\approx \pm 3.14$ rad) into a delta field, twisting the wrist sideways.
- **Saying "close" while sending "open"**: On round 3 of `nextmode40` milk carton, the CoT writes *"Width is still 7.9 (open). Let me close it."*—then sends `"width": 3.0`, which commands opening.
- **Prompting doesn't fix it**: In `hand32`, an expert lifted the bowl first and handed control to Qwen for 4 turns. Thinking carried the bowl toward the plate, then sent `+1.0` / `+1.2` to "adjust" the fingers and **dropped 4/4 bowls**. Writing the sign rule directly into the prompt (`grip16`) still dropped **6/8** thinking branches while doubling token count to ~12k–14k.

### 3.3 All 5 Zero-Shot Wins: 3 Hits vs. 2 Real Pick-and-Places

| Winning Run | Task | Mode | Turns | Reasoning Tokens | What Actually Happened |
| --- | --- | --- | ---: | ---: | --- |
| `full40` / `goal t7 tr0` | Turn on stove | `nothink` | 4 | 0 | **Accidental bump**: aimed for the burner, never mentioned the knob, hit it descending |
| `easy_work40_fast` / `goal t7 tr49` | Turn on stove | `nothink` | 13 | 0 | **Contact trial-and-error**: spotted the dial and twisted yaw across 8 stalled turns |
| `libero90` / `t0 tr7` | Close top drawer | `nothink` | 22 | 0 | **Brute-force loop**: repeated `[5, 15, 0, ...]` 18 stalled turns in a row |
| `nextmode200` / `object t2 tr49` | Salad dressing into basket | `adaptive_b` | 32 | 10,142 | **Genuine pick-and-place**: recovered from 7 misses, grabbed the wide bulb, dropped in basket |
| `nextmode40` / `goal t2 tr23` | Wine bottle onto cabinet | `adaptive_b` | 28 | 26,323 | **Genuine pick-and-place**: ran a single-axis probe to resolve X sign, cleared shelf onto cabinet |

All 3 `nothink` wins were single-contact pushes or bumps; **both real pick-and-place wins happened only with thinking enabled**.

### 3.4 What Genuine Successful CoT Looks Like

![Per-turn reasoning tokens for the two genuine pick-and-place wins (A, B) versus the 7-decision opus100 pointing structure (C). Dark peaks mark localization, miss diagnosis, and obstacle recovery; light valleys (29–86 tokens) are routine close and lift checks.](assets/success-vs-failure-token-profile.png)

Those two genuine wins share three clear traits:
1. **Short on routine steps, long only when stuck**: Their medians were just **159** and **108 tokens**, with routine close and lift checks taking **29–86 tokens** (round 28 of the dressing win took 62 tokens: confirm the wide bulb is between the fingers and close). Long bursts only appeared at **localization**, **diagnosing repeated misses**, and **clearing obstacles**. By contrast, a failed run on the same dressing task (`t2 tr4`) burned **95,090 tokens** across 32 turns (median 2,576).
2. **Checking width plus a test lift**: Width dropping to `0.1–0.4 cm` with the bottle still on the table triggered a retry; only after fingers held at **`3.4 cm`** (dressing) and **`1.5 cm`** (wine) through a 12 cm lift did transport begin.
3. **Revising hypotheses—and running a clean probe**: After slipping off the neck, the dressing run shifted `+3 cm` forward and dropped 7 cm to the wider bulb. On round 20 of the wine run, unsure which way $+x$ moved in the wrist view, the model designed a clean test:
   > *"Let me just do a clean test: from current (x=42, y=-3.5), move x by +3 only, open gripper, inspect... I'll just pick +3 and observe. Decisive."*
   Four turns later, it grasped the bottle and placed it on the cabinet.

Even then, both wins needed 28–32 turns and 7–17 minutes fighting 7-D pose deltas. In our new pointing format (`opus100`, Panel C), a pick-and-place takes **7 steps**: two ~35-word `[short]` checks (`d0` and `d4`) and five zero-token `[none]` steps.

## 4. Open Problems and Next Steps

Four practical issues sit in front of us: the 0.71% zero-shot floor is too low to learn budget allocation directly; prompting alone does not fix `slow` lock-in or gripper drops; a single L20 GPU (40 GB cap) cannot fine-tune 27B, so we train same-family Qwen3.5-2B/4B models and keep 27B as a zero-shot reference; and pointing still misses occluded surfaces like drawers (Spatial task 4, 0/20) or deep baskets, which will need two-stage third-person-to-wrist moves.

Our next four steps:
1. **Cold-start SFT on pointing data**: LoRA-tune Qwen3.5-2B first, then 4B, on `expert_spatial` (174/200) and `opus100` (100 concise CoT demos), targeting >30% dev success and ≤5 cm median pointing error.
2. **Fork the same state under different budgets**: Restore decision snapshots on a working policy and run `[none]`, `[short]`, and `[long]` from the exact same state to measure where thinking truly helps physical progress.
3. **Train the policy's own budget tag with closed-loop PPO**: Optimize the tag, reasoning, and JSON action together under one per-step reward balancing physical progress against token count:

$$
r_t = \Phi(s_{t+1}) - \Phi(s_t) - \lambda\, c_t + \mathbb{1}[\text{terminal}]\, S
$$

   Here $\Phi(s)$ is simulator progress used only during training (never shown at test time), $c_t$ is generated tokens, $S$ is task success, and $\lambda$ adjusts with dev success while separate tag normalization and an entropy floor prevent mode collapse.
4. **Test on unseen starts and recovery faults**: Compare against fixed budgets, uniform length penalties, random tags, and simple heuristics—aiming to preserve full-thinking success and grasp recovery at under 40% of its reasoning tokens.
