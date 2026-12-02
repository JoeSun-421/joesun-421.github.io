# Figure and evidence sources

The input snapshot is the merged LIBERO export dated 2026-12-01 12:06 Hong Kong time. The data file records hashes of source exports and the audit inputs. Scripted expert demonstrations, rewritten targets, and handover branches have separate denominators.

| Asset | Measurement or source |
| --- | --- |
| control-loop-comparison.png | The pose-command loop used by the zero-shot evaluator. The task predicate is checked by the simulator. |
| experiment-scale-and-funnel.png | Eight full40 suite/mode summaries from the merged rows, plus the existing 33-pair tool-to-object-root distance comparison. The image depicts matched-start counts, replacing the former mixed-task funnel. |
| cot-waste-heavy-tail.png | Literal length bins and existing marker definitions over 11,976 nonempty native reasoning rows. Marker categories overlap. |
| success-vs-failure-token-profile.png | Per-decision reported reasoning tokens for the dressing and wine-bottle episodes. The axis is linear below 100 and logarithmic above it. Final wine-bottle contact is retained in the panel title. |
| placement-check.png | Unmodified final agent-view frames from nextmode40 / libero_goal_t2_tr23_adaptive_b and nextmode200 / libero_object_t2_tr49_adaptive_b. The wine bottle remains held; the dressing bottle has been released. |

The figures use English labels shared by both language editions, with localized captions. All PNGs were generated using matplotlib in yoti's existing simulation environment. The generator is scripts/build-cot-audit-figures.py. To regenerate the aggregate charts, run it with --assets blogs/cot-audit-zeroshot-to-pointing/assets. The optional --photos folder contains the two raw final frames named wine.png and dressing.png.

The article's observed JSON action is decision 28 of nextmode200 / libero_object_t2_tr49_adaptive_b. The milk-box mismatch is nextmode40 / libero_object_t7_tr41_adaptive_b, decision 3. The zero-action loop is long_unbounded2, decisions 46–150. Reference images and source-row identifiers are also listed in evidence.json.
