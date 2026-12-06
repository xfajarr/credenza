# AGENTS.md — read this first

AI-oriented repo. Every agent (human or AI) working here MUST:
1. Read `docs/SPEC.md` (what we build) and `docs/PROGRESS.md` (where we are).
2. Before ending a session: update `docs/PROGRESS.md` (done / in progress / next / blockers) and log non-obvious choices in `docs/DECISIONS.md`. Commit them with your code.
3. MICRO-COMMITS: commit + push after every working unit (one function, one file, one fix). Deadline is today, never sit on uncommitted work. Message format: `area: summary` (areas: contracts, agents, web, data, docs, infra).
4. Never commit secrets. Use `.env` (gitignored); document new vars in `.env.example`.

## Layout
- `contracts/` Foundry (Hedera testnet EVM). `forge build`, `forge test`. ABI for the frontend: `contracts/abi/CredenzaMarket.json`.
- `agents/` TypeScript: hirer, providers (agent-good, agent-bad with DEGRADE), underwriter bot, runner, demo. `pnpm --filter @credenza/agents test`; demo: `MARKET=mock|hedera pnpm --filter @credenza/agents demo` (also runs under `bun run src/demo.ts`).
- `web/` Next.js App Router dashboard. `pnpm --filter web dev`; live mode: `NEXT_PUBLIC_MARKET=hedera`.
- `shared/market.ts` the interface every part codes against.
- `data/` invoice dataset + canaries. Test suite lives in `agents/src/tests/runTests.ts`.
- `docs/` spec, progress, decisions, plans.
- One pnpm workspace at the root: run `pnpm install` once at the repo root.

## Deadline
Submit Sun 6 Dec 2026 23:00 WIB. Scope ruthlessly: one full on-chain job loop first, extras after.
