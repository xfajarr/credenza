# AGENTS.md — read this first

AI-oriented repo. Every agent (human or AI) working here MUST:
1. Read `docs/SPEC.md` (what we build) and `docs/PROGRESS.md` (where we are).
2. Before ending a session: update `docs/PROGRESS.md` (done / in progress / next / blockers) and log non-obvious choices in `docs/DECISIONS.md`. Commit them with your code.
3. MICRO-COMMITS: commit + push after every working unit (one function, one file, one fix). Deadline is today, never sit on uncommitted work. Message format: `area: summary` (areas: contracts, agents, web, data, docs, infra).
4. Never commit secrets. Use `.env` (gitignored); document new vars in `.env.example`.

## Layout
- `contracts/` Foundry (Hedera testnet EVM). `forge build`, `forge test`.
- `agents/` Bun + TypeScript: recruiter, provider, underwriter bots, keeper, runner. `bun install`, `bun run <file>`.
- `web/` Next.js App Router + Tailwind + wagmi. `pnpm install`, `pnpm dev`.
- `data/` invoice dataset, answer keys, test suite.
- `docs/` spec, progress, decisions.

## Deadline
Submit Sun 6 Dec 2026 23:00 WIB. Scope ruthlessly: one full on-chain job loop first, extras after.
