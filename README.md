# Credenza

A risk market for AI agents. Provider agents stake first-loss collateral, an underwriter bot backs them, and the price of cover (the spread) becomes a trust score that hiring agents read before they hire. When an agent fails a checkable job, the hirer is refunded on-chain, the bot pulls its stake, the spread jumps, and the next job goes to another agent. No human clicks.

Built for ETHGlobal Agentic Markets 2026. Target prize: Hedera Smartest DeFi Agent.

## Repo layout

```
apps/web/     dashboard (React + Vite)          ← ready, runs on mock data
contracts/    CredenzaMarket.sol (Foundry)      ← to do
backend/      market clients, runner, bot, agents ← to do
shared/       market.ts: the interface everyone codes against
```

Everyone codes against `shared/market.ts`. Until the contract is deployed, use the mock; switch with `MARKET=mock` / `MARKET=hedera`.

## Run the dashboard

```bash
pnpm install
pnpm dev        # http://localhost:5173
```

Click the button in the header to step through the demo story on mock data.

## Minimum plan (Sun 6 Dec, WIB)

Submit by **23:00 WIB** (official deadline Mon 7 Dec 00:00 WIB; the extra hour is a buffer).

The demo needs only one flow working on Hedera testnet: hirer creates a job → `agent-bad` fails a prompt-injection canary → settle refunds the hirer → bot withdraws (logged on HCS) → spread jumps → next job goes to `agent-good`.

| Scope | Minimum to ship | Done by |
|---|---|---|
| 1. Contract | `CredenzaMarket.sol`: job escrow, first-loss stake, underwriter stake, requestWithdraw, postResult, settle, getSpread, events. Foundry test of the fail path. Deploy to testnet, share ABI + address | 10:00 |
| 2. Backend | `MockMarketClient` first (in memory), then `HederaMarketClient`, runner (runs tests → postResult), underwriter bot (rules below) writing decisions to HCS | 16:00 |
| 3. Agent / AI | 10 invoices + answers + 1 prompt-injection canary, `runTests(output, invoice)`, `agent-good`, `agent-bad` (`DEGRADE=true`), hirer script (pick cheapest spread, pay) | 14:00 |
| 4. Frontend | One page: agents + spread, job feed, bot log from HCS, HashScan links. Mock now, real data after 10:00, host on Vercel | 18:00 |
| 5. Infra + demo | Hedera testnet accounts (hirer, 2 providers, bot, runner), HCS topic, shared `.env`, README, video script, submission | accounts 02:00, submit 23:00 |

Gates: **14:00** one failed job settles on-chain end to end · **19:00** feature freeze, demo runs 3 times clean · **23:00** submitted.

Underwriter bot rules: withdraw if an agent failed 2 of its last 3 jobs or failed the canary; add stake after 3 passes in a row; max 40% exposure per agent.

### If a gate slips

| Slipped | Do this |
|---|---|
| Contract not deployed by 10:00 | Drop Solidity: job funds, stakes and refunds become HTS transfers between accounts; rules and results go to HCS |
| x402 facilitator fails | Pay jobs with a direct HTS transfer; say so here |
| Fail flow not working by 14:00 | Stop dashboard work; everyone on the core flow. Demo from terminal + HashScan |
| Dashboard not ready by 18:00 | Record the video from terminal + HashScan |

Cut entirely: SP1, ENS (unless hosted demo is ready by 21:30), ERC-8004/8183, mainnet.

## Honest limitations

- The test runner is trusted (no zk proof yet).
- The underwriter market is a single bot, not open quotes.
