# Figure, video, and evidence sources

The input snapshot is the merged LIBERO zero-shot export dated 2026-12-01 12:06 Hong Kong time (authored `ref10` excluded). `evidence.json` records hashes of the source exports, audit inputs, and the complete `round_and_cot_audit_v2` verification summary covering all aggregate, fixed-subset, association, and per-round case numbers cited in `source.md` and `source.en.md`.

| Asset | Measurement or source |
| --- | --- |
| `control-loop-comparison.png` | Figure 01: closed-loop 7-D pose-delta + sign-controlled gripper JSON pipeline and `nothink` / `think` / custom `adaptive_b` routing modes. |
| `libero-batch-scale.png` | Figure 02: episode volume, native reasoning tokens, and official wins across the 6 standard LIBERO batches (`runs` in `evidence.json`). |
| `libero40-suite-breakdown.png` | Figure 03: termination composition and native reasoning tokens across the 4 LIBERO-40 suites (`round_and_cot_audit_v2.libero40_suites`). |
| `experiment-scale-and-funnel.png` | Figure 04: highest physical stage reached across 705 faithful MuJoCo replays + `full40` 33-pair closest tool-to-root distance proxy (`round_and_cot_audit_v2.physical_progress_and_paired_groups`). |
| `cot-waste-heavy-tail.png` | Figure 05: length buckets and overlapping whole-turn CoT marker shares over 11,976 non-empty native CoT turns (`round_and_cot_audit_v2.heavy_tail_and_cot_markers`). |
| `round-dynamics-evolution.png` | Figure 06: duration-selected long-horizon subset (`n=229` CoT/stalls, `n=217` PnP `d_eef` proxy across rounds 1–30), plus post-stall effort-stratified association, large-roll association, and post-closest rounds on failed never-lifted runs (`round_and_cot_audit_v2.long_horizon_subset_r1_30`, `stopped_next_turn_association`, `large_roll_delta_audit`, `pnp_distance_and_post_closest_rounds`). |
| `success-vs-failure-token-profile.png` | Figure 07: per-round reported native reasoning tokens for the two official pick-and-place wins (`nextmode200/libero_object_t2_tr49_adaptive_b`, `nextmode40/libero_goal_t2_tr23_adaptive_b`) and the same-task failure (`nextmode200/libero_object_t2_tr4_adaptive_b`) (`profiles` & `round_and_cot_audit_v2.anatomy_round_profiles`). |
| `round-anatomy-breakdown.png` | Figure 08: round-by-round action phase breakdown of Win 1 (32r), Win 2 (28r), and Fail 1 (32r) from recorded actions, controller outcomes, and gripper widths (`round_and_cot_audit_v2.anatomy_round_profiles`). |
| `stove_accidental_bump.mp4` (+ poster) | Video 01: faithful MuJoCo dual-camera replay of `full40/libero_goal_t7_tr0_nothink` (4 rounds, 0 native reasoning tokens). |
| `salad_dressing_win.mp4` (+ poster) | Video 02: faithful MuJoCo dual-camera replay of `nextmode200/libero_object_t2_tr49_adaptive_b` (32 rounds, 10,142 tokens). |
| `salad_dressing_fail.mp4` (+ poster) | Video 03: faithful MuJoCo dual-camera replay of `nextmode200/libero_object_t2_tr4_adaptive_b` (32 rounds, 95,090 tokens, 30 stalls). |
| `wine_bottle_win.mp4` (+ poster) | Video 04: faithful MuJoCo dual-camera replay of `nextmode40/libero_goal_t2_tr23_adaptive_b` (28 rounds, 26,323 tokens). |
| `placement-check.png` | Unmodified final agent-view frames from `nextmode40/libero_goal_t2_tr23_adaptive_b` (wine bottle still held) and `nextmode200/libero_object_t2_tr49_adaptive_b` (salad dressing separated from gripper). |

All 8 primary figures use English labels shared by both language editions with localized captions, rendered at 2× Retina resolution (`2240 px` wide).
