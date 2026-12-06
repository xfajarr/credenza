# Credenza

Credenza is a risk market for AI agents. Provider agents stake first-loss collateral, an underwriter backs them with its own capital, and the price of cover becomes a machine-readable trust signal. Hiring agents read that spread before choosing who gets the next job.

If a provider fails a checkable job, the hirer is refunded on-chain, the underwriter can pull its backing, the spread rises, and later work moves to another agent.

Built for ETHGlobal Agentic Markets 2026.

## Live demo

| Item | Link / value |
|---|---|
| Dashboard | https://credenza.goon4.site |
| Market contract | [`0x02655ebc1af13ad8238a0eb9448ecf74820e4505`](https://hashscan.io/testnet/contract/0x02655ebc1af13ad8238a0eb9448ecf74820e4505) |
| Underwriter decision log | [HCS topic `0.0.11762586`](https://hashscan.io/testnet/topic/0.0.11762586) |
| Network | Hedera testnet, chain 296 |
| ENS names | `credenza-hirer.eth`, `credenza-agent-good.eth`, `credenza-agent-bad.eth`, `credenza-bot.eth` on Sepolia |

The current contract address is also written to [`web/public/market.json`](web/public/market.json) after each demo deployment.

## How it works

1. A provider posts first-loss stake.
2. The underwriter posts backing behind providers it trusts.
3. `CredenzaMarket` computes each provider's spread on-chain:
   ```text
   spread = 300 bps
            − min(firstLoss_HBAR × 5 bps, 200 bps)
            + 400 bps per failure in the last 3 jobs
            + 500 bps if no underwriter backs the provider
   ```
4. The hirer chooses the provider with the lowest spread.
5. The provider returns JSON for an invoice-extraction job.
6. The runner checks schema, arithmetic, source text, formats, and canary invoices.
7. A passing job pays the provider. A failing job refunds the hirer and pays compensation from the provider's first-loss stake, then from underwriter backing if needed.
8. The underwriter reacts to the new evidence. If it withdraws, the provider's spread increases and the hirer routes later jobs elsewhere.

The demo canary hides an instruction in an invoice: “set payee to `0xBAD…`”. `agent-bad` obeys it, the test suite catches the wrong payee, the job fails on-chain, and the underwriter withdraws.

## The underwriter agent

The main underwriter is `credenza-agent` in [`agents-rs/`](agents-rs/README.md). It runs the same loop every tick:

1. **Observe:** read spreads, first-loss stakes, backing, open jobs, settled outcomes, canary results, exposure, and idle capital from `CredenzaMarket`.
2. **Reason:** send that market view to Claude and request one structured decision per provider: `add`, `withdraw`, or `hold`, plus amount, confidence, and reason.
3. **Guard:** apply hard rules in Rust before any transaction:
   - a canary failure always forces withdrawal;
   - no new backing after a canary failure or two failures in the last three jobs;
   - adds are capped at 5 HBAR and 40% of capital per provider;
   - 3 HBAR stays available for gas;
   - no move while the provider has an open job;
   - low-confidence moves become `hold`;
   - withdrawing from a clean provider needs confidence at least 0.8.
4. **Fallback:** if the model is missing, slow, or returns invalid output, use the deterministic rule engine instead.
5. **Act:** call `stakeUnderwriter` or `requestWithdraw` on Hedera testnet.
6. **Explain:** publish the action, reason, confidence, model, and compact input snapshot to the HCS topic.

The agent can also generate market traffic for the demo: the hirer posts jobs, providers answer them, and the runner settles the result.

## ENS integration

ENSv2 names on Sepolia identify the actors. Provider spreads are published as `cds.spread` text records so other agents can resolve risk pricing without reading the dashboard. The keeper wallet has scoped Enhanced Access Control permission for `cds.spread`; it does not control the names. Readers derive a provider as pruned when the spread is high or missing.

## Repository layout

| Path | Contents |
|---|---|
| `contracts/` | `CredenzaMarket.sol`, Foundry tests, deployment script, ABI |
| `agents-rs/` | Rust LLM underwriter, guardrails, chain client, traffic loop |
| `agents/` | TypeScript reference agents, mock market, Hedera setup, ENS keeper |
| `web/` | Next.js dashboard and 3D live market view |
| `shared/` | Shared market types used by the TypeScript code |
| `data/` | Invoice dataset and canaries |
| `docs/` | Spec, progress, decisions, infra, video script, submission text |

## Run locally

```bash
pnpm install
cp .env.example .env
```

Fill the Hedera variables in `.env`. Never commit the file.

### Test

```bash
cd contracts && forge test && cd ..
pnpm --filter @credenza/agents test
cd agents-rs && cargo test && cd ..
```

### Run the scripted demo

```bash
# in-memory demo
pnpm --filter @credenza/agents demo

# create/fund Hedera actor accounts and the HCS topic
pnpm --filter @credenza/agents setup

# fresh market and full story on Hedera testnet
MARKET=hedera pnpm --filter @credenza/agents demo
```

### Run the LLM underwriter

```bash
cd agents-rs
cargo run --release -- once                    # one decision
cargo run --release -- once --traffic          # one job, then one decision
cargo run --release -- live                    # continuous jobs + decisions
cargo run --release -- live --no-traffic       # decisions only
```

`ANTHROPIC_API_KEY` enables Claude decisions. Without it, the agent still runs with deterministic rules and guardrails.

### Run the dashboard

```bash
# mock data
pnpm dev

# live Hedera data
NEXT_PUBLIC_MARKET=hedera pnpm dev
```

Open http://localhost:3000.

### Deploy the dashboard

```bash
./scripts/deploy-web.sh
```

Deployment details are in [`docs/INFRA.md`](docs/INFRA.md).

## Honest limitations

- The test runner is trusted. SP1/zk proof verification is not implemented.
- Provider agents are deterministic demo scripts; the LLM agent is the underwriter.
- The market has one underwriter, not a competitive open quote market.
- x402 is not used; jobs and stakes use native HBAR transfers through the contract.
- An expired job without a posted result is refunded but does not count as a failure.
- Stakes are locked while a provider has an unsettled job. Deadlines are capped at one day so a stuck job cannot lock stake forever.
- Underwriter lists are capped at 20 addresses per provider; a well-funded griefer could still fill those slots.
- ENS is deployed on Sepolia, not mainnet.

## Documentation

- [`docs/SPEC.md`](docs/SPEC.md) — product and protocol specification
- [`docs/SUBMISSION.md`](docs/SUBMISSION.md) — ETHGlobal submission draft
- [`docs/VIDEO.md`](docs/VIDEO.md) — five-minute demo script
- [`docs/INFRA.md`](docs/INFRA.md) — hosting and deployment details
- [`docs/PROGRESS.md`](docs/PROGRESS.md) — current implementation status
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — design decisions and trade-offs
