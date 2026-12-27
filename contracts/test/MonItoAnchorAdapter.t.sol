// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {MonItoAnchorAdapter} from "../src/MonItoAnchorAdapter.sol";

interface AnchorVm {
    function chainId(uint256) external;
    function deal(address, uint256) external;
    function etch(address, bytes calldata) external;
    function expectRevert(bytes calldata) external;
    function expectRevert(bytes4) external;
    function prank(address) external;
}

contract MonItoAnchorAdapterTest {
    AnchorVm constant vm = AnchorVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    MonItoAnchorAdapter adapter;

    address constant PINNED_CONTRACT = address(0x000000000000000000000000000000000000a4c0);
    bytes32 constant MON_DIGEST = bytes32(uint256(0x1111111111111111111111111111111111111111111111111111111111111111));
    address constant AUTHOR = address(0x2222222222222222222222222222222222222222);
    bytes32 constant ENTRY_DIGEST =
        bytes32(uint256(0x3333333333333333333333333333333333333333333333333333333333333333));
    bytes32 constant STATE_ROOT = bytes32(uint256(0x4444444444444444444444444444444444444444444444444444444444444444));
    bytes32 constant ALT_ENTRY_DIGEST =
        bytes32(uint256(0x5555555555555555555555555555555555555555555555555555555555555555));

    bytes32 constant EXPECTED_TYPEHASH = 0x459fadb42dbebcd0950537ce624a93fff90c3df3d65669165bbd0812fbb775cf;
    bytes32 constant EXPECTED_PINNED_OP_HASH = 0x38ab951521d79acb9c07069bc628865c53f9c57c80dd5e3ad478c8c68d1ec9cf;

    function setUp() public {
        vm.chainId(31337);
        adapter = new MonItoAnchorAdapter();
    }

    function test_safety_profile_constants() public view {
        (
            bool holochainDependency,
            bool authorityFromCidAllowed,
            bool realMoneyEnabled,
            bool mainnetAllowed,
            uint256 allowedChainId
        ) = adapter.profile();

        require(!holochainDependency, "holochainDependency must be false");
        require(!authorityFromCidAllowed, "authorityFromCidAllowed must be false");
        require(!realMoneyEnabled, "realMoneyEnabled must be false");
        require(!mainnetAllowed, "mainnetAllowed must be false");
        require(allowedChainId == 31337, "allowedChainId must be 31337");
    }

    function test_constructor_refuses_mainnet_and_foreign_chains() public {
        uint256[4] memory forbidden = [uint256(1), uint256(8453), uint256(42161), uint256(261030)];
        for (uint256 i = 0; i < forbidden.length; i++) {
            vm.chainId(forbidden[i]);
            vm.expectRevert(
                abi.encodeWithSelector(MonItoAnchorAdapter.MainnetOrForeignChainForbidden.selector, forbidden[i])
            );
            new MonItoAnchorAdapter();
        }
    }

    function test_mutating_calls_refuse_chain_switch_away_from_31337() public {
        adapter.anchorMon(MON_DIGEST);
        bytes32 opHash = adapter.computeOpHash(MON_DIGEST, AUTHOR, ENTRY_DIGEST, STATE_ROOT, 1);
        adapter.recordReceipt(
            MON_DIGEST, opHash, AUTHOR, ENTRY_DIGEST, STATE_ROOT, MonItoAnchorAdapter.ReceiptStatus.Pending
        );

        vm.chainId(1);

        vm.expectRevert(abi.encodeWithSelector(MonItoAnchorAdapter.MainnetOrForeignChainForbidden.selector, uint256(1)));
        adapter.anchorMon(ALT_ENTRY_DIGEST);

        vm.expectRevert(abi.encodeWithSelector(MonItoAnchorAdapter.MainnetOrForeignChainForbidden.selector, uint256(1)));
        adapter.recordReceipt(
            MON_DIGEST, opHash, AUTHOR, ENTRY_DIGEST, STATE_ROOT, MonItoAnchorAdapter.ReceiptStatus.Pending
        );

        vm.expectRevert(abi.encodeWithSelector(MonItoAnchorAdapter.MainnetOrForeignChainForbidden.selector, uint256(1)));
        adapter.updateReceiptStatus(opHash, MonItoAnchorAdapter.ReceiptStatus.Finalized);
    }

    function test_real_money_transfers_revert() public {
        vm.deal(address(this), 1 ether);

        (bool recvOk, bytes memory recvData) = address(adapter).call{value: 1}("");
        require(!recvOk, "receive must revert");
        require(bytes4(recvData) == MonItoAnchorAdapter.RealMoneyDisabled.selector, "wrong receive error");

        (bool fbOk, bytes memory fbData) = address(adapter).call{value: 1}(hex"deadbeef");
        require(!fbOk, "fallback must revert");
        require(bytes4(fbData) == MonItoAnchorAdapter.RealMoneyDisabled.selector, "wrong fallback error");
    }

    function test_authority_from_cid_is_always_false_and_reverts_when_asserted() public {
        require(!adapter.authorityFromCid(MON_DIGEST), "CID must never grant authority");
        vm.expectRevert(MonItoAnchorAdapter.AuthorityFromCidForbidden.selector);
        adapter.assertAuthorityFromCid(MON_DIGEST);
    }

    function test_anchor_mon_is_write_once_and_rejects_zero() public {
        vm.expectRevert(MonItoAnchorAdapter.ZeroDigest.selector);
        adapter.anchorMon(bytes32(0));

        vm.prank(AUTHOR);
        bool anchored = adapter.anchorMon(MON_DIGEST);
        require(anchored, "expected anchored");
        require(adapter.monCount() == 1, "monCount must be 1");

        MonItoAnchorAdapter.MonRecord memory rec = adapter.getMon(MON_DIGEST);
        require(rec.exists, "record must exist");
        require(rec.monDigest == MON_DIGEST, "monDigest mismatch");
        require(rec.author == AUTHOR, "author mismatch");
        require(rec.anchoredAtBlock == uint64(block.number), "block mismatch");

        vm.expectRevert(abi.encodeWithSelector(MonItoAnchorAdapter.MonAlreadyAnchored.selector, MON_DIGEST));
        adapter.anchorMon(MON_DIGEST);
    }

    function test_record_receipt_validates_inputs_and_anchored_mon() public {
        bytes32 opHash = adapter.computeOpHash(MON_DIGEST, AUTHOR, ENTRY_DIGEST, STATE_ROOT, 1);

        vm.expectRevert(abi.encodeWithSelector(MonItoAnchorAdapter.MonNotAnchored.selector, MON_DIGEST));
        adapter.recordReceipt(
            MON_DIGEST, opHash, AUTHOR, ENTRY_DIGEST, STATE_ROOT, MonItoAnchorAdapter.ReceiptStatus.Pending
        );

        adapter.anchorMon(MON_DIGEST);

        vm.expectRevert(MonItoAnchorAdapter.ZeroDigest.selector);
        adapter.recordReceipt(
            bytes32(0), opHash, AUTHOR, ENTRY_DIGEST, STATE_ROOT, MonItoAnchorAdapter.ReceiptStatus.Pending
        );

        vm.expectRevert(MonItoAnchorAdapter.ZeroDigest.selector);
        adapter.recordReceipt(
            MON_DIGEST, bytes32(0), AUTHOR, ENTRY_DIGEST, STATE_ROOT, MonItoAnchorAdapter.ReceiptStatus.Pending
        );

        vm.expectRevert(MonItoAnchorAdapter.ZeroDigest.selector);
        adapter.recordReceipt(
            MON_DIGEST, opHash, AUTHOR, bytes32(0), STATE_ROOT, MonItoAnchorAdapter.ReceiptStatus.Pending
        );

        vm.expectRevert(MonItoAnchorAdapter.ZeroDigest.selector);
        adapter.recordReceipt(
            MON_DIGEST, opHash, AUTHOR, ENTRY_DIGEST, bytes32(0), MonItoAnchorAdapter.ReceiptStatus.Pending
        );

        vm.expectRevert(MonItoAnchorAdapter.ZeroAuthor.selector);
        adapter.recordReceipt(
            MON_DIGEST, opHash, address(0), ENTRY_DIGEST, STATE_ROOT, MonItoAnchorAdapter.ReceiptStatus.Pending
        );
    }

    function test_record_receipt_idempotent_replay_and_conflict_rejection() public {
        adapter.anchorMon(MON_DIGEST);
        bytes32 opHash = adapter.computeOpHash(MON_DIGEST, AUTHOR, ENTRY_DIGEST, STATE_ROOT, 1);

        (bool applied, MonItoAnchorAdapter.ReceiptStatus status) = adapter.recordReceipt(
            MON_DIGEST, opHash, AUTHOR, ENTRY_DIGEST, STATE_ROOT, MonItoAnchorAdapter.ReceiptStatus.Pending
        );
        require(applied, "first receipt must apply");
        require(status == MonItoAnchorAdapter.ReceiptStatus.Pending, "status must be Pending");
        require(adapter.receiptCount() == 1, "receiptCount must be 1");

        // Finalize, then replay the exact original payload: status stays Finalized and count stays 1.
        require(
            adapter.updateReceiptStatus(opHash, MonItoAnchorAdapter.ReceiptStatus.Finalized),
            "pending -> finalized must update"
        );
        (bool replayApplied, MonItoAnchorAdapter.ReceiptStatus replayStatus) = adapter.recordReceipt(
            MON_DIGEST, opHash, AUTHOR, ENTRY_DIGEST, STATE_ROOT, MonItoAnchorAdapter.ReceiptStatus.Pending
        );
        require(!replayApplied, "exact replay must not re-apply");
        require(replayStatus == MonItoAnchorAdapter.ReceiptStatus.Finalized, "replay must preserve Finalized");
        require(adapter.receiptCount() == 1, "replay must not increment receiptCount");

        // Conflicting payload reusing opHash reverts fail-closed.
        vm.expectRevert(abi.encodeWithSelector(MonItoAnchorAdapter.OpHashConflict.selector, opHash));
        adapter.recordReceipt(
            MON_DIGEST, opHash, AUTHOR, ALT_ENTRY_DIGEST, STATE_ROOT, MonItoAnchorAdapter.ReceiptStatus.Pending
        );
    }

    function test_update_receipt_status_lifecycle_and_terminal_immutability() public {
        adapter.anchorMon(MON_DIGEST);

        MonItoAnchorAdapter.ReceiptStatus[3] memory terminals = [
            MonItoAnchorAdapter.ReceiptStatus.Rejected,
            MonItoAnchorAdapter.ReceiptStatus.Reverted,
            MonItoAnchorAdapter.ReceiptStatus.Finalized
        ];

        for (uint256 i = 0; i < terminals.length; i++) {
            bytes32 opHash = adapter.computeOpHash(MON_DIGEST, AUTHOR, ENTRY_DIGEST, STATE_ROOT, uint64(i + 1));
            adapter.recordReceipt(
                MON_DIGEST, opHash, AUTHOR, ENTRY_DIGEST, STATE_ROOT, MonItoAnchorAdapter.ReceiptStatus.Pending
            );

            require(adapter.updateReceiptStatus(opHash, terminals[i]), "transition from Pending must update");
            require(!adapter.updateReceiptStatus(opHash, terminals[i]), "same-status repeat must be false");

            vm.expectRevert(
                abi.encodeWithSelector(MonItoAnchorAdapter.ReceiptAlreadyTerminal.selector, opHash, terminals[i])
            );
            adapter.updateReceiptStatus(opHash, MonItoAnchorAdapter.ReceiptStatus.Pending);
        }

        bytes32 missingOp = bytes32(uint256(0x9999));
        vm.expectRevert(abi.encodeWithSelector(MonItoAnchorAdapter.ReceiptNotFound.selector, missingOp));
        adapter.updateReceiptStatus(missingOp, MonItoAnchorAdapter.ReceiptStatus.Finalized);
    }

    function test_pinned_vectors_and_event_topics_match_cast() public {
        vm.chainId(31337);
        require(adapter.OP_HASH_TYPEHASH() == EXPECTED_TYPEHASH, "OP_HASH_TYPEHASH mismatch");

        vm.etch(PINNED_CONTRACT, address(adapter).code);
        MonItoAnchorAdapter pinned = MonItoAnchorAdapter(payable(PINNED_CONTRACT));
        bytes32 computed = pinned.computeOpHash(MON_DIGEST, AUTHOR, ENTRY_DIGEST, STATE_ROOT, 1);
        require(computed == EXPECTED_PINNED_OP_HASH, "PINNED_OP_HASH mismatch");

        require(
            keccak256("MonAnchored(bytes32,address,uint256)")
                == 0x8ba36fa1c1e383cc4301ee1abe0952b7304fc442312a422a14ff823d6083798c,
            "MonAnchored topic mismatch"
        );
        require(
            keccak256("ItoReceiptRecorded(bytes32,bytes32,address,bytes32,bytes32,uint8,uint256)")
                == 0x6cce08365bde599305de40ffb44d89cd568c88ba27ae05027b1db770a69e2c4a,
            "ItoReceiptRecorded topic mismatch"
        );
        require(
            keccak256("ItoReceiptReplayIgnored(bytes32,bytes32,uint8)")
                == 0xa3d590bce03b0d970634d86d2ab6291a555504a11a98ad9d0922f3b508e475d9,
            "ItoReceiptReplayIgnored topic mismatch"
        );
        require(
            keccak256("ItoReceiptStatusUpdated(bytes32,bytes32,uint8,uint8)")
                == 0x7f6f62cdf512e8dba4f3bdc8d607063fc6cb4d708ce67762cd37bc6fc2321657,
            "ItoReceiptStatusUpdated topic mismatch"
        );
    }
}
