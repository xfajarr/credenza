# contracts

`src/CredenzaMarket.sol`: job escrow in native HBAR, provider first-loss stake, underwriter backing, runner-posted results, settlement and the on-chain spread.

```bash
forge test                      # 29 tests: compensation, shortfall, caps, expiry, access, reentrancy, spread, stake locks
PRIVATE_KEY=0x... forge script script/Deploy.s.sol --rpc-url hedera --broadcast   # HEDERA_TESTNET_RPC must be set
```

The backend demo deploys a fresh market per run from `out/` (run `forge build` first, then run `node backend/scripts/gen-abi.mjs` to regenerate `backend/src/market/abi.ts`).

Hedera notes:
- Chain 296, RPC https://testnet.hashio.io/api.
- Inside a contract `msg.value` is in tinybars (1 HBAR = 1e8). The constructor takes `UNIT` = one HBAR in those units (1e8 on Hedera, 1e18 in the Foundry tests) for the spread formula.
- Accounts must be ECDSA with an EVM alias for JSON-RPC signing.
