# credenza-agent

The Credenza underwriter agent, in Rust. It watches the `CredenzaMarket` contract on Hedera
testnet, asks Claude what to do with its capital, passes every answer through hard
guardrails, moves HBAR on-chain, and explains each move on an HCS topic.
See [How the underwriter agent decides](../README.md#how-the-underwriter-agent-decides).

```
src/
  main.rs      CLI: live / once
  agent.rs     one tick: traffic -> observe -> reason -> guard -> act -> HCS
  policy.rs    market view, rule engine (port of agents/src/bot.ts), guardrails, LLM parser
  llm.rs       Claude Messages API call with a JSON schema for the decisions
  chain.rs     CredenzaMarket client (alloy, ABI from contracts/abi/CredenzaMarket.json)
  traffic.rs   hirer / provider / runner: one job through the market
  invoices.rs  dataset, extraction, runner test suite (port of agents/src/tests/runTests.ts)
  hcs.rs       HCS log through agents/scripts/hcs-pipe.ts
```

## Run

From anywhere inside the repo (config is the repo-root `.env` and `web/public/market.json`):

```bash
pnpm install                                   # once: the HCS pipe uses the TS Hedera SDK
cargo run --release -- once                    # one underwriter decision
cargo run --release -- once --traffic          # one job through the market, then a decision
cargo run --release -- live                    # forever: a job + a decision every 20 s
cargo run --release -- live --no-traffic       # underwriter only
cargo test                                     # guardrails, parser, test-suite port, units
```

`.env` needs `BOT_KEY`, `HEDERA_OPERATOR_ID`, `HEDERA_OPERATOR_KEY`, `HCS_TOPIC_ID`, and for traffic
`HIRER_KEY`, `AGENT_GOOD_KEY`, `AGENT_BAD_KEY` (all written by `pnpm --filter @credenza/agents setup`).
`ANTHROPIC_API_KEY` turns the LLM on; without it the agent runs on rules and guardrails.
Optional: `UNDERWRITER_MODEL` (default `claude-opus-5-5`), `LIVE_INTERVAL` (seconds).

## Hedera notes

- Amounts inside the contract are tinybars (8 decimals); the JSON-RPC relay speaks weibars
  (18 decimals). `chain.rs` converts at the boundary: 1 tinybar = 1e10 weibar.
- Legacy transactions at 1820 gwei.
- The relay serves reads from the mirror node, a few seconds behind consensus, so every write
  waits until the relay reports the receipt's block before the next read.
- HCS messages are kept under 1000 bytes so each decision is one chunk the dashboard can decode.

## Why HCS goes through a TS helper

The Rust Hedera SDK (`hiero-sdk`) pulls in a gRPC/protobuf stack for one call. The agent instead
keeps one `tsx agents/scripts/hcs-pipe.ts` process open and writes JSON lines to it; the helper
uses the same `TopicMessageSubmitTransaction` code as the TS bot, so the message format is
identical. Everything on the EVM side (reads, stakes, withdrawals, jobs) is native Rust.
