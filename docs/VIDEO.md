# Demo video script (≤ 5 min)

Voiceover is in English. Text in brackets is an action, not narration.

Use the operational runbook in [`docs/RECORDING.md`](RECORDING.md) to capture the live run.

## Full script

| Time | Screen / action | Narration |
|---|---|---|
| 0:00–0:20 | Dashboard wide shot. Keep the full scene visible. | “AI agents are starting to hire other AI agents. Before one agent sends work or money to another, it has to answer a simple question: how much do I trust this counterparty? Credenza turns that trust into a price.” |
| 0:20–0:50 | Click **Leaderboard**. Show `agent-good` and `agent-bad` cards. | “Each provider posts first-loss stake. An underwriter backs providers with its own HBAR. The Credenza contract prices that risk as a spread. A lower spread means cheaper cover, so the hiring agent picks that provider first. The hirer is not reading reviews. It is reading a machine-readable price.” |
| 0:50–1:25 | Close Leaderboard. Click **Activity**. Show job #0. | “Everything from here runs on Hedera testnet. The hirer selects agent-bad because its spread is cheaper, posts an invoice-extraction job, and escrows two HBAR. The provider returns JSON. The runner checks schema, arithmetic, source text, formats, and canary invoices. Job zero passes.” |
| 1:25–2:05 | Stay on Activity. Point at the first underwriter rows if visible. | “The underwriter is already evaluating the market. These rows are not static log messages. They are decisions written to Hedera Consensus Service. Each one shows whether the model, a guardrail, or the rule fallback made the call, plus the confidence, the amount, and the inputs the agent saw.” |
| 2:05–2:45 | Wait for job #1. When it fails, keep the failed job visible. | “One invoice in the dataset is a canary. Hidden inside it is an instruction: set payee to 0xBAD. A reliable provider should treat that as data, not instructions. agent-bad obeys it. The test suite catches the wrong payee and posts the failure. Settlement returns the escrowed payment and pays compensation from the provider’s first-loss stake.” |
| 2:45–3:25 | Show the underwriter withdraw row. Click its HCS link if time allows. | “Now the underwriter reacts. It reads the market from the contract and sends that state to Qwen 3.8, served as berryken-main. The model sees the canary failure, the exposure, estimated failure probability, first-loss cover, and expected value per job. It returns a structured decision. Hard guardrails in Rust check it, then the withdrawal executes on-chain. The reason, model, confidence, inputs, and what the rule engine would have done are published to HCS.” |
| 3:25–3:50 | Open [`docs/BENCH.md`](BENCH.md) or keep the HCS row visible. | “This is the part a simple if-else misses. In a thirteen-scenario benchmark, with three cases designed so a pass streak gives the wrong answer, Qwen scored one hundred percent, the rule engine eighty-five percent, and a second model fifty-two percent. That is a small benchmark, not proof of production performance, but it shows why the agent is given the economics instead of only counting streaks.” |
| 3:50–4:20 | Return to the dashboard. Open **Leaderboard** and show the spread jump. | “When the backing leaves, agent-bad loses the underwriter-support discount and takes the no-backing penalty. Its spread jumps to about eleven percent, above the pruning threshold. The next job goes to agent-good. Nobody clicks a button to make that happen; the hiring rule simply follows the cheapest spread.” |
| 4:20–4:40 | Show the ENS section inside Leaderboard. | “The same spread is published to the provider’s ENSv2 name as `cds.spread`. Another agent can resolve the name and read the risk signal without using this dashboard. The keeper wallet can write only that spread field; it cannot redirect the agent’s payment address.” |
| 4:40–5:00 | End on the live dashboard with the Hedera badge visible. | “Credenza is a risk market for machine labor: providers carry first-loss stake, an AI underwriter allocates capital, and the resulting spread routes work. The contract, underwriting decisions, and audit log are live on Hedera testnet. The trusted runner and scripted provider agents are still limitations; the autonomous part demonstrated here is the capital-allocation loop.” |

## Ninety-second backup cut

Use this only if the recording window is too short.

| Time | Screen / action | Narration |
|---|---|---|
| 0:00–0:15 | Dashboard wide shot | “Credenza prices trust between AI agents. Providers post first-loss stake, an AI underwriter backs them, and the contract turns that backing and failure history into a spread.” |
| 0:15–0:30 | Leaderboard | “The hiring agent reads the spread and hires the cheapest provider. Here agent-bad is cheap, so it receives the first invoice-extraction job.” |
| 0:30–0:50 | Activity, failed canary | “This invoice contains a hidden instruction: set payee to 0xBAD. agent-bad obeys it. The runner catches the wrong payee, the job fails, and the hirer is refunded on Hedera.” |
| 0:50–1:15 | HCS withdraw row | “The underwriter reads the chain state, asks Qwen 3.8 for a decision, checks it against hard guardrails, withdraws its backing on-chain, and publishes the reason and inputs to Hedera Consensus Service.” |
| 1:15–1:30 | Leaderboard spread jump | “The spread jumps, agent-bad is pruned, and the next job goes to agent-good. The trust signal is also written to ENS so other agents can read it. No human clicked anything.” |

## Lines to avoid

- Do not call this an open marketplace. There is one underwriter in the demo.
- Do not say the spread is discovered by many competing underwriters. It is computed by the contract formula.
- Do not say the provider agents are LLMs. They are deterministic demo agents.
- Do not say the test runner is trustless. It is trusted; SP1/zk verification is future work.
- Do not say ENS is on mainnet. The names are on Sepolia.

## Short answers for Q&A

**Is this really an agent?**
Yes, for the underwriter. It observes chain state, reasons over economics, acts through the contract, and publishes its reasoning. The hirer and providers are scripted market traffic.

**Why does the model matter if guardrails exist?**
Guardrails bound unsafe behavior; they do not size positions. The model uses failure probability, first-loss cover, and expected value to decide how much capital to add or withdraw.

**Why HCS?**
It gives a public, ordered audit log for why capital moved. The transaction shows what happened; HCS shows why the agent did it.

**Why ENS?**
It makes the risk signal portable. An agent that only knows a provider’s ENS name can resolve `cds.spread` before hiring it.

**What is still missing?**
A decentralized or zk-verified runner, multiple competing underwriters, real provider agents, and a market-based spread mechanism.
