// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test, console2} from "forge-std/Test.sol";
import {ERC2771Forwarder} from "@openzeppelin/contracts/metatx/ERC2771Forwarder.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

import {ProtectedPay} from "../../src/ProtectedPay.sol";
import {QieIdAdapter} from "../../src/QieIdAdapter.sol";
import {TradeLog} from "../../src/TradeLog.sol";
import {TrueVendorRegistry} from "../../src/TrueVendorRegistry.sol";
import {IAggregatorV3} from "../../src/interfaces/IAggregatorV3.sol";
import {IProtectedPay} from "../../src/interfaces/IProtectedPay.sol";
import {IQieDexRouter} from "../../src/interfaces/IQieDexRouter.sol";
import {IQieNameMetadata} from "../../src/interfaces/IQieNameMetadata.sol";
import {ITradeLog} from "../../src/interfaces/ITradeLog.sol";
import {MockQieNameMetadata} from "../mocks/MockQieNameMetadata.sol";

/// @notice Pays a receipt through the real QUSDC, QIEDEX router and QIE Oracle on QIE Mainnet.
/// @dev Skipped unless `QIE_RPC_URL` is set. Against a local fork:
///        anvil --fork-url https://rpc1mainnet.qie.digital --chain-id 1990
///        QIE_RPC_URL=http://127.0.0.1:8545 forge test --mc ProtectedPayForkTest -vv
///      The seller's QIE ID is mocked; everything money touches is the live contract. A fork's
///      clock keeps running while the oracle gets no new rounds, so an answer older than
///      `maxPriceAge` is re-stamped with the current time (same price) before each test.
contract ProtectedPayForkTest is Test {
    address internal constant QUSDC = 0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5;
    address internal constant QIEDEX_ROUTER = 0x08cd2e72e156D8563B4351eb4065C262A9f553Ef;
    address internal constant QIE_USD_FEED = 0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17;
    address internal constant WQIE = 0x0087904D95BEe9E5F24dc8852804b547981A9139;

    uint128 internal constant PRICE = 10_000_000; // 10 QUSDC
    string internal constant NAME = "forkseller.qie";

    uint256 internal vendorKey = 0xA11CE;
    address internal vendor = vm.addr(vendorKey);
    uint256 internal buyerKey = 0xB0B;
    address internal buyer = vm.addr(buyerKey);
    address internal relayer = makeAddr("relayer");

    IERC20Metadata internal qusdc = IERC20Metadata(QUSDC);
    IQieDexRouter internal router = IQieDexRouter(QIEDEX_ROUTER);
    IAggregatorV3 internal feed = IAggregatorV3(QIE_USD_FEED);
    TradeLog internal tradeLog;
    ProtectedPay internal pay;
    bool internal enabled;

    function setUp() public {
        string memory rpc = vm.envOr("QIE_RPC_URL", string(""));
        if (bytes(rpc).length == 0) return;
        vm.createSelectFork(rpc);
        enabled = true;

        MockQieNameMetadata names = new MockQieNameMetadata(false);
        names.setRecord(NAME, "evm", Strings.toHexString(vendor));
        IQieNameMetadata[] memory sources = new IQieNameMetadata[](1);
        sources[0] = names;
        ERC2771Forwarder forwarder = new ERC2771Forwarder("TrueVendorForwarder");
        TrueVendorRegistry registry =
            new TrueVendorRegistry(new QieIdAdapter(sources), address(forwarder), address(this));
        tradeLog = new TradeLog(registry, address(forwarder));
        pay = new ProtectedPay(tradeLog, qusdc, router, feed, address(forwarder), address(this));

        vm.prank(vendor);
        registry.register(NAME);
        vm.deal(buyer, 10_000 ether);
        _restampStalePrice();
    }

    function _restampStalePrice() internal {
        (uint80 round, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredIn) =
            feed.latestRoundData();
        uint256 age = block.timestamp - updatedAt;
        console2.log("QIE/USD answer (8 dp):", uint256(answer));
        console2.log("Oracle answer age (s):", age);
        if (age <= pay.maxPriceAge()) return;
        console2.log("Stale on this fork: re-stamping the same answer with the current time");
        vm.mockCall(
            QIE_USD_FEED,
            abi.encodeWithSelector(IAggregatorV3.latestRoundData.selector),
            abi.encode(round, answer, startedAt, block.timestamp, answeredIn)
        );
    }

    function _receipt(bytes32 orderHash) internal view returns (ITradeLog.Receipt memory) {
        return ITradeLog.Receipt({
            vendor: vendor,
            buyer: buyer,
            orderHash: orderHash,
            amount: PRICE,
            currency: bytes8("QUSDC"),
            deadline: uint64(block.timestamp + 30 days)
        });
    }

    function _sign(uint256 key, ITradeLog.Receipt memory receipt)
        internal
        view
        returns (bytes memory)
    {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, tradeLog.receiptDigest(receipt));
        return abi.encodePacked(r, s, v);
    }

    function test_Fork_wiresTheLiveQieContracts() public {
        if (!enabled) vm.skip(true);
        assertEq(block.chainid, 1990, "not QIE Mainnet");
        assertEq(pay.wrappedQie(), WQIE, "router.WETH() is WQIE");
        assertEq(qusdc.decimals(), 6);
        assertEq(feed.decimals(), 8);
    }

    function test_Fork_buyerPaysInNativeQieAndConfirmsDelivery() public {
        if (!enabled) vm.skip(true);
        IProtectedPay.QieQuote memory quote = pay.quoteQie(PRICE);
        console2.log("QIEDEX cost for 10 QUSDC (wei):", quote.qieIn);
        console2.log("Oracle bound for 10 QUSDC (wei):", quote.maxQieIn);
        assertTrue(quote.priceFresh);
        assertGt(quote.qieIn, 0, "pool can fill it");
        assertLe(quote.qieIn, quote.maxQieIn, "pool is within the oracle bound");

        ITradeLog.Receipt memory receipt = _receipt(keccak256("fork-order-qie"));
        bytes memory vendorSig = _sign(vendorKey, receipt);
        uint256 sent = quote.qieIn * 102 / 100; // 2% headroom, refunded if unused
        uint256 qieBefore = buyer.balance;

        vm.prank(buyer);
        (bytes32 id, uint256 spent) = pay.fundWithQie{value: sent}(receipt, vendorSig);

        assertEq(spent, quote.qieIn, "paid exactly the quoted amount");
        assertEq(buyer.balance, qieBefore - spent, "unused QIE refunded");
        assertEq(address(pay).balance, 0, "escrow holds no QIE");
        assertEq(qusdc.balanceOf(address(pay)), PRICE, "escrow holds exactly the price");
        assertEq(pay.getEscrow(id).qieSpent, spent);

        uint256 vendorBefore = qusdc.balanceOf(vendor);
        vm.prank(relayer);
        (bool recorded, uint256 tradeId) =
            pay.confirmDelivery(id, vendorSig, _sign(buyerKey, receipt));

        assertTrue(recorded);
        assertEq(qusdc.balanceOf(vendor) - vendorBefore, PRICE, "seller paid in QUSDC");
        assertEq(qusdc.balanceOf(address(pay)), 0);
        ITradeLog.Trade memory trade = tradeLog.getTrade(tradeId);
        assertEq(trade.currency, bytes8("QUSDC"));
        assertEq(trade.amount, PRICE);
        assertEq(tradeLog.statsOf(vendor).trades, 1);
    }

    function test_Fork_buyerPaysInQusdcAndSellerClaimsAfterSilence() public {
        if (!enabled) vm.skip(true);
        // Get QUSDC the way a buyer would: swap QIE on QIEDEX.
        address[] memory path = new address[](2);
        path[0] = WQIE;
        path[1] = QUSDC;
        vm.prank(buyer);
        router.swapETHForExactTokens{value: 500 ether}(PRICE, path, buyer, block.timestamp);
        assertEq(qusdc.balanceOf(buyer), PRICE);

        ITradeLog.Receipt memory receipt = _receipt(keccak256("fork-order-qusdc"));
        bytes memory vendorSig = _sign(vendorKey, receipt);
        vm.startPrank(buyer);
        qusdc.approve(address(pay), PRICE);
        bytes32 id = pay.fund(receipt, vendorSig);
        vm.stopPrank();
        assertEq(qusdc.balanceOf(address(pay)), PRICE);

        vm.warp(pay.getEscrow(id).releaseAfter);
        uint256 vendorBefore = qusdc.balanceOf(vendor);
        pay.claim(id);
        assertEq(qusdc.balanceOf(vendor) - vendorBefore, PRICE);
        assertEq(tradeLog.tradeCount(), 0, "a silent buyer never co-signed");
    }

    function test_Fork_staleOracleRefusesNativeFunding() public {
        if (!enabled) vm.skip(true);
        vm.clearMockedCalls();
        (,,, uint256 updatedAt,) = feed.latestRoundData();
        vm.warp(updatedAt + pay.maxPriceAge() + 1);

        ITradeLog.Receipt memory receipt = _receipt(keccak256("fork-order-stale"));
        bytes memory vendorSig = _sign(vendorKey, receipt);
        vm.expectRevert(
            abi.encodeWithSelector(IProtectedPay.StalePrice.selector, updatedAt, pay.maxPriceAge())
        );
        vm.prank(buyer);
        pay.fundWithQie{value: 500 ether}(receipt, vendorSig);
    }

    function test_Fork_poolPricedFarAboveOracleIsRefused() public {
        if (!enabled) vm.skip(true);
        (uint80 round, int256 answer,,, uint80 answeredIn) = feed.latestRoundData();
        // The oracle says QIE is worth twice what the pool pays: the pool is "too expensive".
        vm.mockCall(
            QIE_USD_FEED,
            abi.encodeWithSelector(IAggregatorV3.latestRoundData.selector),
            abi.encode(round, answer * 2, block.timestamp, block.timestamp, answeredIn)
        );
        IProtectedPay.QieQuote memory quote = pay.quoteQie(PRICE);
        assertGt(quote.qieIn, quote.maxQieIn);

        ITradeLog.Receipt memory receipt = _receipt(keccak256("fork-order-dear"));
        bytes memory vendorSig = _sign(vendorKey, receipt);
        vm.expectRevert(
            abi.encodeWithSelector(
                IProtectedPay.PriceAboveOracle.selector, quote.qieIn, quote.maxQieIn
            )
        );
        vm.prank(buyer);
        pay.fundWithQie{value: 500 ether}(receipt, vendorSig);
    }
}
