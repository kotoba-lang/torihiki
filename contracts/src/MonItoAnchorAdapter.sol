// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

/// @title MonItoAnchorAdapter
/// @notice Holochain-free Kotoba + Awai L1 <-> EVM-compatible receipt/anchor adapter (AWAI-4707).
///
/// Mirrors the `MonItoAnchor` contract profile for loopback Anvil (chain ID 31337) verification:
/// - Zero Holochain runtime/wire dependency (`HOLOCHAIN_DEPENDENCY = false`).
/// - Immutable `monDigest` anchoring (write-once).
/// - `opHash` idempotency and replay protection: exact replays are ignored without mutating
///   status or counters; conflicting payloads reusing the same `opHash` revert fail-closed.
/// - Receipt status lifecycle: `Pending -> Rejected | Reverted | Finalized` (terminal states
///   are immutable).
/// - Strict safety boundary: `AUTHORITY_FROM_CID_ALLOWED = false` (Data != Authority),
///   `REAL_MONEY_ENABLED = false` (payable calls revert), and `MAINNET_ALLOWED = false`
///   (non-31337 chains revert on deploy and mutation).
contract MonItoAnchorAdapter {
    // ── safety profile constants ───────────────────────────────────────────────

    uint256 public constant ALLOWED_CHAIN_ID = 31337;
    bool public constant HOLOCHAIN_DEPENDENCY = false;
    bool public constant AUTHORITY_FROM_CID_ALLOWED = false;
    bool public constant REAL_MONEY_ENABLED = false;
    bool public constant MAINNET_ALLOWED = false;

    bytes32 public constant OP_HASH_TYPEHASH = keccak256(
        "MonItoOp(uint256 chainId,address contractAddress,bytes32 monDigest,address author,bytes32 entryDigest,bytes32 stateRoot,uint64 sequence)"
    );

    // ── types ──────────────────────────────────────────────────────────────────

    enum ReceiptStatus {
        Pending,
        Rejected,
        Reverted,
        Finalized
    }

    struct MonRecord {
        bytes32 monDigest;
        address author;
        uint64 anchoredAtBlock;
        bool exists;
    }

    struct Receipt {
        bytes32 monDigest;
        bytes32 opHash;
        address author;
        bytes32 entryDigest;
        bytes32 stateRoot;
        ReceiptStatus status;
        uint256 chainId;
        uint256 blockHeight;
        bool exists;
    }

    // ── state ──────────────────────────────────────────────────────────────────

    mapping(bytes32 => MonRecord) internal monRecords;
    mapping(bytes32 => Receipt) internal receipts;
    uint64 public monCount;
    uint64 public receiptCount;

    // ── events ─────────────────────────────────────────────────────────────────

    event MonAnchored(bytes32 indexed monDigest, address indexed author, uint256 chainId);
    event ItoReceiptRecorded(
        bytes32 indexed opHash,
        bytes32 indexed monDigest,
        address indexed author,
        bytes32 entryDigest,
        bytes32 stateRoot,
        uint8 status,
        uint256 blockHeight
    );
    event ItoReceiptReplayIgnored(bytes32 indexed opHash, bytes32 indexed monDigest, uint8 status);
    event ItoReceiptStatusUpdated(
        bytes32 indexed opHash,
        bytes32 indexed monDigest,
        uint8 previousStatus,
        uint8 nextStatus
    );

    // ── errors ─────────────────────────────────────────────────────────────────

    error MainnetOrForeignChainForbidden(uint256 chainId);
    error RealMoneyDisabled();
    error AuthorityFromCidForbidden();
    error ZeroDigest();
    error ZeroAuthor();
    error MonNotAnchored(bytes32 monDigest);
    error MonAlreadyAnchored(bytes32 monDigest);
    error OpHashConflict(bytes32 opHash);
    error ReceiptNotFound(bytes32 opHash);
    error ReceiptAlreadyTerminal(bytes32 opHash, ReceiptStatus currentStatus);

    // ── constructor & guards ───────────────────────────────────────────────────

    constructor() {
        if (block.chainid != ALLOWED_CHAIN_ID) {
            revert MainnetOrForeignChainForbidden(block.chainid);
        }
    }

    modifier onlyTestLoopbackChain() {
        if (block.chainid != ALLOWED_CHAIN_ID) {
            revert MainnetOrForeignChainForbidden(block.chainid);
        }
        _;
    }

    receive() external payable {
        revert RealMoneyDisabled();
    }

    fallback() external payable {
        revert RealMoneyDisabled();
    }

    // ── read-only profile & guards ─────────────────────────────────────────────

    function profile()
        external
        pure
        returns (
            bool holochainDependency,
            bool authorityFromCidAllowed,
            bool realMoneyEnabled,
            bool mainnetAllowed,
            uint256 allowedChainId
        )
    {
        return (
            HOLOCHAIN_DEPENDENCY,
            AUTHORITY_FROM_CID_ALLOWED,
            REAL_MONEY_ENABLED,
            MAINNET_ALLOWED,
            ALLOWED_CHAIN_ID
        );
    }

    function authorityFromCid(bytes32) external pure returns (bool) {
        return false;
    }

    function assertAuthorityFromCid(bytes32) external pure {
        revert AuthorityFromCidForbidden();
    }

    function computeOpHash(
        bytes32 monDigest,
        address author,
        bytes32 entryDigest,
        bytes32 stateRoot,
        uint64 sequence
    ) public view returns (bytes32) {
        return keccak256(
            abi.encode(
                OP_HASH_TYPEHASH,
                block.chainid,
                address(this),
                monDigest,
                author,
                entryDigest,
                stateRoot,
                sequence
            )
        );
    }

    function getMon(bytes32 monDigest) external view returns (MonRecord memory) {
        return monRecords[monDigest];
    }

    function getReceipt(bytes32 opHash) external view returns (Receipt memory) {
        return receipts[opHash];
    }

    // ── state transitions (test-only loopback 31337) ───────────────────────────

    function anchorMon(bytes32 monDigest) external onlyTestLoopbackChain returns (bool anchored) {
        if (monDigest == bytes32(0)) revert ZeroDigest();
        if (monRecords[monDigest].exists) revert MonAlreadyAnchored(monDigest);

        monRecords[monDigest] = MonRecord({
            monDigest: monDigest,
            author: msg.sender,
            anchoredAtBlock: uint64(block.number),
            exists: true
        });
        monCount++;

        emit MonAnchored(monDigest, msg.sender, block.chainid);
        return true;
    }

    function recordReceipt(
        bytes32 monDigest,
        bytes32 opHash,
        address author,
        bytes32 entryDigest,
        bytes32 stateRoot,
        ReceiptStatus initialStatus
    ) external onlyTestLoopbackChain returns (bool applied, ReceiptStatus currentStatus) {
        if (monDigest == bytes32(0) || opHash == bytes32(0) || entryDigest == bytes32(0) || stateRoot == bytes32(0)) {
            revert ZeroDigest();
        }
        if (author == address(0)) revert ZeroAuthor();
        if (!monRecords[monDigest].exists) revert MonNotAnchored(monDigest);

        Receipt storage existing = receipts[opHash];
        if (existing.exists) {
            if (
                existing.monDigest != monDigest || existing.author != author || existing.entryDigest != entryDigest
                    || existing.stateRoot != stateRoot
            ) {
                revert OpHashConflict(opHash);
            }
            emit ItoReceiptReplayIgnored(opHash, monDigest, uint8(existing.status));
            return (false, existing.status);
        }

        receipts[opHash] = Receipt({
            monDigest: monDigest,
            opHash: opHash,
            author: author,
            entryDigest: entryDigest,
            stateRoot: stateRoot,
            status: initialStatus,
            chainId: block.chainid,
            blockHeight: block.number,
            exists: true
        });
        receiptCount++;

        emit ItoReceiptRecorded(opHash, monDigest, author, entryDigest, stateRoot, uint8(initialStatus), block.number);
        return (true, initialStatus);
    }

    function updateReceiptStatus(bytes32 opHash, ReceiptStatus nextStatus)
        external
        onlyTestLoopbackChain
        returns (bool updated)
    {
        Receipt storage r = receipts[opHash];
        if (!r.exists) revert ReceiptNotFound(opHash);
        if (r.status == nextStatus) return false;
        if (r.status != ReceiptStatus.Pending) revert ReceiptAlreadyTerminal(opHash, r.status);

        ReceiptStatus prev = r.status;
        r.status = nextStatus;
        emit ItoReceiptStatusUpdated(opHash, r.monDigest, uint8(prev), uint8(nextStatus));
        return true;
    }
}
