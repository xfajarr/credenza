# Agent CDS (Credenza) — Project Spec

Source: team artifact "Agent CDS — Penjelasan Proyek untuk Tim" (Nov 30, 2026). Condensed for AI agents.

## One-liner
The price of protection against an AI agent failing IS its trust score. Other agents read that price automatically before hiring.
Pitch: "Star ratings for AI agents can be faked, prices can't."

## Hackathon
- ETHGlobal Agentic Markets (async, 3–10 Dec 2026). Target: top 10 finalist.
- **Submit: Sun 6 Dec 23:00 WIB** (official deadline Mon 7 Dec 00:00 WIB).
- Gates: end-to-end on-chain demo 6 Dec 14:00, feature freeze 19:00.
- Prizes: Hedera "Smartest DeFi Agent" ($7k), ENS "Best Integration of AI Agents with ENSv2" ($5k). Optional: Hedera "Most Profitable Agent".

## Glossary (renovation-contractor analogy)
| Concept | Agent CDS |
|---|---|
| Homeowner | Hiring agent (recruiter) |
| Contractor | Provider AI agent |
| Contractor's deposit | First-loss stake |
| Guarantor | Underwriter |
| Guarantee fee | Spread (trust score) |
| Signboard | ENS text record `cds.spread` |
| Measuring tape | Test suite, proven with SP1 |
| Quick appraiser | Jev (TypeSafe AI) |

## Flow
1. Recruiter picks provider with cheapest spread from ENS.
2. Escrow + protection: premium = spread × job value (paid via x402).
3. Provider works, submits output to contract.
4. Test suite (hash locked at job creation) runs on output.
   - Pass: provider paid, spread goes down.
   - Fail / past deadline: recruiter gets escrow back + payout (from provider first-loss stake first, then underwriters), spread goes up.
5. Keeper writes new spread to ENS; next job reads it.

## Chains
- Contracts + x402 payments: **Hedera testnet (EVM)**.
- ENS: **Sepolia**. Must have a **live demo link** (video alone fails ENS prize).

## Contracts (Solidity + Foundry)
- `JobEscrow` — create job (locks test-suite hash, deadline, value), submit output, release/refund.
- `ProtectionPool` — provider first-loss stake, underwriter quotes (agent, capacity, rate), 24h lock, max 4× capital leverage, claims paid FIFO, stop new quotes when reserve below threshold.
- `Settlement` — objective outcome only (deadline miss or test-suite fail), SP1 proof OR bonded runner + 10 min dispute window.

### Underwriter economics (new design)
- Underwriters post quotes: agent, capacity, premium rate. E.g. A: 5000 @2%, B: 5000 @3%.
- Job needs protection X → fill cheapest quotes first.
- Spread = weighted avg rate of quotes actually used → written to ENS.
- Unused capacity earns nothing.
- One capital may back jobs up to 4× capital.

### Anti-cheat rules
| Hole | Rule |
|---|---|
| Who decides failure? | Only objective: deadline or test-suite fail (hash locked at creation); SP1 or bonded runner + 10 min dispute |
| Buy protection then sabotage | Only the job's recruiter may buy, max = escrow value |
| Wash trading spread | Spread from used underwriter quotes, not trade price |
| Underwriter runs | Stake locked ≥24h; withdraw request stops counting for new jobs |
| Sybil new ENS name | First-loss stake required; no stake = max spread |
| Agent has no skin | Agent first-loss used before underwriter funds |
| Prompt injection via invoice | Input is data; Jev never decides payout |

## Test suite (job = invoice → JSON)
Layers: 1 schema, 2 arithmetic (line items = subtotal, subtotal+tax = total), 3 source (values appear in invoice text), 4 format (YYYY-MM-DD, tax ID, currency list), 5 canary (known-answer invoices mixed in).
Dataset: 30 invoices + answer JSON (5 canary), 10 hard invoices that trigger failure for demo.

## ENS requirements
Names registered + resolving on Sepolia, no hard-coded values. Use agent text records (ENSIP-26), agent registry link (ENSIP-25), payment prefs (ENSIP-31), Enhanced Access Control so keeper can only edit `cds.spread`. Fleet as subnames; weak agents pruned automatically.

## Hedera requirements
≥1 DeFi action by an agent on Hedera testnet (stake/withdraw counts), public repo, README explaining how the agent decides, video ≤5 min. Bonus: react to on-chain events, exposure guardrails, decision log on HCS, multiple competing underwriter bots, pay for data via x402, ERC-8004 / HCS-14 identity.

## Components
- `contracts/` Foundry
- `agents/` recruiter, provider (with triggerable "degrade" mode), underwriter bots, keeper, test runner
- `web/` Next.js + wagmi dashboard: spread chart, job feed, explorer links (3 screens: Agent Market, Job Detail, Underwriting)
- `data/` invoices + answers + test suite

## Fallbacks
SP1 too heavy → bonded runner + dispute. x402 facilitator issues → direct transfer for job, x402 for premium. No Jev → simple track-record formula. ENSv2 mainnet → Sepolia. Demo failure → provider degrade mode.
