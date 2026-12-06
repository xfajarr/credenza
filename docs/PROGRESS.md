# Progress

## Status (2026-12-06 18:30 WIB)
- [x] Repo setup: monorepo (contracts / agents / web / data / docs), AI context docs
- [x] Contract `CredenzaMarket` (escrow + first-loss + underwriter stake + settle + spread), 29 Foundry tests
- [x] Deployed to Hedera testnet: `0x0e52f99e37ed4918182465442e4bfdd7e9281e2a` (chain 296)
- [x] Agents: hirer, agent-good, agent-bad (degrade), underwriter bot, runner; bot decisions on HCS topic `0.0.11756141`
- [x] Dataset + test suite (schema, arithmetic, source, format, canary)
- [x] Live demo run on testnet: canary job failed and paid out, bot withdrew from agent-bad, spread 200 → 1110 bps, next job went to agent-good and passed
- [x] Dashboard (Next.js): spreads, job feed, HCS bot log, HashScan links; mock + live mode
- [x] Dashboard: live ENS panel resolves `<actor>.credenza-cds.eth` text records (`cds.spread`, `cds.status`, `cds.role`) from Sepolia, polls 15s (`web/src/data/ens.ts`, `web/src/components/EnsPanel.tsx`). Shows "not registered yet" until `ens:subnames` + keeper run (checked 18:31: names unresolved)
- [ ] Host dashboard (Vercel) with `NEXT_PUBLIC_MARKET=hedera`: blocked, Vercel CLI not logged in on frontend machine. Deploy: Vercel import repo, Root Directory `web`, env `NEXT_PUBLIC_MARKET=hedera` (pnpm workspace, needs `shared/`)
- [ ] ENS Sepolia (only if a hosted demo is up by 21:30)
- [ ] Video (≤5 min), pitch, submission text

## Next
Host the dashboard, record the video from a fresh `MARKET=hedera` demo run, write the submission.

## Blockers / open questions
- Max video length, two prizes from the same sponsor allowed?

## Frontend redesign (19:00 WIB)
- Fullscreen 3D "Glass Core Exchange" (React Three Fiber, procedural robots: recruiter, agent-good, agent-bad, underwriter, glass test core, spread columns, first-loss coins, underwriter blocks that fly back on withdraw, job crate). Driven by the same live Hedera data.
- Info moved to floating HUD panels (dock tabs: Agents, Jobs, Bot log, ENS). ENS tab shows ENSv2 names, derived active/pruned, EAC note (keeper can only write cds.spread) with resolver link.
- Palette midnight/cyan/violet/coral, fonts Oxanium + Barlow + IBM Plex Mono, icon set from Codex (`web/src/components/icons.tsx`).
- Static export verified (`out/` served locally, live mode renders).

## Hosting (19:05 WIB)
- Target: goon4.site via S3 + CloudFront (.github/workflows/deploy-web.yml). BLOCKED: GitHub Actions on xfajarr account is locked (billing), job never starts. goon4.site has no DNS records yet (Spaceship NS).
- Unblock: fix Actions billing, OR run the workflow's build + `aws s3 sync web/out ...` locally with the deployer AWS keys.
