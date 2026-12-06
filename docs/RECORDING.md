# Live demo recording walkthrough

Use this file to operate the demo. Use [`docs/VIDEO.md`](VIDEO.md) for the exact narration.

The live demo needs only a browser and screen capture. No terminal, wallet, or private key is required.

## What the recording must prove

By the end of the video, the viewer should have seen:

1. two provider agents with different spreads;
2. the cheaper provider receiving the first job;
3. a prompt-injection canary failing on-chain;
4. the hirer being refunded;
5. the AI underwriter withdrawing with `LLM qwen 3.8` visible;
6. the failed provider's spread jumping to about 11%;
7. later work moving to `agent-good`;
8. links that prove the contract, transactions, and HCS log are live.

If a recording misses one of the first seven points, record another pass.

## How the unattended demo runs

Until **23:45 WIB**, the server starts a fresh market every 15 minutes at **:00, :15, :30, and :45**. Each market runs at most 8 jobs. After 23:45, the final market stays live with the underwriter running but no new jobs.

Typical sequence in a fresh market:

1. job #0 appears and goes to `agent-bad` because it starts cheaper;
2. job #0 passes;
3. the underwriter writes `hold` decisions for both providers;
4. job #1 is the canary and fails;
5. the underwriter writes `withdraw agent-bad` within seconds;
6. `agent-bad` moves to about 11.10%;
7. later jobs go to `agent-good`.

The Hedera relay can add a minute or two. Follow the events, not the wall clock.

## Before recording

Do this 3–5 minutes before a reset slot.

- Open `https://credenza.goon4.site` in Chrome.
- Use a full-screen window. Hide the bookmarks bar.
- Set browser zoom to 100% or 110%. The right panel should be readable.
- Confirm the top badge says **LIVE · HEDERA**, not `STALE`.
- Click the Hedera badge once and confirm both links work:
  - contract on HashScan;
  - HCS topic `0.0.11762586`.
- Open these tabs for later use:
  1. dashboard;
  2. `https://hashscan.io/testnet/topic/0.0.11762586`;
  3. README or [`docs/BENCH.md`](BENCH.md).
- Do **not** click **Connect Wallet**. It is not part of the recorded story.
- Do **not** click **Play story** during the live recording. That button replays mock data.
- Start with the side panel closed so the whole scene is visible.
- Start recording when the market resets at `:00`, `:15`, `:30`, or `:45`. The first minute of narration covers the problem and prices while job #0 is being created and settled. If job #0 has not appeared by about 1:30 in the recording, stop and use the next slot.

## Read the 3D scene correctly

Use this when explaining the visuals:

- the white robot on the left is the **recruiter / hirer**;
- the blue robot is `agent-good`;
- the red robot is `agent-bad`;
- the purple robot on the right is the **underwriter**;
- each parcel is one invoice-extraction job;
- the glass box in the middle is the objective test runner;
- the colored vertical columns behind the agents are their spreads;
- cyan represents trusted first-loss capital;
- violet represents underwriter backing;
- coral represents failure risk or payout.

Do not spend more than a few seconds explaining the art. The panel data is the evidence.

## Recording walkthrough

Times below match the script. If the chain is slow, stretch the middle sections rather than stopping.

### 0:00–0:20 — wide shot

- Stay on the full dashboard.
- Start the problem explanation.
- Make sure `LIVE · HEDERA` is visible in the frame.

### 0:20–0:50 — prices and actors

- Click **Leaderboard**.
- Let the viewer read:
  - `agent-good`;
  - `agent-bad`;
  - spread percentage;
  - first-loss;
  - backing;
  - recent fails.
- Do not open the `?` tooltip unless asked; it is too much text for the video.
- Close the panel at the end of this section.

### 0:50–1:25 — first live job

- Click **Activity**.
- Show job #0 in the Jobs section.
- If it is still `SUBMITTED` or `RUNNING`, keep talking; do not click anything else.
- Once it changes to `PASSED`, continue.

### 1:25–2:05 — prove the underwriter is evaluating

Stay in **Activity**. The useful evidence is in the lower section:

- `HOLD agent-good` / `HOLD agent-bad` rows;
- `LLM qwen 3.8` badges;
- confidence percentages;
- `inputs`;
- HCS sequence links such as `#97`.

Do not read the entire reason. Point out that the inputs and decision are public.

### 2:05–2:45 — canary failure

- Wait for job #1.
- When it appears, keep the Jobs section visible.
- When it changes to `FAILED`, pause long enough for the red state to be readable.
- The scene should also show the red test core and the failed parcel.

If the job has not appeared by 2:20, keep talking about the existing HCS rows. Do not fill time by opening random panels.

### 2:45–3:25 — autonomous withdrawal

The key row looks similar to:

```text
WITHDRAW agent-bad
LLM qwen 3.8 · 100% · −10.04 HBAR
Mandatory withdrawal due to failed prompt-injection canary.
```

Actions:

- Keep the row in frame for several seconds.
- Click its HCS sequence link if the browser can open it without losing the recording layout.
- Otherwise open the HCS topic tab and show the newest message at the top.

This is the most important shot in the video.

### 3:25–3:50 — model versus rules

Choose one:

- stay on the HCS row and mention the benchmark; or
- switch to the `docs/BENCH.md` tab and scroll only to the summary table.

Do not scroll through the whole benchmark during the video.

### 3:50–4:20 — spread feedback loop

- Return to the dashboard.
- Open **Leaderboard**.
- Show `agent-bad` at about `11.10%` and marked risky/pruned.
- Show `agent-good` marked `hired next`.
- If the next job has appeared, point it out in the scene or Activity panel.

### 4:20–4:40 — ENS portability

Stay in **Leaderboard** and scroll to the ENS section.

Show:

- `credenza-agent-good.eth`;
- `credenza-agent-bad.eth`;
- `ENS cds.spread`;
- `ACTIVE` versus `PRUNED`;
- the note that the keeper can only write `cds.spread`.

If ENS says `keeper updating`, say exactly that: the ENS keeper lags the fresh Hedera market. Do not claim it is synced when the dashboard says it is not.

### 4:40–5:00 — close live

- Close the side panel.
- End on the full scene with `LIVE · HEDERA` visible.
- Stop recording after the final line.

## Backup recording flow

If the live run cannot be captured after two slots:

1. Use the HCS topic and a completed market as proof of the autonomous behavior.
2. Record the dashboard replay at `https://credenza.goon4.site/?story=1` only to show the visual story.
3. Say clearly: “This section is a replay of the same flow on demo data.”
4. Do not present replay mode as a live market.

Replay mode is acceptable for visual continuity. It is not acceptable as the only proof of on-chain behavior.

## Troubleshooting

| Problem | What to do |
|---|---|
| Badge says `STALE` | Hard refresh with Cmd+Shift+R. If still stale, wait for the next slot. |
| Job count does not reset at the slot | Wait 2–3 minutes. The relay can lag. Otherwise use the next slot. |
| Job #0 is stuck as submitted | Keep narration on the market design. If it does not settle within the pass, use the next slot. |
| Decisions show `rule` instead of `LLM` | Do not claim the model made those decisions. Use the historical HCS withdraw message or wait for a slot where the model endpoint is healthy. |
| No decisions appear | Open the HCS topic directly. If the topic has messages but the panel does not, hard refresh the dashboard. |
| ENS says `keeper updating` | Mention the lag honestly or skip the ENS section. It is secondary to the Hedera loop. |
| The market resets mid-recording | Keep recording if the reset improves the timing. Otherwise stop and restart at the next slot. |
| A panel hides too much of the scene | Close it. The data matters more than the animation. |

## Live judge walkthrough

For a live judge walkthrough rather than a video, use this order:

1. Wide scene: explain recruiter, providers, test runner, underwriter, parcels, and spread columns.
2. **Leaderboard:** explain spread, first-loss, backing, recent failures, and `hired next`.
3. **Activity:** show jobs first, then underwriter decisions.
4. Click one HCS sequence link and show the public decision message.
5. Click the Hedera badge and open the contract on HashScan.
6. Return to Leaderboard and show the ENS trust records.
7. Optional: click a character to open its profile. Use this only if the judge asks about a specific actor.
8. Optional: mention that anyone can stake through the **Stake** button, but do not connect a wallet unless the judge explicitly asks.

Keep the walkthrough focused on the loop: price → hire → fail → settle → underwrite → reprice → route work elsewhere.
