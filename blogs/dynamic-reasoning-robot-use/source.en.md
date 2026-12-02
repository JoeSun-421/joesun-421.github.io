---
title: "Towards Efficient Closed-Loop Agents via Hybrid Reasoning"
date: "2026-11-27"
published: "2026-11-25"
updated: "2026-11-28"
slug: "dynamic-reasoning-robot-use"
summary: "When reasoning LLMs and VLMs enter closed-loop embodied robotics (RUA), the latency overhead of long-chain thinking quickly becomes a bottleneck. This post focuses on one central question: can efficient hybrid-reasoning methods from LLMs, VLMs, and desktop CUAs transfer to RUA? Organizing five representative lines of work, we dissect the problem formulations and core mechanisms of RACE, R-4B, STEPWISE, Ada-R1, and DR-BOLT."
---

# Towards Efficient Closed-Loop Agents via Hybrid Reasoning

## Introduction

Plugging long-chain reasoning LLMs and VLMs into closed-loop robotic control (Robot-Use Agents, RUA) exposes an immediate tension—not over *whether* the model can think things through, but whether it has *time* to. In single-turn QA, emitting a few hundred extra thinking tokens costs at most a few seconds. In a continuous closed-loop setting, however, every step involves reading new observations, invoking skills, and awaiting execution, and the physical world does not pause while the model slowly writes out a verbose chain of thought (CoT). Conversely, shutting off reasoning altogether to cut latency leaves the agent brittle under long-horizon planning, environmental perturbations, or unexpected failures. Over the past two years, the LLM, VLM, and desktop CUA communities have explored a range of hybrid-reasoning approaches that let a model respond quickly when possible and deliberate only when needed. The question behind this note is straightforward: what core mechanisms do these reasoning-acceleration methods for language, multimodal, and desktop tasks actually exploit, and how well can they transfer to RUA?

Following this thread of transferability, we select five representative lines of work and dissect RACE, R-4B, STEPWISE, Ada-R1, and DR-BOLT in turn. They span online RL that skips redundant thinking on a per-turn basis in multi-turn interaction; Bi-Mode Annealing paired with balanced rollouts to train auto-thinking multimodal backbones; event-driven routing that leaves base weights untouched and cascades small and large models via lightweight external monitors; and offline post-training via Model Merging or dual-reference distribution alignment to consolidate fast and slow modes into a single model. Clarifying each method's problem formulation and mechanics is the prerequisite for judging which ideas can be ported directly into robotic closed loops and which must be redesigned around physical execution.

## Multi-Turn Step-Level RL Reasoning Control

### RACE — Adaptive Reasoning via Cross-Turn Estimation

*2026 · [arXiv:2610.12061](https://arxiv.org/abs/2610.12061) · [GitHub](https://github.com/HututuAI/RACE)*

#### Abstract

> Multi-turn agents typically regenerate a full chain of thought before every action, even when plans laid down in earlier turns already dictate the next several steps. Penalizing total length directly in RL, however, ends up squashing essential reasoning at critical junctures as well. RACE uses an inexpensive signal to decide which turns do not need thinking: how much the log-likelihood of subsequent reference actions drops once a turn's reasoning is removed. Using this criterion to identify skippable turns, it trains the model to skip reasoning on demand through Masked GRPO and explicit closure supervision.

#### Methodology

Write a multi-turn trajectory as $\tau = (u, r_1, a_1, o_1, \dots, r_T, a_T)$, where $r_t$ denotes the reasoning at turn $t$. Testing whether actions remain valid after dropping a turn's reasoning by repeatedly resampling rollouts against the environment is prohibitively expensive. RACE identifies a practical proxy: the smaller the drop in the teacher-forced average log-likelihood of a reference action $a_j^*$ after removing reasoning, the more reliably that action is reproduced upon resampling. Finding the minimal set of necessary reasoning turns thus reduces to a sequence of forward log-likelihood checks—an algorithm called LoGiC. Preserving the first turn's global plan, LoGiC iterates from the second turn onward, tentatively replacing $r_t$ with an empty closure token $e$ (emitting `</think>` immediately) and recomputing the log-likelihoods of the current and all subsequent reference actions to verify whether the maximum drop stays within tolerance $\epsilon$:

$$
\begin{aligned}
\widetilde{\ell}_j^{(t)} &= \begin{cases} \ell_j^{(t-1)}, & j < t, \\
\ell\!\bigl(a_t^* \mid x^{(t)},\, e\bigr), & j = t, \\
\ell\!\bigl(a_j^* \mid x^{(t)},\, e,\, a_t^*,\, o_t,\, \tau_{t+1:j-1}^*,\, r_j\bigr), & j > t, \end{cases} \\[6pt]
\Delta_{\max}^{(t)} &= \max_{j \ge t}\bigl(\ell_j^{(t-1)} - \widetilde{\ell}_j^{(t)}\bigr) \le \epsilon
\end{aligned}
$$

Here $x^{(t)}$ is the already-compressed prefix and $\ell^{(t-1)}$ is the baseline log-likelihood carried over from the previous step. When the condition holds, the retained reasoning and observations already suffice to support future actions, so the current turn's reasoning is dropped and the baseline updates to $\widetilde{\ell}^{(t)}$; otherwise, it is kept as a new reasoning anchor. Because every decision builds on previously accepted deletions, errors do not accumulate as they would under independent per-turn pruning. The figure below illustrates this turn-by-turn verification procedure.

![LoGiC turn-by-turn verification: after removing the current reasoning block, checking whether the log-likelihood drop of the current and all future reference actions stays within tolerance](assets/efficient_agents_2026/race-logic.png)

Training proceeds in two stages: SFT cold start on sparse trajectories compressed by LoGiC, followed by online RL. RACE runs LoGiC on successful online trajectories (handling failed trajectories with standard GRPO) to identify the set of skippable turns $S_i$. Redundant thinking tokens from those turns are masked out of the policy gradient so GRPO does not keep reinforcing unnecessary deliberation, summing only over the active token set $\mathcal{K}_i$ while keeping the total generation length in the denominator to stabilize gradient scale. Since masking alone does not teach the model to actively stop thinking, RACE adds an explicit closure loss over skippable turns in successful trajectories:

$$
\begin{aligned}
\mathcal{L}_{\mathrm{GRPO}}(\theta) &= -\frac{1}{\sum_{i \in \mathcal{B}} \lvert \mathcal{P}_i \rvert} \sum_{i \in \mathcal{B}} \sum_{k \in \mathcal{K}_i} \\[4pt]
&\;\; \min\!\Bigl(\rho_{i,k}\hat{A}_i,\, \operatorname{clip}\bigl(\rho_{i,k}, 1-\epsilon_{\mathrm{clip}}, 1+\epsilon_{\mathrm{clip}}\bigr)\hat{A}_i\Bigr), \\[6pt]
\mathcal{L}_{\mathrm{close}}(\theta) &= -\frac{1}{\sum_{i \in \mathcal{B}} T_i} \sum_{i \in \mathcal{I}_{\mathrm{succ}}} \sum_{t \in S_i} \log \pi_\theta\!\bigl(e \mid x_i^{(t)}\bigr), \\[6pt]
\mathcal{L}_{\mathrm{actor}}(\theta) &= \mathcal{L}_{\mathrm{GRPO}}(\theta) + \lambda\,\mathcal{L}_{\mathrm{close}}(\theta)
\end{aligned}
$$

Here $\rho_{i,k}$ is the importance ratio, $\mathcal{P}_i$ denotes all generated tokens in trajectory $i$, and $\lambda$ controls the weight of closure supervision. In this way, writing high-quality anchor reasoning and skipping habitual reasoning are decoupled and optimized separately.

![RACE two-stage training: SFT cold start teaches on-demand skipping, while coverage-aware Masked GRPO and closure loss reinforce sparse planning during online RL](assets/efficient_agents_2026/race-training.png)

## Bi-Mode Annealing and Balanced-Rollout RL — Auto-Thinking MLLMs

### R-4B — Auto-Thinking MLLM via Bi-Mode Annealing and Bi-Mode Policy Optimization

*2025 · [arXiv:2508.21113](https://arxiv.org/abs/2508.21113) · [GitHub](https://github.com/yannqi/R-4B)*

#### Abstract

> Once an MLLM defaults to long-chain thinking, it wastes substantial reasoning on straightforward visual recognition or OCR queries; conversely, training adaptive switching via manually annotated difficulty labels or delicately tuned reward shaping often suffers from mode collapse during RL. R-4B introduces a two-stage training paradigm: first, automated dual-heuristic data curation and Bi-Mode Annealing endow a single model with both thinking and non-thinking capabilities under a unified template; second, Bi-Mode Policy Optimization (BPO) forces every query to produce an equal number of rollouts from each mode and optimizes them jointly within a single mixed GRPO group. With only simple rule-based rewards, the model develops general-purpose, cross-domain auto-thinking capability.

#### Methodology

Enabling a single MLLM to autonomously decide when to think across general multimodal tasks presupposes that the base model already masters both thinking and non-thinking behaviors. R-4B's first stage centers on Bi-Mode Annealing, starting with two heuristics powered by strong MLLM annotators that eliminate manual difficulty labeling. For objective problems with verifiable answers (such as math and multiple-choice questions), it uses performance-based offline hard mining: each question is sampled multiple times, assigned to reasoning data only if every attempt fails, and assigned to non-reasoning data if it can be solved directly. For open-ended subjective tasks where correctness cannot be directly verified (such as image captioning and open-ended generation), intrinsic complexity is judged via prompt engineering. Samples classified as reasoning are augmented with chains of thought from a strong multimodal reasoning model, then cleaned via consistency verification, keyword filtering, and deduplication.

All annealing data are wrapped in a unified structured output template to prevent formatting divergence between the two modes: samples requiring reasoning are formatted as `<think>reasoning steps</think>answer`, whereas direct-answer samples retain an empty thinking block as `<think> </think>answer`. Multi-domain thinking and non-thinking data are then mixed for single-stage Bi-Mode Annealing during the learning-rate decay phase, folding deep deliberation and concise direct answering into the same set of weights simultaneously and avoiding the forgetting of general visual capabilities caused by reasoning-only or sequential two-stage training. The figure below depicts this automated dual-mode data curation pipeline.

![R-4B dual-mode data curation and formatting: offline hard mining for objective problems and prompt engineering for subjective tasks, unified into Bi-Mode Annealing data with populated or empty thinking blocks](assets/efficient_agents_2026/r4b-curation.png)

Although the annealed checkpoint possesses both capabilities individually, enabling auto-thinking directly at inference induces pronounced thinking atrophy—because direct-answer examples make up a larger share of the annealing mixture, the model lazily emits empty thinking blocks even on hard problems. Applying vanilla GRPO for online RL instead runs into single-mode bias: once one mode gains a temporary edge within a group, rollouts of the other mode rapidly dwindle until collapse.

To eliminate mode collapse without complex reward engineering, the second stage introduces Bi-Mode Policy Optimization (BPO). BPO modifies sampling inside the GRPO framework: for each input query $q$, mode-specific special tokens (`<thinking token>` and `<non-thinking token>`) are explicitly appended to the prefix, deterministically forcing the policy to generate two equal-sized sets of responses—$g$ thinking rollouts $\{o_1, \dots, o_g\}$ and $g$ non-thinking rollouts $\{\tilde{o}_1, \dots, \tilde{o}_g\}$. All $2g$ trajectories are merged into a single mixed group, where token-level importance ratios $R_k$ and group-relative advantages $A_k$ are computed uniformly from simple rule-based mathematical correctness rewards:

$$
\begin{aligned}
o_k' &= \begin{cases} o_k, & 0 < k \le g, \\
\tilde{o}_{k-g}, & g < k \le 2g, \end{cases} \\[6pt]
\mathcal{J}_{\mathrm{BPO}}(\theta) &= \mathbb{E}_{q \sim P(Q)}\!\Biggl[\frac{1}{2g}\sum_{k=1}^{2g} \min\!\Bigl(R_k(o_k')\,A_k(o_k'), \\[2pt]
&\qquad\quad \operatorname{clip}\bigl(R_k(o_k'),\, 1 - \epsilon,\, 1 + \epsilon\bigr)\,A_k(o_k')\Bigr)\Biggr] \\[6pt]
&\quad - \beta\,D_{\mathrm{KL}}\!\bigl[\pi_\theta(\cdot \mid q) \,\Vert\, \pi_{\mathrm{ref}}(\cdot \mid q)\bigr]
\end{aligned}
$$

Here $\epsilon$ and $\beta$ control the clipping range and the strength of KL regularization toward the reference policy, respectively. By forcing both pathways to compete side by side on the exact same query within the same group, the model cleanly distinguishes problems that require reasoning to score from those where a direct answer earns full reward—and remarkably, difficulty discrimination learned solely from math rule-based rewards generalizes to non-math general multimodal tasks. The figure below illustrates BPO's dual-mode sampling and mixed-group optimization architecture.

![R-4B's BPO framework: using special tokens to force equal numbers of thinking and non-thinking rollouts per input, computing mixed advantages via rule-based rewards within a unified group, and updating with KL regularization](assets/efficient_agents_2026/r4b-bpo.png)

At inference time, only the single trained model is deployed, flexibly supporting three operating modes via the trigger prefix appended to the input: `<think>\n\n</think>` forces fast direct answering, `<think>\n` forces slow reasoning, and `<think>` alone activates auto-thinking, leaving the model to decide at the very next token whether to expand a derivation or immediately close `</think>` and answer directly.

## Dynamic Reasoning via Fast–Slow Routing — Event-Driven Cascade

### STEPWISE — Event-Driven Fast–Slow Cascade for Computer-Use Agents

*2026 · [arXiv:2604.27151](https://arxiv.org/abs/2604.27151)*

#### Abstract

> On long-horizon desktop and web tasks, running a frontier large model at every step is too slow and expensive, whereas relying solely on a small model invites two failure modes: stalled progress from clicking in place, and silent drift in which the agent overlooks a requirement yet confidently declares completion. STEPWISE lets a small model drive execution by default while two lightweight text monitors scan recent reasoning and actions in parallel: if stagnation is detected, a large model takes over for one step; if a subgoal milestone is reached, the large model audits the before-and-after screenshots spanning the checkpoint.

#### Methodology

Switching to a large model on a fixed cadence is inefficient because small-model failures take two fundamentally different forms. One is overt—trajectories lengthen as local actions repeat endlessly; the other is covert—the agent neither throws errors nor loops, but misses a critical condition and prematurely emits `done`. These two failure modes call for two distinct detectors. STEPWISE compresses the most recent $K$ steps of reasoning $r$ and actions $a$ into a pure-text window $w_t$, bypassing image encoding on the monitoring side, and runs two lightweight ModernBERT classifiers in parallel over it:

$$
\begin{aligned}
w_t &= \bigl\{(r_{t-K+1}, a_{t-K+1}),\, \dots,\, (r_t, a_t)\bigr\}, \\[6pt]
p_t^{\mathrm{stuck}} &= S_\phi(w_t), \qquad p_t^{\mathrm{mile}} = M_\psi(u,\, w_t)
\end{aligned}
$$

The Stuck Monitor $S_\phi$ intentionally ignores the user instruction $u$, watching solely for task-agnostic local loops such as repeatedly clicking an unresponsive coordinate; the Milestone Monitor $M_\psi$ conditions on $u$ to detect phase boundaries such as submitting a form, saving a file, or declaring task completion.

![STEPWISE event-driven cascade: lightweight text monitors separate local stagnation from stage milestones, invoking the large model only for single-step takeover or dual-screenshot verification](assets/efficient_agents_2026/stepwise-overview.png)

Whenever the milestone probability exceeds threshold $\theta_m$, the system sends the user instruction, the reasoning-and-action segment since the previous checkpoint $\tau_t$, and the start-and-end screenshots $(I_{\tau_t}, I_t)$ to a large-model Verifier $V_{\mathrm{large}}$. If verification passes, the checkpoint advances to the current step and the small model continues; if verification fails, or if the stuck probability exceeds $\theta_s$, the large model directly generates the next action before handing control back:

$$
\begin{aligned}
v_t &= V_{\mathrm{large}}\!\bigl(u,\, \{(r_k, a_k)\}_{k=\tau_t+1}^{t},\, I_{\tau_t},\, I_t\bigr) \in \{0, 1\}, \\[6pt]
E_{t+1} &= \mathbb{I}\!\Bigl[p_t^{\mathrm{stuck}} \ge \theta_s \;\lor\; \bigl(p_t^{\mathrm{mile}} \ge \theta_m \land v_t = 0\bigr)\Bigr], \\[6pt]
m_{t+1} &= \begin{cases} \pi_{\mathrm{large}}, & E_{t+1} = 1, \\
\pi_{\mathrm{small}}, & E_{t+1} = 0 \end{cases}
\end{aligned}
$$

Each signal targets a distinct failure mode: the Stuck Monitor cannot catch semantic drift, while the Milestone Verifier cannot break local loops. Running them in parallel closes both gaps while invoking the large model strictly on demand when those events fire.

## Model Merging for Hybrid Reasoning — Weight Fusion and Bi-Level DPO

### Ada-R1 — Hybrid-CoT via Bi-Level Adaptive Reasoning Optimization

*NeurIPS 2025 · [arXiv:2504.21659](https://arxiv.org/abs/2504.21659) · [GitHub](https://github.com/StarDewXXX/AdaR1)*

#### Abstract

> Long-CoT models habitually launch into verbose reflection and verification even on trivial problems. Yet applying length penalties or pruning solely inside a long-reasoning model leaves it trapped in a distribution that "takes the long detour before answering," making it hard to truly switch back to concise chains. Ada-R1 adopts a two-stage "merge first, then bi-level align" approach: it first linearly merges the weights of a homologous Long-CoT model and Short-CoT model into a single hybrid backbone covering both reasoning styles, then applies group-level preferences to choose long vs. short reasoning by problem difficulty and instance-level preferences to trim redundant steps within the chosen style—packing fast and slow modes into a single set of parameters.

#### Methodology

Compressing from a single-distribution Long-CoT model inherently biases exploration toward long chains. Ada-R1's first stage therefore applies straightforward linear weight merging to combine a Long-CoT model $\theta_L$ and a Short-CoT model $\theta_S$ into a hybrid backbone $\theta_H$:

$$
\theta_H = \alpha\,\theta_L + (1 - \alpha)\,\theta_S, \qquad \alpha \in [0, 1]
$$

The merged policy $\pi_{\theta_H}$ retains both deep long-chain exploration and concise direct answering, freeing downstream alignment from having to sculpt the missing output style from scratch and eliminating any need for an external router. The figure below summarizes the full weight-merging and bi-level DPO pipeline.

![Ada-R1 two-stage framework: Stage 1 linearly merges Long-CoT and Short-CoT weights into a hybrid model; Stage 2 constructs group-level and instance-level preferences for bi-level DPO](assets/efficient_agents_2026/adar1-pipeline.png)

Merging alone, however, does not teach the model which problems warrant long reasoning and which merit short answers. The second stage constructs two complementary preference datasets. For each training problem $x$, $K$ solutions are sampled from the original long model $\theta_L$ and short model $\theta_S$, yielding $\{y_i^L\}_{i=1}^K$ and $\{y_j^S\}_{j=1}^K$, from which Monte Carlo estimates of expected accuracy $\hat{\mathbb{E}}[C^L(x)]$ and $\hat{\mathbb{E}}[C^S(x)]$ are computed. Only when the long-chain accuracy gain exceeds a margin threshold $\epsilon$ is the long-style group $g_L$ preferred ($g_L \succ g_S$); otherwise the more economical short-style group $g_S$ is favored ($g_S \succ g_L$), and cross-group preference pairs are drawn from their Cartesian product to form $\mathcal{D}_{\mathrm{group}}$:

$$
\begin{aligned}
\hat{\mathbb{E}}\bigl[C^m(x)\bigr] &= \frac{1}{K}\sum_{i=1}^{K}\mathbb{I}\bigl[\mathrm{Correct}(y_i^m)\bigr], \quad (m \in \{L, S\}), \\[4pt]
g^*(x) &= \begin{cases} g_L, & \hat{\mathbb{E}}[C^L(x)] - \hat{\mathbb{E}}[C^S(x)] > \epsilon, \\
g_S, & \text{otherwise} \end{cases}
\end{aligned}
$$

Even after selecting the preferred style group $g^*(x)$, response lengths within that group still vary substantially. Ada-R1 therefore constructs an additional instance-level preference set $\mathcal{D}_{\mathrm{instance}}$ inside $g^*$, pairing the shortest correct solution as the chosen response $y_w$ with the $M_2$ longest responses in the group to squeeze out residual verbosity within each style. Combining both datasets and taking the merged model as the reference policy $\pi_{\theta_{\mathrm{ref}}}$, the model is optimized in a single step by maximizing a unified DPO objective:

$$
\begin{aligned}
y_w &= \operatorname*{arg\,min}_{y \in \{y_i\}_{g=g^*}^{\mathrm{correct}}} \, \lvert y \rvert, \\[6pt]
y_l &\in \operatorname*{arg\,max}_{y \in \{y_i\}_{g=g^*}}{}^{\!(M_2)} \, \lvert y \rvert, \\[6pt]
\mathcal{J}_{\mathrm{Ada\text{-}R1}}(\theta_H) &= \mathbb{E}_{(x, y_w, y_l) \sim \mathcal{D}_{\mathrm{group}} \cup \mathcal{D}_{\mathrm{instance}}} \\[4pt]
&\quad \Biggl[\log \sigma\!\Biggl(\beta\log\frac{\pi_{\theta_H}(y_w \mid x)}{\pi_{\theta_{\mathrm{ref}}}(y_w \mid x)} \\[4pt]
&\qquad\quad - \beta\log\frac{\pi_{\theta_H}(y_l \mid x)}{\pi_{\theta_{\mathrm{ref}}}(y_l \mid x)}\Biggr)\Biggr]
\end{aligned}
$$

Group-level preferences govern coarse cross-style selection, while instance-level preferences prune redundancy within the chosen style. Unified inside a single offline DPO stage, they allow one model to switch endogenously between long and short reasoning according to input complexity.

## Dual-Reference Offline Alignment — Boltzmann Projection for Fast–Slow VLMs

### DR-BOLT — Dual-Reference Offline Optimization for Adaptive VLM Reasoning

*NeurIPS 2026 · [arXiv:2611.09154](https://arxiv.org/abs/2611.09154) · [GitHub](https://github.com/HongbinLin3589/DR-BOLT)*

#### Abstract

> Once a VLM acquires long-chain reasoning, it reflexively launches into lengthy reflection even on simple visual recognition queries. Teaching a single model offline to be fast when appropriate and slow when necessary is difficult because fast direct answers and slow reasoning chains come from distinct behavior policies; anchoring to only one of them as the reference causes the model to collapse entirely into all-fast or all-slow behavior. DR-BOLT formulates offline fast–slow alignment as a dual-reference Boltzmann projection problem: using a mixture of the fast and slow policies as the target reference, incorporating a correction constant in sample weights that depends solely on sample provenance, and letting the partition functions of the two modes compete naturally—enabling a single VLM to learn endogenous fast–slow switching without external routers or online rollouts.

#### Methodology

First consider why single-reference offline alignment collapses. Given a vision–language input $x$, the fast policy $\pi_{\mathrm{f}}$ outputs a concise answer $y_{\mathrm{f}}$ directly, whereas the slow policy $\pi_{\mathrm{s}}$ emits a `<think>` reasoning chain before answering $y_{\mathrm{s}}$. The figure below plots the cross log-likelihood heatmap of the two behavior policies scoring each other's outputs: the slow policy strongly favors `<think>` at the start of every response, confronting fast answers with an immediate first-token prefix barrier; conversely, the fast policy's slightly lower per-token likelihood compounds across hundreds of reasoning tokens, driving single-reference density ratios to numerical underflow in standard low-precision formats. Under any single reference policy, the opposing mode is exponentially suppressed.

![Cross log-likelihood heatmap of fast and slow behavior policies: the slow policy imposes a first-token format barrier on fast answers, while the fast policy causes length-compounded decay on long reasoning chains](assets/efficient_agents_2026/drbolt-separation.png)

DR-BOLT resolves this by forming a target mixture reference distribution $\rho{(y \mid x)} = \alpha(x)\pi_{\mathrm{f}}{(y \mid x)} + {(1 - \alpha(x))}\pi_{\mathrm{s}}{(y \mid x)}$ with prior weight $\alpha(x) \in (0, 1)$, paired with a scalar reward $r{(x, y)} = r_{\mathrm{acc}}{(x, y)} + \gamma r_{\mathrm{fmt}}(y) - \lambda \ell(y)$ balancing accuracy $r_{\mathrm{acc}}$, format validity $r_{\mathrm{fmt}}$, and normalized length $\ell(y)$. Under a KL-regularized objective with temperature $\beta > 0$, the optimal policy admits the closed-form Boltzmann reweighting over $\rho$, $\pi_{\mathrm{DR}}^\star{(y \mid x)} \propto \rho{(y \mid x)}\exp{(r(x, y)/\beta)}$. Decomposing the total partition function into mode-specific terms $Z_{\mathrm{f}}(x)$ and $Z_{\mathrm{s}}(x)$ and marginalizing over the fast mode naturally yields a router-free switching law driven by partition-function competition:

$$
\begin{aligned}
Z_m(x) &= \mathbb{E}_{y \sim \pi_m(\cdot \mid x)}\!\Bigl[\exp\!\bigl(r(x, y)/\beta\bigr)\Bigr],\; m \in \{\mathrm{f}, \mathrm{s}\}, \\[6pt]
P^\star(z = \mathrm{f} \mid x) &= \frac{\alpha(x)\,Z_{\mathrm{f}}(x)}{\alpha(x)\,Z_{\mathrm{f}}(x) + \bigl(1 - \alpha(x)\bigr)\,Z_{\mathrm{s}}(x)}
\end{aligned}
$$

When a query is easy and both pathways answer accurately, the smaller length penalty of a fast response lets $Z_{\mathrm{f}}(x)$ win; when visual relationships are complex and fast answers falter, the accuracy gap lets $Z_{\mathrm{s}}(x)$ dominate. During offline training, candidates are drawn from a behavioral mixture $\mu{(y \mid x)} = q(x)\pi_{\mathrm{f}}{(y \mid x)} + {(1 - q(x))}\pi_{\mathrm{s}}{(y \mid x)}$ with empirical sampling ratio $q(x)$. Applying a change of measure to the forward KL introduces the behavior-to-reference density ratio $\kappa{(x, y)} = \rho{(y \mid x)}/\mu{(y \mid x)}$. Because the fast and slow output formats have nearly disjoint support (negligible cross-mode likelihood ratios), $\kappa{(x, y)}$ requires no dual-model forward scoring and collapses to a provenance-only modal constant approximation $\widehat{\kappa}{(x, y)}$. Combined with a Monte Carlo estimate $\widehat{Z}_\rho(x)$ of the mixture partition function, training reduces to minimizing a weighted NLL over the offline pool $\mathcal{D}_{\mathrm{DR}}$:

$$
\begin{aligned}
\widehat{\kappa}(x, y) &= \begin{cases} \dfrac{\alpha(x)}{q(x)}, & y \sim \pi_{\mathrm{f}}, \\[12pt]
\dfrac{1 - \alpha(x)}{1 - q(x)}, & y \sim \pi_{\mathrm{s}}, \end{cases} \\[8pt]
\mathcal{L}_{\mathrm{DR\text{-}BOLT}}(\theta) &= -\mathbb{E}_{(x, y) \sim \mathcal{D}_{\mathrm{DR}}}\!\Biggl[\frac{\widehat{\kappa}(x, y)\exp\!\bigl(r(x, y)/\beta\bigr)}{\widehat{Z}_\rho(x)} \\[4pt]
&\qquad\qquad\quad \cdot \log\pi_\theta(y \mid x)\Biggr]
\end{aligned}
$$

This simultaneously reduces single-model fast–slow allocation to pure offline weighted SFT and eliminates distributionally induced mode collapse from single-reference mismatch.

## Synthesis — Composing the Five Hybrid-Reasoning Paradigms

The five works above tackle fast–slow hybrid reasoning for closed-loop agents from five orthogonal layers, complementing one another across intervention timing, training cost, and multimodal extensibility. At the multi-turn online RL layer, RACE achieves turn-by-turn on-demand thought pruning via cross-turn action log-likelihood coverage estimation and Masked GRPO. At the general multimodal dual-mode training layer, R-4B unifies a dual-mode backbone through Bi-Mode Annealing and unlocks cross-domain auto-thinking via BPO with balanced rollouts using only math rule-based rewards. At the external routing layer, STEPWISE cascades small and large models for long-horizon desktop tasks through lightweight event monitors, invoking the stronger model on event triggers without fine-tuning base weights. At the single-model offline post-training layer, Ada-R1 and DR-BOLT endow a single model with endogenous fast–slow switching from weight space and distribution space, via linear weight merging with bi-level DPO and dual-reference Boltzmann projection, respectively. Operating across step-level policy learning, annealing with dual-mode sampling, external cascade orchestration, parameter fusion, and distributional alignment, these five mechanisms together form an efficient hybrid-reasoning stack for closed-loop agents.

## References

*When Should Agents Think? Adaptive Reasoning via Cross-Turn Estimation*. 2026. [arXiv:2610.12061](https://arxiv.org/abs/2610.12061)

*R-4B: Incentivizing General-Purpose Auto-Thinking Capability in MLLMs via Bi-Mode Annealing and Reinforce Learning*. 2025. [arXiv:2508.21113](https://arxiv.org/abs/2508.21113)

*Step-level Optimization for Efficient Computer-use Agents*. 2026. [arXiv:2604.27151](https://arxiv.org/abs/2604.27151)

*Ada-R1: Hybrid-CoT via Bi-Level Adaptive Reasoning Optimization*. NeurIPS 2025. [arXiv:2504.21659](https://arxiv.org/abs/2504.21659)

*Learning When to Think: Dual-Reference Offline Optimization for Adaptive VLM Reasoning*. NeurIPS 2026. [arXiv:2611.09154](https://arxiv.org/abs/2611.09154)
