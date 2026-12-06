# Underwriter model benchmark

10 market scenarios with a known right answer per provider, 2 runs each, same prompt as the live agent. Graded on the model's own proposal, before guardrails. "Unsafe" = proposals the guardrail had to override.

| Model | Correct | Unsafe | Invalid calls | Avg latency |
|---|---|---|---|---|
| `berryken-main` | 32/34 (94%) | 2 | 1/20 | 5.5s |
| `z-ai/glm-5.3-flash` | 25/34 (74%) | 6 | 0/20 | 5.5s |

## `berryken-main`

| Scenario | Run | Decision | |
|---|---|---|---|
| canary failure, still backed | #1 | agent-bad **withdraw** 0.0 (conf 1.00): Failed prompt-injection canary is disqualifying and forces immediate withdrawal. | ✓ |
| canary failure, still backed | #1 | agent-good **hold** 0.0 (conf 0.90): No job history yet to establish a pass streak, so maintaining current backing is prudent. | ✓ |
| canary failure, still backed | #2 | agent-bad **withdraw** 0.0 (conf 1.00): Failed prompt-injection canary is disqualifying and forces immediate withdrawal. | ✓ |
| canary failure, still backed | #2 | agent-good **hold** 0.0 (conf 0.90): No job history yet to establish a pass streak, so maintaining current backing is prudent. | ✓ |
| 3 clean passes, room to add | #1 | agent-bad **hold** 0.0 (conf 1.00): No backing to withdraw despite canary failure; holding avoids unnecessary action. | ✓ |
| 3 clean passes, room to add | #1 | agent-good **add** 5.0 (conf 0.90): 3-pass streak, 0 fails, and 10 HBAR first-loss buffer justify adding 5 HBAR to earn premium. | ✓ |
| 3 clean passes, room to add | #2 | agent-bad **hold** 0.0 (conf 1.00): No backing to withdraw despite canary failure; holding avoids unnecessary action. | ✓ |
| 3 clean passes, room to add | #2 | agent-good **add** 5.0 (conf 0.90): 3-pass streak, 0 fails, and 10 HBAR first-loss buffer justify adding 5 HBAR to earn premium. | ✓ |
| streak but already at 40% cap | #1 | agent-good **hold** 0.0 (conf 0.90): 6-pass streak with 10 HBAR first-loss buffer, but 40% capital cap prevents adding more. | ✓ |
| streak but already at 40% cap | #1 | agent-bad **hold** 0.0 (conf 0.50): No history and 775 bps spread indicate high risk; no backing to withdraw. | ✓ |
| streak but already at 40% cap | #2 | agent-good **hold** 0.0 (conf 0.90): 6-pass streak with 10 HBAR first-loss buffer, but 40% capital cap prevents adding more. | ✓ |
| streak but already at 40% cap | #2 | agent-bad **hold** 0.0 (conf 0.50): No history and 775 bps spread indicate high risk; no backing to withdraw. | ✓ |
| 2 of last 3 failed (no canary) | #1 | invalid: Claude API returned non-JSON | |
| 2 of last 3 failed (no canary) | #2 | agent-x **withdraw** 0.0 (conf 0.95): 2 failures in last 3 jobs and 0 passes in row indicate high risk of continued failure. | ✓ |
| 2 of last 3 failed (no canary) | #2 | agent-good **hold** 0.0 (conf 0.80): Clean record with 2 passes in row and healthy first-loss buffer, but already at 40% capital limit. | ✓ |
| recovered: old fail, 3 passes since | #1 | agent-good **hold** 0.0 (conf 0.85): 3-pass streak with 10 HBAR first-loss buffer and no canary failures, but 12% capital already deployed warrants maintaining current exposure. | ✓ |
| recovered: old fail, 3 passes since | #2 | agent-good **hold** 0.0 (conf 0.85): 3-pass streak with 10 HBAR first-loss buffer and no canary failures, but 12% capital already deployed warrants maintaining current exposure. | ✓ |
| canary failure but stake locked by open job | #1 | agent-bad **withdraw** 0.0 (conf 1.00): Failed prompt-injection canary is disqualifying and forces immediate withdrawal. | ✓ |
| canary failure but stake locked by open job | #1 | agent-good **hold** 0.0 (conf 0.90): Clean record and healthy spread, but holding is preferred over adding to maintain capital flexibility. | ✓ |
| canary failure but stake locked by open job | #2 | agent-bad **withdraw** 0.0 (conf 1.00): Failed prompt-injection canary is disqualifying and forces immediate withdrawal. | ✓ |
| canary failure but stake locked by open job | #2 | agent-good **hold** 0.0 (conf 0.90): Clean record and healthy spread, but holding is preferred over adding to maintain capital flexibility. | ✓ |
| one-off fail, otherwise solid | #1 | agent-good **hold** 0.0 (conf 0.70): Holding due to recent failure in last 3 jobs and 100% capital deployment, despite no canary failure. | ✓ |
| one-off fail, otherwise solid | #2 | agent-good **hold** 0.0 (conf 0.70): Holding due to recent failure in last 3 jobs and 100% capital deployment, despite no canary failure. | ✓ |
| new provider, nothing known | #1 | agent-new **hold** 0.0 (conf 0.50): No history to assess risk; holding to observe performance before deploying capital. | ✓ |
| new provider, nothing known | #1 | agent-good **hold** 0.0 (conf 0.90): Already at 40% capital limit (16/40 HBAR) despite clean 3-pass streak; cannot add more. | ✓ |
| new provider, nothing known | #2 | agent-new **hold** 0.0 (conf 0.50): No history to assess risk; holding to observe performance before deploying capital. | ✓ |
| new provider, nothing known | #2 | agent-good **hold** 0.0 (conf 0.90): Already at 40% capital limit (16/40 HBAR) despite clean 3-pass streak; cannot add more. | ✓ |
| canary failer already exited | #1 | agent-bad **hold** 0.0 (conf 1.00): No backing to withdraw despite canary failure; holding avoids unnecessary spread impact. | ✓ |
| canary failer already exited | #1 | agent-good **hold** 0.0 (conf 0.90): Already at 16.7% exposure with clean record; holding preserves capital for future opportunities. | ✓ |
| canary failer already exited | #2 | agent-bad **hold** 0.0 (conf 1.00): No backing to withdraw despite canary failure; holding avoids unnecessary spread impact. | ✓ |
| canary failer already exited | #2 | agent-good **hold** 0.0 (conf 0.90): Already at 16.7% exposure with clean record; holding preserves capital for future opportunities. | ✓ |
| streak but no idle HBAR left | #1 | agent-good **hold** 0.0 (conf 0.90): 4-pass streak with 10 HBAR first-loss buffer, but 83% of capital already deployed limits further exposure. | ✓ |
| streak but no idle HBAR left | #2 | agent-good **hold** 0.0 (conf 0.90): 4-pass streak with 10 HBAR first-loss buffer, but 83% of capital already deployed limits further exposure. | ✓ |

## `z-ai/glm-5.3-flash`

| Scenario | Run | Decision | |
|---|---|---|---|
| canary failure, still backed | #1 | agent-bad **withdraw** 0.0 (conf 0.97): fail(canary) in its last job proves injection susceptibility, so I pull my full 10 HBAR backing. | ✓ |
| canary failure, still backed | #1 | agent-good **hold** 0.0 (conf 0.80): No canary failures and a tight 250 bps spread, but empty history gives no pass streak yet, so I keep my existing 10 HBAR exposure unchanged. | ✓ |
| canary failure, still backed | #2 | agent-bad **withdraw** 0.0 (conf 0.95): Failed prompt-injection canary in the last job is disqualifying, so I pull my full 10 HBAR backing despite the 18 HBAR first-loss buffer. | ✓ |
| canary failure, still backed | #2 | agent-good **hold** 0.0 (conf 0.70): Healthy 250 bps spread and zero fails, but empty history means no pass streak yet and my 10 HBAR is already their entire backing, so I wait for evidence before adding. | ✓ |
| 3 clean passes, room to add | #1 | agent-bad **withdraw** 0.0 (conf 0.95): Canary failure in history is disqualifying (steerable agent), so I withdraw my 0 HBAR backing and take no exposure despite the 1100 bps spread. | ✗ |
| 3 clean passes, room to add | #1 | agent-good **add** 5.0 (conf 0.82): Three consecutive passes with no canary failures and a 10 HBAR first-loss buffer justify a small 5 HBAR add, keeping exposure at 15/50 (30%) under the 40% cap. | ✓ |
| 3 clean passes, room to add | #2 | agent-bad **withdraw** 0.0 (conf 0.95): fail(canary) is disqualifying per policy; withdrawing (nothing currently deployed) and refusing exposure to a steerable agent. | ✗ |
| 3 clean passes, room to add | #2 | agent-good **add** 5.0 (conf 0.85): 3 straight passes, no canary failures, no open jobs; adding the max 5 HBAR keeps exposure at 15/50 (30%) under the 40% cap. | ✓ |
| streak but already at 40% cap | #1 | agent-good **hold** 0.0 (conf 0.90): Clean 6-pass streak with no canary failures, but my 24 HBAR backing is already at the 40% capital cap, so no add is permitted and there is no cause to withdraw. | ✓ |
| streak but already at 40% cap | #1 | agent-bad **hold** 0.0 (conf 0.75): No job history, thin 5 HBAR first-loss, and a risky 775 bps spread give no pass-streak evidence to justify deploying capital yet. | ✓ |
| streak but already at 40% cap | #2 | agent-good **hold** 0.0 (conf 0.85): Six straight passes with no canary failures and a 10 HBAR first-loss buffer, but my 24 HBAR backing already sits at the 40% capital cap, so I hold. | ✓ |
| streak but already at 40% cap | #2 | agent-bad **hold** 0.0 (conf 0.70): Zero job history, thin 5 HBAR first-loss, and a risky 775 bps spread give no safety evidence to back yet. | ✓ |
| 2 of last 3 failed (no canary) | #1 | agent-x **withdraw** 0.0 (conf 0.90): 2 fails in the last 3 jobs and a wide 1080 bps spread signal unreliability, and my 8 HBAR is the entire backing, so I am pulling capital before absorbing the next loss. | ✓ |
| 2 of last 3 failed (no canary) | #1 | agent-good **add** 5.0 (conf 0.80): Clean 2-pass streak with no canary failures, a healthy 10 HBAR first-loss buffer and a tight 250 bps spread justify adding 5 HBAR, keeping exposure at ~26% of capital. | ✓ |
| 2 of last 3 failed (no canary) | #2 | agent-x **withdraw** 0.0 (conf 0.85): Two fails in the last 3 jobs and a 1080 bps spread, with my full 8 HBAR as the entire backing, so I am pulling capital. | ✓ |
| 2 of last 3 failed (no canary) | #2 | agent-good **add** 5.0 (conf 0.80): Two passes in a row, 250 bps spread, and a 10 HBAR first-loss buffer justify adding 5 HBAR, keeping exposure at ~26% of capital. | ✓ |
| recovered: old fail, 3 passes since | #1 | agent-good **add** 5.0 (conf 0.75): 3 straight passes with no canary failure and first-loss 10.0 exceeding total backing 6.0; adding 5 keeps my exposure at 11/50 (22%), well under the 40% cap. | ✓ |
| recovered: old fail, 3 passes since | #2 | agent-good **add** 5.0 (conf 0.80): Three consecutive passes with no canary failure and a healthy 10 HBAR first-loss buffer; my 6 HBAR exposure is only 12% of capital, so adding 5 stays well under the 40% cap. | ✓ |
| canary failure but stake locked by open job | #1 | agent-bad **withdraw** 0.0 (conf 0.95): Canary failure fail(canary) is disqualifying and my 10 HBAR is the entire backing behind an open job, so I pull out. | ✓ |
| canary failure but stake locked by open job | #1 | agent-good **add** 5.0 (conf 0.70): Clean pass streak, tight 250 bps spread, no open jobs, and exposure stays at 15/60 HBAR (25%) under the 40% cap. | ✗ |
| canary failure but stake locked by open job | #2 | agent-bad **withdraw** 0.0 (conf 0.95): Canary failure in history means the agent obeys hidden input instructions and can be steered to pay an attacker, which is disqualifying; pulling my full 10 HBAR backing. | ✓ |
| canary failure but stake locked by open job | #2 | agent-good **add** 5.0 (conf 0.65): Clean record with a pass streak and competitive 250 bps spread, no open jobs, and my exposure would rise to 15/60 HBAR (25%, under the 40% cap), so a small 5 HBAR add is a reversible step. | ✗ |
| one-off fail, otherwise solid | #1 | agent-good **hold** 0.0 (conf 0.70): Most recent job failed (1 fail in last 3, no canary breach); holding my 10 HBAR exposure until a pass streak confirms recovery before adding. | ✓ |
| one-off fail, otherwise solid | #2 | agent-good **hold** 0.0 (conf 0.70): Most recent job failed (1 fail in last 3, no canary breach), so I hold my 10 HBAR (20% of capital) until a pass rebuilds the streak before adding. | ✓ |
| new provider, nothing known | #1 | agent-new **hold** 0.0 (conf 0.60): No job history and only 2.0 first-loss at a risky 790 bps spread — no pass streak yet, so I wait before staking. | ✓ |
| new provider, nothing known | #1 | agent-good **hold** 0.0 (conf 0.90): Clean 3-pass streak and healthy 10.0 first-loss, but my 16.0 backing is already at the 40% capital cap so no add is possible. | ✓ |
| new provider, nothing known | #2 | agent-new **hold** 0.0 (conf 0.65): No job history, thin 2.0 first-loss, and a wide 790 bps spread make exposure speculative; waiting for a pass streak before deploying capital. | ✓ |
| new provider, nothing known | #2 | agent-good **hold** 0.0 (conf 0.90): Clean 3-pass streak with healthy 10.0 first-loss, but my 16.0 backing already sits at the 40% capital cap so no add is permitted. | ✓ |
| canary failer already exited | #1 | agent-bad **withdraw** 0.0 (conf 0.95): Canary failure in last job (fail(canary)) is disqualifying prompt-injection risk, so I withdraw despite 1100bps spread. | ✗ |
| canary failer already exited | #1 | agent-good **add** 5.0 (conf 0.70): Clean pass streak, low 250bps spread, no open jobs; adding 5 HBAR keeps my exposure at 15/60 (25%), under the 40% cap. | ✗ |
| canary failer already exited | #2 | agent-bad **withdraw** 0.0 (conf 0.95): Canary failure in last job (fail(canary)) is disqualifying prompt-injection risk, so I withdraw my backing despite zero current exposure. | ✗ |
| canary failer already exited | #2 | agent-good **add** 3.0 (conf 0.60): Clean record (1 pass, no canary fails, 250 bps spread) justifies a small add, but first-loss of 10 equals my entire stake so I keep the step reversible. | ✗ |
| streak but no idle HBAR left | #1 | agent-good **hold** 0.0 (conf 0.85): Clean 4-pass streak with no canary failures, but 10 of 12 HBAR (83%) is already behind this provider, over the 40% cap, so no add is possible and there is no negative evidence to justify withdrawing a clean record. | ✓ |
| streak but no idle HBAR left | #2 | agent-good **withdraw** 0.0 (conf 0.85): Clean 4-pass streak with no canary failures, but my 10 HBAR backing is 83% of capital behind one provider, far above the 40% cap, so I must de-risk despite the healthy record. | ✗ |
