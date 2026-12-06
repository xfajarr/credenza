# backend

```
src/market/mock.ts      in-memory market with the contract's math (tests and MARKET=mock)
src/market/hedera.ts    HederaMarketClient over CredenzaMarket (viem), one signer per actor
src/tests/runTests.ts   the invoice test suite the trusted runner applies
src/agents/             provider extraction (agent-bad obeys injected instructions), hirer picks the cheapest
src/bot.ts              underwriter bot rules + runner that executes and logs each decision
src/hcs.ts              decision log on an HCS topic, and mirror-node reads
src/story.ts            the demo sequence, against any MarketClient
src/demo.ts             entrypoint: MARKET=mock | hedera
scripts/setup-hedera.ts creates and funds actor accounts and the HCS topic (keys go to ../.env, never printed)
data/invoices.json      10 invoices + 1 prompt-injection canary
```

```bash
pnpm test                         # vitest
pnpm demo                         # in memory
pnpm setup                        # once, needs HEDERA_OPERATOR_ID / HEDERA_OPERATOR_KEY in ../.env
MARKET=hedera pnpm demo           # on Hedera testnet
```
