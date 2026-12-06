# contracts

Owner: Smart contract. Due 10:00 WIB.

Not scaffolded yet. To start:

```bash
cd contracts
forge init --no-git --force .
```

Build `src/CredenzaMarket.sol`: job escrow, first-loss stake, underwriter stake, requestWithdraw, postResult, settle, getSpread, and the events in `../shared/market.ts`.

Hedera testnet notes:
- Chain ID 296. RPC: https://testnet.hashio.io/api
- Inside a contract, `msg.value` is in tinybars (8 decimals), not wei. `1 ether` in Solidity means 10^10 HBAR. Use plain integers.
- Use ECDSA accounts (EVM address alias), not ED25519, or JSON-RPC signing will not work.
- Copy the ABI to `backend/` after every deploy, and put the address in the root README.
