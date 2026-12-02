# Auditing 705 Zero-Shot LIBERO Traces: Control, Waste, and Genuine CoT

## Abstract

When a reasoning vision-language model (VLM) controls a robotic arm directly through text in closed loop (a Robot-Use Agent, or RUA), the first obstacle is not how to compress its chain of thought, but understanding what its reasoning actually accomplishes under the chosen action interface. We audited 9 zero-shot rollout batches of Qwen3.8-27B on LIBERO using a 7-D pose-delta interface—covering 705 non-empty model episodes, 26,164 control rounds, 11,976 rounds with non-empty native Chain of Thought (CoT), and 15,299,060 reported reasoning tokens—alongside 48 phase-handover and gripper-prompt control branches, 200 scripted pointing-interface demonstrations, and 100 grounded CoT overlays. Deterministic replay shows that zero-shot pose-delta control achieves only 0.71% episode success (5/705), with 88.4% of episodes (623/705) never bringing the tool point within 5 cm of the target object. Reasoning compute is heavily right-skewed: 18.8% of thinking rounds (>2,000 tokens) consume 68.2% of all reasoning tokens, 98.4% of tokens occur in rounds deliberating camera-to-base axes and coordinate conversions, and 45.3% are spent on rounds where the controller stalls (`stopped`). Inspecting every model success round-by-round reveals that all 3 `nothink` successes are single-contact pushes or accidental bumps, whereas both genuine multi-stage pick-and-place successes occur under thinking (`adaptive_b`) and exhibit a spiky bimodal token profile paired with proprioceptive verification and active hypothesis revision. Guided by these findings, we redesigned the control interface around 2-D image pointing and discrete gripper primitives (reducing a pick-and-place from 20–50 rounds to 7 checkable decisions, with 87.0% scripted expert coverage overall and 96.7% excluding the top-drawer task) and lay out a falsifiable path from Qwen3.5-2B/4B cold-start SFT and fork-based Value of Thinking (VoT) measurement to on-policy PPO.

## 1. Experimental Design: How an LLM Controls a Robot in Closed Loop

We study an **LLM-native Robot-Use Agent**: rather than attaching a separate VLA continuous action head, a general vision-language model reads camera images and robot state, optionally generates a chain of thought, and emits the next robot command as structured JSON text. Our empirical investigation spans two action interfaces—starting with a large-scale zero-shot audit and handover diagnosis on a **7-D pose-delta interface**, then pivoting to a **v3 image-pointing + discrete gripper interface** designed to remove the failure modes uncovered in the traces.

### 1.1 The Closed-Loop Execution Cycle

At each outer decision round $t$, the environment and model execute a four-stage loop:

1. **Multimodal observation assembly**: MuJoCo renders two 512×512 RGB views—a fixed third-person `agentview` camera capturing global tabletop layout and containers, and an eye-in-hand `wrist` camera providing close-range geometry between fingers and objects. These images are paired with the task instruction, proprioceptive state (end-effector position, Euler angles, gripper width), and a sliding history of prior public assistant replies. To bound context length, prior native `<think>` traces are excluded from the multi-turn history.
2. **Mode routing and text generation**: Depending on the active condition (`nothink`, fixed `think`, or self-routed `adaptive_b`), the model optionally writes native CoT into its reasoning channel before producing a brief summary sentence and a fenced JSON action block in its final content channel.
3. **Action parsing and closed-loop control**: A parser extracts the command and hands it to `MotionController`, which wraps robosuite's Operational Space Controller (OSC). Each language decision executes across dozens of low-level physics steps under velocity clipping until one of five outcomes occurs: `reached` (target pose achieved), `stopped` (contact stall or joint limit), `timeout` (per-command step limit), `budget` (episode native-step cap reached), or `done` (official task goal predicate satisfied).
4. **Physical feedback**: After the controller finishes, fresh dual-view images and updated proprioception are returned to the model for round $t+1$, continuing until success or episode termination.

![Comparison of the two closed-loop control interfaces sharing identical dual-camera observations and OSC execution: left, the 7-D pose-delta interface audited across 705 zero-shot episodes; right, the v3 image-pointing and discrete gripper interface.](assets/control-loop-comparison.png)

### 1.2 Output JSON Patterns

During the zero-shot audit (9 batches including `full40`, `nextmode40`, and `nextmode200`), the model controls the arm via 7-D relative deltas. The block below is taken verbatim from round 28 of a genuine pick-and-place success (`nextmode200`, salad dressing into basket) under the `adaptive_b` routing prompt:

```json
{
  "arm": {
    "x": 0.0,
    "y": 0.0,
    "z": 0.0,
    "roll": 0.0,
    "pitch": 0.0,
    "yaw": 0.0
  },
  "gripper": {
    "width": -6.5
  },
  "next_mode": "slow"
}
```

Under this pose-delta contract:
- `arm.x / y / z` specify relative translations in the robot base frame (in centimetres), and `roll / pitch / yaw` specify relative Euler angle increments (in radians);
- `gripper.width` specifies a relative finger-width change (in centimetres), which the controller maps by sign: **negative values command closing, positive values command opening, and `0.0` holds the current state**;
- `next_mode` (`"fast"` or `"slow"`), active only in `adaptive_b`, lets the model request whether the next round should invoke thinking, subject to hard safety guards (mandatory round-1 thinking, forced escalation after `controller_stopped`, post-grasp verification after negative gripper commands, parse-failure recovery, and a fast-streak cap).

After auditing where this interface broke down, our v3 pipeline replaces 7-D pose deltas with **image pointing plus discrete gripper commands**, while making the reasoning budget an explicit tag (`[none]`, `[short]`, or `[long]`) written by the policy itself. Below are two verbatim decisions from the `opus100` efficient-CoT dataset (decision 0 target grounding and decision 2 grasp closure in the same episode):

```text
<think>
[short] Two black bowls. The plate is at (772, 726) and the ramekin at (707, 518);
the bowl at (743, 621) sits on the line between them, while the other one at
(851, 525) is off to the right of the ramekin. Target: (743, 621).
Hover over its right rim.
</think>
```

```json
{"op": "move", "cam": "agent", "x": 794.5, "y": 600.8, "h": 9.9}
```

```text
<think>
[none]
</think>
```

```json
{"op": "grip", "state": "close"}
```

This interface exposes exactly three generic primitives: `move` (a 0–1000 normalized image point back-projected into 3-D base coordinates using rendered depth and calibrated camera geometry, elevated by `h` cm), `lift` (vertical displacement `dz` cm), and `grip` (discrete `"open"` or `"close"`). It removes manual pixel-to-metre arithmetic and signed-width ambiguity from the model; in validation tests, a 10 cm pointed move lands within 0.05 cm of its 3-D target.

## 2. Experiments, Data Volume, and Success Rates

Across the standard LIBERO suites (Spatial, Object, Goal, Long / LIBERO-10, and LIBERO-90) plus custom short-distance ladder scenes, we ran three families of experiments: large-scale zero-shot pose-delta rollouts, expert-initialized phase-handover pilots (`hand32` and `grip16`), and pointing-interface expert demonstrations with tagged reasoning. Every zero-shot episode was deterministically replayed in MuJoCo without model calls to measure privileged physical progress (705/705 faithful replays).

### 2.1 Complete Run Inventory

| Batch / Dataset | Protocol & Control Interface | Reasoning Mode | Episodes / Branches | Decision Rounds | Native CoT Rounds | Total Reasoning Tokens | Successes | Success Rate |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `full40` | Zero-shot 7-D pose (40 paired tasks, temp=0) | `think` + `nothink` | 80 | 1,290 | 604 | 645,714 | 1 | 1.25% |
| `nextmode40` | Zero-shot 7-D pose (40 tasks, random trials) | `adaptive_b` | 40 | 1,638 | 1,580 | 2,414,755 | 1 | 2.50% |
| `nextmode200` | Zero-shot 7-D pose (40 tasks × 5 trials) | `adaptive_b` | 199\* | 8,078 | 8,004 | 10,155,701 | 1 | 0.50% |
| `easy_work40` | Zero-shot 7-D pose (40 easy-ranked trials) | `adaptive_b` | 40 | 1,712 | 1,606 | 1,851,704 | 0 | 0.00% |
| `easy_work40_fast` | Zero-shot 7-D pose (matched 40 trials) | `nothink` | 40 | 1,702 | 0 | 0 | 1 | 2.50% |
| `libero90` | Zero-shot 7-D pose (90 tasks × 3 trials) | `nothink` | 270 | 10,650 | 0 | 0 | 1 | 0.37% |
| `easy_custom` | Zero-shot 7-D pose (6 bowl-plate ladder scenes) | `nothink` | 30 | 809 | 0 | 0 | 0 | 0.00% |
| `easy_custom_think` | Zero-shot 7-D pose (6 cm ladder matched check) | `think` | 5 | 135 | 135 | 169,872 | 0 | 0.00% |
| `long_unbounded2` | Zero-shot 7-D pose (150-round diagnostic) | `adaptive_b` | 1 | 150 | 47 | 61,314 | 0 | 0.00% |
| **Zero-Shot Model Total** | **9 Qwen3.8-27B zero-shot pose batches** | **Mixed** | **705** | **26,164** | **11,976** | **15,299,060** | **5** | **0.71%** |
| `hand32` | Phase-handover pilot (expert roots + 4 model rounds) | `think` / `nothink` | 32 | 128 | 64 | — | 1 | 3.13% |
| `grip16` | Explicit gripper-semantics prompt control (`lifted`/`over`) | `think` / `nothink` | 16 | 64 | 32 | — | 0 | 0.00% |
| `expert_spatial` | v3 pointing scripted expert (LIBERO-Spatial train split) | `[short]` / `[none]` / `[long]` | 200 | 1,399 | 1,826 targets\*\* | — | 174 | 87.00% |
| `opus100` | v3 pointing CoT overlay (Claude Opus 5.5) | `[short]` / `[none]` | 100 | 700 | 200 `[short]` | — | 100 | 100.0%\*\*\* |

> Notes: \*`nextmode200` has 1 additional zero-round gate-stop episode (706 total model entries + 10 hand-authored `ref10` demos = 716 entries / 26,274 rows in the raw export; `ref10` is excluded from model rates). \*\*In `expert_spatial`, 1,399 executed decisions carry an alternative budget target with probability 0.30, yielding 1,826 SFT text targets; 20 of the 26 failures belong to task 4 (bowl inside a drawer), leaving 174/180 (96.7%) across the other nine tasks. \*\*\*`opus100` overlays concise grounded reasoning onto 100 already-successful `expert_spatial` trajectories while keeping their verified actions unchanged.

Breaking the 705 zero-shot model episodes down by merged CoT file:

| CoT File (Task Suite) | Model Episodes | Decision Rounds | Native CoT Rounds | Total Reasoning Tokens | Successes | Success Rate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `spatial.jsonl` (LIBERO-Spatial) | 80 | 2,384 | 2,256 | 3,226,638 | 0 | 0.00% |
| `object.jsonl` (LIBERO-Object) | 95 | 3,459 | 2,814 | 2,965,667 | 1 | 1.05% |
| `goal.jsonl` (LIBERO-Goal + custom ladder) | 165 | 5,675 | 3,480 | 4,453,636 | 3 | 1.82% |
| `long.jsonl` (LIBERO-10) | 95 | 3,996 | 3,426 | 4,653,119 | 0 | 0.00% |
| `pretrain.jsonl` (LIBERO-90) | 270 | 10,650 | 0 | 0 | 1 | 0.37% |
| **Total** | **705** | **26,164** | **11,976** | **15,299,060** | **5** | **0.71%** |

### 2.2 The Physical Progress Funnel: Closer Approach Without Grasps

Episode success alone (0.71%) might suggest that thinking adds no physical benefit. Replaying every episode against simulator ground truth—scoring the maximum physical stage reached from Stage 0 (never within 5 cm of the object root) to Stage 5 (task success)—reveals a more nuanced bottleneck:

![Left: episode volume and task success rate across all zero-shot batches, handover pilots, and the v3 pointing expert. Right: deterministic replay stage funnel across 705 zero-shot episodes and the paired full40 closest-approach comparison.](assets/experiment-scale-and-funnel.png)

- **88.4% never cross the 5 cm approach boundary**: 623 of 705 zero-shot episodes stall at Stage 0. Only 37 (5.2%) achieve finger contact or grasp (Stage 2), 9 (1.3%) lift the object by at least 3 cm (Stage 3), 12 (1.7%) satisfy a sub-predicate (Stage 4), and 5 (0.7%) finish the task.
- **Paired controls show thinking genuinely improves approach**: Across 33 paired pick-and-place tasks in `full40`, `think` achieves a median closest approach of **16.5 cm** versus **23.1 cm** for `nothink`, moving at least 1 cm closer in **26 pairs versus 6** (median difference $-9.42\text{ cm}$, sign test $p = 0.0005$). The matched `easy_work40` vs. `easy_work40_fast` pair repeats the direction (19 vs. 8 pairs, median difference $-5.90\text{ cm}$, $p = 0.0522$). On the 10 LIBERO-Object official initial states, the first `think` command reduces horizontal distance to the target by **9.87 cm** on average (versus 7.77 cm for mismatched-task displacements, a 2.10 cm net gain), compared with **2.49 cm** for `nothink` (0.43 cm net).
- **Yet 16.5 cm remains well outside graspable range**: With an 8 cm maximum finger opening, a 16.5 cm error still closes on empty air. Even when bowl and plate are placed 6 cm apart (`easy_custom`), zero-shot success stays at 0/35—showing that the floor comes from 2-D-to-3-D pose grounding and action encoding rather than transport distance.

## 3. CoT Analysis: Failure Modes, Token Waste, and Genuine Successes

We audited all 11,976 non-empty native reasoning traces (15,299,060 tokens) programmatically and read through all 5 zero-shot model successes, the 1 handover success, and canonical failure traces directly.

### 3.1 Where Reasoning Compute Is Wasted

Per-round reasoning length spans three orders of magnitude: median **467 tokens**, mean **1,277.5**, p90 **3,546**, p95 **5,424**, p99 **10,065**, and maximum **56,137 tokens** in a single turn.

![Heavy-tail reasoning token concentration across length buckets (left) and share of the 15.30M total tokens appearing in overlapping deliberation patterns (right), alongside adaptive routing lock-in and absolute-roll counts.](assets/cot-waste-heavy-tail.png)

| Reasoning Tokens / Round | Thinking Rounds | Share of Rounds | Total Reasoning Tokens | Share of Tokens |
| --- | ---: | ---: | ---: | ---: |
| `≤ 200` | 4,124 | 34.4% | 378,077 | 2.5% |
| `201 – 500` | 2,018 | 16.9% | 669,395 | 4.4% |
| `501 – 1,000` | 1,843 | 15.4% | 1,338,846 | 8.8% |
| `1,001 – 2,000` | 1,738 | 14.5% | 2,469,105 | 16.1% |
| `2,001 – 5,000` | 1,537 | 12.8% | 4,846,755 | 31.7% |
| `5,001 – 10,000` | 591 | 4.9% | 3,984,203 | 26.0% |
| `> 10,000` | 125 | 1.0% | 1,612,679 | 10.5% |

Four distinct waste sinks dominate the 15.30M token budget:

1. **Mental coordinate arithmetic**: **90.5%** of thinking rounds (10,837 / 11,976) explicitly deliberate camera-to-base axes, sign conventions, or pixel-to-centimetre scaling, accounting for **98.4%** (15.05M) of all reasoning tokens. In round 1 of `full40/libero_object_t3_tr0_think`, the model oscillates between bottle identities and wrist-to-agentview axis signs for **56,137 reasoning tokens (191,764 characters)**, breaks off mid-coordinate, leaves the final output channel completely empty, and executes **0 controller steps**. Across all 9 runs, **32 thinking rounds** produced zero controller steps, burning **134,501 tokens**.
2. **Self-interruption and verification loops**: Rounds containing `"Wait"` (6,993 rounds, 58.4%) absorb **95.0%** (14.54M) of all reasoning tokens; rounds with `"Hmm"` (5,580 rounds, 46.6%) absorb **91.0%** (13.92M); and rounds with $\ge 3$ occurrences of `"Hmm"` (2,829 rounds, 23.6%) alone consume **73.4%** (11.23M). Explicit two-operand arithmetic equations appear in 1,468 rounds (12.3%), and 269 rounds (2.2%) repeat the exact same numeric equation at least twice within a single trace.
3. **Deliberating inside controller stalls**: Across 26,164 rounds, `MotionController` returned `stopped` in **8,405 rounds** (32.1%). Rounds ending in `stopped` account for **45.3%** (**6,925,567 tokens**) of all reasoning compute. In round 23 of `nextmode200/libero_10_t7_tr6_adaptive_b`, with the arm locked at $z = 55.5\text{ cm}$, the model spends **24,828 tokens** questioning whether $z$ even represents height before issuing `x=-20, z=-15`, which stalls again after 7 physics steps.
4. **Prompt-level self-routing lock-in**: Across 11,578 `adaptive_b` rounds, the base model self-selected `"next_mode": "slow"` **96.4%** of the time (11,156 `slow` vs. 411 `fast`). Combined with hard escalation guards (`controller_stopped`: 3,153; `post_grasp_verify`: 2,267; `round1_init`: 280; `fast_streak_cap`: 77; `parse_recovery`: 22), **97.1%** (11,239 rounds) ran in `slow` mode. Zero-shot prompting alone cannot induce confident fast-mode switching.

### 3.2 Root Causes of Failure

By episode termination, the 705 zero-shot runs break down into `native_step_budget_exhausted` (**368**, 52.2%), `max_rounds_exhausted` (**210**, 29.8%), `controller_blocked` (**87**, 12.3%), `invalid_json_format` (**33**, 4.7%), `success` (**5**, 0.7%), and `api_or_gate_stop` (**2**, 0.3%). Reading the traces isolates four structural mechanisms behind these failures:

- **Metric grounding drift and absolute-angle confusion**: Internally coherent reasoning regularly builds on wrong 3-D anchors. In two checked traces where the model states explicit target XY coordinates, the estimated base position misses ground truth by **9.80 cm** (cream cheese) and **21.00 cm** (ketchup). Moreover, **817 rounds** (342 with thinking) emit $|d\text{roll}| \ge 1.5\text{ rad}$, copying the observed absolute wrist roll ($\approx \pm 3.14\text{ rad}$) into a delta field.
- **Gripper sign inversion**: In round 3 of `nextmode40/libero_object_t7_tr41_adaptive_b`, the CoT reads *"Width is still 7.9 (open). Let me close it."* and the public reply says *"Close the gripper firmly"*, yet the JSON emits `"gripper": {"width": 3.0}`—commanding the controller to open, leaving width unchanged at `7.9 cm`.
- **Prompting fails to fix release errors (`hand32` & `grip16`)**: When a privileged expert hands control to Qwen after lifting the bowl (`hand32`, `lifted:think`), the model drops the held bowl in **4/4 branches** (mean 6,895 reasoning tokens), emitting positive `+1.0`/`+1.2` width deltas during transport or re-grasping. Explicitly adding the gripper sign rule to the prompt (`grip16`) fails to resolve the error: `lifted:think` still drops **3/4** (mean 13,861 tokens) and `over:think` drops **3/4** (0/16 successes). The error belongs to the interface, not prompt wording.
- **Blind repeat loops vs. stall-escalation spirals**: Low-temperature `nothink` episodes frequently repeat identical empty-grasp deltas in place, whereas `adaptive_b` episodes encountering `stopped` enter a cycle of forced `xhigh` escalation, multi-thousand-token frame re-derivation, and repeated stalls.

### 3.3 Forensic Breakdown of All 5 Zero-Shot Successes

Reading every round of all 5 zero-shot model successes separates them cleanly into two categories:

| Successful Episode | Task | Mode | Rounds | Native Steps | Reasoning Tokens | Forensic Verdict |
| --- | --- | --- | ---: | ---: | ---: | --- |
| `full40` / `libero_goal_t7_tr0` | `turn_on_the_stove` | `nothink` | 4 | 38 | 0 | **Accidental bump**: aims to press the circular burner, never mentions the knob, trips the switch at `z=0.8` |
| `easy_work40_fast` / `libero_goal_t7_tr49` | `turn_on_the_stove` | `nothink` | 13 | 299 | 0 | **Contact trial-and-error**: spots the black dial in wrist view, toggles yaw across 8 stalled rounds until it turns |
| `libero90` / `libero_90_t0_tr7` | `close_the_top_drawer_of_the_cabinet` | `nothink` | 22 | 447 | 0 | **Brute-force repeat**: repeats verbatim `[5.0, 15.0, 0, ...]` for 18 consecutive stalled rounds (r5–r22) until the drawer slides shut |
| `nextmode200` / `libero_object_t2_tr49` | `pick_up_the_salad_dressing_and_place_it_in_the_basket` | `adaptive_b` | 32 | 415 | 10,142 | **Genuine pick-and-place recovery**: diagnoses offset & neck slip across 7 failed grasps, secures wide glass bulb, transports and drops into basket |
| `nextmode40` / `libero_goal_t2_tr23` | `put_the_wine_bottle_on_top_of_the_cabinet` | `adaptive_b` | 28 | 335 | 26,323 | **Genuine pick-and-place recovery**: runs a single-axis `+3 cm` probe to resolve wrist X-axis sign, grasps bottle body, clears slat shelf, places on cabinet |

Every `nothink` success is a single-contact articulated interaction (pushing or twisting), with **zero** pick-and-place completions. Both genuine multi-stage pick-and-place successes occur **only when thinking is enabled**. (Similarly, the single `hand32` success—`over:think` on `libero_spatial_0_0`—uses 4,319 reasoning tokens to verify alignment above the plate before lowering 2.5 cm and opening with `width: +9.0`.)

### 3.4 Anatomy of a Genuine Successful CoT

Comparing the per-round token profiles and raw text of the two genuine pick-and-place successes against failure loops and our target v3 data highlights three defining signatures:

![Per-round reasoning token profiles for the two genuine pick-and-place successes (A, B) compared against the 7-decision opus100 pointing structure (C). Dark peaks align with grounding, failure diagnosis, and obstacle recovery; light valleys (29–86 tokens) correspond to routine close and lift-verify actions.](assets/success-vs-failure-token-profile.png)

1. **A spiky, bimodal compute profile**: Although the two genuine wins total 10,142 and 26,323 reasoning tokens, their per-round medians are only **159** and **108 tokens**. Routine actions—closing once fingers straddle the bottle, or lifting 12 cm to verify a grasp—use just **29–86 tokens**. For instance, the entire native CoT of round 28 in the salad-dressing win is 62 tokens (282 characters):
   > *"The wrist view now shows the gripper is low and the wide glass bulb of the bottle is right between the two open fingers — the bulb fills the space between the fingers at the bottom of the image. This is the widest part of the bottle. Now close the gripper to grasp the bulb firmly."*
   Large reasoning bursts appear strictly at three decision types: initial target localization (r1: 1,458 / 3,261 tok), multi-failure geometric diagnosis (salad dressing r16: 1,157 tok, r22: 953 tok, r27: 751 tok; wine bottle r18: 4,746 tok, r20: 6,551 tok), and post-stall obstacle clearance (r32: 809 tok; r28: 2,916 tok). By contrast, a failed `nextmode200` run on the exact same salad-dressing task (`t2 tr4`) also ran 32 rounds but burned **95,090 tokens** (median **2,576 tok**), spiraling without converging.
2. **Closed-loop proprioceptive + visual verification**: Neither winning episode hallucinates a grasp after closing. Both treat finger width as a contact readout: `0.1–0.4 cm` combined with a stationary bottle triggers explicit failure recognition (*"grasp failed — gripper empty"*), whereas non-zero final widths (`3.4 cm` on the salad-dressing bulb at r28; `1.5 cm` on the wine bottle at r24) followed by a 12 cm lift check (`3.4 -> 3.4` and `1.5 -> 1.5`) gate the transition into transport.
3. **Causal hypothesis revision and active probing**: Rather than repeating failed actions, both traces revise their spatial model across failures—shifting `+3.0 cm` in $+x$ after spotting that fingers closed behind the dressing bottle (r16) and descending 7 cm from the narrow neck to the wide bulb (r27). Most strikingly, in round 20 of the wine-bottle win (6,551 tokens), the model explicitly designs a single-axis perturbation to disambiguate the wrist camera's $+x$ sign:
   > *"I really can't isolate. Let me just do a clean test: from current (x=42, y=-3.5), move x by +3 only, open gripper, inspect. Compare bottle position. If bottle moves down (toward fingers) → correct direction is +x... If bottle moves up → correct is -x. I'll just pick +3 and observe. Decisive."*
   Four rounds later it grasps the bottle and completes the task.

Yet even these two genuine wins pay a steep interface tax—28–32 rounds, 10k–26k tokens, and 7–17 minutes of wall time—mostly fighting 7-D pose conversions. Under our v3 pointing structure (`opus100`, Panel C above), the same spatial bowl pick-and-place finishes in **7 decisions**: two `[short]` grounded reasoning turns (median **34.5 words**, at target disambiguation `d0` and carry `d4`) and five zero-token `[none]` turns (`d1, d2, d3, d5, d6`).

## 4. Current Bottlenecks and Next Steps

### 4.1 Four Open Bottlenecks

1. **Zero-shot pose-delta floor (0.71%)**: A policy that almost never succeeds cannot produce informative fork-based Value of Thinking labels; we must first train a competent base policy.
2. **Limits of prompt-only control**: Self-routing prompts lock onto `slow` (96.4%), and explicit gripper-sign instructions still lose 6/8 lifted/over branches in `grip16`.
3. **Single-GPU compute boundary**: Fine-tuning a 27B model does not fit within our single-GPU 40 GB memory cap; we train smaller same-family VLMs (Qwen3.5-2B and 4B, sharing the tokenizer, vision processor, and thinking switch) and keep 27B as a zero-shot reference in the same interface.
4. **Occluded container geometry in pointing**: Back-projecting a pixel requires a visible surface beneath the target. Drawers (LIBERO-Spatial task 4, 0/20 expert coverage) and deep baskets that hide their floor require two-stage pointing (agent view followed by wrist view) or expanded approach primitives.

### 4.2 Falsifiable v3 Roadmap

Every upcoming milestone runs on our single L20 GPU (GPU 0, $\le 40\text{ GB}$) with explicit go/no-go gates:

1. **Efficient-CoT cold-start SFT (Qwen3.5-2B pipeline check, then Qwen3.5-4B main policy)** `[Plan]`: Train LoRA adapters on language layers (vision encoder frozen) using `expert_spatial` (174/200 successes, 1,399 decisions, 1,826 tagged targets) and `opus100` (100 episodes / 700 decisions with Claude Opus 5.5 grounded `[short]`/`[none]` reasoning). **Gate**: $\ge 30\%$ task success and $\le 5\text{ cm}$ median 3-D pointing error on the LIBERO-Spatial development split (initial states 20–29).
2. **Fork-based VoT measurement from restored snapshots (H1 & H2)** `[Plan]`: Restore decision snapshots across nominal and perturbed recovery states (offset grasp, mid-transport drop, wrong bowl lifted), branch across `[none]`, `[short]`, and `[long]` under common random seeds, and score branches with privileged progress $\Phi(s) \in [0, 1]$ plus task success. Run the between-decision vs. replica-noise heterogeneity test (H1) to verify whether positive VoT concentrates at target identification and recovery.
3. **On-policy PPO over budget tags, reasoning, and actions (H3–H5)** `[Plan]`: Optimize the policy's own budget tag, reasoning tokens, and JSON action under a single clipped PPO objective, using a privileged critic over decisions (hidden from the deployed actor) for per-decision GAE advantages and dual ascent on the token price $\lambda$:

$$
r_t = \Phi(s_{t+1}) - \Phi(s_t) - \lambda\, c_t + \mathbb{1}[\text{terminal}]\, S, \qquad \lambda \leftarrow \lambda \exp\!\big(\eta(\hat{S} - S_{\text{target}})\big).
$$

Three collapse guards protect hybrid behavior: decoupled advantage normalization and an entropy floor on tag tokens, continuous forced-`[long]` success monitoring after each update, and separate recovery evaluation on matched perturbed states.
4. **Matched baselines and locked test evaluation** `[Plan]`: On held-out initial states (30–49) and unseen tasks, compare against fixed tags (`none`/`short`/`long`), uniform length penalties (PEAR-Fast style), random tags at matched rates, first-step/anomaly heuristics, and proxy-labelled allocators (RACE / StreamStop style). Pre-registered acceptance criteria require holding success within 3 percentage points of forced `[long]` (one-sided 95% task-clustered bootstrap bound) at $\le 40\%$ of forced-`[long]` reasoning tokens while outperforming uniform compression on recovery states.

## References

- [PEAR: Training Reasoning LLMs as Robot-Use Agents](https://arxiv.org/abs/2611.18562)
- [RACE: Adaptive Reasoning via Cross-Turn Estimation](https://arxiv.org/abs/2610.12061)
- [OneTwoVLA: A Unified Vision-Language-Action Model with Adaptive Reasoning](https://arxiv.org/abs/2505.11917)
- [StreamStop: Early Stopping for Reasoning Agents](https://arxiv.org/abs/2610.27981)
- [The Value of Thinking: Hybrid Decision Models for Agentic Reasoning](https://arxiv.org/abs/2611.16961)
- [AdaCoT: Pareto-Optimal Adaptive Chain-of-Thought Triggering](https://arxiv.org/abs/2505.11896)
- [Thinkless: LLM Learns When to Think](https://arxiv.org/abs/2505.13379)
- [Proximal Policy Optimization Algorithms (PPO)](https://arxiv.org/abs/1707.06347)
- [High-Dimensional Continuous Control Using Generalized Advantage Estimation (GAE)](https://arxiv.org/abs/1506.02438)
