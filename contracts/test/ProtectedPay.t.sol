// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {ProtectedPay} from "../src/ProtectedPay.sol";
import {TradeLog} from "../src/TradeLog.sol";
import {IAggregatorV3} from "../src/interfaces/IAggregatorV3.sol";
import {IProtectedPay} from "../src/interfaces/IProtectedPay.sol";
import {IQieDexRouter} from "../src/interfaces/IQieDexRouter.sol";
import {ITradeLog} from "../src/interfaces/ITradeLog.sol";
import {MockAggregator} from "./mocks/MockAggregator.sol";
import {MockERC1271Wallet} from "./mocks/MockERC1271Wallet.sol";
import {MockERC20} from "./mocks/MockERC20.sol";
import {MockQieDexRouter} from "./mocks/MockQieDexRouter.sol";
import {BaseTest} from "./utils/BaseTest.sol";

/// @notice Buyer contract whose QIE change refund tries to re-enter the escrow.
contract ReentrantBuyer {
    ProtectedPay internal immutable pay;
    bytes32 internal target;
    bytes public reentryError;

    constructor(ProtectedPay pay_) {
        pay = pay_;
    }

    function fundWithQie(ITradeLog.Receipt calldata receipt, bytes calldata vendorSignature)
        external
        payable
    {
        target = pay.escrowIdOf(receipt.vendor, receipt.orderHash);
        pay.fundWithQie{value: msg.value}(receipt, vendorSignature);
    }

    receive() external payable {
        try pay.claim(target) {}
        catch (bytes memory err) {
            reentryError = err;
        }
    }
}

contract ProtectedPayTest is BaseTest {
    bytes32 internal constant ORDER = keccak256("order-001");
    uint128 internal constant PRICE = 25_000_000; // 25 QUSDC
    int256 internal constant QIE_USD = 17_000_000; // $0.17, 8 decimals
    /// @dev 0.1667 USD per QIE: 2% dearer than the oracle, inside the default 5% allowance.
    uint256 internal constant POOL_RATE = 6e12;

    MockERC20 internal qusdc;
    MockAggregator internal feed;
    MockQieDexRouter internal router;
    ProtectedPay internal pay;

    address internal wqie = makeAddr("wqie");
    address internal relayer = makeAddr("relayer");

    function setUp() public override {
        super.setUp();
        _register(vendor, VENDOR_NAME);

        qusdc = new MockERC20("QUSDC", "QUSDC", 6);
        feed = new MockAggregator(8, QIE_USD, block.timestamp);
        router = new MockQieDexRouter(wqie, qusdc, POOL_RATE);
        pay = new ProtectedPay(tradeLog, qusdc, router, feed, address(forwarder), owner);

        qusdc.mint(buyer, 1_000_000_000);
        vm.prank(buyer);
        qusdc.approve(address(pay), type(uint256).max);
        vm.deal(buyer, 10_000 ether);
    }

    // -------------------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------------------

    function _protected(bytes32 orderHash) internal view returns (ITradeLog.Receipt memory) {
        return ITradeLog.Receipt({
            vendor: vendor,
            buyer: buyer,
            orderHash: orderHash,
            amount: PRICE,
            currency: bytes8("QUSDC"),
            deadline: uint64(block.timestamp + 30 days)
        });
    }

    function _fund(bytes32 orderHash) internal returns (bytes32 escrowId) {
        ITradeLog.Receipt memory receipt = _protected(orderHash);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        vm.prank(buyer);
        escrowId = pay.fund(receipt, vendorSig);
    }

    function _confirm(bytes32 orderHash) internal returns (bool recorded, uint256 tradeId) {
        ITradeLog.Receipt memory receipt = _protected(orderHash);
        bytes32 id = pay.escrowIdOf(vendor, orderHash);
        receipt.deadline = pay.getEscrow(id).deadline;
        vm.prank(relayer);
        return pay.confirmDelivery(
            id, _signReceipt(vendorKey, receipt), _signReceipt(buyerKey, receipt)
        );
    }

    function _dispute(bytes32 escrowId) internal {
        vm.prank(buyer);
        pay.openDispute(escrowId, "Never arrived");
    }

    function _fairQie(uint256 amount) internal pure returns (uint256) {
        return (amount * 1e20 + uint256(QIE_USD) - 1) / uint256(QIE_USD);
    }

    // =======================================================================================
    // Deployment and configuration
    // =======================================================================================

    function test_constructorWiresTheStack() public view {
        assertEq(address(pay.tradeLog()), address(tradeLog));
        assertEq(address(pay.registry()), address(registry));
        assertEq(address(pay.token()), address(qusdc));
        assertEq(address(pay.router()), address(router));
        assertEq(address(pay.priceFeed()), address(feed));
        assertEq(pay.wrappedQie(), wqie);
        assertEq(pay.owner(), owner);
        assertEq(pay.releaseDelay(), 14 days);
        assertEq(pay.maxPriceAge(), 48 hours);
        assertEq(pay.maxSlippageBps(), 500);
        assertFalse(pay.fundingPaused());
        assertTrue(pay.isTrustedForwarder(address(forwarder)));
    }

    function test_constructorRejectsZeroAddressesAndOddDecimals() public {
        vm.expectRevert(IProtectedPay.ZeroAddress.selector);
        new ProtectedPay(TradeLog(address(0)), qusdc, router, feed, address(forwarder), owner);
        vm.expectRevert(IProtectedPay.ZeroAddress.selector);
        new ProtectedPay(
            tradeLog, IERC20Metadata(address(0)), router, feed, address(forwarder), owner
        );
        vm.expectRevert(IProtectedPay.ZeroAddress.selector);
        new ProtectedPay(
            tradeLog, qusdc, IQieDexRouter(address(0)), feed, address(forwarder), owner
        );
        vm.expectRevert(IProtectedPay.ZeroAddress.selector);
        new ProtectedPay(
            tradeLog, qusdc, router, IAggregatorV3(address(0)), address(forwarder), owner
        );
        vm.expectRevert(IProtectedPay.ZeroAddress.selector);
        new ProtectedPay(tradeLog, qusdc, router, feed, address(0), owner);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableInvalidOwner.selector, address(0)));
        new ProtectedPay(tradeLog, qusdc, router, feed, address(forwarder), address(0));

        MockQieDexRouter noWeth = new MockQieDexRouter(address(0), qusdc, POOL_RATE);
        vm.expectRevert(IProtectedPay.ZeroAddress.selector);
        new ProtectedPay(tradeLog, qusdc, noWeth, feed, address(forwarder), owner);

        MockERC20 huge = new MockERC20("Huge", "HUGE", 27);
        vm.expectRevert(IProtectedPay.InvalidConfig.selector);
        new ProtectedPay(tradeLog, huge, router, feed, address(forwarder), owner);
    }

    function test_ownerTunesSettingsWithinBounds() public {
        vm.startPrank(owner);
        vm.expectEmit(address(pay));
        emit IProtectedPay.ReleaseDelayUpdated(7 days);
        pay.setReleaseDelay(7 days);
        vm.expectEmit(address(pay));
        emit IProtectedPay.MaxPriceAgeUpdated(6 hours);
        pay.setMaxPriceAge(6 hours);
        vm.expectEmit(address(pay));
        emit IProtectedPay.MaxSlippageUpdated(250);
        pay.setMaxSlippageBps(250);

        vm.expectRevert(IProtectedPay.InvalidConfig.selector);
        pay.setReleaseDelay(1 days - 1);
        vm.expectRevert(IProtectedPay.InvalidConfig.selector);
        pay.setReleaseDelay(90 days + 1);
        vm.expectRevert(IProtectedPay.InvalidConfig.selector);
        pay.setMaxPriceAge(5 minutes - 1);
        vm.expectRevert(IProtectedPay.InvalidConfig.selector);
        pay.setMaxPriceAge(7 days + 1);
        vm.expectRevert(IProtectedPay.InvalidConfig.selector);
        pay.setMaxSlippageBps(2001);
        vm.stopPrank();

        assertEq(pay.releaseDelay(), 7 days);
        assertEq(pay.maxPriceAge(), 6 hours);
        assertEq(pay.maxSlippageBps(), 250);
    }

    function test_onlyOwnerChangesSettings() public {
        bytes memory unauthorized =
            abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger);
        vm.startPrank(stranger);
        vm.expectRevert(unauthorized);
        pay.setReleaseDelay(7 days);
        vm.expectRevert(unauthorized);
        pay.setMaxPriceAge(1 hours);
        vm.expectRevert(unauthorized);
        pay.setMaxSlippageBps(100);
        vm.expectRevert(unauthorized);
        pay.setFundingPaused(true);
        vm.stopPrank();
    }

    function test_pauseStopsNewEscrowsButNeverTrapsMoney() public {
        bytes32 id = _fund(ORDER);
        vm.expectEmit(address(pay));
        emit IProtectedPay.FundingPauseSet(true);
        vm.prank(owner);
        pay.setFundingPaused(true);

        ITradeLog.Receipt memory receipt = _protected(keccak256("order-002"));
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        vm.startPrank(buyer);
        vm.expectRevert(IProtectedPay.FundingPaused.selector);
        pay.fund(receipt, vendorSig);
        vm.expectRevert(IProtectedPay.FundingPaused.selector);
        pay.fundWithQie{value: 200 ether}(receipt, vendorSig);
        vm.stopPrank();

        _confirm(ORDER);
        assertEq(uint8(pay.getEscrow(id).status), uint8(IProtectedPay.EscrowStatus.Confirmed));
    }

    // =======================================================================================
    // Funding in QUSDC
    // =======================================================================================

    function test_fundHoldsTheBuyersPayment() public {
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        bytes32 expectedId = pay.escrowIdOf(vendor, ORDER);
        uint64 releaseAfter = uint64(block.timestamp + 14 days);

        vm.expectEmit(address(pay));
        emit IProtectedPay.EscrowFunded(expectedId, vendor, buyer, ORDER, PRICE, releaseAfter, 0);
        vm.prank(buyer);
        bytes32 id = pay.fund(receipt, vendorSig);

        assertEq(id, expectedId);
        assertEq(qusdc.balanceOf(address(pay)), PRICE);
        assertEq(qusdc.balanceOf(buyer), 1_000_000_000 - PRICE);

        IProtectedPay.Escrow memory escrow = pay.getEscrow(id);
        assertEq(escrow.vendor, vendor);
        assertEq(escrow.buyer, buyer);
        assertEq(escrow.orderHash, ORDER);
        assertEq(escrow.amount, PRICE);
        assertEq(escrow.deadline, receipt.deadline);
        assertEq(escrow.fundedAt, block.timestamp);
        assertEq(escrow.releaseAfter, releaseAfter);
        assertEq(escrow.qieSpent, 0);
        assertEq(uint8(escrow.status), uint8(IProtectedPay.EscrowStatus.Funded));
        assertFalse(tradeLog.isOrderRecorded(vendor, ORDER), "nothing recorded until delivery");
    }

    function test_buyerFundsWithoutPayingGasForTheFundCall() public {
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory call = abi.encodeCall(pay.fund, (receipt, _signReceipt(vendorKey, receipt)));
        vm.prank(relayer);
        forwarder.execute(_forwardRequest(buyerKey, address(pay), call));
        assertEq(pay.getEscrow(pay.escrowIdOf(vendor, ORDER)).buyer, buyer);
        assertEq(qusdc.balanceOf(address(pay)), PRICE);
    }

    function test_onlyTheReceiptsBuyerCanFund() public {
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        vm.expectRevert(
            abi.encodeWithSelector(IProtectedPay.BuyerMismatch.selector, buyer, stranger)
        );
        vm.prank(stranger);
        pay.fund(receipt, vendorSig);
    }

    function test_fundValidatesTheReceipt() public {
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        vm.startPrank(buyer);

        receipt.currency = bytes8("NGN");
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.expectRevert(
            abi.encodeWithSelector(IProtectedPay.UnsupportedCurrency.selector, bytes8("NGN"))
        );
        pay.fund(receipt, sig);

        receipt = _protected(ORDER);
        receipt.amount = 0;
        sig = _signReceipt(vendorKey, receipt);
        vm.expectRevert(IProtectedPay.ZeroAmount.selector);
        pay.fund(receipt, sig);

        receipt = _protected(ORDER);
        receipt.deadline = uint64(block.timestamp - 1);
        sig = _signReceipt(vendorKey, receipt);
        vm.expectRevert(
            abi.encodeWithSelector(IProtectedPay.ReceiptExpired.selector, receipt.deadline)
        );
        pay.fund(receipt, sig);

        receipt = _protected(ORDER);
        receipt.vendor = clone;
        sig = _signReceipt(cloneKey, receipt);
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.VendorNotRegistered.selector, clone));
        pay.fund(receipt, sig);

        receipt = _protected(ORDER);
        sig = _signReceipt(cloneKey, receipt);
        vm.expectRevert(IProtectedPay.InvalidVendorSignature.selector);
        pay.fund(receipt, sig);

        sig = _signReceipt(vendorKey, receipt);
        receipt.amount = 1; // tampered after the seller signed
        vm.expectRevert(IProtectedPay.InvalidVendorSignature.selector);
        pay.fund(receipt, sig);
        vm.stopPrank();
    }

    function test_sellerCannotPayThemselves() public {
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        receipt.buyer = vendor;
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.expectRevert(IProtectedPay.SelfTrade.selector);
        vm.prank(vendor);
        pay.fund(receipt, sig);
    }

    function test_eachOrderIsFundedOnce() public {
        bytes32 id = _fund(ORDER);
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        receipt.deadline += 1; // a second receipt for the same order
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.EscrowExists.selector, id));
        vm.prank(buyer);
        pay.fund(receipt, sig);
    }

    function test_cannotFundAnOrderAlreadyRecorded() public {
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        tradeLog.record(receipt, vendorSig, _signReceipt(buyerKey, receipt));
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.OrderAlreadyRecorded.selector, ORDER));
        vm.prank(buyer);
        pay.fund(receipt, vendorSig);
    }

    function test_fundNeedsAnAllowance() public {
        vm.prank(buyer);
        qusdc.approve(address(pay), PRICE - 1);
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.expectRevert(
            abi.encodeWithSelector(
                IERC20Errors.ERC20InsufficientAllowance.selector, address(pay), PRICE - 1, PRICE
            )
        );
        vm.prank(buyer);
        pay.fund(receipt, sig);
    }

    // =======================================================================================
    // Funding in native QIE through QIEDEX
    // =======================================================================================

    function test_fundWithQieBuysExactlyThePriceAndRefundsChange() public {
        uint256 cost = uint256(PRICE) * POOL_RATE; // 150 QIE
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory sig = _signReceipt(vendorKey, receipt);
        uint256 before = buyer.balance;

        vm.expectEmit(address(pay));
        emit IProtectedPay.EscrowFunded(
            pay.escrowIdOf(vendor, ORDER),
            vendor,
            buyer,
            ORDER,
            PRICE,
            uint64(block.timestamp + 14 days),
            cost
        );
        vm.prank(buyer);
        (bytes32 id, uint256 spent) = pay.fundWithQie{value: 200 ether}(receipt, sig);

        assertEq(spent, cost);
        assertEq(buyer.balance, before - cost, "change refunded");
        assertEq(address(pay).balance, 0, "holds no QIE");
        assertEq(qusdc.balanceOf(address(pay)), PRICE);
        assertEq(pay.getEscrow(id).qieSpent, cost);
    }

    function test_fundWithQieRefundsWhatThePoolDidNotCharge() public {
        uint256 quoted = uint256(PRICE) * POOL_RATE;
        router.setDiscount(1 ether);
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory sig = _signReceipt(vendorKey, receipt);
        uint256 before = buyer.balance;
        vm.prank(buyer);
        (, uint256 spent) = pay.fundWithQie{value: quoted}(receipt, sig);
        assertEq(spent, quoted - 1 ether);
        assertEq(buyer.balance, before - spent);
        assertEq(address(pay).balance, 0);
    }

    function test_fundWithQieRefusesAStalePrice() public {
        uint256 updatedAt = block.timestamp;
        vm.warp(block.timestamp + 48 hours + 1);
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.expectRevert(
            abi.encodeWithSelector(IProtectedPay.StalePrice.selector, updatedAt, uint64(48 hours))
        );
        vm.prank(buyer);
        pay.fundWithQie{value: 200 ether}(receipt, sig);

        // Paying in QUSDC never depends on the oracle.
        vm.prank(buyer);
        pay.fund(receipt, sig);
    }

    function test_ownerCanAcceptOlderPrices() public {
        vm.warp(block.timestamp + 60 hours);
        vm.prank(owner);
        pay.setMaxPriceAge(72 hours);
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.prank(buyer);
        (, uint256 spent) = pay.fundWithQie{value: 200 ether}(receipt, sig);
        assertEq(spent, uint256(PRICE) * POOL_RATE);
    }

    function test_fundWithQieRefusesBrokenPrices() public {
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.startPrank(buyer);

        feed.set(0, block.timestamp);
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.InvalidPrice.selector, int256(0)));
        pay.fundWithQie{value: 200 ether}(receipt, sig);

        feed.set(-1, block.timestamp);
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.InvalidPrice.selector, int256(-1)));
        pay.fundWithQie{value: 200 ether}(receipt, sig);

        feed.set(QIE_USD, block.timestamp + 1); // from the future
        vm.expectRevert(
            abi.encodeWithSelector(
                IProtectedPay.StalePrice.selector, block.timestamp + 1, uint64(48 hours)
            )
        );
        pay.fundWithQie{value: 200 ether}(receipt, sig);
        vm.stopPrank();
    }

    function test_fundWithQieRefusesAPoolPricedAboveTheOracle() public {
        router.setRate(POOL_RATE * 11 / 10); // 12% over the oracle
        uint256 maxQieIn = _fairQie(PRICE) * 10_500 / 10_000;
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.expectRevert(
            abi.encodeWithSelector(
                IProtectedPay.PriceAboveOracle.selector,
                uint256(PRICE) * POOL_RATE * 11 / 10,
                maxQieIn
            )
        );
        vm.prank(buyer);
        pay.fundWithQie{value: 500 ether}(receipt, sig);
    }

    function test_fundWithQieNeverSpendsMoreThanTheBuyerSent() public {
        uint256 cost = uint256(PRICE) * POOL_RATE;
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.expectRevert(
            abi.encodeWithSelector(IProtectedPay.InsufficientQie.selector, cost, cost - 1)
        );
        vm.prank(buyer);
        pay.fundWithQie{value: cost - 1}(receipt, sig);
    }

    function test_fundWithQieNeedsLiquidityAndTheFullOutput() public {
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.startPrank(buyer);

        router.setNoLiquidity(true);
        vm.expectRevert(IProtectedPay.NoLiquidity.selector);
        pay.fundWithQie{value: 200 ether}(receipt, sig);

        router.setNoLiquidity(false);
        router.setShortfall(1);
        vm.expectRevert(
            abi.encodeWithSelector(IProtectedPay.SwapShortfall.selector, PRICE - 1, PRICE)
        );
        pay.fundWithQie{value: 200 ether}(receipt, sig);
        vm.stopPrank();
    }

    function test_rejectsStrayQie() public {
        vm.prank(buyer);
        (bool ok, bytes memory err) = address(pay).call{value: 1 ether}("");
        assertFalse(ok);
        assertEq(bytes4(err), IProtectedPay.UnexpectedQie.selector);
    }

    function test_changeRefundCannotReenter() public {
        ReentrantBuyer attacker = new ReentrantBuyer(pay);
        vm.deal(address(attacker), 0);
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        receipt.buyer = address(attacker);
        bytes memory sig = _signReceipt(vendorKey, receipt);

        vm.deal(stranger, 200 ether);
        vm.prank(stranger);
        attacker.fundWithQie{value: 200 ether}(receipt, sig);

        assertEq(
            bytes4(attacker.reentryError()), ReentrancyGuard.ReentrancyGuardReentrantCall.selector
        );
        assertEq(address(attacker).balance, 200 ether - uint256(PRICE) * POOL_RATE);
    }

    function test_quoteQieReportsPoolCostOracleCapAndFreshness() public {
        IProtectedPay.QieQuote memory quote = pay.quoteQie(PRICE);
        assertEq(quote.qieIn, uint256(PRICE) * POOL_RATE);
        assertEq(quote.maxQieIn, _fairQie(PRICE) * 10_500 / 10_000);
        assertEq(quote.price, QIE_USD);
        assertEq(quote.priceDecimals, 8);
        assertEq(quote.priceUpdatedAt, block.timestamp);
        assertTrue(quote.priceFresh);

        vm.warp(block.timestamp + 49 hours);
        quote = pay.quoteQie(PRICE);
        assertFalse(quote.priceFresh);
        assertEq(quote.maxQieIn, 0, "no cap without a usable price");
        assertEq(quote.qieIn, uint256(PRICE) * POOL_RATE, "pool quote still shown");

        router.setNoLiquidity(true);
        assertEq(pay.quoteQie(PRICE).qieIn, 0);
    }

    // =======================================================================================
    // Confirming delivery
    // =======================================================================================

    function test_confirmPaysTheSellerAndRecordsTheTrade() public {
        bytes32 id = _fund(ORDER);
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        bytes memory buyerSig = _signReceipt(buyerKey, receipt);

        vm.expectEmit(address(tradeLog));
        emit ITradeLog.TradeRecorded(0, vendor, buyer, ORDER, PRICE, bytes8("QUSDC"));
        vm.expectEmit(address(pay));
        emit IProtectedPay.DeliveryConfirmed(id, vendor, buyer, PRICE, true, 0);
        vm.prank(relayer); // anyone holding both signatures can submit, so gas is sponsored
        (bool recorded, uint256 tradeId) = pay.confirmDelivery(id, vendorSig, buyerSig);

        assertTrue(recorded);
        assertEq(tradeId, 0);
        assertEq(qusdc.balanceOf(vendor), PRICE);
        assertEq(qusdc.balanceOf(address(pay)), 0);
        IProtectedPay.Escrow memory escrow = pay.getEscrow(id);
        assertEq(uint8(escrow.status), uint8(IProtectedPay.EscrowStatus.Confirmed));
        assertEq(escrow.closedAt, block.timestamp);

        ITradeLog.Trade memory trade = tradeLog.getTrade(tradeId);
        assertEq(trade.buyer, buyer);
        assertEq(trade.amount, PRICE);
        assertEq(trade.currency, bytes8("QUSDC"));
        assertEq(tradeLog.statsOf(vendor).trades, 1);
    }

    function test_confirmAfterTheReceiptExpiredStillPaysTheSeller() public {
        bytes32 id = _fund(ORDER);
        vm.warp(block.timestamp + 31 days);
        vm.expectEmit(address(pay));
        emit IProtectedPay.DeliveryConfirmed(id, vendor, buyer, PRICE, false, 0);
        (bool recorded,) = _confirm(ORDER);
        assertFalse(recorded);
        assertEq(qusdc.balanceOf(vendor), PRICE);
        assertEq(tradeLog.tradeCount(), 0);
    }

    function test_confirmSkipsRecordingAnOrderRecordedElsewhere() public {
        _fund(ORDER);
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        tradeLog.record(receipt, _signReceipt(vendorKey, receipt), _signReceipt(buyerKey, receipt));
        (bool recorded,) = _confirm(ORDER);
        assertFalse(recorded);
        assertEq(qusdc.balanceOf(vendor), PRICE);
        assertEq(tradeLog.tradeCount(), 1);
    }

    function test_confirmNeedsBothGenuineSignatures() public {
        bytes32 id = _fund(ORDER);
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        bytes memory buyerSig = _signReceipt(buyerKey, receipt);

        bytes memory cloneSig = _signReceipt(cloneKey, receipt);
        receipt.amount = PRICE + 1;
        bytes memory otherTerms = _signReceipt(buyerKey, receipt);

        vm.expectRevert(IProtectedPay.InvalidBuyerSignature.selector);
        pay.confirmDelivery(id, vendorSig, vendorSig);
        vm.expectRevert(IProtectedPay.InvalidBuyerSignature.selector);
        pay.confirmDelivery(id, vendorSig, cloneSig);
        vm.expectRevert(IProtectedPay.InvalidVendorSignature.selector);
        pay.confirmDelivery(id, buyerSig, buyerSig);
        vm.expectRevert(IProtectedPay.InvalidBuyerSignature.selector);
        pay.confirmDelivery(id, vendorSig, otherTerms);

        pay.confirmDelivery(id, vendorSig, buyerSig);
        assertEq(qusdc.balanceOf(vendor), PRICE);
    }

    function test_confirmIsFinal() public {
        bytes32 id = _fund(ORDER);
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        bytes memory buyerSig = _signReceipt(buyerKey, receipt);
        pay.confirmDelivery(id, vendorSig, buyerSig);
        vm.expectRevert(
            abi.encodeWithSelector(
                IProtectedPay.EscrowNotOpen.selector, id, IProtectedPay.EscrowStatus.Confirmed
            )
        );
        pay.confirmDelivery(id, vendorSig, buyerSig);
        bytes32 unknown = pay.escrowIdOf(vendor, keccak256("never-funded"));
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.UnknownEscrow.selector, unknown));
        pay.confirmDelivery(unknown, "", "");
    }

    function test_smartAccountBuyerPaysAndConfirms() public {
        MockERC1271Wallet wallet = new MockERC1271Wallet(buyer);
        qusdc.mint(address(wallet), PRICE);
        vm.prank(address(wallet));
        qusdc.approve(address(pay), PRICE);

        ITradeLog.Receipt memory receipt = _protected(ORDER);
        receipt.buyer = address(wallet);
        bytes memory vendorSig = _signReceipt(vendorKey, receipt);
        vm.prank(address(wallet));
        bytes32 id = pay.fund(receipt, vendorSig);

        (bool recorded,) = pay.confirmDelivery(id, vendorSig, _signReceipt(buyerKey, receipt));
        assertTrue(recorded);
        assertTrue(tradeLog.hasTraded(vendor, address(wallet)));
    }

    // =======================================================================================
    // Silent buyers and claims
    // =======================================================================================

    function test_sellerClaimsAfterTheReleaseDelayWithoutARecord() public {
        bytes32 id = _fund(ORDER);
        uint64 releaseAfter = pay.getEscrow(id).releaseAfter;

        vm.warp(releaseAfter - 1);
        vm.expectRevert(
            abi.encodeWithSelector(IProtectedPay.ReleaseNotDue.selector, id, releaseAfter)
        );
        pay.claim(id);

        vm.warp(releaseAfter);
        vm.expectEmit(address(pay));
        emit IProtectedPay.EscrowClaimed(id, vendor, PRICE);
        vm.prank(stranger); // anyone may trigger it; only the seller is paid
        pay.claim(id);

        assertEq(qusdc.balanceOf(vendor), PRICE);
        assertEq(uint8(pay.getEscrow(id).status), uint8(IProtectedPay.EscrowStatus.Claimed));
        assertEq(tradeLog.tradeCount(), 0, "the buyer never co-signed");

        vm.expectRevert(
            abi.encodeWithSelector(
                IProtectedPay.EscrowNotOpen.selector, id, IProtectedPay.EscrowStatus.Claimed
            )
        );
        pay.claim(id);
    }

    function test_existingEscrowsKeepTheirReleaseDelay() public {
        bytes32 id = _fund(ORDER);
        vm.prank(owner);
        pay.setReleaseDelay(60 days);
        assertEq(pay.getEscrow(id).releaseAfter, block.timestamp + 14 days);
        bytes32 later = _fund(keccak256("order-002"));
        assertEq(pay.getEscrow(later).releaseAfter, block.timestamp + 60 days);
    }

    function test_disputedPaymentCannotBeClaimed() public {
        bytes32 id = _fund(ORDER);
        _dispute(id);
        vm.warp(block.timestamp + 30 days);
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.EscrowDisputed.selector, id));
        pay.claim(id);
    }

    // =======================================================================================
    // Disputes
    // =======================================================================================

    function test_buyerDisputesWithinTheProtectionWindow() public {
        bytes32 id = _fund(ORDER);
        vm.warp(pay.getEscrow(id).releaseAfter - 1);
        vm.expectEmit(address(pay));
        emit IProtectedPay.DisputeOpened(id, buyer, "Never arrived");
        _dispute(id);

        assertEq(uint8(pay.getEscrow(id).status), uint8(IProtectedPay.EscrowStatus.Disputed));
        assertEq(pay.disputeNotesOf(id).reason, "Never arrived");
    }

    function test_protectionWindowCloses() public {
        bytes32 id = _fund(ORDER);
        vm.warp(pay.getEscrow(id).releaseAfter);
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.ProtectionWindowClosed.selector, id));
        _dispute(id);
    }

    function test_onlyTheBuyerDisputesAndOnlyOnce() public {
        bytes32 id = _fund(ORDER);
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.NotBuyer.selector, id));
        vm.prank(vendor);
        pay.openDispute(id, "self-sabotage");

        vm.expectRevert(IProtectedPay.TextTooLong.selector);
        vm.prank(buyer);
        pay.openDispute(id, string(new bytes(281)));

        _dispute(id);
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.EscrowDisputed.selector, id));
        _dispute(id);
    }

    function test_cannotDisputeAClosedEscrow() public {
        bytes32 id = _fund(ORDER);
        vm.prank(vendor);
        pay.refund(id);
        vm.expectRevert(
            abi.encodeWithSelector(
                IProtectedPay.EscrowNotOpen.selector, id, IProtectedPay.EscrowStatus.Refunded
            )
        );
        _dispute(id);
    }

    function test_buyerDisputesWithoutHoldingGas() public {
        bytes32 id = _fund(ORDER);
        bytes memory call = abi.encodeCall(pay.openDispute, (id, "Wrong item"));
        vm.prank(relayer);
        forwarder.execute(_forwardRequest(buyerKey, address(pay), call));
        assertEq(pay.disputeNotesOf(id).reason, "Wrong item");
    }

    function test_sellerRespondsToADispute() public {
        bytes32 id = _fund(ORDER);
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.EscrowNotDisputed.selector, id));
        vm.prank(vendor);
        pay.respond(id, "Shipped yesterday");

        _dispute(id);
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.NotVendor.selector, id));
        vm.prank(stranger);
        pay.respond(id, "Shipped yesterday");
        vm.startPrank(vendor);
        vm.expectRevert(IProtectedPay.EmptyText.selector);
        pay.respond(id, "");
        vm.expectRevert(IProtectedPay.TextTooLong.selector);
        pay.respond(id, string(new bytes(281)));

        vm.expectEmit(address(pay));
        emit IProtectedPay.VendorResponded(id, vendor, "Tracking: GIG-4471");
        pay.respond(id, "Tracking: GIG-4471");
        vm.stopPrank();
        assertEq(pay.disputeNotesOf(id).response, "Tracking: GIG-4471");
    }

    function test_attesterSplitsADisputedPayment() public {
        bytes32 id = _fund(ORDER);
        _dispute(id);
        assertTrue(pay.isResolver(attester));

        vm.expectEmit(address(pay));
        emit IProtectedPay.DisputeResolved(id, attester, 10_000_000, 15_000_000, "Half delivered");
        vm.prank(attester);
        pay.resolveDispute(id, 10_000_000, "Half delivered");

        assertEq(qusdc.balanceOf(vendor), 15_000_000);
        assertEq(qusdc.balanceOf(buyer), 1_000_000_000 - 15_000_000);
        IProtectedPay.Escrow memory escrow = pay.getEscrow(id);
        assertEq(uint8(escrow.status), uint8(IProtectedPay.EscrowStatus.Resolved));
        assertEq(escrow.refunded, 10_000_000);
        assertEq(pay.disputeNotesOf(id).resolution, "Half delivered");
    }

    function test_ownerResolvesInFullEitherWay() public {
        bytes32 toBuyer = _fund(ORDER);
        bytes32 toSeller = _fund(keccak256("order-002"));
        _dispute(toBuyer);
        _dispute(toSeller);
        vm.startPrank(owner);
        pay.resolveDispute(toBuyer, PRICE, "Not delivered");
        pay.resolveDispute(toSeller, 0, "Proof of delivery");
        vm.stopPrank();
        assertEq(qusdc.balanceOf(vendor), PRICE);
        assertEq(qusdc.balanceOf(buyer), 1_000_000_000 - PRICE);
        assertEq(qusdc.balanceOf(address(pay)), 0);
    }

    function test_resolvingIsGuarded() public {
        bytes32 id = _fund(ORDER);
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.EscrowNotDisputed.selector, id));
        vm.prank(attester);
        pay.resolveDispute(id, 0, "");

        _dispute(id);
        assertFalse(pay.isResolver(vendor));
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.NotResolver.selector, vendor));
        vm.prank(vendor);
        pay.resolveDispute(id, 0, "I win");

        vm.startPrank(attester);
        vm.expectRevert(
            abi.encodeWithSelector(IProtectedPay.RefundExceedsAmount.selector, PRICE + 1, PRICE)
        );
        pay.resolveDispute(id, PRICE + 1, "");
        vm.expectRevert(IProtectedPay.TextTooLong.selector);
        pay.resolveDispute(id, 0, string(new bytes(281)));
        vm.stopPrank();

        vm.prank(owner);
        registry.setAttester(attester, false, "");
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.NotResolver.selector, attester));
        vm.prank(attester);
        pay.resolveDispute(id, 0, "");
    }

    function test_buyerCanStillConfirmDuringADispute() public {
        bytes32 id = _fund(ORDER);
        _dispute(id);
        (bool recorded,) = _confirm(ORDER);
        assertTrue(recorded);
        assertEq(uint8(pay.getEscrow(id).status), uint8(IProtectedPay.EscrowStatus.Confirmed));
        assertEq(qusdc.balanceOf(vendor), PRICE);
    }

    // =======================================================================================
    // Seller refunds
    // =======================================================================================

    function test_sellerRefundsInFullAtAnyTime() public {
        bytes32 id = _fund(ORDER);
        bytes32 disputed = _fund(keccak256("order-002"));
        _dispute(disputed);

        vm.expectEmit(address(pay));
        emit IProtectedPay.EscrowRefunded(id, buyer, PRICE);
        vm.startPrank(vendor);
        pay.refund(id);
        pay.refund(disputed);
        vm.stopPrank();

        assertEq(qusdc.balanceOf(buyer), 1_000_000_000);
        assertEq(pay.getEscrow(id).refunded, PRICE);
        assertEq(uint8(pay.getEscrow(disputed).status), uint8(IProtectedPay.EscrowStatus.Refunded));
    }

    function test_onlyTheSellerRefunds() public {
        bytes32 id = _fund(ORDER);
        vm.expectRevert(abi.encodeWithSelector(IProtectedPay.NotVendor.selector, id));
        vm.prank(buyer);
        pay.refund(id);
    }

    function test_sellerRefundsWithoutHoldingGas() public {
        bytes32 id = _fund(ORDER);
        vm.prank(relayer);
        forwarder.execute(
            _forwardRequest(vendorKey, address(pay), abi.encodeCall(pay.refund, (id)))
        );
        assertEq(qusdc.balanceOf(buyer), 1_000_000_000);
    }

    function test_refundsAfterNativeFundingAreInQusdc() public {
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.prank(buyer);
        (bytes32 id,) = pay.fundWithQie{value: 200 ether}(receipt, sig);
        vm.prank(vendor);
        pay.refund(id);
        assertEq(qusdc.balanceOf(buyer), 1_000_000_000 + PRICE);
    }

    // =======================================================================================
    // Views
    // =======================================================================================

    function test_escrowListsPageByVendorBuyerAndAll() public {
        bytes32 first = _fund(keccak256("a"));
        bytes32 second = _fund(keccak256("b"));
        bytes32 third = _fund(keccak256("c"));

        assertEq(pay.escrowCount(), 3);
        assertEq(pay.vendorEscrowCount(vendor), 3);
        assertEq(pay.buyerEscrowCount(buyer), 3);
        assertEq(pay.buyerEscrowCount(vendor), 0);

        bytes32[] memory page = pay.escrowIdsOfVendor(vendor, 1, 5);
        assertEq(page.length, 2);
        assertEq(page[0], second);
        assertEq(page[1], third);
        assertEq(pay.escrowIdsOfBuyer(buyer, 0, 1)[0], first);
        assertEq(pay.escrowIdsPage(2, 10)[0], third);
        assertEq(pay.escrowIdsPage(3, 10).length, 0);
    }

    function test_unfundedEscrowReadsAsEmpty() public view {
        IProtectedPay.Escrow memory escrow = pay.getEscrow(pay.escrowIdOf(vendor, ORDER));
        assertEq(uint8(escrow.status), uint8(IProtectedPay.EscrowStatus.None));
        assertEq(escrow.amount, 0);
    }

    /// @dev Same inputs and id as `escrowId` in packages/core/test/escrow.test.ts.
    function test_escrowIdMatchesTypeScript() public view {
        assertEq(
            pay.escrowIdOf(address(0xA11CE), keccak256("order-1")),
            0x9439f0129b3c194e7198bc280e4b469a70bfc777d263d55f6cc006ed5e4aaf6e
        );
    }

    // =======================================================================================
    // Fuzz
    // =======================================================================================

    function testFuzz_resolutionConservesTheMoney(uint128 amount, uint128 refundAmount) public {
        amount = uint128(bound(amount, 1, 1_000_000_000));
        refundAmount = uint128(bound(refundAmount, 0, amount));
        ITradeLog.Receipt memory receipt = _protected(ORDER);
        receipt.amount = amount;
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.prank(buyer);
        bytes32 id = pay.fund(receipt, sig);
        _dispute(id);
        vm.prank(attester);
        pay.resolveDispute(id, refundAmount, "");

        assertEq(qusdc.balanceOf(address(pay)), 0);
        assertEq(qusdc.balanceOf(vendor), amount - refundAmount);
        assertEq(qusdc.balanceOf(buyer), 1_000_000_000 - amount + refundAmount);
    }

    function testFuzz_nativeFundingStaysWithinEveryBound(
        uint128 amount,
        uint256 rate,
        uint256 value,
        uint16 slippage
    ) public {
        amount = uint128(bound(amount, 1, 10_000_000_000)); // up to 10,000 QUSDC
        rate = bound(rate, 1e12, 1e13);
        slippage = uint16(bound(slippage, 0, 2000));
        router.setRate(rate);
        vm.prank(owner);
        pay.setMaxSlippageBps(slippage);

        uint256 cost = uint256(amount) * rate;
        uint256 cap = _fairQie(amount) * (10_000 + slippage) / 10_000;
        value = bound(value, 0, 5_000_000 ether);
        vm.deal(buyer, value);

        ITradeLog.Receipt memory receipt = _protected(ORDER);
        receipt.amount = amount;
        bytes memory sig = _signReceipt(vendorKey, receipt);
        vm.prank(buyer);
        try pay.fundWithQie{value: value}(receipt, sig) returns (bytes32 id, uint256 spent) {
            assertLe(spent, cap, "within the oracle bound");
            assertLe(spent, value, "within what the buyer sent");
            assertEq(buyer.balance, value - spent, "change refunded");
            assertEq(pay.getEscrow(id).amount, amount);
            assertEq(qusdc.balanceOf(address(pay)), amount);
        } catch (bytes memory err) {
            bytes4 selector = bytes4(err);
            if (selector == IProtectedPay.PriceAboveOracle.selector) {
                assertGt(cost, cap);
            } else {
                assertEq(selector, IProtectedPay.InsufficientQie.selector);
                assertGt(cost, value);
            }
            assertEq(buyer.balance, value, "nothing taken on failure");
        }
    }
}
