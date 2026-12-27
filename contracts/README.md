# torihiki contracts

## `src/TorihikiBridge.sol`

Escrow for torihiki collateral, controlled by torihiki's validator set (roadmap D3). See the repository README, "The bridge".

## `src/MonItoAnchorAdapter.sol`

Holochain-free Kotoba + Awai L1 <-> EVM-compatible receipt/anchor adapter (`AWAI-4707`).
Targets the loopback Anvil `31337` test-only profile only (`holochainDependency: false`, `authorityFromCidAllowed: false`, `realMoneyEnabled: false`, `mainnetAllowed: false`). Non-`31337` chains and payable value transfers revert fail-closed; mainnet, real funds, and validator genesis remain `requiresOwner: true`.

```bash
forge test
```

Unaudited. Do not deploy with value before an external audit; start with a
small `depositCap`.
