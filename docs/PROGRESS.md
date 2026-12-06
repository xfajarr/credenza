# Progress

## Status (2026-12-06 18:10 WIB)
- [x] Repo setup: monorepo (contracts / agents / web / data / docs), AI context docs
- [x] Contracts: JobEscrow, ProtectionPool, Settlement + Foundry tests (9 passing)
- [x] Deploy to Hedera testnet (see deployments/hedera-testnet.json)
- [ ] ENS Sepolia: names, text records `cds.spread`, keeper
- [ ] Agents: recruiter, provider (degrade mode), underwriter bots, runner, HCS log
- [x] Dataset + test suite (invoice → JSON), agents/src/testsuite.ts
- [~] Dashboard (Agent Market, Job Detail, Underwriting): built on mock data, `pnpm build` passes. NOT hosted yet (Vercel CLI not logged in)
- [ ] README, video (≤5 min), submission

## Next
Contracts lead starts on JobEscrow + ProtectionPool.

## Blockers / open questions
- Max video length, ETH stake size, two prizes from same sponsor allowed?
- Hedera testnet + Sepolia keys needed in `.env`.

## Lane ownership (parallel sessions)
- Session A (agents/contracts): `contracts/`, `agents/`, `data/`
- Session B (frontend): `web/` only. ABIs in `agents/src/abi/*.json`, events listed in contracts/src.
- Always `git pull --rebase` before push. Only touch your lane + docs/PROGRESS.md.

## Frontend (web/) status, 18:16 WIB
- Done: 3 screens `/`, `/jobs/[id]`, `/underwriting`, mock data in `web/src/lib/mock.ts`, wagmi config (Hedera testnet 296 + Sepolia) in `web/src/lib/chains.ts`, ABIs vendored to `web/src/abi/`.
- Mock banner auto-hides when `NEXT_PUBLIC_JOB_ESCROW` is set.
- Next: deploy (`vercel login` then `cd web && vercel --prod`, or import repo on Vercel with Root Directory = `web`). After deploy: swap mock reads for `useReadContract`/event logs + ENS `cds.spread` text record via viem on Sepolia.
