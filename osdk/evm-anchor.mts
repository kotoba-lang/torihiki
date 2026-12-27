import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { BridgeSettlement } from "./sdk/dist/ontology/objects/BridgeSettlement.js";
import { computeValidationDigest, type OsdkActionResult, createDomainOsdkRuntime } from "./runtime.mts";

export const ALLOWED_ANVIL_CHAIN_ID = 31337 as const;
export const RESERVED_YATAVERSE_PORT = 8788 as const;
export const MAX_SAFE_I53 = 9007199254740991 as const;

export const RECEIPT_STATUSES = ["pending", "rejected", "reverted", "finalized"] as const;
export type AnchorReceiptStatus = (typeof RECEIPT_STATUSES)[number];

export const TERMINAL_STATUSES = new Set<AnchorReceiptStatus>(["rejected", "reverted", "finalized"]);

export const STATUS_TO_CODE = {
  pending: 0,
  rejected: 1,
  reverted: 2,
  finalized: 3,
} as const satisfies Record<AnchorReceiptStatus, number>;

export const CODE_TO_STATUS: Readonly<Record<number, AnchorReceiptStatus>> = {
  0: "pending",
  1: "rejected",
  2: "reverted",
  3: "finalized",
};

export const OP_HASH_TYPE =
  "MonItoOp(uint256 chainId,address contractAddress,bytes32 monDigest,address author,bytes32 entryDigest,bytes32 stateRoot,uint64 sequence)" as const;

export const EVENT_SIGNATURES = {
  monAnchored: "MonAnchored(bytes32,address,uint256)",
  receiptRecorded: "ItoReceiptRecorded(bytes32,bytes32,address,bytes32,bytes32,uint8,uint256)",
  receiptReplayIgnored: "ItoReceiptReplayIgnored(bytes32,bytes32,uint8)",
  receiptStatusUpdated: "ItoReceiptStatusUpdated(bytes32,bytes32,uint8,uint8)",
} as const;

export const ABI_SELECTORS = {
  anchorMon: "0x7af2f0ac",
  recordReceipt: "0xe9b77ea4",
  updateReceiptStatus: "0x67a8f967",
  computeOpHash: "0x51298f21",
  profile: "0xab60636c",
  authorityFromCid: "0xad5c1447",
  receiptCount: "0x7f038f3c",
  monCount: "0x73302342",
  getReceipt: "0xfcecbb61",
} as const;

export interface MonItoProfile {
  readonly profileId: string;
  readonly holochainDependency: boolean;
  readonly authorityFromCidAllowed: boolean;
  readonly realMoneyEnabled: boolean;
  readonly mainnetAllowed: boolean;
  readonly requiresOwnerFor: readonly string[];
  readonly chainId: number;
  readonly rpcUrl: string;
}

export const DEFAULT_MON_ITO_PROFILE: MonItoProfile = {
  profileId: "awai-l1-evm-anvil-31337-test-only",
  holochainDependency: false,
  authorityFromCidAllowed: false,
  realMoneyEnabled: false,
  mainnetAllowed: false,
  requiresOwnerFor: ["mainnet", "real-funds", "validator-genesis"],
  chainId: ALLOWED_ANVIL_CHAIN_ID,
  rpcUrl: "http://127.0.0.1:8545",
};

// ── Pure BigInt Keccak-256 (original Ethereum 0x01 padding, zero deps) ─────────

const MASK_64 = (1n << 64n) - 1n;
const RATE_BYTES = 136;

const RHO_OFFSETS = [
  0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14,
] as const;

const PI_INDEX = [
  0, 6, 12, 18, 24, 3, 9, 10, 16, 22, 1, 7, 13, 19, 20, 4, 5, 11, 17, 23, 2, 8, 14, 15, 21,
] as const;

const ROUND_CONSTANTS = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
] as const;

function rotl64(x: bigint, n: number): bigint {
  const shift = BigInt(n % 64);
  if (shift === 0n) return x & MASK_64;
  return ((x << shift) | (x >> (64n - shift))) & MASK_64;
}

function keccakF(state: bigint[]): void {
  const c = new Array<bigint>(5);
  const d = new Array<bigint>(5);
  const b = new Array<bigint>(25);

  for (const rc of ROUND_CONSTANTS) {
    for (let x = 0; x < 5; x++) {
      c[x] = state[x]! ^ state[x + 5]! ^ state[x + 10]! ^ state[x + 15]! ^ state[x + 20]!;
    }
    for (let x = 0; x < 5; x++) {
      d[x] = c[(x + 4) % 5]! ^ rotl64(c[(x + 1) % 5]!, 1);
    }
    for (let i = 0; i < 25; i++) {
      state[i] = state[i]! ^ d[i % 5]!;
    }
    for (let i = 0; i < 25; i++) {
      const src = PI_INDEX[i]!;
      b[i] = rotl64(state[src]!, RHO_OFFSETS[src]!);
    }
    for (let y = 0; y < 5; y++) {
      const row = 5 * y;
      for (let x = 0; x < 5; x++) {
        state[row + x] = b[row + x]! ^ ((~b[row + ((x + 1) % 5)]! & MASK_64) & b[row + ((x + 2) % 5)]!);
      }
    }
    state[0] = state[0]! ^ rc;
  }
}

export function keccak256Bytes(input: Uint8Array): Uint8Array {
  const padLen = RATE_BYTES - (input.length % RATE_BYTES);
  const padded = new Uint8Array(input.length + padLen);
  padded.set(input);
  if (padLen === 1) {
    padded[input.length] = 0x81;
  } else {
    padded[input.length] = 0x01;
    padded[padded.length - 1] = 0x80;
  }

  const state = new Array<bigint>(25).fill(0n);
  for (let off = 0; off < padded.length; off += RATE_BYTES) {
    for (let i = 0; i < 17; i++) {
      let lane = 0n;
      for (let k = 0; k < 8; k++) {
        lane |= BigInt(padded[off + i * 8 + k]!) << BigInt(k * 8);
      }
      state[i] = state[i]! ^ lane;
    }
    keccakF(state);
  }

  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    const lane = state[Math.floor(i / 8)]!;
    const shift = BigInt((i % 8) * 8);
    out[i] = Number((lane >> shift) & 0xffn);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const b of bytes) {
    hex += b.toString(16).padStart(2, "0");
  }
  return `0x${hex}`;
}

export function hexToBytes(value: string): Uint8Array {
  const clean = value.replace(/^0x/i, "");
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    throw new Error(`Invalid hex string: ${value}`);
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function keccak256Hex(input: Uint8Array): string {
  return bytesToHex(keccak256Bytes(input));
}

export function keccak256Utf8(text: string): string {
  return keccak256Hex(new TextEncoder().encode(text));
}

export function topicOf(signature: string): string {
  return keccak256Utf8(signature);
}

// ── Validation & Fail-Closed Guards ──────────────────────────────────────────

function isLoopbackRpc(rpcUrl: string): { ok: true } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rpcUrl);
  } catch {
    return { ok: false, reason: "rpc-not-loopback" };
  }
  if (parsed.protocol !== "http:") {
    return { ok: false, reason: "rpc-not-loopback" };
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1" && host !== "[::1]") {
    return { ok: false, reason: "rpc-not-loopback" };
  }
  const port = parsed.port ? Number.parseInt(parsed.port, 10) : 80;
  if (port === RESERVED_YATAVERSE_PORT) {
    return { ok: false, reason: "reserved-port-forbidden" };
  }
  return { ok: true };
}

export function validateMonItoProfile(
  profile: Partial<MonItoProfile> = {},
): { ok: true; profile: MonItoProfile } | { ok: false; reason: string } {
  const merged: MonItoProfile = { ...DEFAULT_MON_ITO_PROFILE, ...profile };
  if (merged.holochainDependency !== false) {
    return { ok: false, reason: "holochain-dependency-forbidden" };
  }
  if (merged.authorityFromCidAllowed !== false) {
    return { ok: false, reason: "authority-from-cid-forbidden" };
  }
  if (merged.realMoneyEnabled !== false) {
    return { ok: false, reason: "real-money-forbidden" };
  }
  if (merged.mainnetAllowed !== false) {
    return { ok: false, reason: "mainnet-forbidden" };
  }
  if (merged.chainId !== ALLOWED_ANVIL_CHAIN_ID) {
    return { ok: false, reason: "chain-id-forbidden" };
  }
  const rpcCheck = isLoopbackRpc(merged.rpcUrl);
  if (!rpcCheck.ok) {
    return { ok: false, reason: rpcCheck.reason };
  }
  return { ok: true, profile: merged };
}

export function evaluateCidAuthority(cidOrDigest: string) {
  return {
    authorized: false as const,
    authorityFromCidAllowed: false as const,
    reason: "authority-from-cid-forbidden" as const,
    cid: cidOrDigest,
  };
}

function normalizeBytes32(value: string): string | undefined {
  const clean = value.replace(/^0x/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) return undefined;
  return `0x${clean}`;
}

function normalizeAddress(value: string): string | undefined {
  const clean = value.replace(/^0x/i, "").toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(clean)) return undefined;
  return `0x${clean}`;
}

function isNonZeroHex(hex: string): boolean {
  return /[1-9a-f]/i.test(hex.replace(/^0x/i, ""));
}

function uint256Word(value: bigint | number): Uint8Array {
  const v = typeof value === "bigint" ? value : BigInt(value);
  if (v < 0n || v >= 1n << 256n) {
    throw new Error(`uint256 out of bounds: ${v.toString()}`);
  }
  const out = new Uint8Array(32);
  let cur = v;
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(cur & 0xffn);
    cur >>= 8n;
  }
  return out;
}

function addressWord(address: string): Uint8Array {
  const norm = normalizeAddress(address);
  if (!norm) throw new Error(`Invalid 20-byte address: ${address}`);
  const out = new Uint8Array(32);
  out.set(hexToBytes(norm), 12);
  return out;
}

function bytes32Word(value: string): Uint8Array {
  const norm = normalizeBytes32(value);
  if (!norm) throw new Error(`Invalid 32-byte digest: ${value}`);
  return hexToBytes(norm);
}

export interface OpHashInput {
  readonly chainId: number;
  readonly contractAddress: string;
  readonly monDigest: string;
  readonly author: string;
  readonly entryDigest: string;
  readonly stateRoot: string;
  readonly sequence: number | bigint;
}

export function computeMonItoOpHash(input: OpHashInput): string {
  const encoded = new Uint8Array(32 * 8);
  encoded.set(hexToBytes(keccak256Utf8(OP_HASH_TYPE)), 0);
  encoded.set(uint256Word(input.chainId), 32);
  encoded.set(addressWord(input.contractAddress), 64);
  encoded.set(bytes32Word(input.monDigest), 96);
  encoded.set(addressWord(input.author), 128);
  encoded.set(bytes32Word(input.entryDigest), 160);
  encoded.set(bytes32Word(input.stateRoot), 192);
  encoded.set(uint256Word(input.sequence), 224);
  return keccak256Hex(encoded);
}

// ── Stateful Receipt & Anchor Adapter ────────────────────────────────────────

export interface MonAnchorRecord {
  readonly monDigest: string;
  readonly author: string;
  readonly anchoredAtBlock: number;
}

export interface MonItoReceiptRecord {
  readonly monDigest: string;
  readonly opHash: string;
  readonly author: string;
  readonly entryDigest: string;
  readonly stateRoot: string;
  readonly status: AnchorReceiptStatus;
  readonly chainId: number;
  readonly blockHeight: number;
  readonly holochainDependency: false;
  readonly authorityFromCidAllowed: false;
  readonly realMoneyEnabled: false;
  readonly mainnetAllowed: false;
}

export interface EvmLogInput {
  readonly address: string;
  readonly removed?: boolean;
  readonly topics: readonly string[];
  readonly data: string;
}

export function decodeReceiptLog(
  contractAddress: string,
  log: EvmLogInput,
  chainId: number = ALLOWED_ANVIL_CHAIN_ID,
): MonItoReceiptRecord | undefined {
  const wantContract = normalizeAddress(contractAddress);
  const gotContract = normalizeAddress(log.address);
  if (!wantContract || wantContract !== gotContract) return undefined;
  if (log.removed === true) return undefined;
  if (log.topics.length < 4) return undefined;
  if (log.topics[0]?.toLowerCase() !== topicOf(EVENT_SIGNATURES.receiptRecorded)) return undefined;

  const dataClean = log.data.replace(/^0x/i, "").toLowerCase();
  if (dataClean.length !== 256 || !/^[0-9a-f]{256}$/.test(dataClean)) return undefined;

  const opHash = normalizeBytes32(log.topics[1]!);
  const monDigest = normalizeBytes32(log.topics[2]!);
  const authorTopic = log.topics[3]!.replace(/^0x/i, "").toLowerCase();
  if (!/^0{24}[0-9a-f]{40}$/.test(authorTopic)) return undefined;
  const author = `0x${authorTopic.slice(24)}`;
  const entryDigest = normalizeBytes32(dataClean.slice(0, 64));
  const stateRoot = normalizeBytes32(dataClean.slice(64, 128));
  const statusWord = BigInt(`0x${dataClean.slice(128, 192)}`);
  const blockWord = BigInt(`0x${dataClean.slice(192, 256)}`);

  if (!opHash || !monDigest || !entryDigest || !stateRoot) return undefined;
  if (!isNonZeroHex(opHash) || !isNonZeroHex(monDigest) || !isNonZeroHex(author)) return undefined;
  if (!isNonZeroHex(entryDigest) || !isNonZeroHex(stateRoot)) return undefined;
  if (statusWord > 3n) return undefined;
  const status = CODE_TO_STATUS[Number(statusWord)];
  if (!status) return undefined;
  if (blockWord > BigInt(MAX_SAFE_I53)) return undefined;

  return {
    monDigest,
    opHash,
    author,
    entryDigest,
    stateRoot,
    status,
    chainId,
    blockHeight: Number(blockWord),
    holochainDependency: false,
    authorityFromCidAllowed: false,
    realMoneyEnabled: false,
    mainnetAllowed: false,
  };
}

export function createMonItoAnchorAdapter(profile: Partial<MonItoProfile> = {}) {
  const checked = validateMonItoProfile(profile);
  if (!checked.ok) {
    throw new Error(`Invalid MonItoAnchor profile: ${checked.reason}`);
  }
  const activeProfile = checked.profile;
  const mons = new Map<string, MonAnchorRecord>();
  const receipts = new Map<string, MonItoReceiptRecord>();

  function anchorMon(input: { monDigest: string; author: string; blockHeight?: number }) {
    const monDigest = normalizeBytes32(input.monDigest);
    const author = normalizeAddress(input.author);
    const blockHeight = input.blockHeight ?? 0;
    if (!monDigest || !isNonZeroHex(monDigest)) return { anchored: false as const, reason: "bad-mon-digest" };
    if (!author || !isNonZeroHex(author)) return { anchored: false as const, reason: "bad-author" };
    if (!Number.isInteger(blockHeight) || blockHeight < 0 || blockHeight > MAX_SAFE_I53) {
      return { anchored: false as const, reason: "bad-block-height" };
    }
    if (mons.has(monDigest)) return { anchored: false as const, reason: "mon-already-anchored" };
    const record: MonAnchorRecord = { monDigest, author, anchoredAtBlock: blockHeight };
    mons.set(monDigest, record);
    return { anchored: true as const, mon: record };
  }

  function recordReceipt(input: {
    monDigest: string;
    opHash: string;
    author: string;
    entryDigest: string;
    stateRoot: string;
    status?: AnchorReceiptStatus;
    blockHeight?: number;
  }) {
    const monDigest = normalizeBytes32(input.monDigest);
    const opHash = normalizeBytes32(input.opHash);
    const entryDigest = normalizeBytes32(input.entryDigest);
    const stateRoot = normalizeBytes32(input.stateRoot);
    const author = normalizeAddress(input.author);
    const status = input.status ?? "pending";
    const blockHeight = input.blockHeight ?? 0;

    if (
      !monDigest ||
      !opHash ||
      !entryDigest ||
      !stateRoot ||
      !isNonZeroHex(monDigest) ||
      !isNonZeroHex(opHash) ||
      !isNonZeroHex(entryDigest) ||
      !isNonZeroHex(stateRoot)
    ) {
      return { applied: false as const, replay: false as const, reason: "bad-digest" };
    }
    if (!author || !isNonZeroHex(author)) {
      return { applied: false as const, replay: false as const, reason: "bad-author" };
    }
    if (!RECEIPT_STATUSES.includes(status)) {
      return { applied: false as const, replay: false as const, reason: "bad-status" };
    }
    if (!Number.isInteger(blockHeight) || blockHeight < 0 || blockHeight > MAX_SAFE_I53) {
      return { applied: false as const, replay: false as const, reason: "bad-block-height" };
    }
    if (!mons.has(monDigest)) {
      return { applied: false as const, replay: false as const, reason: "mon-not-anchored" };
    }

    const existing = receipts.get(opHash);
    if (existing) {
      if (
        existing.monDigest === monDigest &&
        existing.author === author &&
        existing.entryDigest === entryDigest &&
        existing.stateRoot === stateRoot
      ) {
        return { applied: false as const, replay: true as const, status: existing.status, receipt: existing };
      }
      return { applied: false as const, replay: false as const, reason: "op-hash-conflict" };
    }

    const receipt: MonItoReceiptRecord = {
      monDigest,
      opHash,
      author,
      entryDigest,
      stateRoot,
      status,
      chainId: activeProfile.chainId,
      blockHeight,
      holochainDependency: false,
      authorityFromCidAllowed: false,
      realMoneyEnabled: false,
      mainnetAllowed: false,
    };
    receipts.set(opHash, receipt);
    return { applied: true as const, replay: false as const, status, receipt };
  }

  function updateReceiptStatus(opHashInput: string, nextStatus: AnchorReceiptStatus) {
    const opHash = normalizeBytes32(opHashInput);
    if (!opHash) return { updated: false as const, reason: "bad-op-hash" };
    if (!RECEIPT_STATUSES.includes(nextStatus)) return { updated: false as const, reason: "bad-status" };
    const existing = receipts.get(opHash);
    if (!existing) return { updated: false as const, reason: "receipt-not-found" };
    if (existing.status === nextStatus) {
      return { updated: false as const, status: existing.status, receipt: existing };
    }
    if (TERMINAL_STATUSES.has(existing.status)) {
      return { updated: false as const, status: existing.status, reason: "receipt-already-terminal" };
    }
    const updated: MonItoReceiptRecord = { ...existing, status: nextStatus };
    receipts.set(opHash, updated);
    return { updated: true as const, status: nextStatus, receipt: updated };
  }

  return {
    profile: activeProfile,
    anchorMon,
    recordReceipt,
    updateReceiptStatus,
    decodeReceiptLog: (contractAddress: string, log: EvmLogInput) =>
      decodeReceiptLog(contractAddress, log, activeProfile.chainId),
    getMon: (monDigest: string) => mons.get(normalizeBytes32(monDigest) ?? ""),
    getReceipt: (opHash: string) => receipts.get(normalizeBytes32(opHash) ?? ""),
    listReceipts: () => Array.from(receipts.values()),
    monCount: () => mons.size,
    receiptCount: () => receipts.size,
  };
}

// ── BridgeSettlement OSDK Projection (VALIDATE_ONLY -> VALIDATE_AND_EXECUTE) ─

export type BridgeSettlementProjection = Pick<
  BridgeSettlement.Props,
  | "entityId"
  | "bridgeType"
  | "sourceChain"
  | "targetChain"
  | "notionalAmount"
  | "verified"
  | "egressPermitted"
  | "governanceStatus"
  | "executionMode"
  | "validationDigest"
  | "createdAt"
>;

export function projectReceiptToBridgeSettlement(
  receipt: MonItoReceiptRecord,
  createdAt: string,
): Record<string, unknown> & BridgeSettlementProjection {
  const base: Record<string, unknown> = {
    entityId: `mon-ito-anchor:${receipt.opHash}`,
    bridgeType: "kotoba-awai-l1-evm-anchor",
    sourceChain: "awai-l1-kotoba",
    targetChain: `evm-anvil-${receipt.chainId}`,
    notionalAmount: 0,
    verified: receipt.status === "finalized",
    egressPermitted: false,
    governanceStatus: receipt.status === "finalized" ? "passed" : "recorded",
    createdAt,
  };
  const validationDigest = computeValidationDigest(base);
  return {
    ...base,
    executionMode: "VALIDATE_ONLY",
    validationDigest,
  } as Record<string, unknown> & BridgeSettlementProjection;
}

export function recordReceiptInOsdk(
  runtime: ReturnType<typeof createDomainOsdkRuntime>,
  receipt: MonItoReceiptRecord,
  createdAt: string,
): { dryRun: OsdkActionResult; executed?: OsdkActionResult } {
  const payload = projectReceiptToBridgeSettlement(receipt, createdAt);
  const dryRun = runtime.executeAction("settle-bridge", "VALIDATE_ONLY", payload);
  if (!dryRun.ok) {
    return { dryRun };
  }
  const executed = runtime.executeAction("settle-bridge", "VALIDATE_AND_EXECUTE", {
    ...payload,
    executionMode: "VALIDATE_AND_EXECUTE",
  });
  return { dryRun, executed };
}

// ── Programmatic Holochain-Free Repository Audit ─────────────────────────────

export interface HolochainAuditMatch {
  readonly file: string;
  readonly line: number;
  readonly text: string;
}

export interface HolochainAuditReport {
  readonly holochainDependency: boolean;
  readonly filesScanned: number;
  readonly matches: readonly HolochainAuditMatch[];
}

const MANIFEST_HOLOCHAIN_RE =
  /\b(holochain|lair[-_ ]?keystore|kitsune|zome|happ|conductor|holo-?host|hdi|hdk)\b|dna\.yaml|hc_/i;

const SOURCE_HOLOCHAIN_RE =
  /(?:import|require|from|use)\b[^\n]*holochain|io\.github\.holochain|@holochain\/|holochain_(?!dependency\b)|\b(lair[-_ ]?keystore|kitsune|zome|happ|conductor|holo-?host|hdi|hdk)\b|dna\.yaml|hc_|(?:holochain[-_]?dependency|HOLOCHAIN_DEPENDENCY)\s*[:=]\s*true/i;

function listFilesIfExists(dirPath: string): string[] {
  if (!existsSync(dirPath)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const full = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesIfExists(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out.sort();
}

export function auditRepositoryHolochainFree(repoRoot: string): HolochainAuditReport {
  const manifestTargets = [
    "deps.edn",
    "nbb.edn",
    "package.json",
    "osdk/package.json",
    "contracts/foundry.toml",
  ].filter((rel) => existsSync(join(repoRoot, rel)));

  const sourceTargets = [
    ...listFilesIfExists(join(repoRoot, "contracts/src")).map((p) => p.slice(repoRoot.length + 1)),
    ...listFilesIfExists(join(repoRoot, "src/torihiki/evm")).map((p) => p.slice(repoRoot.length + 1)),
    ...["src/torihiki/evm.cljk", "osdk/ontology.mts"].filter((rel) => existsSync(join(repoRoot, rel))),
  ];

  const uniqueSources = Array.from(new Set(sourceTargets)).sort();
  const matches: HolochainAuditMatch[] = [];

  for (const rel of manifestTargets) {
    const lines = readFileSync(join(repoRoot, rel), "utf8").split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i]!;
      if (MANIFEST_HOLOCHAIN_RE.test(text)) {
        matches.push({ file: rel, line: i + 1, text: text.trim() });
      }
    }
  }

  for (const rel of uniqueSources) {
    const lines = readFileSync(join(repoRoot, rel), "utf8").split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i]!;
      if (SOURCE_HOLOCHAIN_RE.test(text)) {
        matches.push({ file: rel, line: i + 1, text: text.trim() });
      }
    }
  }

  return {
    holochainDependency: matches.length > 0,
    filesScanned: manifestTargets.length + uniqueSources.length,
    matches,
  };
}
