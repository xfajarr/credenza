# Decisions

- 2026-12-06: Monorepo layout `contracts/` (Foundry), `agents/` (Bun TS), `web/` (Next.js), `data/`, `docs/`.
- 2026-12-06: Spread = weighted avg rate of underwriter quotes actually filled (not locked stake). Supersedes the old "wash trade" rule wording.
- 2026-12-06: Contracts + x402 on Hedera testnet, ENS on Sepolia.
- 2026-12-06: Native HBAR for escrow/stake/premium (no token). Hedera EVM msg.value is in tinybars (1e8/HBAR): never hardcode `ether` amounts in contracts; Settlement.MIN_BOND is a constructor arg.
- 2026-12-06: Premium is credited to filling underwriters' capital immediately at job creation. Claims: provider first-loss stake first, then underwriters pro-rata to fill.
- 2026-12-06: Dispute resolution = owner arbiter re-runs locked test suite (SP1 later). Wrong runner bond goes to disputer.

- web: ABIs copied into `web/src/abi/` (not imported from `agents/`) so Vercel can build with Root Directory = `web`. Re-copy when ABIs change.
- web: mock data mirrors contract event shapes so wiring live reads is a drop-in swap.
- 2026-12-06: Hedera testnet via Hashio: always pass `--with-gas-price 1820gwei` (forge) / `--gas-price 1820gwei` (cast). Default estimate doubles price and fails with "Insufficient funds". Full deploy cost ~9.4 HBAR. Addresses in `deployments/hedera-testnet.json`.
