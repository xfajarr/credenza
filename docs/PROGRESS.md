# Progress

## Status (2026-12-06 18:30 WIB)
- [x] Repo setup: monorepo (contracts / agents / web / data / docs), AI context docs
- [x] Contract `CredenzaMarket` (escrow + first-loss + underwriter stake + settle + spread), 29 Foundry tests
- [x] Deployed to Hedera testnet: `0x0e52f99e37ed4918182465442e4bfdd7e9281e2a` (chain 296)
- [x] Agents: hirer, agent-good, agent-bad (degrade), underwriter bot, runner; bot decisions on HCS topic `0.0.11756141`
- [x] Dataset + test suite (schema, arithmetic, source, format, canary)
- [x] Live demo run on testnet: canary job failed and paid out, bot withdrew from agent-bad, spread 200 → 1110 bps, next job went to agent-good and passed
- [x] Dashboard (Next.js): spreads, job feed, HCS bot log, HashScan links; mock + live mode
- [x] Dashboard: live ENS panel resolves `credenza-<actor>.eth` ENSv2 text records (`cds.spread`, `cds.status`, `cds.role`) from Sepolia, polls 15s (`web/src/data/ens.ts`, `web/src/components/EnsPanel.tsx`)
- [x] Host dashboard with `NEXT_PUBLIC_MARKET=hedera`: primary https://zexoverz.github.io/credenza-demo/ plus backup https://credenza-cds.xfajarr-web3.workers.dev (both browser-verified with live Hedera jobs/HCS/ENS)
- [x] ENS Sepolia: ENSv2 names registered and keeper-published spreads live (`credenza-agent-good.eth` 2.50%, `credenza-agent-bad.eth` 11.10%)
- [ ] Video (≤5 min), pitch, submission text

## Next
Record the video from a fresh `MARKET=hedera` demo run, write the submission. Redeploy the static dashboard after each fresh demo run so `market.json` points at the new contract.

## Blockers / open questions
- Max video length, two prizes from the same sponsor allowed?

## Frontend redesign (19:00 WIB)
- Fullscreen 3D "Glass Core Exchange" (React Three Fiber, procedural robots: recruiter, agent-good, agent-bad, underwriter, glass test core, spread columns, first-loss coins, underwriter blocks that fly back on withdraw, job crate). Driven by the same live Hedera data.
- Info moved to floating HUD panels (dock tabs: Agents, Jobs, Bot log, ENS). ENS tab shows ENSv2 names, derived active/pruned, EAC note (keeper can only write cds.spread) with resolver link.
- Palette midnight/cyan/violet/coral, fonts Oxanium + Barlow + IBM Plex Mono, icon set from Codex (`web/src/components/icons.tsx`).
- Static export verified (`out/` served locally, live mode renders).

## Hosting (19:02 WIB)
- LIVE: https://zexoverz.github.io/credenza-demo/ (GitHub Pages, live Hedera mode). AWS workflow blocked (account out of credit).
- Redeploy primary: `web/scripts/deploy-pages.sh` (run after each demo run so market.json is current). Use this URL for ENS `url` record / submission. Optional backup: `cd web && npx wrangler deploy` after the normal root build.
