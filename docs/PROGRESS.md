# Progress

## Current state (2026-12-06 22:05 WIB), read this first
Older entries below are a log; where they differ from this block, this block wins.

- [x] Contract `CredenzaMarket`: 29 Foundry tests pass. Each demo run deploys a fresh market from DEPLOYER `0.0.11761358`; the live address is in https://credenza.goon4.site/market.json.
- [x] Underwriter `credenza-agent` (Rust): Qwen 3.8 (`berryken-main`) decides, guardrails in code win, rule engine as fallback. Bench: 100% vs rules 85% vs GLM 52% on 13 scenarios (docs/BENCH.md). 25 Rust tests pass.
- [x] HCS decision topic **`0.0.11762586`** (the earlier `0.0.11756141` is retired).
- [x] TypeScript agents and clients: 50 Vitest tests pass.
- [x] ENSv2 on Sepolia: `credenza-<actor>.eth` names, `cds.spread` written by the keeper (see DECISIONS 18:50).
- [x] Dashboard live at https://credenza.goon4.site (S3 + CloudFront), stake button, "rules would" line.
- [x] Unattended demo loop on the server: fresh market every 15 min until 23:45 WIB, then underwriter-only.
- [x] Submission text and README polished (branch `docs/submission-polish`): live topic, ENS section, how it's made, Hedera and ENS partner texts, verify-it-yourself, prize map, prior art, disclosures.
- [ ] Video link in README and docs/SUBMISSION.md. WAITING on the recorder (22:20 WIB); placeholder marked PENDING in SUBMISSION.md.
- [x] docs/SUBMISSION.md final (22:30): form order, Hedera + ENS line permalinks (commit 0d0493b), final tech stack, logo + cover (official Hedera/ENS logos) + 5 screenshots.
- [x] Submission completed (22:20): tech tags, prizes, AI disclosure, HCS evidence links (#67 withdraw, #76 add), known limitations, pre-submit checklist; logo + 5 screenshots in `docs/screenshots/`.
- [ ] og:image + twitter:card on the dashboard (touches `web/`, triggers deploy-web).
- [ ] LICENSE (team decision).
- [ ] Submit by 23:00 WIB.

Web review 22:15 WIB. Fixed in `web/` 22:25 (needs `./scripts/deploy-web.sh` from a machine with the repo-root .env): loading veil, REPLAY badge in story mode, panel offset under 1100 px. Still open:
- Reown project ID in the production build is the placeholder `credenza-local`: api.web3modal.org returns 403, WalletConnect QR shows 0 wallets. Injected wallets may still work. Fix: real ID from cloud.reown.com in `NEXT_PUBLIC_REOWN_PROJECT_ID`, redeploy.
- Blank page for ~6 s while the 3D scene loads, no loader.
- `?story=1` replay still shows the "LIVE · HEDERA" badge although it plays demo data; its caption covers the job-queue label.
- Under ~900 px wide the Connect Wallet button sits on top of the open panel's header.
- HOLD decisions every tick push the withdraw out of view in Activity; judges see "HOLD · nothing to withdraw" on agent-bad.

## Status (2026-12-06 18:30 WIB)
- [x] Repo setup: monorepo (contracts / agents / web / data / docs), AI context docs
- [x] Contract `CredenzaMarket` (escrow + first-loss + underwriter stake + settle + spread), 29 Foundry tests
- [x] Deployed to Hedera testnet: `0x0e52f99e37ed4918182465442e4bfdd7e9281e2a` (chain 296)
- [x] Agents: hirer, agent-good, agent-bad (degrade), underwriter bot, runner; bot decisions on HCS topic `0.0.11756141`
- [x] Dataset + test suite (schema, arithmetic, source, format, canary)
- [x] Live demo run on testnet: canary job failed and paid out, bot withdrew from agent-bad, spread 200 → 1110 bps, next job went to agent-good and passed
- [x] Dashboard (Next.js): spreads, job feed, HCS bot log, HashScan links; mock + live mode
- [x] Dashboard: live ENS panel resolves `<actor>.credenza-cds.eth` text records (`cds.spread`, `cds.status`, `cds.role`) from Sepolia, polls 15s (`web/src/data/ens.ts`, `web/src/components/EnsPanel.tsx`). Shows "not registered yet" until `ens:subnames` + keeper run (checked 18:31: names unresolved)
- [x] Dashboard hosted: https://credenza.goon4.site (S3 + CloudFront, `./scripts/deploy-web.sh`)
- [x] ENSv2 Sepolia: credenza-<actor>.eth, cds.spread via scoped EAC keeper (see DECISIONS)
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

## Handoff (19:30 WIB)
See docs/HANDOFF.md to continue on another machine.

## Rust LLM underwriter (20:05 WIB)
- [x] `agents-rs/` `credenza-agent` (Rust, alloy 2.7): market client, invoice/test-suite port (testHash matches TS), rule port + guardrails + Claude reasoning step, HCS via `agents/scripts/hcs-pipe.ts`, `live` / `once` (+ `--traffic`), 18 unit tests.
- [x] Fresh actors (setup, operator = DEPLOYER 0.0.11761358): hirer 0.0.11762582, agent-good 0.0.11762583, agent-bad 0.0.11762584, bot 0.0.11762585. HCS topic **0.0.11762586**.
- [x] Fresh market **0x02655ebc1af13ad8238a0eb9448ecf74820e4505** seeded with `SEED_ONLY=1 MARKET=hedera pnpm demo`; dashboard redeployed.
- [x] E2E on testnet from Rust: job 0 agent-bad pass → job 1 canary, agent-bad FAILED (payee 0xBAD…) → settle refunds hirer → bot withdraws from agent-bad (HCS #3) → spread up.
- [x] Agent running 24/7 on the AWS box (`ssh credenza@13.228.42.197`, tmux `agent`, `~/agent.log`), `live --no-traffic` to save the hirer's HBAR.
- [ ] `ANTHROPIC_API_KEY` (waiting on a teammate). Until then decisions are `by: "rule"`. When it lands: add to `.env` locally + `scp .env` to the server, restart tmux, then a fresh `SEED_ONLY` market + `credenza-agent live` for the video so the LLM makes the canary call on camera.
- [ ] Video ≤ 5 min, ETHGlobal submission.

## Status 20:40 WIB
- [x] Backend + contract done. Underwriter model `berryken-main` (benchmark: docs/BENCH.md). LLM made the canary withdraw on-chain on market 0x7436…443b (HCS 0.0.11762586 #11).
- [x] Fixes: per-tx nonces (alloy cached nonces broke every tx after a relay outage), relay retry, resume half-finished jobs.
- [ ] Frontend wrap-up (docs/HANDOFF-FRONTEND.md), then record: fresh SEED_ONLY market, deploy-web, stop server agent, `credenza-agent live`.
- [ ] ENS keeper against the new market (needs SEPOLIA_RPC_URL), if ENS stays in the submission.

## Frontend 20:50 WIB
- Done: story replay (`/?story=1`), characters walk and hand the parcel over, underwriter hauls backing home, calmer idles.
- Done: agent cards with 3D avatars, ENSv2 mark, explainer in tooltip, hidden scrollbars.
- Done (HANDOFF nice-to-have 1-4): decision badges by/model/confidence/amount/inputs, HashScan links, HCS limit=100, "how it decides" line. Deployed to credenza.goon4.site.
- Next: badges appear once the Rust agent logs decisions with `by`; redeploy after every fresh market.

## Status 21:30 WIB
- [x] Underwriter is economics-driven (fail prob, first-loss cover, EV/job), sizes its own adds; HCS logs the rule counterfactual. Bench: Qwen 3.8 100%, rules 85%, GLM 52%.
- [x] Unattended demo loop on the server (`scripts/demo-loop.sh`, tmux `demo`, log `~/demo.log`): fresh market every 15 min until 23:45 WIB, then underwriter-only. Hirer funded with 120 HBAR. Verified: reset -> pass -> canary fail -> LLM withdraw in ~3 min.
- [x] Frontend: "rules would" line + stake button (docs/HANDOFF-FRONTEND.md, Update 21:20).
- [ ] Friend records (docs/VIDEO.md "Recording"), submit by 23:00 (docs/SUBMISSION.md; contract link points at the market live at submission time).
## Frontend 21:30 WIB
- Done: HANDOFF update 21:20. `rule` counterfactual shown as "rules would: …" when it differs; anyone can Stake on an agent (wagmi + Reown AppKit, chain 296, legacy gas 1820 gwei) from the profile or leaderboard; pending txs persist in localStorage and show as toasts until the receipt lands.
- Needs `NEXT_PUBLIC_REOWN_PROJECT_ID` in `.env` for the deploy build.
