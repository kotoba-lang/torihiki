<!-- Auto-generated from osdk/ontology.mts + osdk/ontology.oac.kotoba. Do not hand-edit. -->
# kotoba-lang/torihiki — Palantir OSDK & Kotoba OaC

- **Ontology RID**: `ri.ontology.main.ontology.kotoba-lang-torihiki-v1`
- **Display Name**: Torihiki Exchange Ontology
- **Verification State**: `confirmed`
- **Canonical Interface**: `gov.DomainGovernedArtifact` (zero local interface duplication)
- **Canonical Parent Target**: `oac.SekaiShushuDomain`
- **Cross-Ontology Links (2)**: `torihikiExchangeToRepositoryAnchor` -> `gov.RepositoryAnchor`, `torihikiExchangeToCanonicalParent` -> `oac.SekaiShushuDomain`
- **Indexed Markdown Artifacts**: 200 (`osdk/docs-manifest.oac.kotoba`)

## Local ObjectTypes (6)
- `OrderRecord` (PK: `entityId`) — An individual order placed on the torihiki exchange, tracking its lifecycle from submission through fill or cancellation.
- `CollateralAccount` (PK: `entityId`) — An account holding collateral for trading, tracking deposits, withdrawals, funding residue, and accumulated fees.
- `BridgeSettlement` (PK: `entityId`) — A settlement event bridging state between the torihiki engine and an external chain or MT5 readonly bridge.
- `MaturitySnapshot` (PK: `entityId`) — A point-in-time maturity measurement of the exchange engine, capturing benchmark results and invariant checks.
- `FalsificationGate` (PK: `entityId`) — A gate that must pass before a code change or deployment is accepted, verifying that specific falsification conditions are not met.
- `DecentralizationFlag` (PK: `entityId`) — A flag tracking the status of a decentralization milestone (D1-D4) required before the exchange can be described as decentralized.
