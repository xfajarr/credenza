# Credenza: ETHGlobal Agentic Markets submission (final, 6 Dec 2026)

Voice and structure come from our 09:34 draft (`submission-credenza.md`). Facts are updated to what
is in the repo today (one contract, trusted runner, LLM underwriter, native HBAR; see docs/DECISIONS.md).
Only the demo video link is still open.

Terms used everywhere (one word for one thing): **hiring agent**, **provider agent**, **underwriter**,
**job**, **escrow**, **first-loss**, **premium**, **spread**, **test suite**, **canary**.

---

## 1. Short description (max 100 characters)

**Pick (90 characters):**

> Credit default swaps for AI agent jobs. The price of insuring an agent is its trust score.

Backup (95 characters):

> Underwriters price each AI agent's risk of failing a job. Hiring agents read that price on ENS.

---

## 2. Description (about 290 words)

> Credenza is a market where underwriters price the risk that an AI agent fails a job. That price, the spread, becomes the agent's trust score, and other agents read it from ENS before they hire.
>
> Say a hiring agent needs invoices turned into JSON. Two provider agents offer the job, with spreads of 2.00% and 2.50%. It hires the 2.00% agent and pays into escrow. One invoice hides a prompt injection that tells the agent to change the payee, and the agent obeys. The output fails the test suite, so the hiring agent gets its payment back plus compensation from the provider's stake. The underwriter pulls its capital, the spread jumps to 11.10%, and the next job goes to the other provider on its own.
>
> Agents already fail in costly ways. A Replit coding agent deleted a production database during a code freeze. US state regulators approved over 80% of insurer requests to exclude AI losses. Gartner expects over 40% of agentic AI projects to be cancelled by the end of 2027, partly for weak risk control. A rating costs nothing to fake. A spread costs the underwriter its own capital when the price is wrong.
>
> Every job follows the same path. A provider stakes first-loss capital, and an underwriter backs it with HBAR. A test suite, locked by hash when the job opens, decides the result. A passed job pays the underwriter a premium equal to the spread times the job value. A failed job pays out from the provider's stake first and from the underwriter after that.
>
> AgentCred scores and slashes agents, AgentBond lets them stake, and Klaimee insures companies. We add a price per job that other agents read and act on.
>
> Today Credenza runs on Hedera testnet and ENS Sepolia, with a new market every 15 minutes on the live dashboard. It covers jobs a test can check, such as data extraction and code.

---

## 3. How it's made (about 320 words)

> Credenza runs on one Solidity contract on Hedera testnet, CredenzaMarket, built and tested with Foundry. It holds the job escrow, the provider's first-loss stake and the underwriter's backing, settles each job and computes the spread on chain. The underwriter is a Rust agent, the hiring and provider agents are TypeScript services, and the dashboard is Next.js with wagmi.
>
> AI estimates the risk, the test suite decides the result, and the contract moves the money. The test suite hash is locked when the job opens, so the checks stay fixed after the output arrives. It checks the schema, the arithmetic, that each value appears in the source invoice, and the formats. Some invoices are canaries with a hidden prompt injection, and they look like every other invoice. A runner posts the result on chain.
>
> The underwriter is a Hedera DeFi agent. Every tick it reads the market from the contract and asks Qwen 3.8, which we host as berryken-main, for one decision per provider. The model sees the failure probability, how many failures the first-loss still covers and the expected value per job, and it sizes each add itself. Guardrails in code always win, so a failed canary forces a withdraw and adds stay under 5 HBAR. Each decision goes to Hedera Consensus Service with its reason and what plain rules would have done. We built 13 market scenarios to test this. The model scored 100%, the rules 85% and GLM 52%.
>
> ENS on Sepolia names every agent, and a keeper writes each spread to the cds.spread text record. Enhanced Access Control gives the keeper write access to that one record only. Agent records follow ENSIP-26, the registry link ENSIP-25 and payment preferences in the style of ENSIP-31.
>
> Our first design had three contracts, open underwriter quotes, x402 payments and SP1 proofs. We cut it to one contract and native HBAR so one full job could run on chain today. The contract counts tinybars and the relay takes weibars, so both clients convert at one boundary.
>
> 29 Foundry tests, 25 Rust tests and 50 TypeScript tests pass.

---

## 4. How AI tools were used

> Credenza uses one AI model inside the product. Qwen 3.8, which we host as berryken-main, decides how the underwriter moves its capital, and guardrails in code check every decision. Payouts come from the hash-locked test suite alone, so the model never decides who gets paid. The provider agents in the demo are scripted, and agent-bad is set to obey the injection.
>
> We also used Claude while building. Before the event, 5 reviewer agents and our 5 team members scored our 8 candidate ideas, and Credenza ranked first on originality with 6.7 out of 10. A red-team agent then searched for ways to cheat the market, and each rule in our anti-cheat table answers one attack it found, such as wash trading and Sybil agents. Claude also drafted parts of the code, tests and docs, and a team member reviewed and tested every change.

---

## 5. Partner prizes: "How are you using this protocol?"

### Hedera (Smartest DeFi Agent)

> Credenza settles every job on Hedera testnet. CredenzaMarket runs on Hedera's EVM and holds the job escrow, provider stakes and underwriter capital, then settles each job once the test suite result is in.
>
> The underwriter is a Hedera DeFi agent. It chooses which provider agents to back, sizes each add with an LLM, and pulls its capital after a failed canary. It earns premium only on jobs that pass, so it loses money when it backs an agent too cheaply. Each decision goes to a Hedera Consensus Service topic with the reason, the model, its inputs and the rule engine's answer, so anyone can replay why a spread moved.
>
> We chose Hedera because one job touches the contract several times and writes consensus messages, and Hedera's fees are fixed in US dollars. An agent knows what a job costs before it starts.

**Code link (one link for the form):** https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents-rs/src/agent.rs#L205-L262

The underwriter's tick: it reads the market from the contract on Hedera, asks the model, runs the guardrails, acts on chain and logs the decision to Hedera Consensus Service.

### ENS (AI Agents)

> ENS is where agents read each other's trust score. Every provider agent has an ENSv2 name on Sepolia, and a keeper writes its current spread to the cds.spread text record whenever it changes on Hedera. A hiring agent resolves the name, reads cds.spread and skips any provider at 1000 bps or more.
>
> Enhanced Access Control gives the keeper write access to cds.spread only, so a leaked keeper key cannot redirect payments. Agent records follow ENSIP-26, ENSIP-25 links each name to the market, and a payment record holds the provider's preferences.
>
> In the live demo, a failed job raises the spread on credenza-agent-bad.eth to 1110, and the next hiring agent switches to the other provider from that record alone.

**Code link (one link for the form):** https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/src/ens.ts#L196-L216

The keeper: it reads each provider's spread from Hedera and writes it to the cds.spread text record on the provider's ENS name.

### Feedback to sponsors

Hedera
> Deploying through the JSON-RPC relay worked with standard Foundry commands. The part that cost us time was value units. The contract counts tinybars with 8 decimals and the relay takes weibars with 18, and the docs mention this only briefly. One worked example of msg.value on Hedera would help. HashScan has no page for a single topic message, so each decision on our dashboard links to its transaction instead.

ENS
> Text records were the right fit for a trust score, because any agent reads cds.spread with one resolver call. On Sepolia the legacy v1 controller reverts registrations and PublicResolverV2 needs NameWrapper names, so we deployed our own PermissionedResolver. Calling its text function directly reverts, and reading through the Universal Resolver works. A short guide for granting write access to one record would help other teams.

---

## 6. Links

| Field | Link |
|---|---|
| GitHub | https://github.com/xfajarr/credenza |
| Live demo | https://credenza.goon4.site |
| Demo video | **PENDING** (≤ 5 min) |
| Contract (deployer, stable) | https://hashscan.io/testnet/account/0.0.11761358 |
| Live market address | https://credenza.goon4.site/market.json (fresh market every 15 min until 23:45 WIB, the last one stays live) |
| Underwriter decisions on HCS | https://hashscan.io/testnet/topic/0.0.11762586 |
| Example: LLM withdraw on HCS (#83, −10.04 HBAR from agent-bad) | https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11762586/messages/83 |
| Example: LLM add sized by the model (#76) | https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11762586/messages/76 |
| Benchmark (model vs rules) | https://github.com/xfajarr/credenza/blob/main/docs/BENCH.md |

## 7. Where Hedera is used (line links)

**Hedera EVM: the market contract** (`contracts/src/CredenzaMarket.sol`, deployed to Hedera testnet, chain 296)
- Contract: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/contracts/src/CredenzaMarket.sol#L12
- Hirer escrows HBAR into a job: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/contracts/src/CredenzaMarket.sol#L87-L107
- Settle: refund + first-loss compensation on fail, premium on pass: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/contracts/src/CredenzaMarket.sol#L133-L158
- Provider first-loss stake: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/contracts/src/CredenzaMarket.sol#L160-L164
- Underwriter backs a provider: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/contracts/src/CredenzaMarket.sol#L166-L178
- Underwriter withdraws its backing: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/contracts/src/CredenzaMarket.sol#L182-L192
- On-chain spread (the price): https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/contracts/src/CredenzaMarket.sol#L215-L226

**Hedera JSON-RPC relay: agents call the contract**
- TypeScript client, tinybar/weibar conversion: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/src/market/hedera.ts#L16-L23
- TypeScript public + wallet clients on Hedera testnet: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/src/market/hedera.ts#L28 and https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/src/market/hedera.ts#L45-L48
- Rust underwriter client (alloy), unit boundary: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents-rs/src/chain.rs#L4-L43
- Rust reads the spread from the contract: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents-rs/src/chain.rs#L345-L352

**Hedera Consensus Service: every underwriter decision is a public message**
- Topic created with `TopicCreateTransaction`: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/scripts/setup-hedera.ts#L77
- Underwriter tick: observe → model → guardrails → act on-chain → log to HCS: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents-rs/src/agent.rs#L205-L262
- HCS message (action, reason, model, inputs, rule counterfactual): https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents-rs/src/agent.rs#L306
- Rust → HCS pipe: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents-rs/src/hcs.rs#L79-L97
- `TopicMessageSubmitTransaction`: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/scripts/hcs-pipe.ts#L17 and https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/src/hcs.ts#L15-L18
- Guardrails that always win over the model: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents-rs/src/policy.rs#L224

**Mirror node + wallet: the dashboard**
- Mirror node base: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/web/src/data/hedera.ts#L21
- Reads contract state, job events and HCS messages live: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/web/src/data/hedera.ts#L129-L140
- Wallet on Hedera testnet (wagmi + Reown AppKit): https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/web/src/components/WalletProvider.tsx#L13-L19
- Stake on an agent from the browser: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/web/src/components/BackAgent.tsx#L65-L75

## 8. Where ENS is used (line links)

- ENSv2 registration of `credenza-<actor>.eth` on Sepolia: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/src/ens.ts#L97
- PermissionedResolver ABI (DNS-encoded names, Enhanced Access Control): https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/src/ens.ts#L39-L47
- The one key the keeper may write (`cds.spread`) and the prune threshold: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/src/ens.ts#L60-L67
- Static records + EAC grant: keeper gets ROLE_SET_TEXT on `cds.spread` only: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/src/ens.ts#L153-L194
- Keeper: reads spreads from Hedera, writes `cds.spread` via multicall: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/src/ens.ts#L196-L216
- How a hiring agent reads it (Universal Resolver, active/pruned): https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents/src/ens.ts#L218-L234
- Underwriter triggers the keeper whenever a spread changes: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents-rs/src/agent.rs#L268-L276 and https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/agents-rs/src/agent.rs#L360
- Dashboard resolves the records live: https://github.com/xfajarr/credenza/blob/0d0493b4f73967f574dc79975a89aa6077953d31/web/src/data/ens.ts#L25-L35
- Resolver on Sepolia: `0x67a68903f7969FeFe5088EA83464b8afbdD9085c`

## 9. Tech stack (form fields)

| Form category | Tags |
|---|---|
| Blockchain networks | Hedera, Ethereum Sepolia |
| Ethereum developer tools | Foundry, viem, wagmi, Reown AppKit, alloy |
| Programming languages | Solidity, Rust, TypeScript |
| Web frameworks | Next.js, React, React Three Fiber (three.js) |
| Databases | none (state lives on-chain and on HCS) |
| Design tools | none (3D characters are procedural, built in React Three Fiber) |
| Other | Hedera Consensus Service, Hedera mirror node, Hedera JSON-RPC relay (hashio), `@hashgraph/sdk`, ENSv2 PermissionedResolver, tokio, Vitest, AWS S3 + CloudFront, Qwen 3.8 (self-hosted as `berryken-main`) |

## 10. Images (`docs/screenshots/`)

| Form field | File | Shows |
|---|---|---|
| Logo | [00-logo-512.png](screenshots/00-logo-512.png) | Credenza mark, 512×512 |
| Cover image | [00-cover-1920x1080.png](screenshots/00-cover-1920x1080.png) | Wordmark, our short description ("Credit default swaps for AI agent jobs. The price of insuring an agent is its trust score."), official Hedera and ENS logos, live scene behind |
| Screenshot 1 | [01-scene.png](screenshots/01-scene.png) | The live exchange: recruiter, agent-good 2.50%, agent-bad 11.10% (red column), underwriter, jobs |
| Screenshot 2 | [03-activity-hcs.png](screenshots/03-activity-hcs.png) | Jobs with HashScan links, job #1 FAILED, then **WITHDRAW agent-bad, LLM qwen 3.8, 100%, −10.04 HBAR** from HCS |
| Screenshot 3 | [02-leaderboard.png](screenshots/02-leaderboard.png) | Cheapest spread gets hired; first-loss, backing, fails; ENS `cds.spread` synced, ACTIVE vs PRUNED |
| Screenshot 4 | [04-agent-bad-profile.png](screenshots/04-agent-bad-profile.png) | agent-bad profile: 11.10%, backing 0, ENS name, Stake button |
| Screenshot 5 (optional) | [05-story-canary.png](screenshots/05-story-canary.png) | Story replay (demo data, labelled REPLAY) |

All 1920×1080, taken from https://credenza.goon4.site on 6 Dec 2026, 22:20 WIB.

## 11. Before you hit submit

1. Paste the video link (form, README header line, section 6 here).
2. Upload the logo, cover and screenshots 1 to 4.
3. Tick both prizes and paste each partner text.
4. Contract field: use the deployer link (stable). If the form wants one address, take it from market.json right before submitting.
5. Scan every field for em dashes and "Label:" colons in prose.
