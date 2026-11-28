// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

import {QieIdAdapter} from "../src/QieIdAdapter.sol";
import {IQieNameMetadata} from "../src/interfaces/IQieNameMetadata.sol";
import {BaseTest} from "./utils/BaseTest.sol";

contract QieIdAdapterTest is BaseTest {
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    function test_resolvesPremiumNameEvenThoughFreeSourceIsEmpty() public view {
        assertEq(adapter.resolveAddress(VENDOR_NAME), vendor);
    }

    function test_unknownNameResolvesToZeroDespitePremiumRevert() public view {
        assertEq(adapter.resolveAddress("nobody.qie"), address(0));
        assertEq(adapter.resolveRecord("nobody.qie", "tron"), "");
    }

    function test_prefersFreeSourceOverPremiumForSameKey() public {
        freeNames.setRecord("shared.qie", "evm", Strings.toHexString(alice));
        premiumNames.setRecord("shared.qie", "evm", Strings.toHexString(bob));
        assertEq(adapter.resolveAddress("shared.qie"), alice);
    }

    function test_prefersEvmKeyOverLegacyKeyAcrossSources() public {
        freeNames.setRecord("legacy.qie", "qie", Strings.toHexString(alice));
        premiumNames.setRecord("legacy.qie", "evm", Strings.toHexString(bob));
        assertEq(adapter.resolveAddress("legacy.qie"), bob);
    }

    function test_fallsBackToLegacyKey() public {
        freeNames.setRecord("legacy.qie", "qie", Strings.toHexString(alice));
        assertEq(adapter.resolveAddress("legacy.qie"), alice);
    }

    function test_ignoresZeroAndMalformedAddressRecords() public {
        freeNames.setRecord("zero.qie", "evm", "0x0000000000000000000000000000000000000000");
        premiumNames.setRecord("zero.qie", "evm", "not-an-address");
        premiumNames.setRecord("zero.qie", "qie", Strings.toHexString(alice));
        assertEq(adapter.resolveAddress("zero.qie"), alice);
    }

    function test_resolveRecordReturnsCrossChainAddress() public {
        premiumNames.setRecord(VENDOR_NAME, "tron", "TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g");
        assertEq(adapter.resolveRecord(VENDOR_NAME, "tron"), "TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g");
    }

    function test_resolveRecordSkipsZeroAddressPlaceholders() public {
        // Premium names return "0x000…" for unset records (observed on QIE Mainnet for `solana`).
        premiumNames.setRecord(VENDOR_NAME, "solana", "0x0000000000000000000000000000000000000000");
        assertEq(adapter.resolveRecord(VENDOR_NAME, "solana"), "");
    }

    function test_sourcesAreExposedInPriorityOrder() public view {
        IQieNameMetadata[] memory sources = adapter.sources();
        assertEq(sources.length, 2);
        assertEq(address(sources[0]), address(freeNames));
        assertEq(address(sources[1]), address(premiumNames));
    }

    function test_revertsWithoutSources() public {
        vm.expectRevert(QieIdAdapter.NoMetadataSources.selector);
        new QieIdAdapter(new IQieNameMetadata[](0));
    }

    function test_revertsOnZeroSource() public {
        IQieNameMetadata[] memory sources = new IQieNameMetadata[](1);
        vm.expectRevert(QieIdAdapter.ZeroSource.selector);
        new QieIdAdapter(sources);
    }
}
