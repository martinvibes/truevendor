// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";

import {QieIdAdapter} from "../../src/QieIdAdapter.sol";
import {IQieNameMetadata} from "../../src/interfaces/IQieNameMetadata.sol";

/// @notice Runs the adapter against the real QIE ID contracts on QIE Mainnet.
/// @dev Skipped unless `QIE_RPC_URL` is set: `QIE_RPC_URL=https://rpc1mainnet.qie.digital forge test --mt Fork`
contract QieMainnetForkTest is Test {
    address internal constant FREE_NAMES = 0x8777d01d509D0eA71FB38F88F79867da558d5018;
    address internal constant PREMIUM_NAMES = 0xCFBcBCA93c607590b211c81C7DBcdbd7eD6CC6ED;

    /// @dev Public QIE ID used by QIE's own resolver tests (qie-blockchain/qie-id-snap).
    string internal constant KNOWN_NAME = "anish.qie";
    address internal constant KNOWN_OWNER = 0xE63A7e2C9B068056916d02807A976d42d460C92f;

    QieIdAdapter internal adapter;
    bool internal enabled;

    function setUp() public {
        string memory rpc = vm.envOr("QIE_RPC_URL", string(""));
        if (bytes(rpc).length == 0) return;
        vm.createSelectFork(rpc);
        enabled = true;

        IQieNameMetadata[] memory sources = new IQieNameMetadata[](2);
        sources[0] = IQieNameMetadata(FREE_NAMES);
        sources[1] = IQieNameMetadata(PREMIUM_NAMES);
        adapter = new QieIdAdapter(sources);
    }

    function test_Fork_resolvesLiveQieId() public {
        if (!enabled) vm.skip(true);
        assertEq(block.chainid, 1990, "not QIE Mainnet");
        assertEq(adapter.resolveAddress(KNOWN_NAME), KNOWN_OWNER);
    }

    function test_Fork_readsLiveCrossChainRecords() public {
        if (!enabled) vm.skip(true);
        assertGt(bytes(adapter.resolveRecord(KNOWN_NAME, "tron")).length, 0);
        assertGt(bytes(adapter.resolveRecord(KNOWN_NAME, "bitcoin")).length, 0);
    }

    function test_Fork_unknownNameDoesNotRevert() public {
        if (!enabled) vm.skip(true);
        assertEq(adapter.resolveAddress("this-name-should-not-exist-7f3a.qie"), address(0));
    }
}
