export const REPO_FULL_NAME = "kotoba-lang/torihiki" as const;
export const ONTOLOGY_RID = "ri.ontology.main.ontology.kotoba-lang-torihiki-v1" as const;
export const ONTOLOGY_NAMESPACE = "kotoba.lang.torihikiexchange" as const;
export const ONTOLOGY_API_NAME = "kotobaLangTorihiki" as const;
export const ONTOLOGY_DISPLAY_NAME = "Torihiki Exchange Ontology" as const;
export const ONTOLOGY_SUMMARY = "A deterministic on-chain exchange state machine ontology covering order lifecycle, collateral accounting, bridge settlement, and maturity verification for the torihiki trading engine." as const;
export const INTERFACE_API_NAME = "gov.DomainGovernedArtifact" as const;
export const CROSS_ONTOLOGY_MODE = true as const;
export const ONTOLOGY_VERIFICATION_STATE = "confirmed" as const;
export const CANONICAL_PARENT_OBJECT = "oac.SekaiShushuDomain" as const;
export const CANONICAL_PARENT_INTERFACE = "gov.DomainGovernedArtifact" as const;
export const IMPORTED_ONTOLOGY_REFS = ["west-manifest.governance-core (gov.DomainGovernedArtifact, gov.RepositoryAnchor)","itonami.oac.keisan.shushu (oac.SekaiShushuDomain)"] as const;
export const CROSS_ONTOLOGY_LINKS = [
  {
    "apiName": "torihikiExchangeToRepositoryAnchor",
    "fromObject": "OrderRecord",
    "targetObject": "gov.RepositoryAnchor",
    "targetOntology": "west-manifest.governance-core",
    "foreignKey": "repositoryAnchorId"
  },
  {
    "apiName": "torihikiExchangeToCanonicalParent",
    "fromObject": "OrderRecord",
    "targetObject": "oac.SekaiShushuDomain",
    "targetOntology": "itonami.oac.keisan.shushu",
    "foreignKey": "canonicalTargetId"
  }
] as const;
export const MD_DOCS_INDEXED = 200 as const;
export const SDK_PACKAGE_NAME = "@itonami/torihiki-exchange-osdk/1" as const;
export const GREEN_CROSS_ADR = "ADR-2608130100" as const;
export const CREDENTIAL_CARDS_ADR = "ADR-0093" as const;
export const RESERVED_YATAVERSE_PORT = 8788 as const;

export const EXECUTION_MODES = ["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"] as const;
export type ExecutionMode = (typeof EXECUTION_MODES)[number];

export const GOVERNANCE_STATUSES = ["admitted", "passed", "recorded", "blocked"] as const;
export type GovernanceStatus = (typeof GOVERNANCE_STATUSES)[number];

export const OBJECT_TYPE_PRIMARY_KEYS = {
  "OrderRecord": "entityId",
  "CollateralAccount": "entityId",
  "BridgeSettlement": "entityId",
  "MaturitySnapshot": "entityId",
  "FalsificationGate": "entityId",
  "DecentralizationFlag": "entityId"
} as const;
export const ACTION_BINDINGS = {
  "submit-order": {
    "objectType": "OrderRecord",
    "primaryKey": "entityId"
  },
  "cancel-order": {
    "objectType": "OrderRecord",
    "primaryKey": "entityId"
  },
  "settle-bridge": {
    "objectType": "BridgeSettlement",
    "primaryKey": "entityId"
  },
  "run-maturity-snapshot": {
    "objectType": "MaturitySnapshot",
    "primaryKey": "entityId"
  },
  "evaluate-falsification-gate": {
    "objectType": "FalsificationGate",
    "primaryKey": "entityId"
  },
  "activate-decentralization-milestone": {
    "objectType": "DecentralizationFlag",
    "primaryKey": "entityId"
  }
} as const;
export type ActionApiName = keyof typeof ACTION_BINDINGS;
