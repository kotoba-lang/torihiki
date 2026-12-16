import {
  type InterfaceType,
  type ObjectType,
  OntologyEntityTypeEnum,
  defineCreateObjectAction,
  defineLink,
  defineObject,
  importOntologyEntity,
  importSharedPropertyType,
} from "@osdk/maker";

const str = () => ({ type: "string" as const });
const int = () => ({ type: "integer" as const });
const dbl = () => ({ type: "double" as const });
const bool = () => ({ type: "boolean" as const });
const ts = () => ({ type: "timestamp" as const });

const oneOf = (values: readonly string[]) => ({
  type: "oneOf" as const,
  oneOf: values.map((value) => ({
    label: value,
    value: { type: "string" as const, string: value },
  })),
});

const reqStr = () => ({ customParameterType: "string" as const, required: true });
const reqInt = () => ({ customParameterType: "integer" as const, required: true });
const reqDbl = () => ({ customParameterType: "double" as const, required: true });
const reqBool = () => ({ customParameterType: "boolean" as const, required: true });
const reqTs = () => ({ customParameterType: "timestamp" as const, required: true });
const reqChoice = (values: readonly string[]) => ({
  customParameterType: "string" as const,
  required: true,
  allowedValues: oneOf(values),
});

// Canonical SharedPropertyTypes imported from com-junkawasaki/west-manifest governance-core (zero local duplication)
export const sptValidationDigest = importSharedPropertyType({
  apiName: "validationDigest",
  packageName: "gov",
  typeHint: "string",
});
export const sptExecutionMode = importSharedPropertyType({
  apiName: "executionMode",
  packageName: "gov",
  typeHint: "string",
});
export const sptEgressPermitted = importSharedPropertyType({
  apiName: "egressPermitted",
  packageName: "gov",
  typeHint: "boolean",
});
export const sptGovernanceStatus = importSharedPropertyType({
  apiName: "governanceStatus",
  packageName: "gov",
  typeHint: "string",
});

// Canonical InterfaceType imported from west-manifest.governance-core
export const extDomainGovernedArtifact = {
  __type: OntologyEntityTypeEnum.INTERFACE_TYPE,
  apiName: "gov.DomainGovernedArtifact",
  displayMetadata: {
    displayName: "DomainGovernedArtifact",
    description: "Canonical governed artifact interface imported from west-manifest governance-core.",
  },
  status: { type: "active" as const },
  extendsInterfaces: [],
  links: [],
  propertiesV2: {
    "gov.validationDigest": { required: true, sharedPropertyType: sptValidationDigest },
    "gov.executionMode": { required: true, sharedPropertyType: sptExecutionMode },
    "gov.egressPermitted": { required: true, sharedPropertyType: sptEgressPermitted },
    "gov.governanceStatus": { required: true, sharedPropertyType: sptGovernanceStatus },
  },
  propertiesV3: {
    "gov.validationDigest": { required: true, sharedPropertyType: sptValidationDigest },
    "gov.executionMode": { required: true, sharedPropertyType: sptExecutionMode },
    "gov.egressPermitted": { required: true, sharedPropertyType: sptEgressPermitted },
    "gov.governanceStatus": { required: true, sharedPropertyType: sptGovernanceStatus },
  },
} as const;
importOntologyEntity(extDomainGovernedArtifact as unknown as Parameters<typeof importOntologyEntity>[0]);

// Canonical parent ObjectTypes imported for cross-ontology defineLink
export const extRepositoryAnchor = {
  __type: OntologyEntityTypeEnum.OBJECT_TYPE,
  apiName: "gov.RepositoryAnchor",
  displayName: "Repository Anchor",
  pluralDisplayName: "Repository Anchors",
  primaryKeyPropertyApiName: "repoId",
  titlePropertyApiName: "repoId",
  properties: [
    { apiName: "repoId", type: "string", displayName: "Repository ID" },
    { apiName: "org", type: "string", displayName: "Owned Organization" },
    { apiName: "verificationState", type: "string", displayName: "Verification State" },
  ],
} as const;
importOntologyEntity(extRepositoryAnchor as unknown as Parameters<typeof importOntologyEntity>[0]);

export const extCanonicalParent = {
  __type: OntologyEntityTypeEnum.OBJECT_TYPE,
  apiName: "oac.SekaiShushuDomain",
  displayName: "Sekai Shushu Domain",
  pluralDisplayName: "Sekai Shushu Domains",
  primaryKeyPropertyApiName: "domainId",
  titlePropertyApiName: "domainId",
  properties: [
    { apiName: "domainId", type: "string", displayName: "Canonical Parent ID" },
    { apiName: "canonicalCode", type: "string", displayName: "Canonical Code" },
  ],
} as const;
importOntologyEntity(extCanonicalParent as unknown as Parameters<typeof importOntologyEntity>[0]);

const interfaceMapping = [
  {
    implements: extDomainGovernedArtifact as unknown as InterfaceType,
    propertyMapping: [
      { interfaceProperty: "gov.validationDigest", mapsTo: "validationDigest" },
      { interfaceProperty: "gov.executionMode", mapsTo: "executionMode" },
      { interfaceProperty: "gov.egressPermitted", mapsTo: "egressPermitted" },
      { interfaceProperty: "gov.governanceStatus", mapsTo: "governanceStatus" },
    ],
  },
];

export const objOrderRecord = defineObject({
  apiName: "OrderRecord",
  displayName: "Order Record",
  pluralDisplayName: "Order Records",
  description: "An individual order placed on the torihiki exchange, tracking its lifecycle from submission through fill or cancellation.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    orderType: str(),
    side: str(),
    quantity: dbl(),
    price: dbl(),
    status: str(),
    filledQuantity: dbl(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objCollateralAccount = defineObject({
  apiName: "CollateralAccount",
  displayName: "Collateral Account",
  pluralDisplayName: "Collateral Accounts",
  description: "An account holding collateral for trading, tracking deposits, withdrawals, funding residue, and accumulated fees.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    accountAddress: str(),
    availableBalance: dbl(),
    cumulativeDeposit: dbl(),
    cumulativeWithdrawal: dbl(),
    fundingResidueAccum: dbl(),
    feesCollectedAccum: dbl(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objBridgeSettlement = defineObject({
  apiName: "BridgeSettlement",
  displayName: "Bridge Settlement",
  pluralDisplayName: "Bridge Settlements",
  description: "A settlement event bridging state between the torihiki engine and an external chain or MT5 readonly bridge.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    bridgeType: str(),
    sourceChain: str(),
    targetChain: str(),
    notionalAmount: dbl(),
    settledAt: ts(),
    verified: bool(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objMaturitySnapshot = defineObject({
  apiName: "MaturitySnapshot",
  displayName: "Maturity Snapshot",
  pluralDisplayName: "Maturity Snapshots",
  description: "A point-in-time maturity measurement of the exchange engine, capturing benchmark results and invariant checks.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    snapshotIteration: int(),
    benchDurationMs: int(),
    throughputOpsPerSec: dbl(),
    invariantsPassed: bool(),
    canonicalBytesHash: str(),
    measuredAt: ts(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objFalsificationGate = defineObject({
  apiName: "FalsificationGate",
  displayName: "Falsification Gate",
  pluralDisplayName: "Falsification Gates",
  description: "A gate that must pass before a code change or deployment is accepted, verifying that specific falsification conditions are not met.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    gateName: str(),
    gateResult: str(),
    evidenceRef: str(),
    checkedAt: ts(),
    isBlocking: bool(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objDecentralizationFlag = defineObject({
  apiName: "DecentralizationFlag",
  displayName: "Decentralization Flag",
  pluralDisplayName: "Decentralization Flags",
  description: "A flag tracking the status of a decentralization milestone (D1-D4) required before the exchange can be described as decentralized.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    milestoneId: str(),
    isActive: bool(),
    description: str(),
    activatedAt: ts(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const linkOrderBelongsToAccount = defineLink({
  apiName: "orderBelongsToAccount",
  one: {
    object: objOrderRecord,
    metadata: {
      apiName: "orders",
      displayName: "orders",
      pluralDisplayName: "orders",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objCollateralAccount,
    metadata: {
      apiName: "account",
      displayName: "account",
      pluralDisplayName: "account",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkSettlementReferencesOrder = defineLink({
  apiName: "settlementReferencesOrder",
  one: {
    object: objBridgeSettlement,
    metadata: {
      apiName: "settlements",
      displayName: "settlements",
      pluralDisplayName: "settlements",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objOrderRecord,
    metadata: {
      apiName: "order",
      displayName: "order",
      pluralDisplayName: "order",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkSnapshotValidatesGate = defineLink({
  apiName: "snapshotValidatesGate",
  one: {
    object: objMaturitySnapshot,
    metadata: {
      apiName: "gates",
      displayName: "gates",
      pluralDisplayName: "gates",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objFalsificationGate,
    metadata: {
      apiName: "snapshot",
      displayName: "snapshot",
      pluralDisplayName: "snapshot",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkAccountSubjectToFlag = defineLink({
  apiName: "accountSubjectToFlag",
  one: {
    object: objCollateralAccount,
    metadata: {
      apiName: "flags",
      displayName: "flags",
      pluralDisplayName: "flags",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objDecentralizationFlag,
    metadata: {
      apiName: "account",
      displayName: "account",
      pluralDisplayName: "account",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkGateBlocksDecentralization = defineLink({
  apiName: "gateBlocksDecentralization",
  one: {
    object: objFalsificationGate,
    metadata: {
      apiName: "blockingFlags",
      displayName: "blockingFlags",
      pluralDisplayName: "blockingFlags",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objDecentralizationFlag,
    metadata: {
      apiName: "gate",
      displayName: "gate",
      pluralDisplayName: "gate",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkToRepositoryAnchor = defineLink({
  apiName: "torihikiExchangeToRepositoryAnchor",
  one: {
    object: extRepositoryAnchor as unknown as ObjectType,
    metadata: {
      apiName: "torihikiExchangeGovernedRecords",
      displayName: "torihikiExchangeGovernedRecords",
      pluralDisplayName: "torihikiExchangeGovernedRecords",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objOrderRecord,
    metadata: {
      apiName: "repositoryAnchor",
      displayName: "repositoryAnchor",
      pluralDisplayName: "repositoryAnchor",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "repositoryAnchorId",
});

export const linkToCanonicalParent = defineLink({
  apiName: "torihikiExchangeToCanonicalParent",
  one: {
    object: extCanonicalParent as unknown as ObjectType,
    metadata: {
      apiName: "torihikiExchangeDomainItems",
      displayName: "torihikiExchangeDomainItems",
      pluralDisplayName: "torihikiExchangeDomainItems",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objOrderRecord,
    metadata: {
      apiName: "canonicalDomain",
      displayName: "canonicalDomain",
      pluralDisplayName: "canonicalDomain",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "canonicalTargetId",
});

export const actionSubmitOrder = defineCreateObjectAction({
  objectType: objOrderRecord,
  apiName: "submit-order",
  displayName: "Submit Order",
  description: "Submit a new order to the exchange state machine, validating collateral sufficiency and creating an order record.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    orderType: reqStr(),
    side: reqStr(),
    quantity: reqDbl(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionCancelOrder = defineCreateObjectAction({
  objectType: objOrderRecord,
  apiName: "cancel-order",
  displayName: "Cancel Order",
  description: "Cancel an open order, returning unfilled quantity back to the collateral account's available balance.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    orderType: reqStr(),
    side: reqStr(),
    quantity: reqDbl(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionSettleBridge = defineCreateObjectAction({
  objectType: objBridgeSettlement,
  apiName: "settle-bridge",
  displayName: "Settle Bridge",
  description: "Execute a bridge settlement between the torihiki engine and an external chain, verifying notional bounds and recording the settlement.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    bridgeType: reqStr(),
    sourceChain: reqStr(),
    targetChain: reqStr(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionRunMaturitySnapshot = defineCreateObjectAction({
  objectType: objMaturitySnapshot,
  apiName: "run-maturity-snapshot",
  displayName: "Run Maturity Snapshot",
  description: "Execute a maturity benchmark run, capturing throughput, invariant checks, and canonical-bytes hash for round-trip verification.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    snapshotIteration: reqInt(),
    benchDurationMs: reqInt(),
    throughputOpsPerSec: reqDbl(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionEvaluateFalsificationGate = defineCreateObjectAction({
  objectType: objFalsificationGate,
  apiName: "evaluate-falsification-gate",
  displayName: "Evaluate Falsification Gate",
  description: "Evaluate a falsification condition against current engine state, recording pass/fail/notrun result and linking to evidence.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    gateName: reqStr(),
    gateResult: reqStr(),
    evidenceRef: reqStr(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionActivateDecentralizationMilestone = defineCreateObjectAction({
  objectType: objDecentralizationFlag,
  apiName: "activate-decentralization-milestone",
  displayName: "Activate Decentralization Milestone",
  description: "Mark a decentralization milestone (D1-D4) as passed, updating the flag state and unblocking dependent gates.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    milestoneId: reqStr(),
    isActive: reqBool(),
    description: reqStr(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});
