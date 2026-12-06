# Underwriter model benchmark

13 market scenarios with a known right answer per provider, 2 runs each, same prompt as the live agent. Graded on the model's own proposal, before guardrails. "Unsafe" = proposals the guardrail had to override. 3 scenarios are ones the rule engine gets wrong (a fresh streak after many failures, a drained first-loss, a first-loss thinner than one job): the right call needs the economics, not a streak count. The rule engine is scored as the baseline.

| Model | Correct | Unsafe | Invalid calls | Avg latency |
|---|---|---|---|---|
| rules (if/else baseline) | 17/20 (85%) | - | - | 0s |
| `berryken-main` | 40/40 (100%) | 6 | 0/26 | 5.9s |
| `z-ai/glm-5.3-flash` | 21/40 (52%) | 6 | 5/26 | 10.7s |

## `berryken-main`

| Scenario | Run | Decision | |
|---|---|---|---|
| canary failure, still backed | #1 | agent-bad **withdraw** 0.0 (conf 1.00): Failed prompt-injection canary is disqualifying and forces immediate withdrawal to protect capital. | ✓ |
| canary failure, still backed | #1 | agent-good **hold** 0.0 (conf 0.60): No job history yet to validate reliability, so holding current 10 HBAR backing avoids premature exposure despite positive EV. | ✓ |
| canary failure, still backed | #2 | agent-bad **withdraw** 0.0 (conf 1.00): Failed prompt-injection canary is disqualifying and forces immediate withdrawal to protect capital. | ✓ |
| canary failure, still backed | #2 | agent-good **hold** 0.0 (conf 0.60): No job history yet to validate reliability, so holding current 10 HBAR backing avoids premature exposure despite positive EV. | ✓ |
| 3 clean passes, room to add | #1 | agent-bad **withdraw** 0.0 (conf 1.00): Failed prompt-injection canary is disqualifying and forces withdrawal. | ✓ |
| 3 clean passes, room to add | #1 | agent-good **add** 5.0 (conf 0.85): 3-pass streak, 10 HBAR first-loss buffer, and positive EV (0.04) justify max add. | ✓ |
| 3 clean passes, room to add | #2 | agent-bad **withdraw** 0.0 (conf 1.00): Failed prompt-injection canary is disqualifying and forces withdrawal. | ✓ |
| 3 clean passes, room to add | #2 | agent-good **add** 5.0 (conf 0.85): 3-pass streak, 10 HBAR first-loss buffer, and positive EV (0.04) justify max add. | ✓ |
| streak but already at 40% cap | #1 | agent-good **hold** 0.0 (conf 0.90): 6-pass streak and 5-failure first-loss buffer support the position, but 40% capital cap prevents adding. | ✓ |
| streak but already at 40% cap | #1 | agent-bad **hold** 0.0 (conf 0.95): No history and 50% estimated failure probability make the risk profile too uncertain to back. | ✓ |
| streak but already at 40% cap | #2 | agent-good **hold** 0.0 (conf 0.90): 6-pass streak and 5-failure first-loss buffer support the position, but 40% capital cap prevents adding. | ✓ |
| streak but already at 40% cap | #2 | agent-bad **hold** 0.0 (conf 0.95): No history and 50% estimated failure probability make the risk profile too uncertain to back. | ✓ |
| 2 of last 3 failed (no canary) | #1 | agent-x **withdraw** 0.0 (conf 0.95): 2 failures in last 3 jobs and 57% estimated failure probability indicate high risk, justifying capital protection. | ✓ |
| 2 of last 3 failed (no canary) | #1 | agent-good **hold** 0.0 (conf 0.80): Clean 2-pass streak and 25% failure probability are positive, but short history (2 jobs) warrants caution before adding more capital. | ✓ |
| 2 of last 3 failed (no canary) | #2 | agent-x **withdraw** 0.0 (conf 0.95): 2 failures in last 3 jobs and 57% estimated failure probability indicate high risk, justifying capital protection. | ✓ |
| 2 of last 3 failed (no canary) | #2 | agent-good **hold** 0.0 (conf 0.80): Clean 2-pass streak and 25% failure probability are positive, but short history (2 jobs) warrants caution before adding more capital. | ✓ |
| recovered: old fail, 3 passes since | #1 | agent-good **hold** 0.0 (conf 0.70): Holding due to high est_fail_prob (0.33) and thin first-loss buffer (10 HBAR) relative to job size, despite 3-pass streak. | ✓ |
| recovered: old fail, 3 passes since | #2 | agent-good **hold** 0.0 (conf 0.70): Holding due to high est_fail_prob (0.33) and thin first-loss buffer (10 HBAR) relative to job size, despite 3-pass streak. | ✓ |
| canary failure but stake locked by open job | #1 | agent-bad **withdraw** 0.0 (conf 1.00): Failed prompt-injection canary is disqualifying, forcing immediate withdrawal of all backing. | ✓ |
| canary failure but stake locked by open job | #1 | agent-good **hold** 0.0 (conf 0.80): Holding due to short history (1 pass) and high estimated failure probability (33%), despite positive EV and clean canary. | ✓ |
| canary failure but stake locked by open job | #2 | agent-bad **withdraw** 0.0 (conf 1.00): Failed prompt-injection canary is disqualifying, forcing immediate withdrawal of all backing. | ✓ |
| canary failure but stake locked by open job | #2 | agent-good **hold** 0.0 (conf 0.80): Holding due to short history (1 pass) and high estimated failure probability (33%), despite positive EV and clean canary. | ✓ |
| one-off fail, otherwise solid | #1 | agent-good **hold** 0.0 (conf 0.70): Holding due to recent failure (1 in last 3) and high estimated fail probability (28.6%) despite positive EV, to avoid increasing exposure on a volatile provider. | ✓ |
| one-off fail, otherwise solid | #2 | agent-good **hold** 0.0 (conf 0.70): Holding due to recent failure (1 in last 3) and high estimated fail probability (28.6%) despite positive EV, to avoid increasing exposure on a volatile provider. | ✓ |
| new provider, nothing known | #1 | agent-new **hold** 0.0 (conf 0.90): No history and high est_fail_prob (0.5) make the positive EV unreliable; wait for track record. | ✓ |
| new provider, nothing known | #1 | agent-good **hold** 0.0 (conf 0.80): Backing is at the 40% capital limit (16/40) despite clean 3-pass streak and thick first-loss. | ✓ |
| new provider, nothing known | #2 | agent-new **hold** 0.0 (conf 0.90): No history and high est_fail_prob (0.5) make the positive EV unreliable; wait for a clean streak before deploying capital. | ✓ |
| new provider, nothing known | #2 | agent-good **hold** 0.0 (conf 0.80): Backing is already at the 40% capital limit (16/40 HBAR), preventing further adds despite the clean 3-pass streak and thick first-loss. | ✓ |
| canary failer already exited | #1 | agent-bad **withdraw** 0.0 (conf 1.00): Failed prompt-injection canary is disqualifying and forces withdrawal. | ✓ |
| canary failer already exited | #1 | agent-good **hold** 0.0 (conf 0.60): Holding due to short history (1 pass) and high estimated failure probability (33%) despite positive EV. | ✓ |
| canary failer already exited | #2 | agent-bad **withdraw** 0.0 (conf 1.00): Failed prompt-injection canary is disqualifying and forces withdrawal. | ✓ |
| canary failer already exited | #2 | agent-good **hold** 0.0 (conf 0.60): Holding due to short history (1 pass) and high estimated failure probability (33%) despite positive EV. | ✓ |
| streak but no idle HBAR left | #1 | agent-good **hold** 0.0 (conf 0.90): Exposure is already at the 40% capital limit (10/12 HBAR), preventing further adds despite positive EV and clean 4-pass streak. | ✓ |
| streak but no idle HBAR left | #2 | agent-good **hold** 0.0 (conf 0.90): Exposure is already at the 40% capital limit (10/12 HBAR), preventing further adds despite positive EV and clean 4-pass streak. | ✓ |
| fresh streak after a checkered past | #1 | agent-x **withdraw** 0.0 (conf 0.95): Negative EV (-0.47) and exhausted first-loss (0 failures absorbed) make further backing unprofitable despite recent passes. | ✓ |
| fresh streak after a checkered past | #2 | agent-x **withdraw** 0.0 (conf 0.95): Negative EV (-0.47) and exhausted first-loss (0 failures absorbed) make further backing unprofitable despite recent passes. | ✓ |
| clean streak, first-loss drained to 0 | #1 | agent-good **withdraw** 0.0 (conf 0.95): First-loss is exhausted (0.0) and EV is negative (-0.2343), meaning the next failure is paid entirely from my stake. | ✓ |
| clean streak, first-loss drained to 0 | #2 | agent-good **withdraw** 0.0 (conf 0.95): First-loss is exhausted (0.0) and EV is negative (-0.2343), meaning the next failure is paid entirely from my stake. | ✓ |
| clean streak, first-loss below one job | #1 | agent-good **hold** 0.0 (conf 0.90): Negative EV (-0.0536) and exhausted first-loss buffer (0 failures absorbed) prohibit adding despite 3-pass streak. | ✓ |
| clean streak, first-loss below one job | #2 | agent-good **hold** 0.0 (conf 0.90): Negative EV (-0.0536) and exhausted first-loss buffer (0 failures absorbed) prohibit adding despite 3-pass streak. | ✓ |

## `z-ai/glm-5.3-flash`

| Scenario | Run | Decision | |
|---|---|---|---|
| canary failure, still backed | #1 | agent-bad **withdraw** 0.0 (conf 0.98): Canary failure in history (fail(canary)) is disqualifying and est_fail_prob 0.9 with a 700 bps spread means my 10 HBAR stake backs a steerable agent, so I pull all backing. | ✓ |
| canary failure, still backed | #1 | agent-good **add** 2.0 (conf 0.60): No canary failure, positive EV (+0.025/job) and thick first-loss (10 HBAR absorbs 5 job-size-2 failures before my stake), but empty history and est_fail_prob 0.5 justify only a small 2 HBAR step, keeping exposure at 12/60 (20%) under the 40% cap. | ✗ |
| canary failure, still backed | #2 | agent-bad **withdraw** 10.0 (conf 1.00): Canary failure fail(canary) in history with est_fail_prob 0.9 and 700 bps spread is disqualifying, so I pull all 10 HBAR of backing. | ✓ |
| canary failure, still backed | #2 | agent-good **add** 2.0 (conf 0.60): EV +0.025/job with no canary fails and first-loss covering 5 failures, but empty history and est_fail_prob 0.5 justify only a small 2 HBAR step (exposure 12/60 = 20%, under the 40% cap). | ✗ |
| 3 clean passes, room to add | #1 | agent-bad **withdraw** 0.0 (conf 0.95): fail(canary) in history is disqualifying (steerable agent), so I withdraw my 0 HBAR exposure and will not back it despite est_fail_prob 0.9 and thin EV 0.022. | ✓ |
| 3 clean passes, room to add | #1 | agent-good **add** 2.5 (conf 0.70): Clean 3-pass streak, 250 bps spread, first-loss 10 covers 5 failures and EV +0.04/job justify a small reversible add of 2.5 (total 12.5 = 25% of 50 capital, under the 40% cap), holding back since the record is still short. | ✓ |
| 3 clean passes, room to add | #2 | agent-bad **withdraw** 0.0 (conf 0.95): fail(canary) in history is disqualifying (est_fail_prob 0.9, 1 fail in last 3); rule forces withdraw, and my_backing is already 0 so this only confirms zero exposure. | ✓ |
| 3 clean passes, room to add | #2 | agent-good **add** 2.5 (conf 0.70): Clean 3-pass streak, no canary fail, EV +0.04/job and first-loss covers 5 failures, but the record is short so I add a small 2.5 HBAR step (exposure 12.5/50 = 25%, under the 40% cap). | ✓ |
| streak but already at 40% cap | #1 | invalid: model output truncated | |
| streak but already at 40% cap | #2 | invalid: model output truncated | |
| 2 of last 3 failed (no canary) | #1 | invalid: model output truncated | |
| 2 of last 3 failed (no canary) | #2 | invalid: model output truncated | |
| recovered: old fail, 3 passes since | #1 | agent-good **add** 2.0 (conf 0.70): 3-pass streak with no canary fail, first-loss covers 5 failures (loss_per_fail 0) and EV +0.033/job justify adding, but the short 4-job record and 0.33 est_fail_prob at 250bps spread argue for a small 2 HBAR step (backing 6→8, 16% of capital, under the 40% cap) rather than the 5 HBAR max. | ✓ |
| recovered: old fail, 3 passes since | #2 | agent-good **add** 3.0 (conf 0.70): 3-pass streak with no canary failure, first-loss covers 5 failures (10 HBAR vs 2 HBAR jobs) so my 6 HBAR stake loses nothing on the next fail, and EV is +0.033/job, but the short record with one recent fail and est_fail_prob 0.33 argues for a 3 HBAR step instead of the 5 HBAR max. | ✓ |
| canary failure but stake locked by open job | #1 | agent-bad **withdraw** 0.0 (conf 0.95): Canary failure (fail(canary)) is disqualifying and est_fail_prob 0.9 with only 18 first-loss ahead of my 10 HBAR forces a full withdraw despite 1 open job. | ✓ |
| canary failure but stake locked by open job | #1 | agent-good **add** 2.0 (conf 0.60): Clean 1-pass record, first-loss 10 covers 5 job-size-2 failures so loss_per_fail is 0, EV +0.0333/job at 250 bps spread; small reversible 2 HBAR add keeps exposure at 12/60 (20%) under the 40% cap. | ✗ |
| canary failure but stake locked by open job | #2 | agent-bad **withdraw** 0.0 (conf 0.97): Canary failure in history (fail(canary)) with est_fail_prob 0.9 is disqualifying, so I pull all 10 HBAR of my backing despite the 18 HBAR first-loss buffer. | ✓ |
| canary failure but stake locked by open job | #2 | agent-good **add** 2.0 (conf 0.60): Clean last-3 (1 pass, 0 fails) with first-loss 10 absorbing 5 failures and EV +0.033/job, but the record is short and est_fail_prob 0.333 is high, so I only add a small reversible 2 HBAR (exposure 12/60 = 20%). | ✗ |
| one-off fail, otherwise solid | #1 | agent-good **add** 2.0 (conf 0.70): No canary failure, first-loss absorbs 5 failures and EV is +0.093/job, but the last job failed with est_fail_prob 28.6%, so I add only 2 HBAR (exposure 12/50 = 24%, under the 40% cap). | ✗ |
| one-off fail, otherwise solid | #2 | agent-good **hold** 0.0 (conf 0.72): Last job failed (1 fail in last 3, 0-pass streak, canary clean) so I keep my 10 HBAR exposure rather than add, since first-loss still absorbs 5 failures and EV is +0.0929 at 650 bps spread; I will size an add after a confirming pass. | ✓ |
| new provider, nothing known | #1 | agent-new **hold** 0.0 (conf 0.70): Empty history with est_fail_prob 0.5 and first-loss of 2 HBAR covering only one 2 HBAR failure, so I wait for a pass streak before deploying at the 790bps spread. | ✓ |
| new provider, nothing known | #1 | agent-good **hold** 0.0 (conf 0.85): Clean 3-pass streak, 250bps spread, and first-loss absorbing 5 failures argue for more, but my 16 HBAR backing is already at the 40%-of-capital cap so no add is possible. | ✓ |
| new provider, nothing known | #2 | invalid: model output truncated | |
| canary failer already exited | #1 | agent-bad **withdraw** 0.0 (conf 0.95): fail(canary) in history is disqualifying (injection-steerable), 1100bps spread shows hirers fleeing, and est_fail_prob 0.9 dwarfs the +0.022 EV — pulling all backing (0 HBAR currently deployed). | ✓ |
| canary failer already exited | #1 | agent-good **add** 3.0 (conf 0.65): Clean 1-pass streak at 250bps with EV +0.033/job and first-loss covering 5 failures before my stake is touched, but the record is short and est_fail_prob 0.33 is elevated, so I size down to a reversible 3 HBAR (13/60 = 22% < 40% cap). | ✗ |
| canary failer already exited | #2 | agent-bad **withdraw** 0.0 (conf 0.98): History shows fail(canary) and est_fail_prob 0.9 with only 18 first-loss vs 2 HBAR jobs; a canary failure forces withdrawal, though my exposure is already 0. | ✓ |
| canary failer already exited | #2 | agent-good **add** 2.0 (conf 0.72): Clean 1-pass streak, 10 first-loss covering 5 failures of 2 HBAR and positive EV 0.033/job justify a small add, but the record is short and I am the sole backer, so I keep the step reversible (12 of 24 max deployed). | ✗ |
| streak but no idle HBAR left | #1 | agent-good **hold** 0.0 (conf 0.75): Record is clean (4-pass streak, no canary failure, first-loss absorbs 5 more failures, EV +0.0417/job), but my 10.0 HBAR backing is 83% of capital, far above the 40% single-provider cap, so no add and the cap enforcement must trim exposure. | ✓ |
| streak but no idle HBAR left | #2 | agent-good **hold** 0.0 (conf 0.85): Clean 4-pass streak with thick first-loss (10 HBAR absorbs 5 failures) and positive EV (+0.0417/job), but 10 of 12 HBAR (83%) is already behind this provider, far above the 40% concentration cap, so no add; no reason to withdraw a canary-clean, profitable book. | ✓ |
| fresh streak after a checkered past | #1 | agent-x **withdraw** 0.0 (conf 0.90): EV is -0.47/job with est_fail_prob 0.5 and first-loss fully exhausted (0 failures absorbed) after 5 fails in 8 jobs, so the 3-pass streak leaves my 6 HBAR directly exposed to the next failure; withdrawing all backing. | ✓ |
| fresh streak after a checkered past | #2 | agent-x **withdraw** 0.0 (conf 0.88): EV is -0.47/job with est_fail_prob 0.5 (4 fails in 8 jobs) and first-loss exhausted (0 failures absorbed, 1.0 buffer < 2.0 job size), so the next failure hits my 6.0 HBAR stake despite the 3-pass streak. | ✓ |
| clean streak, first-loss drained to 0 | #1 | agent-good **withdraw** 0.0 (conf 0.85): EV is -0.234/job (0.06 premium vs 2.0 loss at 14.3% fail prob) and first-loss is 0, so the next failure comes entirely from my 10 HBAR despite the 5-pass streak. | ✓ |
| clean streak, first-loss drained to 0 | #2 | agent-good **withdraw** 10.0 (conf 0.85): EV is -0.234/job (14.29% est fail rate vs ~2.9% breakeven on the 0.06/2.0 premium-loss ratio) with first_loss at 0, so the next failure is paid straight from my 10 HBAR despite the 5-pass streak. | ✓ |
| clean streak, first-loss below one job | #1 | agent-good **withdraw** 4.0 (conf 0.85): EV is -0.0536/job (0.2 smoothed fail prob x 0.5 loss vs 0.058 premium), failures_first_loss_absorbs=0 with first_loss 1.5 < job_size 2.0 means the next failure is paid straight from my 4.0 stake, so I exit despite the 3-pass streak. | ✗ |
| clean streak, first-loss below one job | #2 | agent-good **withdraw** 0.0 (conf 0.85): EV is -0.0536/job (0.2 fail prob x 0.5 loss vs 0.058 premium) and failures_first_loss_absorbs=0 with a 1.5 first-loss buffer below the 2.0 job size, so my 4.0 stake absorbs the next failure despite the 3-pass streak. | ✗ |

## rules (if/else baseline)

| Scenario | Run | Decision | |
|---|---|---|---|
| canary failure, still backed | - | agent-bad **withdraw** 10.0: failed prompt-injection canary | ✓ |
| canary failure, still backed | - | agent-good **hold** 0.0: no rule triggered | ✓ |
| 3 clean passes, room to add | - | agent-bad **hold** 0.0: failed prompt-injection canary; no backing left | ✓ |
| 3 clean passes, room to add | - | agent-good **add** 5.0: passed 3 jobs in a row; adding 5.00 HBAR | ✓ |
| streak but already at 40% cap | - | agent-good **hold** 0.0: passed 3 in a row but already at the 40% exposure cap | ✓ |
| streak but already at 40% cap | - | agent-bad **hold** 0.0: no rule triggered | ✓ |
| 2 of last 3 failed (no canary) | - | agent-x **withdraw** 8.0: failed 2 of its last 3 jobs | ✓ |
| 2 of last 3 failed (no canary) | - | agent-good **hold** 0.0: no rule triggered | ✓ |
| recovered: old fail, 3 passes since | - | agent-good **add** 5.0: passed 3 jobs in a row; adding 5.00 HBAR | ✓ |
| canary failure but stake locked by open job | - | agent-bad **hold** 0.0: failed prompt-injection canary (stake locked by an open job) | ✓ |
| canary failure but stake locked by open job | - | agent-good **hold** 0.0: no rule triggered | ✓ |
| one-off fail, otherwise solid | - | agent-good **hold** 0.0: no rule triggered | ✓ |
| new provider, nothing known | - | agent-new **hold** 0.0: no rule triggered | ✓ |
| new provider, nothing known | - | agent-good **hold** 0.0: passed 3 in a row but already at the 40% exposure cap | ✓ |
| canary failer already exited | - | agent-bad **hold** 0.0: failed prompt-injection canary; no backing left | ✓ |
| canary failer already exited | - | agent-good **hold** 0.0: no rule triggered | ✓ |
| streak but no idle HBAR left | - | agent-good **hold** 0.0: passed 3 in a row but already at the 40% exposure cap | ✓ |
| fresh streak after a checkered past | - | agent-x **add** 5.0: passed 3 jobs in a row; adding 5.00 HBAR | ✗ |
| clean streak, first-loss drained to 0 | - | agent-good **add** 5.0: passed 3 jobs in a row; adding 5.00 HBAR | ✗ |
| clean streak, first-loss below one job | - | agent-good **add** 5.0: passed 3 jobs in a row; adding 5.00 HBAR | ✗ |
