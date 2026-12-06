# backend

Owners: Backend and Agent / AI. Not scaffolded yet.

Planned layout:

```
backend/
  src/market/mock.ts      MockMarketClient (in memory). Needed first: everyone else tests against it.
  src/market/hedera.ts    HederaMarketClient (calls CredenzaMarket via the ABI)
  src/runner.ts           runs the test suite, calls postResult
  src/bot.ts              underwriter bot, logs every decision to HCS
  src/agents/             agent-good, agent-bad (DEGRADE=true), hirer script
  data/                   10 invoices + answers + 1 prompt-injection canary
```

Switch with one line in `.env`: `MARKET=mock` or `MARKET=hedera`.

Bot rules: withdraw if the agent failed 2 of its last 3 jobs or failed the canary; add stake after 3 passes in a row; max 40% exposure per agent.
