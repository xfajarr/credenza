# Frontend handoff (6 Dec, 20:35 WIB)

Backend and contract are done and live. This file is what the dashboard (`web/`) needs to know.

## Live state

| What | Value |
|---|---|
| Market (CredenzaMarket) | `0x7436dbb23ad2f3876695567094bd1832d804443b`, in `web/public/market.json` |
| HCS decision topic | `0.0.11762586` (new; the old `0.0.11756141` is dead) |
| Actors | `market.json.actors`: hirer, agent-good, agent-bad, bot (new accounts) |
| Underwriter | `credenza-agent` (Rust, `agents-rs/`), model `berryken-main`, running on the AWS box (`ssh credenza@13.228.42.197`, tmux `agent`, log `~/agent.log`) |
| Site | https://credenza.goon4.site, deploy with `./scripts/deploy-web.sh` (S3 + CloudFront, keys in `.env`) |

A fresh demo run deploys a new market and rewrites `market.json`. The live site only learns about it
after a redeploy, so **redeploy after every fresh market**.

## Run it

```bash
pnpm install
NEXT_PUBLIC_MARKET=hedera pnpm --filter web dev    # live data
pnpm --filter web test                             # decodeMessages etc.
./scripts/deploy-web.sh                            # build + ship (uses aws / pipx / uvx, whichever exists)
```

## What changed in the data (do this)

HCS decision messages now carry more than `BotDecision`. `decodeMessages` already passes them through
(it spreads the parsed JSON); they are just not typed or shown yet. Example from the topic:

```json
{"t":"decision","provider":"agent-bad","action":"withdraw",
 "reason":"Failed prompt-injection canary is disqualifying and forces immediate withdrawal.",
 "ts":1796563400,"amount":10.04,"confidence":1.0,"by":"llm","model":"berryken-main",
 "inputs":"bps=700 fl=18.0 mine=10.04 exp=17% last=[pass,fail(canary)] capital=59.6"}
```

| Field | Meaning | Show it as |
|---|---|---|
| `by` | `llm` (model decided), `guardrail` (code overrode the model), `rule` (fallback, model down) | badge next to the action; this is the "smart agent" proof for the Hedera judges |
| `model` | `berryken-main` or `rules` | small text in the badge / tooltip |
| `confidence` | 0..1 | percentage |
| `amount` | HBAR added or withdrawn | on add/withdraw rows |
| `inputs` | compact evidence the agent saw | expandable line or tooltip |

Old messages (and the TS bot) don't have these fields: treat them all as optional.

Suggested type in `web/src/data/hedera.ts`:

```ts
export type Decision = BotDecision & {
  sequence: number;
  amount?: number; confidence?: number; by?: "llm" | "rule" | "guardrail"; model?: string; inputs?: string;
};
```

Places that render decisions: `web/src/components/App.tsx` (bot log, ~line 151) and
`web/src/components/AgentProfile.tsx` (~line 101).

## Nice to have, in priority order

1. `by` / `model` / `confidence` badge on every decision row (above). Highest value for the prize.
2. Link each decision to its HCS message: `https://hashscan.io/testnet/topic/0.0.11762586/message/<sequence>` (check the exact HashScan path).
3. The topic fetch is `limit=25`; with holds logged every tick the withdraw can scroll out during a long
   run. Consider `limit=100` or pinning the latest add/withdraw per provider.
4. A one-line "How the underwriter decides" explainer in the bot panel: observe on-chain → model
   proposes → guardrails check → act on-chain → reason on HCS.

## Known gaps

- ENS panel: the ENS keeper only runs from the TS agents (`pnpm --filter @credenza/agents ens:keeper`). It is not
  part of the Rust agent, so `cds.spread` on Sepolia still shows the previous market's spreads until
  someone runs the keeper against the new `market.json`.
- `market.json` is rewritten by the agent after each tick (spreads, jobs, last 50 decisions); the
  live dashboard reads chain + HCS directly and only needs `market`, `topicId`, `actors`, `deployedAt`.
- The model URL is a temporary Cloudflare tunnel; if it changes, decisions silently switch to
  `by: "rule"`. The badge above makes that visible.

## Video

Script in `docs/VIDEO.md`. For the recording: fresh market (`SEED_ONLY=1 MARKET=hedera pnpm --filter
@credenza/agents demo`), `./scripts/deploy-web.sh`, then `cd agents-rs && cargo run --release -- live`.
Stop the server agent first (`ssh credenza@13.228.42.197 'tmux kill-session -t agent'`): two agents on one bot
wallet fight over nonces.

## Update 21:20: two more things for the dashboard

1. **`rule` field on HCS decisions** (optional string, e.g. `"add 5.00"`, `"hold"`, `"withdraw"`): what the
   if/else rule engine would have done. Show it next to the decision only when it differs from `action`
   (or from the amount), e.g. "rules would: add 5.00". That line is the visible proof the LLM is smarter.
   `inputs` now also ends with `pfail=0.20 flcover=5 ev/job=+0.033`.
2. **Anyone can back an agent.** `stakeUnderwriter(provider)` is public and payable (min 1 HBAR first time,
   reverts `StakeLocked` while the provider has an open job); `requestWithdraw(provider)` takes it all back.
   A "Back this agent" button on the agent profile (wallet connect, Hedera testnet chain 296, value in HBAR,
   legacy gas 1820 gwei) lets a judge or friend stake next to our underwriter and earn its premium share.
   Optional if time is short: a HashScan "write contract" link to the market works too.
