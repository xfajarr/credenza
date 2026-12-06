# Decisions

- 2026-12-06: Monorepo layout `contracts/` (Foundry), `agents/` (Bun TS), `web/` (Next.js), `data/`, `docs/`.
- 2026-12-06: Spread = weighted avg rate of underwriter quotes actually filled (not locked stake). Supersedes the old "wash trade" rule wording.
- 2026-12-06: Contracts + x402 on Hedera testnet, ENS on Sepolia.
- 2026-12-06: One contract `CredenzaMarket` instead of JobEscrow + ProtectionPool + Settlement (time). Same flow: escrow, first-loss used before underwriter stake, objective settle.
- 2026-12-06: Spread uses the spec's fallback "simple track-record formula": 300 bps − first-loss discount (5 bps per HBAR, max 200) + 400 per fail in the last 3 jobs + 500 if no underwriter backing. CONFLICT: this replaces, for now, the 18:08 decision "spread = weighted avg rate of filled underwriter quotes". The quote market is not built; it needs a contract change, redeploy and dashboard change (2+ h).
- 2026-12-06: Failure is decided by a trusted runner (spec fallback for SP1), no bond or dispute window. Stated in README.
- 2026-12-06: "Stake locked ≥24h" became: stakes cannot move while the provider has an unsettled job, and job deadlines are capped at 1 day.
- 2026-12-06: A job past its deadline is refunded but not counted as a fail (spec says it should be). Known gap.
- 2026-12-06: Underwriter is one rule-based bot logging every decision to HCS (no competing bots, no Jev).
- 2026-12-06: Payments are native HBAR (tinybars in the contract); x402 not used.
- 2026-12-06: Layout follows the team scaffold; agents run on Node (tsx) and also under bun; dashboard ported from Vite to Next.js.
- 2026-12-06 18:30: Merged PR #1 (amrrobb) as the source of truth. Superseded and removed from tree (still in git history, commits 60a658e..3366647): 3-contract system ProtectionPool/JobEscrow/Settlement (deployed 0xe3aC.../0x7D23.../0x4222..., now unused), agents/src/testsuite.ts, generated data/ dataset, and the mock-only web screens. Use CredenzaMarket + agents/src from PR #1.
- 2026-12-06 18:50: ENS = **ENSv2 on Sepolia** (legacy v1 controller is no longer a BaseRegistrar controller, registrations revert). Names: `credenza-<actor>.eth` (hirer, agent-good, agent-bad, bot) registered via ETHRegistrar 0xf633…a3d3 paid in MockUSDC. Records live on our own PermissionedResolver proxy `0x67a68903f7969FeFe5088EA83464b8afbdD9085c` (PublicResolverV2 needs NameWrapper names, unusable). Enhanced Access Control: keeper wallet (RUNNER) holds ROLE_SET_TEXT on key `cds.spread` only. Readers derive status: spread >= 1000 bps or missing = pruned. Read via Universal Resolver (`getEnsText`), the resolver's `text(bytes32)` reverts.

- web: drei <Html> under React 19 can drop the first-mounted Html root; Scene mounts a dummy <Html> first as a workaround.
- web: hosted on GitHub Pages under zexoverz/credenza-demo (no admin on team repo, AWS out of credit). basePath via NEXT_PUBLIC_BASE_PATH, empty for S3.
- 2026-12-06 19:05: Backup dashboard mirror = Cloudflare Workers Static Assets at https://credenza-cds.xfajarr-web3.workers.dev. Canonical submission/demo URL remains GitHub Pages. `web/wrangler.jsonc` makes the backup repeatable with `cd web && npx wrangler deploy` after `NEXT_PUBLIC_MARKET=hedera pnpm --filter web build`; use only when the primary is down or stale.
