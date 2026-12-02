# Think Where It Matters: Training Reasoning Budgets from Execution Outcomes

## Abstract

A robot-use agent (RUA) is a language model that controls a robotic arm through text: it reads dual-camera images, may write a chain of thought, and then emits the next command. Thinking makes it succeed more often and makes it slower. The open PEAR model reaches 74.4% on LIBERO at its highest reasoning effort and only 21.9% at low effort, at a cost of roughly 3.2k reasoning tokens before each command. Prior work controls compute via uniform compression, action agreement, or annotated reasoning moments, while other robotics studies learn recovery from physical execution. Here we focus on the language reasoning budget before each pointing action. The question we ask is whether the amount of thinking at each decision can be taught directly by the physical outcome of that step. In simulation, it can: restore the exact decision state, execute it under distinct reasoning budgets, and compare physical progress to obtain that step's value of thinking. To make this measurement cheap and clean, we change the action interface to pointing at a pixel in the image plus discrete gripper open/close commands, letting our own controller back-project the pixel into a 3-D target. On this interface, we cold-start a 2B-to-4B vision-language model on rewritten efficient-reasoning data and then use PPO to train the budget tag, reasoning, and action it writes itself. All experiments are sized to a single L20 GPU. Below we separate observed physical measurements from training hypotheses that remain to be evaluated.

## Reasoning Is Expensive, and Spent Uniformly

- PEAR trains Qwen3.8-27B to output end-effector poses directly. It achieves 21.9% success at roughly 0.86k reasoning tokens per round and 74.4% at roughly 3.23k; at highest effort a round takes about 4.3 s, with individual chains reaching 32k tokens. The authors leave shortening reasoning without losing success as future work ([PEAR](https://arxiv.org/abs/2611.18562)).
- Across six frontier models on LIBERO-10, raising reasoning effort yields uneven gains while the number of model calls stays nearly constant. Effort changes the cost per call rather than how many calls are made ([2610.30051](https://arxiv.org/abs/2610.30051)).
- Decision count is a second lever: composing primitives in code cells cuts LLM calls by 49% and input tokens by 65% ([PyRUA-Lean](https://arxiv.org/abs/2610.01939)); chaining primitives into chunks cuts calls by 2.9× ([ChunkAct](https://arxiv.org/abs/2610.18874)).

## What the Zero-Shot Base Model Taught Us

We first ran the untrained Qwen3.8-27B base model for 705 LIBERO episodes through PEAR's pose interface, deterministically replaying every episode round by round to read simulator object ground truth.

- **Failure stalls at reach.** All 705 episodes replay identically round by round; in 623 of them (88.4%) the end effector never came within 5 cm of the target object, and only 5 episodes succeeded. In a typical case, the model estimated the bowl at robot coordinates (45, 8) cm when it was actually at (72.5, 4.7), and every subsequent reasoning step remained internally consistent with that 27 cm error.
- **Thinking helps spatial direction.** From the same initial states and step budget, thinking moved closer to the target in 26 pairs versus 6 for direct acting (median 9.4 cm closer, sign test $p = 0.0005$). We also had an expert complete the first half of the task and hand off control: starting with the bowl already lifted, thinking moved the bowl toward the plate in all three scenes where it recognized the held bowl (closest approach 1.4–6.0 cm), whereas direct acting moved the wrong way in all three.
- **Yet the interface erases that gain.** After carrying in the right direction, thinking issued a +1.0 cm gripper-width "fine adjustment," which the controller interprets as a full opening, dropping the bowl beside the plate. Stating this rule explicitly in the prompt and rerunning left 6 of 8 thinking branches still opening the gripper—while doubling reasoning length.
- **Reasoning volume is huge, and part of it spins idle.** Across the 705 episodes, 11,976 rounds wrote reasoning totaling 15.30M tokens; 32 rounds wrote reasoning yet executed zero control steps, including one turn of 56,137 tokens.

These records show where failure occurs and prove that a single decision can be replayed and scored under two budgets. They cannot show where reasoning improves task success, because this model almost never succeeds. Answering that question first requires a competent policy.

## Where Existing Work Stands

| Lever | Representative work | Signal deciding where to think |
| --- | --- | --- |
| Reasoning per decision (uniform) | PEAR effort tiers; mastery-gated length penalty ([2601.06052](https://arxiv.org/abs/2601.06052)) | Episode outcome plus length |
| Reasoning per decision (adaptive) | [OneTwoVLA](https://arxiv.org/abs/2505.11917), [StreamVLA](https://arxiv.org/abs/2602.01100), [ECoT-Lite](https://arxiv.org/abs/2505.08243); [TAB](https://arxiv.org/abs/2604.05164), [RACE](https://arxiv.org/abs/2610.12061), [StreamStop](https://arxiv.org/abs/2610.27981), [STEPWISE](https://arxiv.org/abs/2604.27151), [AdaCoT](https://arxiv.org/abs/2505.11896), [Thinkless](https://arxiv.org/abs/2505.13379), [HDM](https://arxiv.org/abs/2611.16961) | Annotations, sub-task transitions, action likelihood or agreement with full reasoning, episode-level returns |
| Decisions per episode | PyRUA-Lean, ChunkAct | Interface design, offline compilation |
| Time per decision | [PACE](https://arxiv.org/abs/2608.03034), [Robot Metareasoning](https://arxiv.org/abs/2610.23662) | Execution window length, value of solver time |

## Differences This Study Tests

1. **No per-step signal comes from physical outcomes.** The closest work, HDM ("The Value of Thinking"), prices thinking per request but trains its router from episode-level returns specifically because episodic agent tasks lack per-decision labels. A simulator supplies that label: restore the decision, execute each budget, and compare physical progress.
2. **Fork-based evaluation exists, but not for reasoning.** [RESCUE](https://arxiv.org/abs/2610.13516) restores LIBERO states to evaluate monitor-triggered interventions; robot metareasoning trains compute budgets with PPO over MPC solver time. Neither treats the amount of LLM reasoning itself as the intervention.
3. **Interfaces and reasoning budgets are optimized apart.** Work cutting decision counts leaves uniform reasoning across the remaining decisions, while budget allocators inherit fixed interfaces. For an RUA, the interface sets both the number of decisions and whether each decision's outcome can be checked.
4. **Recovery under compressed reasoning is untested on robots.** Length penalties selectively strip content that monitors rely on beyond length-matched random deletion ([2607.09786](https://arxiv.org/abs/2607.09786)).

## Our Approach

### Let the Robot Act by Pointing

![Three decisions from a LIBERO-Spatial episode: first pointing at the target bowl (yellow dot) in the fixed camera view to hover 10 cm above it, checking the grasp from the wrist camera after closing, and finally placing it on the plate. Rendered from our expert demonstration in LIBERO.](assets/pointing.png)

There are only three actions, all written as JSON text: `move` specifies a 0–1000 pixel in a chosen camera view and a height offset, which the controller reads with rendered depth and camera intrinsics/extrinsics to back-project a 3-D target and drive the arm there in closed loop; `lift` moves vertically; `grip` only opens or closes. Five reasons favor this over pose deltas, skill libraries, code generation, or a VLA:

1. It removes the primary failure we measured. The model no longer converts image directions into robot-frame centimetres; it only points in an image, which Qwen-VL models are explicitly trained to do.
2. It eliminates an entire error class rather than asking the model to remember a rule: `{"op": "grip", "state": "open"}` cannot be misread as a fine width adjustment.
3. Decisions are few and checkable. A pick-and-place takes seven decisions instead of 20–50 pose rounds, and each step has an observable outcome (did the pointed pixel land on the target mask, did the grasp hold, did the object rise), keeping per-step labels low-noise.
4. Reasoning has a clear job. Every LIBERO-Spatial task distinguishes one of two identical black bowls by spatial relation: deciding *which* bowl requires reasoning, while descending, closing, and lifting do not.
5. It remains LLM-native: the model outputs text only, with no action head and no object-specific primitives.

We implemented this interface and executor in LIBERO. A move pointing 10 cm above a target lands within roughly 0.05 cm; a privileged expert planning with simulator ground truth—acting solely through this interface—succeeds in 174 of 200 LIBERO-Spatial training episodes, with 20 of the 26 failures occurring on the single task where the bowl sits inside a drawer.

### Cold-Starting on Rewritten Efficient-Reasoning Data

The base model's own chain of thought cannot be reused directly: it was written for pose deltas, its spatial claims are often wrong, and 23.6% of its thinking rounds contain three or more instances of "Hmm." Instead we rewrite: every expert decision receives a brief rationale grounded in the image, prefixed with a budget tag.

- `[none]`: routine steps such as descending, closing, lifting, lowering, and opening write no reasoning.
- `[short]`: target identification and carrying write one or two sentences—for example, "The task names the black bowl between the plate and the ramekin; in the agent view that is the bowl on the middle right. Hover 10 cm above it."
- `[long]`: the same facts, spelling out the alternatives and verification check.

Another 30% of decisions receive an alternative budget target: routine steps may receive a short variant, and the two pointing steps may receive a long variant. Every variant for a decision shares the same executed action. Across 200 episodes there are 1,399 decisions and 1,826 text targets; keeping only successful episodes under the default SFT filter gives 1,217 decisions and 1,590 targets before any task-level split.

Take "pick up the black bowl on the wooden cabinet and place it on the plate," which the expert completes in seven steps. During transport, the short variant notes that the plate is lower right, while the long variant also mentions the grasp and subsequent descent. Both emit the exact same command: pointing at (831.7, 714.3) in 0–1000 agent-view coordinates, roughly (425, 365) in the 512 px image. The 19.0 cm height parameter is the vertical offset above the sampled depth surface at that pixel, while 10 cm in the text describes the intended clearance above the destination. Progress potential dipped from 0.562 to 0.412 during transport and reached 1.0 after release, ending in episode success. This example teaches the action and rationale format; because both rationales share one executed action, they cannot tell us whether the extra sentences improve success.

![Two pointing actions from the same successful episode. Yellow circles mark the expert commands on the raw 512 × 512 fixed-camera frames: left, approaching the black bowl; right, carrying it over the plate.](assets/bowl-points.png)

### Branching from the Same State to Measure the Value of Thinking

From policy rollouts we save exact decision snapshots, then force `[none]`, `[short]`, and `[long]` to decode and execute that decision before letting the policy continue for $H$ steps under its own tags. Branches share decoding and environment random seeds so differences isolate the budget at that step. Labels use a graded simulator progress potential $\Phi$ (approach, two-finger grasp, lift, transport, predicate satisfaction), while episode success remains the acceptance gate. A replica group re-runs one tag with fresh seeds to establish a noise floor, testing whether between-decision variance exceeds within-decision noise to determine if the value of thinking is truly concentrated.

### Training the Policy's Own Budget with PPO

Rewards are assigned per decision:

$$
r_t = \Phi(s_{t+1}) - \Phi(s_t) - \lambda\, c_t + \mathbb 1[\text{terminal}]\, S ,
$$

where $c_t$ counts tokens generated at decision $t$ and $S$ indicates task success. The critic reads the policy's hidden state at the final prompt token together with simulator ground-truth features, while the actor reads only the prompt, using no privileged state at deployment. Advantages are computed with GAE across episode decisions and shared by all tokens within a decision; updates use standard clipped PPO with four shuffled minibatch epochs per batch, KL regularization, and early stopping. Three dedicated guards prevent collapse: budget-tag tokens use separate advantage normalization and an entropy floor so the think/no-think switch does not collapse to one mode (as documented by AdaCoT and Thinkless); forced-`[long]` success is measured after every update to catch lost deliberation capacity; and the token price $\lambda$ follows dual ascent on development success, becoming steeper only while success stays above target.

## What Transfers from Foundation-Model Budget Training

Twelve foundation-model technical reports establish evidence at three levels: one model can learn distinct output modes, supervised and reinforcement learning can shape trace length, and excessive compression can harm hard tasks. Recovery after a missed grasp still has to be tested on a robot. The table below maps each report to a concrete experimental choice.

| Technical report | What to test when transferring to robotics |
| --- | --- |
| [Qwen3](https://arxiv.org/html/2505.09388v1) | Mode fusion within one model and thinking-budget curves motivate reserving output budget for the final command. |
| [Gemini 2.5](https://storage.googleapis.com/deepmind-media/gemini/gemini_v2_5_report.pdf) | Flash's controllable budget supports mapping full cost–success curves while accounting for robot wait time. |
| [Gemma 4](https://arxiv.org/html/2607.02770v2) | An explicit thinking switch provides a forced-mode control where fast and slow branches share one action protocol. |
| [GLM-4.5](https://arxiv.org/html/2508.06471v1) | One tool-using model supports deliberative and direct modes; which robot states warrant switching requires closed-loop tests. |
| [Kimi k1.5](https://arxiv.org/html/2501.12599v1) | Long-to-short training provides a natural SFT baseline: take the shortest successful traces, then test anomaly recovery. |
| [Llama-Nemotron](https://arxiv.org/html/2505.00949v4) | Paired reasoning and direct samples support hybrid supervision; distinct robot actions should be scored by execution. |
| [Nemotron 3 Nano](https://research.nvidia.com/labs/nemotron/files/NVIDIA-Nemotron-3-Nano-Technical-Report.pdf) | Randomly dropping or truncating traces gives a low-cost baseline to test whether execution-grounded filtering pays off. |
| [DeepSeek-V3.2](https://arxiv.org/html/2512.02556v1) | Reasoning and agent tasks combine outcome and length rewards; Speciale also alters data, so gains cannot be attributed solely to length. |
| [Kimi K2.5](https://arxiv.org/html/2602.02276v1) | Alternating tight and loose budgets motivates testing whether a compressed policy can still deliberate and re-grasp on faults. |
| [Phi-4-reasoning](https://arxiv.org/html/2504.21318v1) | The RL-trained variant generates more tokens on average; report SFT-to-PPO control gains alongside compute cost. |
| [Phi-4-reasoning-vision-15B](https://arxiv.org/html/2603.03975v1) | Forced and hybrid rankings shift across visual tasks; report grasp and recovery subsets beyond overall averages. |
| [Nemotron 3 Ultra](https://research.nvidia.com/labs/nemotron/files/NVIDIA-Nemotron-3-Ultra-Technical-Report.pdf) | Medium-effort SFT and selective length adjustments motivate ablating the fraction of budget-constrained training rollouts. |

## How Success and Failure Will Be Judged

- **Baselines**: fixed tags on the same policy; uniform step-agnostic length penalty (PEAR-Fast style); random tags at matched token rates; a first-step-and-anomaly heuristic; action-likelihood and action-agreement proxy allocators; trajectory-level GRPO; and reasoning dropout (train with reasoning, act without).
- **Metrics**: task success with task-clustered bootstrap intervals, reasoning and total generated tokens per episode, decisions per episode, p50/p95 decoding latency per decision, tag shares by phase, pointing hit rate and 3-D grounding error, and perturbed recovery success.
- **Pre-registered acceptance criteria**: success no more than 3 percentage points below forced `[long]` at no more than 40% of its reasoning tokens; at matched token cost, higher success than random tags and uniform length penalties; and a larger advantage over uniform compression on recovery states than on nominal states. If between-decision variance does not exceed the replica noise floor, we report the measurement study and withdraw the allocation claims.

## All on a Single L20 GPU

Two GPUs on the shared lab server host a campus service, so our experiments use GPU 0 only within a 40 GB memory cap. We choose Qwen3.5—same family, tokenizer, image processor, and thinking switch as Qwen3.8-27B—with 4B as the main policy and 2B to bring up the pipeline. Simulation rendering runs on GPU 0, producing roughly 6 expert episodes per minute across six workers. The 27B service is used solely as a zero-shot reference in the same interface, capped at 100 requests per batch and two concurrent calls.

## Current Progress

The pointing interface, executor, scripted expert, and demonstration dataset are complete, with 87% expert success on LIBERO-Spatial; cold-start training, closed-loop evaluation, and PPO code are written and unit-tested. That 87% figure reflects the scripted expert; SFT and PPO student gains require independent closed-loop evaluation. The next gate is for the cold-started policy to exceed 30% success on the development split with a median 3-D pointing error of at most 5 cm, compared with 0.7% for the zero-shot pose agent.
