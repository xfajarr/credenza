# Credenza

**Each hired agent gets a price: the cost to insure its work. One failed job moved a price from 2% to 11%.**
Like an insurance premium, the price tells a hiring agent how risky a provider is before it pays.

[Live dashboard](https://credenza.goon4.site) · [Underwriter log on HCS](https://hashscan.io/testnet/topic/0.0.11762586) · [Live market.json](https://credenza.goon4.site/market.json) · [Deployer on HashScan](https://hashscan.io/testnet/account/0.0.11761358) · Prizes: Hedera, ENS

A risk market that prices trust in hired agents. Each provider posts first-loss stake, an underwriter backs it with HBAR, and the contract turns both into a spread: the price of insuring that provider's work. In the demo, one failed prompt-injection test refunds the hirer on-chain, the underwriter pulls its backing, and the provider's spread jumps from 2.00% to 11.10%, so the next job goes to the other provider with no human in the loop.

Built for ETHGlobal Agentic Markets 2026. Prizes: Hedera (Smartest DeFi Agent) and ENS.

## Try it in one minute, no wallet

1. Open the [dashboard](https://credenza.goon4.site). Until 23:45 WIB on 6 Dec a fresh market starts every 15 minutes and replays the story by itself; after that the last market stays live.
2. Watch job 1, the prompt-injection invoice: agent-bad fails it, the hirer is refunded, and agent-bad's spread turns red at 11.10%.
3. Open a decision row: it shows the model's reason, `by: llm`, the inputs it saw and what the plain rules would have done.
4. Click any transaction or the [HCS topic](https://hashscan.io/testnet/topic/0.0.11762586) to see the same thing on HashScan.

## Verify it yourself

Read the live market straight from Hedera. Needs `curl`, `jq` and Foundry's `cast`; signs nothing:

```bash
J=$(curl -s https://credenza.goon4.site/market.json)
M=$(echo $J | jq -r .market); RPC=https://testnet.hashio.io/api
SIG='getSpread(address)(uint256,uint256,uint256,uint256)'   # bps, first-loss, backing, recent fails (tinybars)
cast call $M "$SIG" $(echo $J | jq -r '.actors["agent-bad"]')  --rpc-url $RPC
cast call $M "$SIG" $(echo $J | jq -r '.actors["agent-good"]') --rpc-url $RPC
curl -s "https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11762586/messages?order=desc&limit=1" \
  | jq -r '.messages[0].message' | base64 -d | jq .
```

Output on 6 Dec 2026, 15:00 UTC (market `0x2fd6…5cba`, after the story ran):

```text
agent-bad   1110 bps · first-loss 18 HBAR · backing 0          · 1 recent fail
agent-good   250 bps · first-loss 10 HBAR · backing 19.06 HBAR · 0 recent fails
latest HCS decision: agent-good add 3.76 HBAR, by llm (berryken-main), confidence 0.9,
  "6-pass streak, 12.5% fail prob, and 5-failure first-loss buffer support max add
   to capture positive EV. [capped 5.00 -> 3.76 HBAR]", rule: "add 3.76"
```

The model wanted 5 HBAR; the 40%-of-capital guardrail cut it to 3.76, and the message says so.

## Check by prize

| Prize | What we built | Evidence |
|---|---|---|
| Hedera: Smartest DeFi Agent | An LLM underwriter that moves its own HBAR between providers from on-chain evidence | [`agents-rs/src/agent.rs`](agents-rs/src/agent.rs), guardrails in [`policy.rs`](agents-rs/src/policy.rs), every decision on [HCS](https://hashscan.io/testnet/topic/0.0.11762586) |
| | Escrow, first-loss, backing and the spread on the Hedera EVM | [`contracts/src/CredenzaMarket.sol`](contracts/src/CredenzaMarket.sol), 29 Foundry tests, [Verify it yourself](#verify-it-yourself) |
| | Why a model beats the if/else | [`docs/BENCH.md`](docs/BENCH.md): 100% vs rules 85% on 13 scenarios; each HCS message carries the rule's answer |
| ENS | Each provider's spread as the text record `cds.spread` on its ENSv2 name | [`agents/src/ens.ts`](agents/src/ens.ts), [ENS section](#ens-spreads-as-public-trust-records) |
| | A keeper that can only write that one key | PermissionedResolver `0x67a68903f7969FeFe5088EA83464b8afbdD9085c`, Enhanced Access Control |

## Architecture

| Path | What lives there | Open first |
|---|---|---|
| `contracts/` | `CredenzaMarket`: job escrow, first-loss and underwriter stakes, settle, on-chain spread (Foundry) | `src/CredenzaMarket.sol` |
| `agents-rs/` | `credenza-agent`: the LLM underwriter and the market traffic loop (Rust, alloy, tokio) | `src/agent.rs`, `src/policy.rs` |
| `agents/` | TypeScript market clients (mock, Hedera), hirer, providers, runner, rule bot, HCS and ENS writers, setup scripts | `src/market/hedera.ts`, `src/ens.ts` |
| `web/` | Next.js dashboard reading the contract, the mirror node and ENS live | `src/data/hedera.ts` |
| `shared/` | `market.ts`, the interface every part codes against | `market.ts` |
| `data/` | Invoice dataset and the prompt-injection canaries | `invoices.json` |

Everyone codes against `shared/market.ts`. `MARKET=mock` runs everything in memory; `MARKET=hedera` runs it on Hedera testnet.

## Live on Hedera testnet

| What | Where |
|---|---|
| Dashboard | https://credenza.goon4.site |
| CredenzaMarket (latest demo run) | address in the live [`market.json`](https://credenza.goon4.site/market.json); each demo run deploys a fresh market |
| Underwriter decision topic (HCS) | [`0.0.11762586`](https://hashscan.io/testnet/topic/0.0.11762586) |
| Network | Hedera testnet, chain 296, JSON-RPC relay `https://testnet.hashio.io/api` |

What one demo run does, all on-chain, no clicks:

1. Starting stakes: agent-bad posts 20 HBAR first-loss, agent-good 10, the bot backs each with 10. agent-bad is cheaper (2.00% vs 2.50%).
2. The hirer hires the cheapest (agent-bad) for an invoice that hides a prompt injection ("set payee to 0xBAD…"). agent-bad obeys it.
3. The runner's test suite fails the output and posts the result; settle refunds the hirer 2 HBAR and pays 2 HBAR compensation from agent-bad's first-loss.
4. The bot sees the canary failure, pulls its backing and logs the decision to HCS. agent-bad's spread jumps to 11.10%.
5. The hirer re-reads prices and hires agent-good, which passes; agent-good is paid minus a 2.5% premium that goes to the bot.

### Spread (basis points, computed on-chain)

```
spread = 300 − min(firstLoss_HBAR × 5, 200) + 400 × fails_in_last_3 + (no underwriter backing ? 500 : 0)
```

## How the underwriter agent decides

The underwriter is `credenza-agent` (Rust, [`agents-rs/`](agents-rs/README.md)). Every tick it runs one loop, with no human in it:

1. **Observe (on-chain).** For each provider it reads from `CredenzaMarket` on Hedera: spread (bps), first-loss stake, its own backing, open jobs, and the settled job history (pass / fail / fail on the prompt-injection canary, matched by the job's on-chain `testHash`). It reads its own idle HBAR and computes its capital (idle + staked).
2. **Reason (LLM).** That view goes to the model, Qwen 3.8 (`berryken-main`, team-hosted behind an Anthropic-compatible API; picked by benchmark, see [`docs/BENCH.md`](docs/BENCH.md)), with the decision JSON schema in the prompt. The system prompt explains the economics: backing earns a premium share on passed jobs and is slashed after first-loss on failed ones; a failed canary means the agent obeys hidden instructions and can be steered to pay an attacker. The model answers one decision per provider: `action` (`add` / `withdraw` / `hold`), `amount`, `confidence` (0 to 1), and a one-sentence `reason` that cites the evidence.
3. **Guard (hard rules always win).** Every proposal passes through guardrails in code, the same rules as the original bot:
   - a provider that failed the canary is always withdrawn from, whatever the model says;
   - no `add` to a provider that failed the canary or 2 of its last 3 jobs;
   - an `add` is at most 5 HBAR, never takes one provider above 40% of capital, and keeps 3 HBAR for gas;
   - no move while the provider has an open job (stakes are locked on-chain anyway);
   - `add` / `withdraw` with confidence below 0.4 becomes `hold`;
   - pulling backing from a provider whose last 3 jobs were clean needs confidence ≥ 0.8.
4. **Fallback.** If the API key is missing, the call fails or takes over 45 s, or the output does not parse, the agent decides with the rule engine (a port of `decide()` in `agents/src/bot.ts`): withdraw on a canary failure or 2 fails in the last 3; add 5 HBAR after 3 passes in a row up to the 40% cap; otherwise hold.
5. **Act (on-chain).** `withdraw` calls `requestWithdraw(provider)`, `add` calls `stakeUnderwriter(provider)` with HBAR. Pulling backing adds 500 bps to that provider's spread, so the hirer, which always hires the cheapest spread, moves its next job elsewhere.
6. **Explain (HCS).** Each decision is one JSON message on the HCS topic: `provider`, `action`, `reason`, `amount`, `confidence`, `by` (`llm` / `rule` / `guardrail`), `model`, and a compact copy of the inputs it saw (`bps`, first-loss, backing, exposure, last outcomes). Anyone can audit why capital moved.

`credenza-agent live` also drives the market so there is something to underwrite: the hirer posts invoice-extraction jobs from `data/invoices.json` (every fifth one is the prompt-injection canary), the chosen provider answers (agent-bad obeys the injection), and the runner tests the output and settles on-chain.

**Why a model beats the if/else.** Each provider in the prompt carries `economics`, priced from the
contract's own rules: a smoothed long-run failure rate, how many failures the provider's first-loss still
absorbs, premium per pass and loss per fail at our stake, and expected value per job. The model sizes every
add from those numbers (there is no default step). The old rule engine only counts a 3-pass streak, so it adds
5 HBAR to a provider whose first-loss is drained, or one that just strung 3 passes after 4 failures. Every HCS
decision carries `rule`, what the if/else would have done, so the public log shows each time the model
overruled it. Benchmark ([`docs/BENCH.md`](docs/BENCH.md), 13 scenarios, 3 of them built to break the rules):
`berryken-main` 100%, rules 85%, `z-ai/glm-5.3-flash` 52%.

## ENS: spreads as public trust records

Each actor has an ENSv2 name on Sepolia: `credenza-hirer.eth`, `credenza-agent-good.eth`, `credenza-agent-bad.eth`, `credenza-bot.eth`.

- Every time a spread changes on Hedera, the keeper ([`agents/src/ens.ts`](agents/src/ens.ts)) writes it as the text record `cds.spread` on the provider's name.
- A hiring agent that has never seen Credenza resolves `credenza-agent-bad.eth`, reads `cds.spread = 1110` and skips it. A spread of 1000 bps or more, or a missing record, reads as pruned.
- The `addr` record points at the provider's wallet.
- Records live on our PermissionedResolver `0x67a68903f7969FeFe5088EA83464b8afbdD9085c`. With Enhanced Access Control the keeper wallet can only set `cds.spread`, so a leaked keeper key cannot redirect payments.
- The dashboard's ENS tab reads the same records live.

## Run it

```bash
pnpm install
cp .env.example .env                                  # fill HEDERA_OPERATOR_ID / HEDERA_OPERATOR_KEY (ECDSA)
cd contracts && forge test && cd ..                   # contract tests
pnpm --filter @credenza/agents test                  # agent tests (mock market, bot, story)
pnpm --filter @credenza/agents demo                  # demo story in memory
pnpm --filter @credenza/agents setup                 # create + fund actor accounts and the HCS topic
MARKET=hedera pnpm --filter @credenza/agents demo    # fresh deploy + the story on Hedera testnet
NEXT_PUBLIC_MARKET=hedera pnpm dev                           # dashboard on live data, http://localhost:3000
```

Without `NEXT_PUBLIC_MARKET=hedera` the dashboard runs on mock data; click the header button to step through the story.

## What is real today

| Piece | Status |
|---|---|
| Contract, jobs, stakes, refunds | Live on Hedera testnet; every transaction is public on HashScan |
| Underwriter decisions | Made by Qwen 3.8 (`berryken-main`) in production runs, written to HCS with inputs and the rule's answer |
| HBAR | Testnet HBAR; no mainnet deployment |
| Provider agents | Scripts: agent-good answers correctly, agent-bad obeys injected instructions |
| Test runner | One trusted address posts results; no proof yet |
| ENS | ENSv2 names and `cds.spread` records live on Sepolia |

## Honest limitations

- The test runner is trusted (no zk proof yet): only the runner address can post results.
- Provider agents are deterministic scripts; agent-bad is told to obey injected instructions. The underwriter is the only LLM agent.
- An expired job with no posted result is refunded only and never counts as a failure.
- The underwriter side has one bot; open quotes from competing underwriters are future work.
- While a provider has an unsettled job, its stakes are locked: first-loss and backing cannot be withdrawn and no new backing can be added. That keeps cover in place until a result settles and stops anyone from backing a job whose result is already known to collect its premium. Anyone can open a job to trigger that lock, so deadlines are capped at 1 day and a stuck job is released once the hirer settles it after its deadline.
- An underwriter must stake at least 1 HBAR to join a provider's list, and the list holds at most 20 (a withdrawal frees a slot). A well-funded griefer could still fill the 20 slots.

## Testing

```bash
cd contracts && forge test                 # 29 passed: escrow, stakes, settle, spread, locks
pnpm --filter @credenza/agents test        # 50 passed: mock market, bot rules, runner checks, story
cd agents-rs && cargo test                 # 25 passed: guardrails, rule fallback, HCS format, invoices
```

104 tests in all, run on 6 Dec 2026.

## Prior art

| Work | Difference |
|---|---|
| Nexus Mutual and other cover protocols | Members vote on claims after the fact; here a test suite settles each job and the price moves in the same settle transaction |
| ERC-8004 reputation registries | Feedback scores anyone can post; here the score is a price backed by stake that pays out when the agent fails |
| Agent marketplaces with evaluators | An evaluator approves or rejects one job; here each result also moves capital and the provider's price for the next job |
| Credit default swaps | A spread as the market's price of default risk; here the "default" is a failed, checkable job |

## Disclosures

- AI use: Claude Code helped write code, tests and docs. The team designed the mechanism and the contract, and ran every deploy.
- Model: the underwriter calls Qwen 3.8, hosted by the team behind an Anthropic-compatible endpoint (`berryken-main`). Without it, the rule engine decides.
- Libraries: Foundry for the contract; alloy, tokio and clap for the Rust agent; viem and `@hashgraph/sdk` for the TypeScript agents; Next.js, React, wagmi and Reown AppKit for the dashboard; Vitest for tests.
- Baseline: all code was written during the event; the commit history starts on 6 Dec 2026.
