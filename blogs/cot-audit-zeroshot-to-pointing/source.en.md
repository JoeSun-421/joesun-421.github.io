# Observations on Qwen3.8-27B's Chain of Thought in LIBERO Simulation

## TL;DR

Across the **40 tasks** in LIBERO-Spatial, Object, Goal and Long, we collected **399 episodes with model decisions, including 4 official successes (1.00%)**. Within that set, an 80-episode matched-start baseline compared Qwen3.8-27B without robot-specific fine-tuning under two modes. With thinking enabled, it succeeded on **0/40** tasks and generated **645,714 native reasoning tokens**. With thinking disabled, it succeeded on **1/40**. Across 33 paired pick-and-place tasks, the arm came closer to the target with thinking enabled in 26 pairs. That improvement in a geometric proxy produced no successful pick-and-place episodes in this batch.

Including additional initial states and exploratory runs brings the total to **705 episodes with recorded model decisions, 26,164 turns, 15,299,060 native reasoning tokens and 5 official successes**. The turn-by-turn records reveal several specific failure modes. The model repeatedly revised uncalibrated coordinate estimates, issued an open command after deciding to close the gripper, and held the arm still long after mistakenly declaring a task complete. A few successful grasps show a sequence worth learning: **inspect the gripper and object, lift to test the grasp, then adjust using the new image**. Testing whether a shorter chain of thought (CoT) preserves that ability to correct mistakes requires executing alternative actions from the same state.

## How the model controls the arm through text

At the start of each turn, the model receives two 512 × 512 images. A fixed camera shows the tabletop layout, and a wrist camera shows the area around the gripper. It also receives the task instruction, current end-effector pose, gripper width and previous final responses. The conversation history accumulates the explanations and JSON from those final responses. Earlier native reasoning stays outside that history.

The model's output is parsed and passed to a pose controller. This is the actual action from turn 28 of the successful salad-dressing-bottle episode. It asks the gripper to close at its current pose.

```json
{
  "arm": {
    "x": 0.0, "y": 0.0, "z": 0.0,
    "roll": 0.0, "pitch": 0.0, "yaw": 0.0
  },
  "gripper": {"width": -6.5},
  "next_mode": "slow"
}
```

Translations are increments in centimeters in the robot base frame. Rotations are increments in radians relative to the current readings. The **sign** of the gripper field determines its action. A negative value closes the gripper, a positive value opens it, and zero holds its current state. Thus `-6.5` issues a close command. The width the fingers actually reach depends on contact and the controller's execution. In `adaptive_b`, `next_mode` requests `fast` or `slow` for the following turn. The runtime can override that request after events such as a stall or a post-grasp check.

The pose controller uses low-level operational space control (OSC) to track the target over a series of physics steps. It returns `reached`, `stopped`, `timeout`, `budget` or `done`. A `stopped` result records a motion stall. Diagnosing its physical cause, such as a collision or a joint limit, requires further evidence. A parse failure is recorded as `invalid_json`. The model then receives the latest images and measured pose.

![The control sequence for one turn. The model selects an action, the pose controller tracks the target, and the simulator independently checks task completion. This is the pose interface used in the zero-shot experiments.](assets/control-loop-comparison.png)

The scope of `reached` matters when reading a trace. It confirms that the requested pose was reached. Whether the fingers grasped the intended object, whether the object moved with the arm, and whether placement succeeded all require further observation.

## The main experiment covers 40 tasks across four suites

The 40 tasks come from four suites of 10 tasks each. For every task, `full40` ran both modes from official initial state 0 at temperature 0, producing 40 matched episode pairs. `think` enables native reasoning, and `nothink` disables that channel. Both use the same pose interface and low-level control-step limit.

| Suite | Task type | Tasks | Main-study episodes | Official successes | Success rate |
| --- | --- | ---: | ---: | ---: | ---: |
| Spatial | Select a target by its relation to a reference object, such as the black bowl next to the plate | 10 | 80 | 0 | 0% |
| Object | Grasp an object by identity, such as putting a specified bottle in a basket | 10 | 95 | 1 | 1.05% |
| Goal | Achieve a goal state, such as turning on the stove or putting an object on the cabinet | 10 | 130 | 3 | 2.31% |
| Long (LIBERO-10) | Complete multiple subgoals, such as turning on the stove and positioning the moka pot | 10 | 94 | 0 | 0% |
| **Total** | **Same 40 tasks across batches and modes** | **40** | **399** | **4** | **1.00%** |

These episodes come from five batches using fixed modes, adaptive routing and selected easier official starts. The 399-episode result reflects this sampling mix. The 80-episode `full40` subset supplies the matched-start mode comparison.


| `full40` mode | Model decision turns | Native reasoning tokens | All generated tokens, including final responses | Success rate |
| --- | ---: | ---: | ---: | ---: |
| `think` | 604 | 645,714 | 696,643 | 0% |
| `nothink` | 686 | 0 | 79,158 | 2.5% |

On the same 40-task set, we ran 40 additional starts in `nextmode40`, 40 tasks × 5 starts in `nextmode200`, and two batches of 40 selected easier official starts. Those last two batches use adaptive routing and thinking disabled, respectively. Starts and execution limits vary across batches, whose identities are retained below.

| Additional batch on the same task set | Episodes with decisions / planned | Decision turns | Native reasoning tokens | Official successes |
| --- | ---: | ---: | ---: | ---: |
| `nextmode40` | 40/40 | 1,638 | 2,414,755 | 1/40 |
| `nextmode200` | 199/200 | 8,078 | 10,155,701 | 1/199 |
| `easy_work40` | 40/40 | 1,712 | 1,851,704 | 0/40 |
| `easy_work40_fast` | 40/40 | 1,702 | 0 | 1/40 |

One `nextmode200` episode ended at the service admission gate before the model generated a decision. The CoT analyses therefore count the 199 episodes with decisions out of the planned 200. The two 40-episode batches of easier official starts are included in the main study. The appendix covers LIBERO-90, custom near-distance ladder scenes and phase-handover experiments. The accompanying data include the aggregate statistics and source hashes. [Statistics snapshot](assets/evidence.json)

### Getting closer can still end in failure

Among the 33 `full40` pick-and-place pairs, thinking reduced the closest distance reached during the episode by at least 1 cm in 26 pairs. It increased that distance by at least 1 cm in 6 pairs. The remaining 1 pair differed by less than 1 cm. The median paired difference was **−9.42 cm**. The distance runs from the end-effector tool point to the target object's root position in the simulator.

![The upper panel shows full40 successes by suite, with 10 trials behind each bar. The lower panel compares closest distances across 33 pick-and-place pairs sharing an initial state. Target proximity and task completion are measured separately.](assets/experiment-scale-and-funnel.png)

Tool-to-root distance is a useful diagnostic, but the intended grasp point can be some distance from the object's root. In the successful wine-bottle episode below, for example, that distance was still about 14.6 cm when both fingers were in contact with the bottle. There are 623 episodes in the lowest progress bin, pooled across different task types. Of the 705 episodes, only 605 had a pick-and-place target. Stove and drawer tasks also use different contact criteria. In the individual cases below, we use finger contact, object motion and the official task predicate to interpret execution.

## Where the chain of thought spends tokens repeatedly

The distribution includes the exploratory runs in the appendix and covers **11,976 turns with nonempty native reasoning**. The median was **467 tokens**, the 95th percentile was **5,422**, and the longest turn reached **56,137**. Just **984 turns (8.2%) used at least 4,096 tokens and accounted for 44.5% of all native reasoning tokens**.

![Top, the share of reasoning turns and native reasoning tokens in each length range. Bottom, text markers that can be inspected within individual turns. Categories can overlap, and marker counts do not directly measure how many tokens could be removed.](assets/cot-waste-heavy-tail.png)

Of those 11,976 turns, 5,580 contained “Hmm,” and 2,829 contained it at least three times. In 4,736 turns, the model used estimation language near spatial terms. In 269, it repeated the same numerical equation. These markers help locate passages for inspection. A `Wait` can signal that the model found a counterexample, and a repeated calculation might check a new pose. To decide whether the computation was dispensable, we need to know whether it changed a judgment that affected the action.

### Arithmetic can continue long after a spatial estimate becomes uncertain

On the first turn of the `full40` barbecue-sauce-bottle task, the model repeatedly checked the object's identity, wrist orientation and image scale. It generated **56,137 reasoning tokens** before stopping in the middle of a coordinate description. Its final response was empty, and the controller received no executable action. The recorded finish reason was `stop`. The record does not establish that a configured hard length limit caused the failure.

Two other chains of thought explicitly estimated target XY coordinates. The cream-cheese estimate was **9.80 cm** from the object's root position in the base frame. The ketchup estimate was off by **21.00 cm**. We selected these two cases for their explicit numerical estimates. They illustrate how subsequent arithmetic can remain internally consistent even when the initial projection from image to coordinates is already substantially wrong.

### The model decides to close the gripper, then sends an open command

On turn 3 of the `nextmode40` milk-carton episode, the model read a width of 7.9 cm and wrote:

> Width is still 7.9 (open). Let me close it.

The final command contained `gripper.width: 3.0`. The positive sign kept the gripper open, and its width remained 7.9 cm. Across this episode the model used **108,116 reasoning tokens**. All 50 commands returned `reached`, and the task still failed. The error lay in translating a stated intention into a signed control field. The extended reasoning in this episode left it unresolved.

### An early belief in success can sustain a long run of empty actions

The 150-turn moka-pot diagnostic in the appendix illustrates another source of cost. Starting at turn 46, the model issued all-zero actions for **105 consecutive turns**, repeatedly stating that the stove was on and the pot was in place. A deterministic replay found both official goal conditions false at the end.

Across this loop, the reported input lengths summed to **7,812,644 tokens**. The model generated **14,283 tokens**, including just **950 native reasoning tokens**. Summing the input length for each request counts the growing history repeatedly. The actual compute depends on caching. Here, completion judgment and continued interaction both mattered. The model's text treated the task as finished while the system remained in a state with no progress.

The final-response channel also contributes to cost. Of 14,186 calls with thinking disabled across the corpus, **8,279 turns (58.4%)** still contained at least 20 English words before the first JSON object. Across all thinking-disabled calls, the model generated 1,554,574 completion tokens. A zero native-reasoning-token count describes only one output field.

### The executed schedule still favours slow mode

In the adaptive batches, thinking was enabled on 11,239 of 11,578 turns (97.1%). The executed mode depends on both the previous request and rules for stalls or post-grasp checks. The observed schedule spends little time in the fast channel. Assessing its value requires evaluating model requests and runtime overrides separately.

## What the five successes show

All five official successes were reproduced in recorded physics replays. In every case the goal predicate was false at the start. The episodes cover different kinds of manipulation, and the mode labels alone cannot identify the contribution of reasoning.

| Episode | Task / mode | Turns | Native reasoning tokens | Interpretation supported by replay and final frame |
| --- | --- | ---: | ---: | --- |
| `full40 · Goal 7 · trial 0` | Turn on the stove / `nothink` | 4 | 0 | After approaching the stove area and moving down, `turnon` became true. The text described pressing the stovetop. Reliable knob manipulation remains unverified. |
| `nextmode40 · Goal 2 · trial 23` | Move wine bottle to cabinet top / `adaptive_b` | 28 | 26,323 | Following grasp, lift and transport, `on` became true. The gripper still held the bottle at termination. |
| `nextmode200 · Object 2 · trial 49` | Put salad-dressing bottle in basket / `adaptive_b` | 32 | 10,142 | Grasp, test lift, transport and release. At termination neither finger contacted the bottle, and `in basket` was true. |
| `easy_work40_fast · Goal 7 · trial 49` | Turn on the stove / `nothink` | 13 | 0 | The text identified the knob. The agent continued trying to make contact after a stall, and `turnon` eventually became true. |
| `libero90 · task 0 · trial 7` | Close the top drawer / `nothink` | 22 | 0 | After repeated pushes toward the drawer, `close` became true. |

The first stove success is consistent with activation through contact. Repeated trials would establish whether the model could reproduce precise knob manipulation. In the drawer episode, the commands matched the instruction to push the drawer closed, and the official predicate was satisfied. These five observations alone cannot establish that every thinking-disabled success was accidental or that the two multistage successes depended on thinking.

### Salad-dressing bottle: use the next action to check the preceding judgment

On turn 28, the model judged that the wide part of the bottle lay between the fingers and chose to close the gripper. Its native reasoning on turn 29 used 67 tokens and included this passage:

> This looks like a real grasp this time — the fingers are around the widest part of the bottle. Let me lift to verify.

After the test lift, replay showed both fingers in contact with the bottle and a **12.07 cm** rise in object height. Turns 30 and 31 used **365 and 121 tokens**, respectively, to transport the bottle and adjust its position. On turn 32, the model used **809 tokens** to decide to release it. The bottle ended inside the basket, with an XY distance to the target of roughly **2 cm**. Here the agent used a new observation to verify the grasp before continuing. Executing shorter-reasoning and direct-action alternatives from the same state would help identify which parts of the verbal reasoning contributed to that outcome.

### Wine bottle: a real correction, with a qualification at the endpoint

On turn 20, the model proposed a small movement along a single axis to see how the wrist image changed. Replay showed a two-finger grasp on turn 24. The test lift on turn 25 raised the object **11.94 cm**. The controller returned `stopped` on turn 27. On turn 28, the model reconsidered the coordinates and the wooden shelf's position. A small horizontal move combined with a descent then satisfied the official `on cabinet` predicate.

At termination the gripper width was **1.7 cm** and both fingers still contacted the wine bottle. The final action kept the gripper closed. Confirming stable placement would require releasing the bottle and checking its position after it had settled.

![Native reasoning tokens per turn in the two multistage episodes that satisfied the official goal. Markers show the turns when the grasp, test lift and final predicate were recorded. The alternation between long and short turns is observed behavior. Whether the long chains are worth retaining requires a separate controlled comparison.](assets/success-vs-failure-token-profile.png)

![Top, the final frame of the wine-bottle episode, with the bottle still in the gripper. Bottom, the final frame of the salad-dressing-bottle episode, with the bottle released into the basket. Both episodes satisfied their official goal predicates, with different release states.](assets/placement-check.png)

## What to test next

The records point to three connected questions.

**Spatial grounding and action execution.** Evaluate target identity, direction, scale, coordinate transforms and gripper semantics separately. An interface that accepts an image point and a discrete gripper action can delegate depth back-projection and numerical gripper conversion to the executor. This would let us evaluate the model's choice of point and action sequence. Gains from changing the interface should be reported separately from spatial competence learned by the model.

**Feedback and training data.** Assign auditable state labels to sustained lack of progress, mistaken completion claims, missed grasps and gripper releases. Before supervised fine-tuning (SFT), check whether the model input supports the historical facts in each explanation and verify that the overlay respects the task split. The scripted expert currently assigns budget labels by task stage. These demonstrations provide a starting point for learning action format and execution. Long and short explanations attached to the same recorded action still need physical counterfactuals to establish the value of reasoning.

**Learning a budget policy.** Start with a policy that has a stable baseline success rate. From the same state, independently generate and execute actions under different reasoning budgets. Use task success, recovery, all generated tokens and decision time to select a training operating point. This would support an evaluation of SFT and closed-loop PPO. The present records do not yet measure post-training savings or success rates. The current yoti plan uses Qwen3.5-2B/4B students on GPU 0 to validate the training procedure, with the 27B service as a zero-shot reference.

## Appendix: additional experiments and counting conventions

The corpus totals below cover model episodes with at least one recorded decision. Task selection, starting states, control limits and routing differ by batch, so each row retains its own denominator.

| Batch | Experiment | Model episodes | Decision turns | Native reasoning tokens | Official successes |
| --- | --- | ---: | ---: | ---: | ---: |
| `full40` | 40 tasks across four suites × two fixed modes, matched starts | 80 | 1,290 | 645,714 | 1 |
| `nextmode40` | Same 40 tasks, one additional start per task, adaptive routing | 40 | 1,638 | 2,414,755 | 1 |
| `nextmode200` | Same 40 tasks × five starts, one episode stopped at the admission gate | 199 | 8,078 | 10,155,701 | 1 |
| `easy_work40` | 40 easier official task starts, adaptive routing | 40 | 1,712 | 1,851,704 | 0 |
| `easy_work40_fast` | Same easier starts, thinking disabled | 40 | 1,702 | 0 | 1 |
| `libero90` | 90 LIBERO-90 tasks × three starts, thinking disabled | 270 | 10,650 | 0 | 1 |
| `easy_custom` | Custom bowl-and-plate scenes with progressively varied distances, thinking disabled | 30 | 809 | 0 | 0 |
| `easy_custom_think` | Five starts from the distance series, thinking enabled | 5 | 135 | 169,872 | 0 |
| `long_unbounded2` | Long-horizon moka-pot task, 150-turn diagnostic | 1 | 150 | 61,314 | 0 |
| **Total** | **Episodes with recorded model decisions** | **705** | **26,164** | **15,299,060** | **5** |

`hand32` and `grip16` add 48 task-stage handover branches, counted separately. `hand32` tested four scenes, four handover stages and two modes, with 1 success in 32 branches. For `grip16`, the prompt added an explanation of the gripper sign at the lifted and above-target handover stages. It recorded 0 successes in 16 branches. In the `hand32` thinking group that took over after the lift, the model dropped the object in 4/4 trials. With the added explanation, the corresponding group dropped it in 3/4. These small groups and differing configurations warrant further tests of action semantics. They leave the effectiveness of other prompts open.

The zero-shot success rate excludes the 10 authored `ref10` episodes and 200 pointing-interface expert demonstrations. Of the expert episodes, 174 succeeded. The 700 rows in `opus100` rewrite 100 successful episodes from that set. Counting those as 100 additional independent successes would count the same executions twice.

### How the expert trajectories were rewritten

The `opus100` manifest credits the current session's Claude Opus 5.5 as author and records that the process used no model API calls or frame-by-frame image inspection. A generation script filled fixed text templates with simulated object projections and gripper readings. The files document the provenance of training explanations written after execution. They provide no evidence about the author's internal reasoning or willingness to produce any particular form of CoT.

The rewrite also has a temporal grounding problem. Explanations at the transport stage reuse an earlier gripper reading taken after closure. In 92 of 100 episodes it differs from the current reading. Some templates explicitly refer to that earlier event, while others leave its time unclear; the current model input omits the historical value in both cases. Task filtering has a separate reproducible issue. An overlay call configured to load only task 9 still returns all 700 rows, including 623 from other tasks. Both issues should be addressed before evaluating the cold start.

A separate interactive teacher trial retained five action records and was saved as incomplete. That short trace documents how far the attempt progressed.

The accompanying materials provide the figure data, statistical definitions and original sample identifiers. Cumulative input counts include history repeated across requests. Keyword categories overlap, so their percentages do not directly establish achievable savings. The current data identify judgments and interface behavior that need attention. Paired executions will measure the control benefits of compressed reasoning. [Data and provenance](assets/evidence.json) · [Figure notes](assets/SOURCES.md)
