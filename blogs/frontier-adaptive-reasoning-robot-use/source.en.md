# Adaptive Reasoning for Robot-Use LLMs: From Frontier Models to a Training Recipe

## Abstract

In closed-loop robotic manipulation, reasoning large language models generate actions from camera images and robot arm state, then receive new observations after execution. The value of reasoning compute varies across decisions: additional thinking can improve target judgment under occlusion or recovery after failure, while adding latency to repetitive pose corrections. When task-critical state cannot be discerned from the current observation, or when the end-effector cannot reach the chosen pose, the payoff from reasoning is further bounded by perception and control capabilities.

Hybrid reasoning treats reasoning depth as a decision variable conditioned on observation history. With the observation interface and controller held fixed, the value of adding reasoning compute on the current turn can be measured by two outcomes: the change in full-task success probability, and the change in elapsed time from the current decision to task termination. Only when this gain varies across states within the same task, and can be identified before execution from available observations, can turn-level compute allocation shorten execution time while maintaining task success rate.

## The Capability Boundary in Closed-Loop Robot Use

Consider the task of placing a bowl into a designated region. A fixed camera provides global position, while a wrist camera provides geometric cues near the grasp. After the gripper closes, the object may be completely occluded. The model can continue reasoning, or it can execute a constrained observation action and use the new frame to verify whether the object was grasped. The former increases decode cost; the latter consumes robot time, but may supply evidence that was not previously available. The effect of either choice on the task must be verified through subsequent states.

Here, hybrid reasoning refers to varying the reasoning mode or depth per decision within the same episode. The figure below places three independently modifiable points back into the closed loop: selecting effort before a decision, determining thinking depth during generation, and updating history for the next turn after execution. Holding the action interface and controller fixed is necessary to attribute observed differences to the reasoning settings.

![Three intervention points in the robot-use closed loop: effort selection, generation, and history management.](assets/control-points.png)

## Claude and GPT — Allocating Inference Compute

For the same robotic task, inference compute can be allocated in three ways: switching models, varying the effort level on the same model, or letting the model decide how long to think under a fixed effort setting. The figure below arranges these three choices along the request-to-output path. The external system controls the first two levels, whereas generation length depends on the input the model sees and the active setting.

![Three levels of inference compute allocation: from model routing and request effort to actual model generation depth.](assets/reasoning-control-levels.png)

The Claude Opus 4.6 system card describes an in-model adaptive thinking mechanism. The API caller enables adaptive mode and passes an effort parameter; the model decides from the request content whether to use extended thinking and how long to think. Lowering effort shifts the model's propensity to invoke long thinking. This interface leaves the product's latency and cost envelope to the caller while allowing different inputs under the same effort setting to spend different numbers of tokens. Public results for Opus 5.5 still specify both the adaptive thinking mode and the effort setting, and both should be recorded alongside the model version when reproducing experiments. Public documentation explains the interface and observable behavior well enough to serve as a runtime reference, though the exact gating training signal remains unknown. [Opus 4.6 System Card][claude46] · [Opus 5.5 Model Notes][claude55]

**A hypothesis on Claude's training.** One reproducible route is to jointly train two decisions inside the same decoder: choosing at the start of output whether to enter thinking or answer directly, and deciding when to stop once inside thinking. For the same input and effort setting, short and long answers are sampled, supervised for quality with verifiable outcomes, and given a stronger length penalty at lower effort. SFT can first make both branches capable of completing the task, followed by training selection on paired outcomes. An alternative implementation uses an independent router before decoding to select the path. Both account for the publicly observed behavior—that thinking trigger rates and depth vary with input under a fixed effort setting. Public materials are insufficient to distinguish between them, nor do they disclose whether Claude uses such a loss or architecture.

This hypothesis can be tested in a black-box setting. Hold the model, task, and effort fixed, vary three observation conditions—clear, occluded, and misgrasp—and measure the thinking invocation rate, available usage fields, action validity rate, and final outcome. Next, hold the observation fixed and vary effort, comparing both the trigger rate and post-trigger latency separately. Then inject anomalous execution outcomes as tool feedback to test whether the model re-engages reasoning after receiving new evidence within the same call chain. Claude's documentation distinguishes soft effort controls from hard limits that include the final output, and notes that adjusting effort may affect prompt caching. Latency comparisons should log cache hits and treat visible thinking summaries as observational proxies. [Steering Thinking][claude-steering] · [Thinking in Tool Workflows][claude-tools]

The GPT-5 system card discloses selection at another level. ChatGPT's router dispatches requests between fast models and deeper reasoning models based on task complexity, tool requirements, and user intent. GPT-5.1 further reports dynamic allocation within a single model: the Thinking variant responds faster on simpler problems and invests more compute on harder ones. Subsequent APIs use `reasoning.effort` to adjust the compute propensity of the same model, with levels and defaults varying across versions. These three tiers correspond to the system selecting a checkpoint, the caller setting an effort level, and the model determining actual generation length under that setting. In a fixed-checkpoint robotics experiment, the latter two tiers already provide a controlled comparison, and an external router can likewise select solely among effort levels of that same checkpoint. [GPT-5 System Card][gpt5] · [GPT-5.1 System Card][gpt51] · [Reasoning API Guide][gpt-api]

The public o1 report treats RL training compute and test-time thinking compute as separate scaling axes. The GPT-5 system card likewise states that reasoning models learn to reason through RL. Public evidence covers the training paradigm, the observable behavior of effort settings, and product-level routing, but is not sufficient to reconstruct GPT-5.1's early-stopping signal. When transferring these mechanisms, maintain three separate controls—varying effort with a fixed checkpoint, varying training with a fixed effort setting, and varying the router with a fixed action interface—to determine which layer produces the gains. [Learning to Reason with LLMs][o1] · [GPT-5 System Card][gpt5]

## Qwen, GLM and DeepSeek — Training Controllable Modes

The Qwen3 report lays out a sequence for retaining both fast and slow capabilities in a single checkpoint. Thinking ability is first acquired through long-CoT cold start and Reasoning RL, then merged with the fast mode via continual SFT. Thinking data is collected via rejection sampling from the Reasoning RL checkpoint, whereas non-thinking data uses separately curated direct answers; the chat template distinguishes the two with mode markers and preserves an empty thinking block for direct answers.

The report also performs budget control by terminating thinking at a specified length and continuing into answer generation. When transferring to robotics, training examples can express both trajectory types under the same observation and action schema, though short-budget outputs must be verified to close cleanly into valid JSON. The Qwen3.8-27B model card separately lists `enable_thinking`, `preserve_thinking`, and `reasoning_effort`, which control whether thinking is generated, whether prior thinking is kept in history, and the reasoning propensity for the current turn, respectively. [Qwen3 Technical Report, sections 4.1–4.4][qwen3] · [Qwen3.8-27B Model Card][qwen38]

Interface experiments on Qwen should separately log the context window, per-request completion cap, thinking termination method, and request timeout. On a fixed multimodal input, run thinking-off, low effort, and high effort in sequence, inspecting the actual reasoning and action fields, finish reason, and elapsed time. Even when the model template supports mode switching, whether the serving stack handles these fields properly must be verified empirically. If a setting fails to deliver an action because of truncation, the resulting task failure should be attributed to that setting while logging the truncation type separately.

GLM-4.5 first trains Reasoning, Agent, and General Chat experts, then distills them through unified training into a single model supporting both deliberative and direct responses. Agentic RL supervises the full trajectory with verifiable task outcomes, where malformed tool-call formatting terminates the trajectory with zero reward. Training computes loss over model-generated positions while treating environment feedback as context. This separation transfers directly to simulation data: the actual pose and success signal returned by the controller must enter the next turn's input, whereas policy updates apply only to the model's chosen mode, reasoning, and action. GLM's interaction-turn experiments also suggest that taking an additional observation can supply extra evidence; a robot should account separately for the cost of an extra observation turn versus generating another segment of CoT. [GLM-4.5 Technical Report, sections 3.1 and 3.3][glm]

DeepSeek-V3.2 retains reasoning within the same tool-interaction sequence, clearing it upon receiving a new user message while preserving tool calls and their outputs. V4.1-Flash further discloses a recipe for training effort levels: a scalar effort $b$ is included in the input, multiple trajectories are sampled for the same task and effort level, and reward mean centering is applied within that group. Let $\ell$ be the number of reasoning tokens in a trajectory, $L_{\mathrm{norm}}$ a reference length, and $C_{\max}$ a penalty cap. The report uses the following length term:

$$
r_{\mathrm{len}}(\ell,b)=-\min\left(C_{\max}, k(b)\frac{\ell}{L_{\mathrm{norm}}}\right).
$$

$k(b)$ decays exponentially with effort, so higher effort levels bear a smaller length penalty. Within-group comparison drives trajectories at the same effort level toward a better outcome-to-cost trade-off, while effort still must be specified externally at deployment. The report also finds that across different coding scaffolds, increasing effort consistently lengthens trajectories, yet success rates show plateaus and regressions. When transferring to robotics, effort training and online allocation should be validated separately. Likewise, every camera frame in a robot run belongs to the same episode, so whether historical reasoning is preserved across new frames must be verified against the target checkpoint's template. Full history can serve as the baseline, with compression of obsolete plans tested as a separate ablation. [DeepSeek-V3.2 Technical Report, section 3.2][deepseek32] · [DeepSeek-V4.1-Flash Technical Report, section 5.1.4 and Appendix B][deepseek41]

Kimi k1.5's long2short pipeline provides a data source for low-cost behavior. Shortest rejection sampling draws multiple samples for the same problem and retains the shortest correct solution for SFT; DPO pairs short correct solutions against longer candidates; and long2short RL applies a length penalty while shrinking the rollout cap on a checkpoint that already has long-thinking capability. For transfer to robotics, closed-loop execution outcomes filter short trajectories, while states where only the long branch succeeds preserve long trajectories as recovery examples. Action validity and manipulation completion are recorded separately. [Kimi k1.5 Technical Report, sections 2.4 and 3.4][kimi]

R-4B shows how to continue training autonomous mode selection after dual-mode training. It first acquires both thinking and direct-answer behaviors through bi-mode annealing, then uses Bi-mode Policy Optimization to enforce equal sampling of both modes on the same input, preventing early bias toward one mode from starving the other branch of exploration. Qwen3's dual-mode SFT, DeepSeek's within-level budget constraint, and R-4B's cross-mode comparison provide training bases for behavioral coverage, depth control, and mode selection, respectively. [R-4B, sections 2–3][r4b]

The figure below gathers these separately verifiable training objectives. After training usable Fast and Think behaviors, one still needs to test whether the model chooses correctly between them. For example, in a state where continuing the prior grasp plan after the target has shifted will miss, a short trajectory may be validly formatted yet fail for lack of re-localization. Paired rollouts bring that contrast into the supervision signal.

![Four complementary training objectives: dual-mode merging, learning short reasoning from long trajectories, effort-conditioned length constraints, and dual-mode comparison.](assets/training-mechanisms.png)

## Gemini Robotics and PEAR — Where Thinking Pays Off

Both embodied systems update the next step from execution feedback, but place thinking at different interfaces. The upper half of the figure decouples task planning from action generation, while the lower half uses a single robot-use LLM to generate pose deltas directly. Choosing which layer modulates effort determines which components to freeze and which latency segment a trial measures.

![Division between ER and VLA in Gemini Robotics 1.5 versus single-model pose decision-making and controller execution in PEAR.](assets/robotics-architectures.png)

Gemini Robotics 1.5 splits embodied reasoning and action generation across two components: the ER model reads the scene, plans subtasks, and updates the plan from feedback, while the Thinking VLA can use language to decompose the current subtask into short motions before generating actions.

The report's ER budget sweep shows that under the same budget, pointing tasks consume fewer thinking tokens on average than video question answering and plateau earlier, while independent thinking on/off experiments on the VLA show improved task progress in multi-step manipulation. Because these two observations correspond to different decision granularities, ER benchmark budget curves cannot directly determine thresholds for pose-level control. Public examples of Gemini Robotics 2.5 continue using ER to track task progress and a VLA to execute actions, offering another instance of closed-loop division of labor. [Gemini Robotics 1.5 Technical Report, thinking VLA and ER scaling experiments][gemini15] · [Gemini Robotics 2.5 Release][gemini25]

PEAR instead feeds camera frames and robot state into a single Qwen3.8-27B model, which produces the next end-effector pose delta on each turn for the controller to execute. Its system prompt specifies named JSON fields, centimeter and radian units, camera coordinate directions, and action termination criteria. Training uses `xhigh` throughout with episode-level simulation rewards; rollouts from the same task and initial state form each GRPO advantage group, all reasoning and action tokens share that trajectory's advantage, and updates use a REINFORCE policy loss without PPO clipping.

In the fixed-effort comparison from paper v2, switching the LIBERO-only checkpoint from `xhigh` to `low` reduces thinking from about 3.23k to 0.86k tokens per turn, while success rate falls from 74.4% to 21.9%. This full-episode downgrade of the same BF16 checkpoint shows that compressing every turn uniformly carries a steep penalty; answering which turns account for this gap requires local interventions on identical states. [PEAR v2, sections 3.1–3.2 and 4.6, Appendices A and H][pear]

The figure below places these two PEAR v2 measurements on separate axes. Lower effort clearly cuts per-turn thinking while sharply reducing task success rate. Because the comparison sets effort uniformly across the entire episode, the local branching in the next section is needed to locate which decisions cause the loss. [PEAR v2, section 4.6][pear]

![Same-checkpoint comparison from PEAR v2. Left: thinking tokens per turn; right: LIBERO success rate.](assets/pear-effort.png)

## A Turn-Level Recipe for Robot-Use LLMs

### Establish the Closed Loop

First bring up a single feedback loop in LIBERO. On each turn, provide the task description, camera RGB frames, current end-effector pose, and gripper state, and have the model output a pose delta in a fixed schema. Filter invalid actions with schema and workspace checks, then have the controller execute the command and return the achieved pose and next frame. When reusing normalized OSC actions, preserve the adapter's axis orientation, rotation, range, and gripper conventions; when reproducing PEAR, switch to its physical units, component-wise deltas, and stop conditions.

Both interfaces support effort comparisons, though changes in action semantics or execution duration introduce another experimental factor. End episodes on simulator success, and log failures such as timeouts, context exhaustion, and invalid actions. For a local Qwen deployment, first verify actual reasoning tokens, stop reasons, and action formatting on fixed inputs to confirm how the serving stack responds to different effort settings. Keep raw outputs for debugging, expose a training view listing reasoning text and corresponding action parameters separately, and link them via record ID to observations, units, and task outcomes.

### Collect Matched Branches

First run Always-Fast and Always-Think with the same checkpoint, prompt, controller, and observation history. Then sample states visited by both policies, saving restorable simulator and controller state, RNG state, and identical model context. Branch from each snapshot by sampling the next action on the current turn under Fast and Think separately, then run a pre-specified fixed continuation policy to completion across multiple random seeds to estimate outcomes.

Fixing the continuation isolates the effect of effort on the current turn, while repeated sampling separates true treatment signal from single-action stochasticity. Coverage should include initial localization, sustained approach, post-contact verification, and failure recovery. Looking at displacement magnitude alone misses cases where the gripper has closed while the object remains on the table, so both pre- and post-action images and available progress signals should be saved. Simulator ground-truth object state is used for offline scoring, whereas online router inputs are restricted to observations available at deployment.

State capture should occur before action execution. Beyond the MuJoCo state, restoration must also recover controller targets, episode step count, RNG state, and termination state, and verify that both cameras produce identical observations after restoration. The two branches alter only the effort setting on the current turn. After execution, each branch keeps its own realized action, history, and observation, and completes the task under the same continuation policy. Subsequent trajectory divergence is the pathway through which the intervention affects outcomes. Split training and validation sets by task or scene so adjacent frames from the same episode do not leak into validation.

One can also add an observation branch for a subset of states: execute a predefined observation action, obtain a new frame, and generate the next manipulation step at a fixed effort level. If an extra observation restores success while raising effort does not, the original observation likely lacked sufficient evidence. If both modes frequently output valid targets while the controller incurs similarly large reaching errors, execution error should be measured separately.

![Branching from the same simulator state: changing only the current turn's effort, then completing both rollouts with a fixed policy.](assets/matched-rollouts.png)

Let $h_t$ be the observation and history at turn $t$, $\Delta p(h_t)$ the estimated episode success-probability increment from switching to Think on this turn, and $\Delta T(h_t)$ the increment in total remaining time after the branch. A calibratable router criterion is:

$$
\Delta p(h_t) > \lambda \Delta T(h_t).
$$

$\lambda$ represents how much success-probability gain is required per additional second of time. Because thinking longer on one turn can prevent subsequent retries, $\Delta T$ should include all remaining elapsed time after the branch and may be negative. In practice, one can first train a small router on observable features—such as approach state, previous action execution outcome, and progress stalls—and tune the threshold on a validation set. When the interval for the estimated utility difference covers zero, keep that state as an uncertain sample. Online operation also requires reserving completion space for the action output, and re-acquiring state if a decision times out or an observation becomes stale. The high-frequency actuator loop is maintained by the controller; the LLM budget acts on the next pose-level decision.

A hypothetical set of numbers illustrates how labels are generated. From the same state, run ten rollouts in each mode. Fast succeeds four times with a mean remaining time of 12 seconds. Think succeeds seven times with a mean remaining time of 16 seconds. If each second of time carries a cost equivalent to 0.05 in success probability, the 0.30 success-probability gain exceeds the 0.20 time cost. The interval from ten rollouts may still cross zero, in which case one can sample additional paired seeds or retain the state as an uncertain sample.

### Train and Evaluate the Switch

Paired sampling and closed-loop evaluation serve distinct purposes. Paired sampling estimates the payoff of escalating effort at the current state, whereas the trained policy will visit a new set of states. The figure below connects the two: first learn when to escalate from paired outcomes, then run the full policy on independent tasks to see whether those local judgments translate into better task outcomes.

![From paired rollouts to closed-loop verification: estimating payoffs, training effort selection, and comparing baselines are three independent stages.](assets/training-evaluation-flow.png)

The first round of experiments can freeze Qwen and train only the router. If the same checkpoint generates valid actions in both modes, and the learned router outperforms a random policy matched to its Think rate on independent validation tasks, then distill selection into the model. SFT data includes successful Fast direct actions and Think trajectories under the same interface; filtering is based on simulator outcomes and action validity, while trajectory length measures cost. For subsequent simulator RL, matched states can supply post-branch utility differences for mode selection, while full-episode success evaluates downstream behavior. If borrowing DeepSeek's effort-conditioned length term, charge length cost only to reasoning tokens, and report both the success rate and actual usage share for each effort level. Even when a loss term is computed solely on the switch token, shared parameters can still alter action generation, so fixed-effort evaluations should be retained to check for degradation.

Online RL can start from a small set of snapshots. Enforce equal sampling of both modes, using the utility difference of paired trajectories to supervise mode choice and each branch's execution outcome to supervise subsequent generation. Camera inputs and environment feedback serve as conditioning inputs, with updates applied to model-generated positions. Continuously track sample counts, usage rates, fixed-effort task performance, and invalid action rates for both modes. If selection collapses toward a single mode, paired payoffs help determine whether dual-mode capability has degraded, training lacks exploration, or the second mode genuinely rarely pays off.

In held-out experiments, include a rule-based router relying only on observable state—for instance, escalating on first contact, consecutive turns without progress, or target disappearance. Include an offline-only branching oracle to estimate the headroom achievable through mode selection under a fixed continuation policy. Because this oracle uses post-branch outcomes, deployable performance is governed by the closed-loop router operating on online observations.

Finally, evaluate Adaptive alongside Always-Fast, Always-Think, and Random-Matched-Rate in paired runs from identical initial states. Fix the acceptable success-rate gap relative to Always-Think before testing, then report paired intervals, end-to-end median and p95 latency, reasoning tokens, observation and retry counts, invalid actions, and undetected failures. Include router overhead, prefill, decode, controller execution, and retries in total elapsed time; group analysis by task and initial state to avoid treating multiple turns within the same episode as independent samples. If low effort preserves success in only a few states, or if selection overhead cancels out the savings, a fixed high-effort setting remains a reasonable baseline for that checkpoint. The viability of this recipe depends on whether the same robotic task contains enough low-cost decisions that can be identified in advance.

For related research methods, see [Towards Efficient Closed-Loop Agents via Hybrid Reasoning](../dynamic-reasoning-robot-use/en/index.html).

[claude46]: https://www-cdn.anthropic.com/c788cbc0a3da9135112f97cdf6dcd06f2c16cee2.pdf
[claude55]: https://www.anthropic.com/claude/opus
[gpt5]: https://cdn.openai.com/gpt-5-system-card.pdf
[gpt51]: https://cdn.openai.com/pdf/4173ec8d-1229-47db-96de-06d87147e07e/5_1_system_card.pdf
[gpt-api]: https://developers.openai.com/api/docs/guides/reasoning
[qwen3]: https://arxiv.org/html/2505.09388v1#S4.SS3
[qwen38]: https://huggingface.co/Qwen/Qwen3.8-27B
[glm]: https://arxiv.org/html/2508.06471v1#S3
[deepseek32]: https://arxiv.org/html/2512.02556v1#S3.SS2
[deepseek41]: https://arxiv.org/html/2609.19969v1#S5.SS1.SSS4
[gemini15]: https://arxiv.org/html/2510.03342v3
[gemini25]: https://deepmind.google/blog/gemini-robotics-2-5-accelerates-real-world-physical-intelligence/
[pear]: https://arxiv.org/html/2611.18562v2
[claude-steering]: https://platform.claude.com/docs/en/build-with-claude/adaptive-thinking
[claude-tools]: https://platform.claude.com/docs/en/build-with-claude/thinking-tool-workflows
[o1]: https://openai.com/index/learning-to-reason-with-llms/
[kimi]: https://arxiv.org/html/2501.12599v1#S2.SS4
[r4b]: https://arxiv.org/html/2508.21113v2#S3
