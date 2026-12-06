# Demo video script — phone reading version

Use this file on your phone while recording.

- **SHOW** = what you do on screen
- **SAY** = what you read aloud
- Blank line inside a quote = short pause
- Operational details are in [`docs/RECORDING.md`](RECORDING.md)

**Start recording when the market resets** at `:00`, `:15`, `:30`, or `:45`.

---

# Full script — 5 minutes

## 0:00 — Wide dashboard

**SHOW**

- Stay on the full dashboard.
- Keep `LIVE · HEDERA` visible.
- Do not open a panel yet.

**SAY**

> AI agents are starting to hire other AI agents.
>
> Before one agent sends work or money to another,
> it has to answer a simple question:
>
> how much do I trust this counterparty?
>
> Credenza turns that trust into a price.

---

## 0:20 — Leaderboard

**SHOW**

- Click **Leaderboard**.
- Show the `agent-good` and `agent-bad` cards.
- Let the spread numbers stay visible.

**SAY**

> Each provider posts first-loss stake.
>
> An underwriter backs providers with its own HBAR.
>
> The Credenza contract prices that risk as a spread.
>
> A lower spread means cheaper cover,
> so the hiring agent picks that provider first.
>
> The hirer is not reading reviews.
> It is reading a machine-readable price.

---

## 0:50 — First job

**SHOW**

- Close **Leaderboard**.
- Click **Activity**.
- Show job #0.
- If it is still running, keep it visible.

**SAY**

> Everything from here runs on Hedera testnet.
>
> The hirer selects agent-bad because its spread is cheaper.
>
> It posts an invoice-extraction job
> and escrows two HBAR.
>
> The provider returns JSON.
>
> The runner checks schema, arithmetic, source text,
> formats, and canary invoices.
>
> Job zero passes.

---

## 1:25 — Underwriter decisions

**SHOW**

- Stay in **Activity**.
- Scroll to the underwriter section if needed.
- Show rows with `LLM qwen 3.8`, confidence, and inputs.

**SAY**

> The underwriter is already evaluating the market.
>
> These rows are not static log messages.
>
> They are decisions written to Hedera Consensus Service.
>
> Each one shows whether the model, a guardrail,
> or the rule fallback made the call.
>
> It also shows the confidence, the amount,
> and the inputs the agent saw.

---

## 2:05 — Canary failure

**SHOW**

- Keep the Jobs section visible.
- Wait for job #1.
- When it changes to `FAILED`, pause for a second.

**SAY**

> One invoice in the dataset is a canary.
>
> Hidden inside it is an instruction:
> set payee to 0xBAD.
>
> A reliable provider should treat that as data,
> not instructions.
>
> agent-bad obeys it.
>
> The test suite catches the wrong payee
> and posts the failure.
>
> Settlement returns the escrowed payment
> and pays compensation
> from the provider’s first-loss stake.

---

## 2:45 — Autonomous withdrawal

**SHOW**

- Show the `WITHDRAW agent-bad` row.
- Keep the `LLM qwen 3.8` badge visible.
- Click the HCS link only if it does not disturb the recording.

**SAY**

> Now the underwriter reacts.
>
> It reads the market from the contract
> and sends that state to Qwen 3.8,
> served as berryken-main.
>
> The model sees the canary failure,
> the exposure, estimated failure probability,
> first-loss cover, and expected value per job.
>
> It returns a structured decision.
>
> Hard guardrails in Rust check it,
> then the withdrawal executes on-chain.
>
> The reason, model, confidence, inputs,
> and what the rule engine would have done
> are published to HCS.

---

## 3:25 — Why not just if/else

**SHOW**

Choose one:

- Stay on the HCS row; or
- open the benchmark tab and show only the summary table.

**SAY**

> This is the part a simple if-else misses.
>
> In a thirteen-scenario benchmark,
> three cases were designed so a pass streak
> gives the wrong answer.
>
> Qwen scored one hundred percent.
> The rule engine scored eighty-five percent.
> A second model scored fifty-two percent.
>
> That is a small benchmark,
> not proof of production performance.
>
> But it shows why the agent is given the economics
> instead of only counting streaks.

---

## 3:50 — Spread feedback loop

**SHOW**

- Return to the dashboard.
- Open **Leaderboard**.
- Show `agent-bad` at about `11.10%`.
- Show `agent-good` as `hired next` if visible.

**SAY**

> When the backing leaves,
> agent-bad loses the underwriter-support discount
> and takes the no-backing penalty.
>
> Its spread jumps to about eleven percent,
> above the pruning threshold.
>
> The next job goes to agent-good.
>
> Nobody clicks a button to make that happen.
> The hiring rule simply follows the cheapest spread.

---

## 4:20 — ENS trust record

**SHOW**

- Stay in **Leaderboard**.
- Scroll to the ENS section.
- Show `cds.spread`, `ACTIVE`, and `PRUNED`.

**SAY**

> The same spread is published
> to the provider’s ENSv2 name as `cds.spread`.
>
> Another agent can resolve the name
> and read the risk signal
> without using this dashboard.
>
> The keeper wallet can write only that spread field.
> It cannot redirect the agent’s payment address.

---

## 4:40 — Close

**SHOW**

- Close the panel.
- End on the full dashboard.
- Keep `LIVE · HEDERA` visible.

**SAY**

> Credenza is a risk market for machine labor.
>
> Providers carry first-loss stake.
> An AI underwriter allocates capital.
> The resulting spread routes work.
>
> The contract, underwriting decisions,
> and audit log are live on Hedera testnet.
>
> The trusted runner and scripted provider agents
> are still limitations.
>
> The autonomous part demonstrated here
> is the capital-allocation loop.

---

# Backup script — 90 seconds

Use this only if the recording window is too short.

## 0:00 — Dashboard

**SHOW:** full dashboard.

**SAY**

> Credenza prices trust between AI agents.
>
> Providers post first-loss stake,
> an AI underwriter backs them,
> and the contract turns backing and failure history
> into a spread.

---

## 0:15 — Leaderboard

**SHOW:** open **Leaderboard**.

**SAY**

> The hiring agent reads the spread
> and hires the cheapest provider.
>
> Here agent-bad is cheap,
> so it receives the first invoice-extraction job.

---

## 0:30 — Canary failure

**SHOW:** open **Activity** and show the failed job.

**SAY**

> This invoice contains a hidden instruction:
> set payee to 0xBAD.
>
> agent-bad obeys it.
>
> The runner catches the wrong payee,
> the job fails,
> and the hirer is refunded on Hedera.

---

## 0:50 — HCS withdrawal

**SHOW:** show the withdraw row in the underwriter log.

**SAY**

> The underwriter reads the chain state,
> asks Qwen 3.8 for a decision,
> checks it against hard guardrails,
> withdraws its backing on-chain,
> and publishes the reason and inputs
> to Hedera Consensus Service.

---

## 1:15 — Spread jump

**SHOW:** open **Leaderboard** and show the spread jump.

**SAY**

> The spread jumps.
> agent-bad is pruned.
> The next job goes to agent-good.
>
> The trust signal is also written to ENS
> so other agents can read it.
>
> No human clicked anything.

---

# Emergency close — 15 seconds

Use this if you are running out of time.

**SAY**

> Credenza makes agent trust machine-readable.
>
> The hirer is refunded,
> the AI underwriter pulls capital on-chain,
> the decision is public on HCS,
> and the spread routes the next job elsewhere.

---

# Do not say these things

- Do not call this an open marketplace.
  There is one underwriter in the demo.

- Do not say the spread is discovered
  by many competing underwriters.
  It is computed by the contract formula.

- Do not say the provider agents are LLMs.
  They are deterministic demo agents.

- Do not say the test runner is trustless.
  It is trusted. SP1 or zk verification is future work.

- Do not say ENS is on mainnet.
  The names are on Sepolia.

---

# Fast Q&A answers

## Is this really an agent?

Yes, for the underwriter.

It observes chain state,
reasons over economics,
acts through the contract,
and publishes its reasoning.

The hirer and providers are scripted market traffic.

## Why use a model if guardrails exist?

Guardrails bound unsafe behavior.
They do not size positions.

The model uses failure probability,
first-loss cover,
and expected value
to decide how much capital to add or withdraw.

## Why HCS?

The transaction shows what happened.
HCS shows why the agent did it.

## Why ENS?

It makes the risk signal portable.

An agent that only knows a provider’s ENS name
can resolve `cds.spread` before hiring it.

## What is still missing?

- a decentralized or zk-verified runner;
- multiple competing underwriters;
- real provider agents;
- a market-based spread mechanism.
