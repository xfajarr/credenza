# Credenza — Agent CDS

The price of protection against an AI agent failing is its trust score. Agents read it from ENS before hiring.

ETHGlobal Agentic Markets 2026. Hedera testnet (contracts, x402) + ENS Sepolia.

- Spec: [docs/SPEC.md](docs/SPEC.md)
- Progress: [docs/PROGRESS.md](docs/PROGRESS.md)
- AI agents: start at [AGENTS.md](AGENTS.md)

```
contracts/  Foundry      forge build && forge test
agents/     Bun + TS     bun install && bun run index.ts
web/        Next.js      pnpm install && pnpm dev
data/       invoices + test suite
```
