// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {TradeLog} from "../src/TradeLog.sol";
import {ITradeLog} from "../src/interfaces/ITradeLog.sol";
import {ITrueVendorRegistry} from "../src/interfaces/ITrueVendorRegistry.sol";
import {MockERC1271Wallet} from "./mocks/MockERC1271Wallet.sol";
import {BaseTest} from "./utils/BaseTest.sol";

contract TradeLogTest is BaseTest {
    bytes32 internal constant ORDER = keccak256("order-001");

    function setUp() public override {
        super.setUp();
        _register(vendor, VENDOR_NAME);
    }

    function _recordTrade(bytes32 orderHash) internal returns (uint256 tradeId) {
        ITradeLog.Receipt memory receipt = _receipt(orderHash);
        tradeId = tradeLog.record(
            receipt, _signReceipt(vendorKey, receipt), _signReceipt(buyerKey, receipt)
        );
    }

    // =======================================================================================
    // Recording
    // =======================================================================================

    function test_constructorRejectsZeroAddresses() public {
        vm.expectRevert(ITradeLog.ZeroAddress.selector);
        new TradeLog(ITrueVendorRegistry(address(0)), address(forwarder));
        vm.expectRevert(ITradeLog.ZeroAddress.selector);
        new TradeLog(registry, address(0));
    }

    function test_recordsCoSignedReceipt() public {
        vm.expectEmit(address(tradeLog));
        emit ITradeLog.TradeRecorded(0, vendor, buyer, ORDER, 2_500_000, bytes8("NGN"));
        uint256 tradeId = _recordTrade(ORDER);

        ITradeLog.Trade memory trade = tradeLog.getTrade(tradeId);
        assertEq(trade.vendor, vendor);
        assertEq(trade.buyer, buyer);
        assertEq(trade.amount, 2_500_000);
        assertEq(trade.recordedAt, block.timestamp);

        ITradeLog.VendorStats memory stats = tradeLog.statsOf(vendor);
        assertEq(stats.trades, 1);
        assertEq(stats.distinctBuyers, 1);
        assertEq(stats.firstTradeAt, block.timestamp);
        assertTrue(tradeLog.hasTraded(vendor, buyer));
        assertTrue(tradeLog.isOrderRecorded(vendor, ORDER));
        assertEq(tradeLog.tradeIdOf(vendor, ORDER), tradeId);
    }

    function test_tradeIdOfFindsEachOrderAndRejectsUnknown() public {
        bytes32 second = keccak256("order-002");
        _recordTrade(ORDER);
        uint256 secondId = _recordTrade(second);
        assertEq(tradeLog.tradeIdOf(vendor, ORDER), 0);
        assertEq(tradeLog.tradeIdOf(vendor, second), secondId);

        bytes32 unknown = keccak256("never-recorded");
        assertFalse(tradeLog.isOrderRecorded(vendor, unknown));
        vm.expectRevert(abi.encodeWithSelector(ITradeLog.UnknownOrder.selector, vendor, unknown));
        tradeLog.tradeIdOf(vendor, unknown);
    }

    function test_anyoneCanRelayAFullySignedReceipt() public {
        ITradeLog.Receipt memory receipt = _receipt(ORDER);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        bytes memory buyerSig = _signReceipt(buyerKey, receipt);
        vm.prank(makeAddr("relayer"));
        tradeLog.record(receipt, vendorSig, buyerSig);
        assertEq(tradeLog.tradeCount(), 1);
    }

    function test_repeatBuyerCountsOnceTowardsDistinctBuyers() public {
        _recordTrade(ORDER);
        _recordTrade(keccak256("order-002"));
        ITradeLog.VendorStats memory stats = tradeLog.statsOf(vendor);
        assertEq(stats.trades, 2);
        assertEq(stats.distinctBuyers, 1);
    }

    function test_rejectsReplayOfSameOrder() public {
        _recordTrade(ORDER);
        ITradeLog.Receipt memory receipt = _receipt(ORDER);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        bytes memory buyerSig = _signReceipt(buyerKey, receipt);
        vm.expectRevert(abi.encodeWithSelector(ITradeLog.OrderAlreadyRecorded.selector, ORDER));
        tradeLog.record(receipt, vendorSig, buyerSig);
    }

    function test_rejectsExpiredReceipt() public {
        ITradeLog.Receipt memory receipt = _receipt(ORDER);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        bytes memory buyerSig = _signReceipt(buyerKey, receipt);
        vm.warp(receipt.deadline + 1);
        vm.expectRevert(abi.encodeWithSelector(ITradeLog.ReceiptExpired.selector, receipt.deadline));
        tradeLog.record(receipt, vendorSig, buyerSig);
    }

    function test_rejectsUnregisteredVendor() public {
        ITradeLog.Receipt memory receipt = _receipt(ORDER);
        receipt.vendor = clone;
        bytes memory vendorSig = _signReceipt(cloneKey, receipt);
        bytes memory buyerSig = _signReceipt(buyerKey, receipt);
        vm.expectRevert(abi.encodeWithSelector(ITradeLog.VendorNotRegistered.selector, clone));
        tradeLog.record(receipt, vendorSig, buyerSig);
    }

    function test_rejectsSelfTradeAndZeroBuyer() public {
        ITradeLog.Receipt memory receipt = _receipt(ORDER);
        receipt.buyer = vendor;
        vm.expectRevert(ITradeLog.SelfTrade.selector);
        tradeLog.record(receipt, "", "");

        receipt.buyer = address(0);
        vm.expectRevert(ITradeLog.ZeroAddress.selector);
        tradeLog.record(receipt, "", "");
    }

    function test_rejectsMissingOrForgedSignatures() public {
        ITradeLog.Receipt memory receipt = _receipt(ORDER);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        bytes memory buyerSig = _signReceipt(buyerKey, receipt);
        bytes memory forged = _signReceipt(cloneKey, receipt);

        vm.expectRevert(ITradeLog.InvalidVendorSignature.selector);
        tradeLog.record(receipt, forged, buyerSig);

        vm.expectRevert(ITradeLog.InvalidBuyerSignature.selector);
        tradeLog.record(receipt, vendorSig, forged);

        vm.expectRevert(ITradeLog.InvalidBuyerSignature.selector);
        tradeLog.record(receipt, vendorSig, vendorSig);
    }

    function test_signatureCoversEveryField() public {
        ITradeLog.Receipt memory receipt = _receipt(ORDER);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        bytes memory buyerSig = _signReceipt(buyerKey, receipt);
        receipt.amount = 1; // tamper after signing
        vm.expectRevert(ITradeLog.InvalidVendorSignature.selector);
        tradeLog.record(receipt, vendorSig, buyerSig);
    }

    function test_acceptsSmartAccountBuyer() public {
        MockERC1271Wallet wallet = new MockERC1271Wallet(buyer);
        ITradeLog.Receipt memory receipt = _receipt(ORDER);
        receipt.buyer = address(wallet);

        tradeLog.record(receipt, _signReceipt(vendorKey, receipt), _signReceipt(buyerKey, receipt));
        assertTrue(tradeLog.hasTraded(vendor, address(wallet)));
    }

    function test_tradeIdsOfPagesVendorHistory() public {
        for (uint256 i; i < 3; ++i) {
            _recordTrade(keccak256(abi.encode(i)));
        }
        uint256[] memory page = tradeLog.tradeIdsOf(vendor, 1, 5);
        assertEq(page.length, 2);
        assertEq(page[0], 1);
        assertEq(page[1], 2);
    }

    function test_getTradeRevertsForUnknownId() public {
        vm.expectRevert(abi.encodeWithSelector(ITradeLog.UnknownTrade.selector, 0));
        tradeLog.getTrade(0);
    }

    // =======================================================================================
    // Disputes
    // =======================================================================================

    function test_buyerOpensAndWithdrawsDispute() public {
        uint256 tradeId = _recordTrade(ORDER);

        vm.expectEmit(address(tradeLog));
        emit ITradeLog.DisputeOpened(tradeId, buyer, "Wrong size delivered");
        vm.prank(buyer);
        tradeLog.openDispute(tradeId, "Wrong size delivered");

        ITradeLog.VendorStats memory stats = tradeLog.statsOf(vendor);
        assertEq(stats.openDisputes, 1);
        assertEq(stats.totalDisputes, 1);

        vm.expectEmit(address(tradeLog));
        emit ITradeLog.VendorResponded(tradeId, vendor, "Replacement sent today");
        vm.prank(vendor);
        tradeLog.respond(tradeId, "Replacement sent today");

        ITradeLog.DisputeNotes memory notes = tradeLog.disputeNotesOf(tradeId);
        assertEq(notes.reason, "Wrong size delivered");
        assertEq(notes.response, "Replacement sent today");

        vm.prank(vendor);
        tradeLog.respond(tradeId, "Tracking: GIG-4471");
        assertEq(tradeLog.disputeNotesOf(tradeId).response, "Tracking: GIG-4471", "latest reply");

        vm.prank(buyer);
        tradeLog.withdrawDispute(tradeId);
        stats = tradeLog.statsOf(vendor);
        assertEq(stats.openDisputes, 0);
        assertEq(stats.totalDisputes, 1, "history is kept");
        assertEq(
            uint8(tradeLog.getTrade(tradeId).dispute), uint8(ITradeLog.DisputeStatus.Withdrawn)
        );
    }

    function test_onlyBuyerCanDispute() public {
        uint256 tradeId = _recordTrade(ORDER);
        vm.expectRevert(abi.encodeWithSelector(ITradeLog.NotBuyer.selector, tradeId));
        vm.prank(vendor);
        tradeLog.openDispute(tradeId, "self-sabotage");
    }

    function test_disputeOnlyOncePerTrade() public {
        uint256 tradeId = _recordTrade(ORDER);
        vm.startPrank(buyer);
        tradeLog.openDispute(tradeId, "late");
        tradeLog.withdrawDispute(tradeId);
        vm.expectRevert(abi.encodeWithSelector(ITradeLog.DisputeAlreadyOpened.selector, tradeId));
        tradeLog.openDispute(tradeId, "late again");
        vm.stopPrank();
    }

    function test_disputeWindowCloses() public {
        uint256 tradeId = _recordTrade(ORDER);
        vm.warp(block.timestamp + tradeLog.DISPUTE_WINDOW() + 1);
        vm.expectRevert(abi.encodeWithSelector(ITradeLog.DisputeWindowClosed.selector, tradeId));
        vm.prank(buyer);
        tradeLog.openDispute(tradeId, "too late");
    }

    function test_withdrawAndRespondRequireOpenDispute() public {
        uint256 tradeId = _recordTrade(ORDER);
        vm.expectRevert(abi.encodeWithSelector(ITradeLog.NoOpenDispute.selector, tradeId));
        vm.prank(buyer);
        tradeLog.withdrawDispute(tradeId);
        vm.expectRevert(abi.encodeWithSelector(ITradeLog.NoOpenDispute.selector, tradeId));
        vm.prank(vendor);
        tradeLog.respond(tradeId, "nothing to respond to");
    }

    function test_onlyVendorCanRespond() public {
        uint256 tradeId = _recordTrade(ORDER);
        vm.prank(buyer);
        tradeLog.openDispute(tradeId, "late");
        vm.expectRevert(abi.encodeWithSelector(ITradeLog.NotVendor.selector, tradeId));
        vm.prank(stranger);
        tradeLog.respond(tradeId, "impersonating the vendor");
    }

    function test_textLengthIsBounded() public {
        uint256 tradeId = _recordTrade(ORDER);
        vm.expectRevert(ITradeLog.TextTooLong.selector);
        vm.prank(buyer);
        tradeLog.openDispute(tradeId, string(new bytes(281)));
    }

    function test_responseMustSaySomething() public {
        uint256 tradeId = _recordTrade(ORDER);
        vm.prank(buyer);
        tradeLog.openDispute(tradeId, "late");
        vm.expectRevert(ITradeLog.EmptyText.selector);
        vm.prank(vendor);
        tradeLog.respond(tradeId, "");
        vm.expectRevert(ITradeLog.TextTooLong.selector);
        vm.prank(vendor);
        tradeLog.respond(tradeId, string(new bytes(281)));
    }

    function test_disputeNotesAreEmptyUntilDisputedAndRejectUnknownTrades() public {
        uint256 tradeId = _recordTrade(ORDER);
        ITradeLog.DisputeNotes memory notes = tradeLog.disputeNotesOf(tradeId);
        assertEq(bytes(notes.reason).length, 0);
        assertEq(bytes(notes.response).length, 0);
        vm.expectRevert(abi.encodeWithSelector(ITradeLog.UnknownTrade.selector, tradeId + 1));
        tradeLog.disputeNotesOf(tradeId + 1);
    }

    function test_vendorRespondsWithoutHoldingGas() public {
        uint256 tradeId = _recordTrade(ORDER);
        vm.prank(buyer);
        tradeLog.openDispute(tradeId, "never delivered");
        bytes memory call = abi.encodeCall(tradeLog.respond, (tradeId, "Rider delivered at 3pm"));
        vm.prank(makeAddr("relayer"));
        forwarder.execute(_forwardRequest(vendorKey, address(tradeLog), call));
        assertEq(tradeLog.disputeNotesOf(tradeId).response, "Rider delivered at 3pm");
    }

    function test_buyerDisputesWithoutHoldingGas() public {
        uint256 tradeId = _recordTrade(ORDER);
        bytes memory call = abi.encodeCall(tradeLog.openDispute, (tradeId, "never delivered"));
        vm.prank(makeAddr("relayer"));
        forwarder.execute(_forwardRequest(buyerKey, address(tradeLog), call));
        assertEq(tradeLog.statsOf(vendor).openDisputes, 1);
    }

    // =======================================================================================
    // Fuzz
    // =======================================================================================

    function testFuzz_distinctBuyersNeverExceedTrades(uint8 buyers, uint8 repeats) public {
        buyers = uint8(bound(buyers, 1, 12));
        repeats = uint8(bound(repeats, 1, 3));
        uint256 nonce;
        for (uint256 b; b < buyers; ++b) {
            uint256 key = 0xB000 + b;
            for (uint256 r; r < repeats; ++r) {
                ITradeLog.Receipt memory receipt = _receipt(keccak256(abi.encode(nonce++)));
                receipt.buyer = vm.addr(key);
                tradeLog.record(
                    receipt, _signReceipt(vendorKey, receipt), _signReceipt(key, receipt)
                );
            }
        }
        ITradeLog.VendorStats memory stats = tradeLog.statsOf(vendor);
        assertEq(stats.distinctBuyers, buyers);
        assertEq(stats.trades, uint32(buyers) * repeats);
    }

    // =======================================================================================
    // Cross-language compatibility
    // =======================================================================================

    /// @dev Same inputs and expected digest as `GOLDEN` in packages/core/test/receipts.test.ts,
    ///      so the web app's EIP-712 encoding can never silently drift from the contract's.
    function test_receiptDigestMatchesTypeScript() public {
        address where = 0x00000000000000000000000000000000007EAd10;
        vm.chainId(1990);
        deployCodeTo("TradeLog.sol:TradeLog", abi.encode(registry, address(forwarder)), where);

        ITradeLog.Receipt memory receipt = ITradeLog.Receipt({
            vendor: address(0xA11CE),
            buyer: address(0xB0B),
            orderHash: keccak256("order-1"),
            amount: 2_500_000,
            currency: bytes8("NGN"),
            deadline: 1_767_830_400
        });
        assertEq(
            TradeLog(where).receiptDigest(receipt),
            0xd28fa0b57e118b4e70beea3a80c2606153bcf7bd7385bfed68b87ddc69ca4dc8
        );
    }
}
