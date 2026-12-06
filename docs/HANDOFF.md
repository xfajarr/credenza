# HANDOFF — continue this work on another machine

Read in order: `AGENTS.md` → `docs/SPEC.md` → `docs/PROGRESS.md` → `docs/DECISIONS.md` → `docs/INFRA.md`.
Deadline: submit **Sun 6 Dec 2026 23:00 WIB**.

## 1. Machine setup
```bash
git clone https://github.com/xfajarr/credenza && cd credenza
git config user.name zexoverz
git config user.email 50091513+zexoverz@users.noreply.github.com
# tools: node >= 22, pnpm 10, foundry (forge/cast), pipx (for awscli), gh, jcode
pnpm install
(cd contracts && forge test)          # 29 passing
(cd agents && pnpm test)              # 50 passing
```

## 2. Secrets (NOT in git)
`.env` lives at the repo root (gitignored). It is shipped separately as `credenza-handoff.env`:
```bash
cp /path/to/credenza-handoff.env .env
```
Contents (names only): Hedera wallets (DEPLOYER, RECRUITER, PROVIDER, PROVIDER2, UW_A, UW_B, RUNNER),
Sepolia RPC, AWS deploy keys (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `S3_BUCKET`,
`CLOUDFRONT_DISTRIBUTION_ID`). DEPLOYER also owns the ENS names; RUNNER is the ENS keeper.
**Missing:** amrrobb's actor keys (`HEDERA_OPERATOR_ID/KEY`, `HIRER_KEY`, `AGENT_GOOD_KEY`, `AGENT_BAD_KEY`,
`BOT_KEY`, `HCS_TOPIC_ID`, `MARKET_ADDRESS`). Get them from amrrobb; needed for `pnpm demo` and `pnpm live`.

## 3. AWS
- Deploy keys in `.env` are a scoped IAM user (`credenza-web-deployer`): S3 bucket + CloudFront invalidation only. Enough to ship the site.
- Full account access (to change infra) is via the jcode MCP server `aws-parlemen`, OAuth per machine:
  `jcode mcp login aws-parlemen` (needs a login to AWS account 923169745054). All hackathon resources are tagged `project=credenza-hackathon`.

## 4. Common commands
| Task | Command |
|---|---|
| Deploy dashboard | `./scripts/deploy-web.sh` → https://credenza.goon4.site |
| Publish spreads to ENS | `pnpm --filter @credenza/agents ens:keeper` |
| Read ENS like a hiring agent | `pnpm --filter @credenza/agents ens:read` |
| Always-on bot + keeper | `pnpm --filter @credenza/agents live` (needs amrrobb keys) |
| Full on-chain demo | `pnpm --filter @credenza/agents demo` (`ENS_ENABLED=1` to hire from ENS) |
| Hedera gas | always `--with-gas-price 1820gwei` for forge/cast |

## 5. Live state (19:30 WIB)
- Hedera testnet market `0x0e52f99e37ed4918182465442e4bfdd7e9281e2a`, HCS topic `0.0.11756141`.
- ENSv2 Sepolia names `credenza-{hirer,agent-good,agent-bad,bot}.eth`, resolver `0x67a68903f7969FeFe5088EA83464b8afbdD9085c`; spreads 250 / 1110 bps published.
- Dashboard https://credenza.goon4.site (S3 + CloudFront, deploy manually; GitHub Actions blocked by xfajarr billing).

## 6. Still to do
1. Get amrrobb's keys → run `live` (bot visibly acting) and a fresh `ENS_ENABLED=1 pnpm demo`, then `./scripts/deploy-web.sh` so market.json is fresh.
2. README section "how the underwriter agent decides" (Hedera prize requirement).
3. Video ≤ 5 min + ETHGlobal submission text (live demo link required for ENS prize).

## 7. Server access
- `ssh credenza@13.228.42.197` (Lightsail `parlemen-prod-01`, ap-southeast-1, Ubuntu). Passwordless sudo.
- Authorized key: `ssh-ed25519 …Sp4N faisalfirdani01@gmail.com`. Key auth only.
- This box is the **parlemen production** server: don't touch existing services. Remove access after the hackathon: `sudo userdel -r credenza && sudo rm /etc/sudoers.d/90-credenza`.
