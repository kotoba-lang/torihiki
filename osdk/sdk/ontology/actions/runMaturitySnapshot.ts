import type {
  ActionDefinition,
  ActionMetadata,
  ActionParam,
  ActionReturnTypeForOptions,
  ApplyActionOptions,
  ApplyBatchActionOptions,
} from '@osdk/client';
import { $osdkMetadata } from '../../OntologyMetadata.js';

export namespace runMaturitySnapshot {
  // Represents the definition of the parameters for the action
  export type ParamsDefinition = {
    benchDurationMs: {
      displayName: 'BenchDurationMs';
      multiplicity: false;
      nullable: false;
      type: 'integer';
    };
    canonicalBytesHash: {
      displayName: 'CanonicalBytesHash';
      multiplicity: false;
      nullable: true;
      type: 'string';
    };
    canonicalTargetId: {
      displayName: 'CanonicalTargetId';
      multiplicity: false;
      nullable: true;
      type: 'string';
    };
    createdAt: {
      displayName: 'CreatedAt';
      multiplicity: false;
      nullable: false;
      type: 'timestamp';
    };
    egressPermitted: {
      displayName: 'EgressPermitted';
      multiplicity: false;
      nullable: false;
      type: 'boolean';
    };
    entityId: {
      displayName: 'EntityId';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    executionMode: {
      displayName: 'ExecutionMode';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    governanceStatus: {
      displayName: 'GovernanceStatus';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    invariantsPassed: {
      displayName: 'InvariantsPassed';
      multiplicity: false;
      nullable: true;
      type: 'boolean';
    };
    measuredAt: {
      displayName: 'MeasuredAt';
      multiplicity: false;
      nullable: true;
      type: 'timestamp';
    };
    ontologyVerificationState: {
      displayName: 'OntologyVerificationState';
      multiplicity: false;
      nullable: true;
      type: 'string';
    };
    repositoryAnchorId: {
      displayName: 'RepositoryAnchorId';
      multiplicity: false;
      nullable: true;
      type: 'string';
    };
    snapshotIteration: {
      displayName: 'SnapshotIteration';
      multiplicity: false;
      nullable: false;
      type: 'integer';
    };
    throughputOpsPerSec: {
      displayName: 'ThroughputOpsPerSec';
      multiplicity: false;
      nullable: false;
      type: 'double';
    };
    updatedAt: {
      displayName: 'UpdatedAt';
      multiplicity: false;
      nullable: true;
      type: 'timestamp';
    };
    validationDigest: {
      displayName: 'ValidationDigest';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
  };

  /**
   * Execute a maturity benchmark run, capturing throughput, invariant checks, and canonical-bytes hash for round-trip verification.
   */
  export interface Params {
    readonly benchDurationMs: ActionParam.PrimitiveType<'integer'>;

    readonly canonicalBytesHash?: ActionParam.PrimitiveType<'string'> | null;

    readonly canonicalTargetId?: ActionParam.PrimitiveType<'string'> | null;

    readonly createdAt: ActionParam.PrimitiveType<'timestamp'>;

    readonly egressPermitted: ActionParam.PrimitiveType<'boolean'>;

    readonly entityId: ActionParam.PrimitiveType<'string'>;

    readonly executionMode: ActionParam.PrimitiveType<'string'>;

    readonly governanceStatus: ActionParam.PrimitiveType<'string'>;

    readonly invariantsPassed?: ActionParam.PrimitiveType<'boolean'> | null;

    readonly measuredAt?: ActionParam.PrimitiveType<'timestamp'> | null;

    readonly ontologyVerificationState?: ActionParam.PrimitiveType<'string'> | null;

    readonly repositoryAnchorId?: ActionParam.PrimitiveType<'string'> | null;

    readonly snapshotIteration: ActionParam.PrimitiveType<'integer'>;

    readonly throughputOpsPerSec: ActionParam.PrimitiveType<'double'>;

    readonly updatedAt?: ActionParam.PrimitiveType<'timestamp'> | null;

    readonly validationDigest: ActionParam.PrimitiveType<'string'>;
  }

  // Represents a fqn of the action
  export interface Signatures {
    /**
     * Execute a maturity benchmark run, capturing throughput, invariant checks, and canonical-bytes hash for round-trip verification.
     */
    applyAction<OP extends ApplyActionOptions>(
      args: runMaturitySnapshot.Params,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;

    batchApplyAction<OP extends ApplyBatchActionOptions>(
      args: ReadonlyArray<runMaturitySnapshot.Params>,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;
  }
}

/**
 * Execute a maturity benchmark run, capturing throughput, invariant checks, and canonical-bytes hash for round-trip verification.
 *
 * **Note on null values:** _For optional parameters, explicitly providing a null value instead of undefined
 * can change the behavior of the applied action. If prefills are configured, null prevents them
 * from being applied. If a parameter modifies an object's property, null will clear the data from
 * the object, whereas undefined would not modify that property._
 * @param {ActionParam.PrimitiveType<"integer">} benchDurationMs
 * @param {ActionParam.PrimitiveType<"string">} [canonicalBytesHash]
 * @param {ActionParam.PrimitiveType<"string">} [canonicalTargetId]
 * @param {ActionParam.PrimitiveType<"timestamp">} createdAt
 * @param {ActionParam.PrimitiveType<"boolean">} egressPermitted
 * @param {ActionParam.PrimitiveType<"string">} entityId
 * @param {ActionParam.PrimitiveType<"string">} executionMode
 * @param {ActionParam.PrimitiveType<"string">} governanceStatus
 * @param {ActionParam.PrimitiveType<"boolean">} [invariantsPassed]
 * @param {ActionParam.PrimitiveType<"timestamp">} [measuredAt]
 * @param {ActionParam.PrimitiveType<"string">} [ontologyVerificationState]
 * @param {ActionParam.PrimitiveType<"string">} [repositoryAnchorId]
 * @param {ActionParam.PrimitiveType<"integer">} snapshotIteration
 * @param {ActionParam.PrimitiveType<"double">} throughputOpsPerSec
 * @param {ActionParam.PrimitiveType<"timestamp">} [updatedAt]
 * @param {ActionParam.PrimitiveType<"string">} validationDigest
 */
export interface runMaturitySnapshot extends ActionDefinition<runMaturitySnapshot.Signatures> {
  __DefinitionMetadata?: {
    apiName: 'runMaturitySnapshot';
    description: 'Execute a maturity benchmark run, capturing throughput, invariant checks, and canonical-bytes hash for round-trip verification.';
    displayName: 'Run Maturity Snapshot';
    modifiedEntities: {
      MaturitySnapshot: {
        created: true;
        modified: false;
      };
    };
    parameters: runMaturitySnapshot.ParamsDefinition;
    rid: 'ri.action.run-maturity-snapshot';
    status: 'ACTIVE';
    type: 'action';
    unsanitizedApiName: 'run-maturity-snapshot';

    signatures: runMaturitySnapshot.Signatures;
  };
  apiName: 'runMaturitySnapshot';
  type: 'action';
  unsanitizedApiName: 'run-maturity-snapshot';
  osdkMetadata: typeof $osdkMetadata;
}

export const runMaturitySnapshot: runMaturitySnapshot = {
  apiName: 'runMaturitySnapshot',
  type: 'action',
  unsanitizedApiName: 'run-maturity-snapshot',
  osdkMetadata: $osdkMetadata,
};
