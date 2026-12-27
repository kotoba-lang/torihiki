import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import {
  ABI_SELECTORS,
  ALLOWED_ANVIL_CHAIN_ID,
  DEFAULT_MON_ITO_PROFILE,
  EVENT_SIGNATURES,
  RESERVED_YATAVERSE_PORT,
  STATUS_TO_CODE,
  auditRepositoryHolochainFree,
  computeMonItoOpHash,
  createMonItoAnchorAdapter,
  decodeReceiptLog,
  evaluateCidAuthority,
  keccak256Utf8,
  keccak256Bytes,
  bytesToHex,
  recordReceiptInOsdk,
  topicOf,
  validateMonItoProfile,
} from "./evm-anchor.mts";
import { createDomainOsdkRuntime } from "./runtime.mts";

const osdkDir = import.meta.dirname;
const repoRoot = resolve(osdkDir, "..");

const PINNED_CONTRACT = "0x000000000000000000000000000000000000a4c0";
const MON_DIGEST = "0x1111111111111111111111111111111111111111111111111111111111111111";
const AUTHOR = "0x2222222222222222222222222222222222222222";
const ENTRY_DIGEST = "0x3333333333333333333333333333333333333333333333333333333333333333";
const ALT_ENTRY_DIGEST = "0x5555555555555555555555555555555555555555555555555555555555555555";
const STATE_ROOT = "0x4444444444444444444444444444444444444444444444444444444444444444";
const PINNED_OP_HASH = "0x38ab951521d79acb9c07069bc628865c53f9c57c80dd5e3ad478c8c68d1ec9cf";
const EXPECTED_TYPEHASH = "0x459fadb42dbebcd0950537ce624a93fff90c3df3d65669165bbd0812fbb775cf";
const ANVIL_DEFAULT_ACCOUNT = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

function padWord(hexOrNum: string | number | bigint): string {
  if (typeof hexOrNum === "string") {
    return hexOrNum.replace(/^0x/i, "").toLowerCase().padStart(64, "0");
  }
  return BigInt(hexOrNum).toString(16).padStart(64, "0");
}

async function allocateLoopbackPort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        server.close(() => reject(new Error("Failed to resolve ephemeral loopback port")));
        return;
      }
      const { port } = addr;
      server.close((err) => {
        if (err) reject(err);
        else resolvePort(port);
      });
    });
  });
}

async function rpc<T>(url: string, method: string, params: unknown[] = []): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) {
    throw new Error(`RPC HTTP ${res.status} for ${method}`);
  }
  const body = (await res.json()) as { result?: T; error?: { message?: string; data?: string } };
  if (body.error) {
    throw new Error(`RPC error for ${method}: ${body.error.message ?? "unknown"} (${body.error.data ?? ""})`);
  }
  return body.result as T;
}

async function waitForAnvil(url: string, timeoutMs = 10000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const chainId = await rpc<string>(url, "eth_chainId");
      if (chainId.toLowerCase() === "0x7a69") return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for Anvil 31337 at ${url}`);
}

async function waitForReceipt(url: string, txHash: string, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const receipt = await rpc<{
      contractAddress?: string | null;
      status?: string;
      blockNumber?: string;
      logs?: Array<{ address: string; removed?: boolean; topics: string[]; data: string }>;
    } | null>(url, "eth_getTransactionReceipt", [txHash]);
    if (receipt) return receipt;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Timed out waiting for tx receipt: ${txHash}`);
}

describe("AWAI-4707 Holochain-free audit & MonItoAnchor EVM adapter", () => {
  it("matches standard Keccak-256 vectors, cast opHash, and event topic0 hashes", () => {
    assert.equal(
      keccak256Utf8(""),
      "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470",
    );
    assert.equal(
      bytesToHex(keccak256Bytes(new Uint8Array(32))),
      "0x290decd9548b62a8d60345a988386fc84ba6bc95484008f6362f93160ef3e563",
    );
    assert.equal(
      keccak256Utf8(
        "MonItoOp(uint256 chainId,address contractAddress,bytes32 monDigest,address author,bytes32 entryDigest,bytes32 stateRoot,uint64 sequence)",
      ),
      EXPECTED_TYPEHASH,
    );
    assert.equal(
      computeMonItoOpHash({
        chainId: ALLOWED_ANVIL_CHAIN_ID,
        contractAddress: PINNED_CONTRACT,
        monDigest: MON_DIGEST,
        author: AUTHOR,
        entryDigest: ENTRY_DIGEST,
        stateRoot: STATE_ROOT,
        sequence: 1,
      }),
      PINNED_OP_HASH,
    );
    assert.equal(
      topicOf(EVENT_SIGNATURES.monAnchored),
      "0x8ba36fa1c1e383cc4301ee1abe0952b7304fc442312a422a14ff823d6083798c",
    );
    assert.equal(
      topicOf(EVENT_SIGNATURES.receiptRecorded),
      "0x6cce08365bde599305de40ffb44d89cd568c88ba27ae05027b1db770a69e2c4a",
    );
    assert.equal(
      topicOf(EVENT_SIGNATURES.receiptReplayIgnored),
      "0xa3d590bce03b0d970634d86d2ab6291a555504a11a98ad9d0922f3b508e475d9",
    );
    assert.equal(
      topicOf(EVENT_SIGNATURES.receiptStatusUpdated),
      "0x7f6f62cdf512e8dba4f3bdc8d607063fc6cb4d708ce67762cd37bc6fc2321657",
    );
  });

  it("fails closed on unsafe profiles and forbids CID-derived authority", () => {
    assert.equal(validateMonItoProfile(DEFAULT_MON_ITO_PROFILE).ok, true);
    assert.deepEqual(validateMonItoProfile({ holochainDependency: true }), {
      ok: false,
      reason: "holochain-dependency-forbidden",
    });
    assert.deepEqual(validateMonItoProfile({ authorityFromCidAllowed: true }), {
      ok: false,
      reason: "authority-from-cid-forbidden",
    });
    assert.deepEqual(validateMonItoProfile({ realMoneyEnabled: true }), {
      ok: false,
      reason: "real-money-forbidden",
    });
    assert.deepEqual(validateMonItoProfile({ mainnetAllowed: true }), {
      ok: false,
      reason: "mainnet-forbidden",
    });
    for (const badChain of [1, 8453, 42161, 261030]) {
      assert.deepEqual(validateMonItoProfile({ chainId: badChain }), {
        ok: false,
        reason: "chain-id-forbidden",
      });
    }
    assert.deepEqual(validateMonItoProfile({ rpcUrl: "https://mainnet.example/rpc" }), {
      ok: false,
      reason: "rpc-not-loopback",
    });
    assert.deepEqual(validateMonItoProfile({ rpcUrl: `http://127.0.0.1:${RESERVED_YATAVERSE_PORT}` }), {
      ok: false,
      reason: "reserved-port-forbidden",
    });

    const cidAuth = evaluateCidAuthority(MON_DIGEST);
    assert.equal(cidAuth.authorized, false);
    assert.equal(cidAuth.authorityFromCidAllowed, false);
    assert.equal(cidAuth.reason, "authority-from-cid-forbidden");
  });

  it("enforces write-once anchoring, opHash idempotency, conflict rejection, and terminal status", () => {
    const adapter = createMonItoAnchorAdapter();
    assert.equal(adapter.anchorMon({ monDigest: MON_DIGEST, author: AUTHOR, blockHeight: 1 }).anchored, true);
    assert.equal(adapter.anchorMon({ monDigest: MON_DIGEST, author: AUTHOR }).anchored, false);

    const first = adapter.recordReceipt({
      monDigest: MON_DIGEST,
      opHash: PINNED_OP_HASH,
      author: AUTHOR,
      entryDigest: ENTRY_DIGEST,
      stateRoot: STATE_ROOT,
      status: "pending",
      blockHeight: 2,
    });
    assert.equal(first.applied, true);
    assert.equal(adapter.receiptCount(), 1);

    const finalized = adapter.updateReceiptStatus(PINNED_OP_HASH, "finalized");
    assert.equal(finalized.updated, true);
    assert.equal(adapter.updateReceiptStatus(PINNED_OP_HASH, "finalized").updated, false);
    assert.equal(adapter.updateReceiptStatus(PINNED_OP_HASH, "pending").reason, "receipt-already-terminal");

    const replay = adapter.recordReceipt({
      monDigest: MON_DIGEST,
      opHash: PINNED_OP_HASH,
      author: AUTHOR,
      entryDigest: ENTRY_DIGEST,
      stateRoot: STATE_ROOT,
      status: "pending",
    });
    assert.equal(replay.applied, false);
    assert.equal(replay.replay, true);
    assert.equal(replay.status, "finalized");
    assert.equal(adapter.receiptCount(), 1);

    const conflict = adapter.recordReceipt({
      monDigest: MON_DIGEST,
      opHash: PINNED_OP_HASH,
      author: AUTHOR,
      entryDigest: ALT_ENTRY_DIGEST,
      stateRoot: STATE_ROOT,
    });
    assert.equal(conflict.applied, false);
    assert.equal(conflict.reason, "op-hash-conflict");

    const runtime = createDomainOsdkRuntime();
    const ok = recordReceiptInOsdk(runtime, finalized.receipt!, "2026-12-27T00:00:00.000Z");
    assert.equal(ok.dryRun.ok, true);
    assert.equal(ok.executed?.ok, true);
    assert.equal(ok.executed?.record?.notionalAmount, 0);
    assert.equal(ok.executed?.record?.egressPermitted, false);
    assert.equal(ok.executed?.record?.verified, true);
    assert.equal(runtime.listObjects("BridgeSettlement").length, 1);

    const dup = recordReceiptInOsdk(runtime, finalized.receipt!, "2026-12-27T00:00:00.000Z");
    assert.equal(dup.dryRun.ok, false);
  });

  it("audits torihiki manifests and EVM/OSDK sources as Holochain-free", () => {
    const report = auditRepositoryHolochainFree(repoRoot);
    assert.ok(report.filesScanned >= 8);
    assert.equal(report.holochainDependency, false, JSON.stringify(report.matches));
    assert.deepEqual(report.matches, []);
  });

  it("executes live end-to-end against loopback anvil (chainId 31337)", async (t) => {
    const artifactPath = join(repoRoot, "contracts/out/MonItoAnchorAdapter.sol/MonItoAnchorAdapter.json");
    if (!existsSync(artifactPath)) {
      t.skip("Run `cd contracts && forge build` before live Anvil 31337 test");
      return;
    }

    const artifact = JSON.parse(readFileSync(artifactPath, "utf8")) as {
      bytecode: { object: string };
    };
    const deployBytecode = artifact.bytecode.object;
    assert.ok(deployBytecode.startsWith("0x") && deployBytecode.length > 4);

    const port = await allocateLoopbackPort();
    assert.notEqual(port, RESERVED_YATAVERSE_PORT);
    const rpcUrl = `http://127.0.0.1:${port}`;
    const child = spawn("anvil", ["--host", "127.0.0.1", "--port", String(port), "--chain-id", "31337", "--silent"], {
      stdio: "ignore",
    });

    try {
      await waitForAnvil(rpcUrl);

      const deployTx = await rpc<string>(rpcUrl, "eth_sendTransaction", [
        { from: ANVIL_DEFAULT_ACCOUNT, data: deployBytecode },
      ]);
      const deployReceipt = await waitForReceipt(rpcUrl, deployTx);
      assert.equal(deployReceipt.status, "0x1");
      const contractAddress = deployReceipt.contractAddress!;
      assert.ok(contractAddress);

      // profile() => (false, false, false, false, 31337)
      const profileRaw = await rpc<string>(rpcUrl, "eth_call", [
        { to: contractAddress, data: ABI_SELECTORS.profile },
        "latest",
      ]);
      const profileBody = profileRaw.replace(/^0x/i, "");
      assert.equal(BigInt(`0x${profileBody.slice(0, 64)}`), 0n);
      assert.equal(BigInt(`0x${profileBody.slice(64, 128)}`), 0n);
      assert.equal(BigInt(`0x${profileBody.slice(128, 192)}`), 0n);
      assert.equal(BigInt(`0x${profileBody.slice(192, 256)}`), 0n);
      assert.equal(BigInt(`0x${profileBody.slice(256, 320)}`), 31337n);

      // authorityFromCid(monDigest) => false
      const authCidRaw = await rpc<string>(rpcUrl, "eth_call", [
        { to: contractAddress, data: `${ABI_SELECTORS.authorityFromCid}${padWord(MON_DIGEST)}` },
        "latest",
      ]);
      assert.equal(BigInt(authCidRaw), 0n);

      // anchorMon(monDigest)
      const anchorTx = await rpc<string>(rpcUrl, "eth_sendTransaction", [
        { from: ANVIL_DEFAULT_ACCOUNT, to: contractAddress, data: `${ABI_SELECTORS.anchorMon}${padWord(MON_DIGEST)}` },
      ]);
      assert.equal((await waitForReceipt(rpcUrl, anchorTx)).status, "0x1");

      // computeOpHash matches local JS/TS computation on live EVM
      const localOpHash = computeMonItoOpHash({
        chainId: ALLOWED_ANVIL_CHAIN_ID,
        contractAddress,
        monDigest: MON_DIGEST,
        author: AUTHOR,
        entryDigest: ENTRY_DIGEST,
        stateRoot: STATE_ROOT,
        sequence: 1,
      });
      const chainOpHash = await rpc<string>(rpcUrl, "eth_call", [
        {
          to: contractAddress,
          data: `${ABI_SELECTORS.computeOpHash}${padWord(MON_DIGEST)}${padWord(AUTHOR)}${padWord(ENTRY_DIGEST)}${padWord(STATE_ROOT)}${padWord(1)}`,
        },
        "latest",
      ]);
      assert.equal(chainOpHash.toLowerCase(), localOpHash.toLowerCase());

      // recordReceipt(Pending)
      const recordData = `${ABI_SELECTORS.recordReceipt}${padWord(MON_DIGEST)}${padWord(localOpHash)}${padWord(AUTHOR)}${padWord(ENTRY_DIGEST)}${padWord(STATE_ROOT)}${padWord(STATUS_TO_CODE.pending)}`;
      const recTx = await rpc<string>(rpcUrl, "eth_sendTransaction", [
        { from: ANVIL_DEFAULT_ACCOUNT, to: contractAddress, data: recordData },
      ]);
      const recReceipt = await waitForReceipt(rpcUrl, recTx);
      assert.equal(recReceipt.status, "0x1");

      // Replay exact same recordReceipt => succeeds idempotently, emits ReplayIgnored, receiptCount stays 1
      const replayTx = await rpc<string>(rpcUrl, "eth_sendTransaction", [
        { from: ANVIL_DEFAULT_ACCOUNT, to: contractAddress, data: recordData },
      ]);
      const replayReceipt = await waitForReceipt(rpcUrl, replayTx);
      assert.equal(replayReceipt.status, "0x1");
      assert.equal(replayReceipt.logs?.[0]?.topics[0]?.toLowerCase(), topicOf(EVENT_SIGNATURES.receiptReplayIgnored));
      const countRaw = await rpc<string>(rpcUrl, "eth_call", [
        { to: contractAddress, data: ABI_SELECTORS.receiptCount },
        "latest",
      ]);
      assert.equal(BigInt(countRaw), 1n);

      // updateReceiptStatus(Finalized) emits ItoReceiptStatusUpdated
      const updTx = await rpc<string>(rpcUrl, "eth_sendTransaction", [
        {
          from: ANVIL_DEFAULT_ACCOUNT,
          to: contractAddress,
          data: `${ABI_SELECTORS.updateReceiptStatus}${padWord(localOpHash)}${padWord(STATUS_TO_CODE.finalized)}`,
        },
      ]);
      const updReceipt = await waitForReceipt(rpcUrl, updTx);
      assert.equal(updReceipt.status, "0x1");
      assert.equal(updReceipt.logs?.[0]?.topics[0]?.toLowerCase(), topicOf(EVENT_SIGNATURES.receiptStatusUpdated));

      // Decode live ItoReceiptRecorded log via eth_getLogs
      const logs = await rpc<Array<{ address: string; removed?: boolean; topics: string[]; data: string }>>(
        rpcUrl,
        "eth_getLogs",
        [
          {
            address: contractAddress,
            fromBlock: "0x0",
            toBlock: "latest",
            topics: [topicOf(EVENT_SIGNATURES.receiptRecorded), localOpHash],
          },
        ],
      );
      assert.equal(logs.length, 1);
      const decoded = decodeReceiptLog(contractAddress, logs[0]!, ALLOWED_ANVIL_CHAIN_ID);
      assert.ok(decoded);
      assert.equal(decoded.opHash, localOpHash);
      assert.equal(decoded.status, "pending");
      assert.equal(decoded.holochainDependency, false);
      assert.equal(decoded.realMoneyEnabled, false);

      // Persist finalized view into OSDK BridgeSettlement (VALIDATE_ONLY -> VALIDATE_AND_EXECUTE)
      const runtime = createDomainOsdkRuntime();
      const osdkOut = recordReceiptInOsdk(
        runtime,
        { ...decoded, status: "finalized" },
        "2026-12-27T00:00:00.000Z",
      );
      assert.equal(osdkOut.dryRun.ok, true);
      assert.equal(osdkOut.executed?.ok, true);
      assert.equal(osdkOut.executed?.record?.verified, true);
      assert.equal(osdkOut.executed?.record?.notionalAmount, 0);
      assert.equal(osdkOut.executed?.record?.egressPermitted, false);
    } finally {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
        await new Promise((r) => child.once("exit", r));
      }
    }
  });
});
