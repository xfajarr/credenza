# Progress

## Status (2026-12-06 18:30 WIB)
- [x] Repo setup: monorepo (contracts / agents / web / data / docs), AI context docs
- [x] Contract `CredenzaMarket` (escrow + first-loss + underwriter stake + settle + spread), 29 Foundry tests
- [x] Deployed to Hedera testnet: `0x0e52f99e37ed4918182465442e4bfdd7e9281e2a` (chain 296)
- [x] Agents: hirer, agent-good, agent-bad (degrade), underwriter bot, runner; bot decisions on HCS topic `0.0.11756141`
- [x] Dataset + test suite (schema, arithmetic, source, format, canary)
- [x] Live demo run on testnet: canary job failed and paid out, bot withdrew from agent-bad, spread 200 → 1110 bps, next job went to agent-good and passed
- [x] Dashboard (Next.js): spreads, job feed, HCS bot log, HashScan links; mock + live mode
- [ ] Host dashboard (Vercel) with `NEXT_PUBLIC_MARKET=hedera`
- [ ] ENS Sepolia (only if a hosted demo is up by 21:30)
- [ ] Video (≤5 min), pitch, submission text

## Next
Host the dashboard, record the video from a fresh `MARKET=hedera` demo run, write the submission.

## Blockers / open questions
- Max video length, two prizes from the same sponsor allowed?
