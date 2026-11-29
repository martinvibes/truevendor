// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ERC2771Context} from "@openzeppelin/contracts/metatx/ERC2771Context.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {Context} from "@openzeppelin/contracts/utils/Context.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

import {TradeLog} from "./TradeLog.sol";
import {IAggregatorV3} from "./interfaces/IAggregatorV3.sol";
import {IProtectedPay} from "./interfaces/IProtectedPay.sol";
import {IQieDexRouter} from "./interfaces/IQieDexRouter.sol";
import {ITradeLog} from "./interfaces/ITradeLog.sol";
import {ITrueVendorRegistry} from "./interfaces/ITrueVendorRegistry.sol";
import {Paging} from "./libraries/Paging.sol";

/// @title ProtectedPay
/// @notice Pay a TrueVendor seller with buyer protection, on QIE Mainnet.
///
///         1. The seller signs a receipt (the same EIP-712 `Receipt` TradeLog records) with
///            currency `QUSDC` and the price in 6-decimal QUSDC units, and sends the link.
///         2. The buyer funds it here, in QUSDC or in native QIE that is swapped on QIEDEX for
///            exactly the price. The QIE spent is bounded by the QIE Oracle's QIE/USD price.
///         3. When the order arrives, the buyer co-signs the receipt. That one signature pays
///            the seller and records the delivery in TradeLog, so it counts towards the seller's
///            public track record.
///         4. A buyer who stays silent cannot hold the money forever: after `releaseDelay` the
///            seller can claim it (no trade is recorded, since the buyer never co-signed).
///            Until then the buyer may dispute, which freezes the money until a registry
///            attester or the owner splits it. The seller may refund in full at any time.
///
/// @dev Oracle policy: native-QIE funding needs an oracle answer that is positive and no older
///      than `maxPriceAge` (default 48 hours, owner-settable from 5 minutes to 7 days). The QIE
///      Oracle publishes on price deviation, so a quiet market means long gaps: over 200 recent
///      rounds the gap between updates had a median of 27 minutes, a 99th percentile of 23 hours
///      and a maximum of 42 hours. 48 hours tolerates every gap observed while still refusing a
///      feed that has stopped. When the answer is older, {fundWithQie} refuses with {StalePrice}
///      rather than trusting the pool alone; paying in QUSDC never depends on the oracle. The
///      swap may cost at most `maxSlippageBps` over the oracle's fair price (default 5%, at most
///      20%), and never more than the `msg.value` the buyer sent.
///
///      Buyer and seller actions accept ERC-2771 forwarded calls so a relayer can pay the gas.
///      QUSDC has no EIP-2612 permit, so a buyer paying in QUSDC sends one `approve` first.
///      The contract holds no native QIE between transactions and never uses transient storage
///      (QIE runs a Shanghai EVM).
contract ProtectedPay is IProtectedPay, Ownable2Step, ERC2771Context, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice The receipt currency this escrow settles, as TradeLog stores it.
    bytes8 public constant CURRENCY = bytes8("QUSDC");
    uint256 public constant MAX_TEXT_LENGTH = 280;

    uint64 public constant DEFAULT_RELEASE_DELAY = 14 days;
    uint64 public constant MIN_RELEASE_DELAY = 1 days;
    uint64 public constant MAX_RELEASE_DELAY = 90 days;
    uint64 public constant DEFAULT_MAX_PRICE_AGE = 48 hours;
    uint64 public constant MIN_PRICE_AGE = 5 minutes;
    uint64 public constant MAX_PRICE_AGE = 7 days;
    uint16 public constant DEFAULT_MAX_SLIPPAGE_BPS = 500;
    uint16 public constant MAX_SLIPPAGE_BPS = 2000;
    uint256 private constant BPS = 10_000;

    ITradeLog public immutable tradeLog;
    ITrueVendorRegistry public immutable registry;
    /// @notice QUSDC on QIE Mainnet.
    IERC20 public immutable token;
    /// @notice QIEDEX (Uniswap V2) router used for native-QIE funding.
    IQieDexRouter public immutable router;
    /// @notice QIE Oracle QIE/USD feed. One QUSDC is valued at one US dollar.
    IAggregatorV3 public immutable priceFeed;
    /// @notice `router.WETH()`: wrapped QIE.
    address public immutable wrappedQie;
    uint8 private immutable _feedDecimals;
    /// @dev `10 ** (18 + feedDecimals - tokenDecimals)`: converts token units over a feed price
    ///      into QIE wei.
    uint256 private immutable _quoteScale;

    /// @notice Protection window for new escrows: the buyer may dispute until `fundedAt` plus
    ///         this, after which the seller may claim. Existing escrows keep the delay they
    ///         were funded with.
    uint64 public releaseDelay;
    /// @notice Oldest oracle answer {fundWithQie} accepts, in seconds.
    uint64 public maxPriceAge;
    /// @notice Most a QIEDEX swap may cost over the oracle's fair price, in basis points.
    uint16 public maxSlippageBps;
    /// @notice When set, new escrows cannot be funded. Money already held can always move.
    bool public fundingPaused;

    mapping(bytes32 escrowId => Escrow) private _escrows;
    mapping(bytes32 escrowId => DisputeNotes) private _notes;
    bytes32[] private _escrowIds;
    mapping(address vendor => bytes32[] escrowIds) private _vendorEscrows;
    mapping(address buyer => bytes32[] escrowIds) private _buyerEscrows;

    /// @param tradeLog_ The TradeLog whose receipts this escrow pays; its registry is used too.
    /// @param token_ The settlement token (QUSDC).
    /// @param router_ QIEDEX router; its `WETH()` must have a pair with `token_`.
    /// @param priceFeed_ QIE/USD price feed.
    /// @param trustedForwarder_ ERC-2771 forwarder shared with the registry and TradeLog.
    /// @param initialOwner Account that tunes the oracle bounds, pauses funding and may resolve
    ///        disputes alongside registry attesters.
    constructor(
        TradeLog tradeLog_,
        IERC20Metadata token_,
        IQieDexRouter router_,
        IAggregatorV3 priceFeed_,
        address trustedForwarder_,
        address initialOwner
    ) Ownable(initialOwner) ERC2771Context(trustedForwarder_) {
        if (
            address(tradeLog_) == address(0) || address(token_) == address(0)
                || address(router_) == address(0) || address(priceFeed_) == address(0)
                || trustedForwarder_ == address(0)
        ) revert ZeroAddress();

        tradeLog = tradeLog_;
        registry = tradeLog_.registry();
        token = token_;
        router = router_;
        priceFeed = priceFeed_;

        address wqie = router_.WETH();
        if (wqie == address(0)) revert ZeroAddress();
        wrappedQie = wqie;

        uint8 feedDecimals = priceFeed_.decimals();
        uint8 tokenDecimals = token_.decimals();
        if (uint256(tokenDecimals) > 18 + uint256(feedDecimals)) revert InvalidConfig();
        _feedDecimals = feedDecimals;
        _quoteScale = 10 ** (18 + uint256(feedDecimals) - tokenDecimals);

        releaseDelay = DEFAULT_RELEASE_DELAY;
        maxPriceAge = DEFAULT_MAX_PRICE_AGE;
        maxSlippageBps = DEFAULT_MAX_SLIPPAGE_BPS;
    }

    /// @dev Accepts only QIEDEX's refund of unspent QIE during {fundWithQie}.
    receive() external payable {
        if (msg.sender != address(router)) revert UnexpectedQie();
    }

    // =======================================================================================
    // Owner
    // =======================================================================================

    function setReleaseDelay(uint64 delay) external onlyOwner {
        if (delay < MIN_RELEASE_DELAY || delay > MAX_RELEASE_DELAY) revert InvalidConfig();
        releaseDelay = delay;
        emit ReleaseDelayUpdated(delay);
    }

    function setMaxPriceAge(uint64 age) external onlyOwner {
        if (age < MIN_PRICE_AGE || age > MAX_PRICE_AGE) revert InvalidConfig();
        maxPriceAge = age;
        emit MaxPriceAgeUpdated(age);
    }

    function setMaxSlippageBps(uint16 bps) external onlyOwner {
        if (bps > MAX_SLIPPAGE_BPS) revert InvalidConfig();
        maxSlippageBps = bps;
        emit MaxSlippageUpdated(bps);
    }

    /// @notice Stops new escrows from being funded, e.g. while a problem is investigated.
    ///         Confirming, claiming, refunding, disputing and resolving keep working.
    function setFundingPaused(bool paused) external onlyOwner {
        fundingPaused = paused;
        emit FundingPauseSet(paused);
    }

    // =======================================================================================
    // Buyer
    // =======================================================================================

    /// @inheritdoc IProtectedPay
    function fund(ITradeLog.Receipt calldata receipt, bytes calldata vendorSignature)
        external
        nonReentrant
        returns (bytes32 escrowId)
    {
        escrowId = _create(receipt, vendorSignature);
        uint256 before = token.balanceOf(address(this));
        token.safeTransferFrom(receipt.buyer, address(this), receipt.amount);
        _requireReceived(before, receipt.amount);
        _emitFunded(escrowId, 0);
    }

    /// @inheritdoc IProtectedPay
    function fundWithQie(ITradeLog.Receipt calldata receipt, bytes calldata vendorSignature)
        external
        payable
        nonReentrant
        returns (bytes32 escrowId, uint256 qieSpent)
    {
        escrowId = _create(receipt, vendorSignature);

        uint256 maxQieIn = _oracleMaxQieIn(receipt.amount);
        (bool quoted, uint256 qieIn) = _routerQuote(receipt.amount);
        if (!quoted) revert NoLiquidity();
        if (qieIn > maxQieIn) revert PriceAboveOracle(qieIn, maxQieIn);
        if (qieIn > msg.value) revert InsufficientQie(qieIn, msg.value);

        uint256 qieBefore = address(this).balance;
        uint256 tokenBefore = token.balanceOf(address(this));
        router.swapETHForExactTokens{value: qieIn}(
            receipt.amount, _path(), address(this), block.timestamp
        );
        _requireReceived(tokenBefore, receipt.amount);

        qieSpent = qieBefore - address(this).balance;
        _escrows[escrowId].qieSpent = uint128(qieSpent);
        _emitFunded(escrowId, qieSpent);

        uint256 change = msg.value - qieSpent;
        if (change != 0) Address.sendValue(payable(receipt.buyer), change);
    }

    /// @inheritdoc IProtectedPay
    function confirmDelivery(
        bytes32 escrowId,
        bytes calldata vendorSignature,
        bytes calldata buyerSignature
    ) external nonReentrant returns (bool tradeRecorded, uint256 tradeId) {
        Escrow storage escrow = _openEscrow(escrowId);
        ITradeLog.Receipt memory receipt = ITradeLog.Receipt({
            vendor: escrow.vendor,
            buyer: escrow.buyer,
            orderHash: escrow.orderHash,
            amount: escrow.amount,
            currency: CURRENCY,
            deadline: escrow.deadline
        });
        bytes32 digest = tradeLog.receiptDigest(receipt);
        // Both signatures must be valid, so nobody holding the buyer's signature can submit a
        // bad seller signature to keep the delivery off the seller's track record.
        if (!SignatureChecker.isValidSignatureNow(receipt.vendor, digest, vendorSignature)) {
            revert InvalidVendorSignature();
        }
        if (!SignatureChecker.isValidSignatureNow(receipt.buyer, digest, buyerSignature)) {
            revert InvalidBuyerSignature();
        }

        // TradeLog.record's other revert conditions were ruled out at funding (registered
        // seller, no self-trade), so recording is skipped only when the receipt has expired or
        // the order was already recorded, and never blocks the seller's payment.
        tradeRecorded = block.timestamp <= receipt.deadline
            && !tradeLog.isOrderRecorded(receipt.vendor, receipt.orderHash);

        _settle(escrow, EscrowStatus.Confirmed, 0);
        if (tradeRecorded) tradeId = tradeLog.record(receipt, vendorSignature, buyerSignature);
        emit DeliveryConfirmed(
            escrowId, receipt.vendor, receipt.buyer, receipt.amount, tradeRecorded, tradeId
        );
    }

    /// @inheritdoc IProtectedPay
    function openDispute(bytes32 escrowId, string calldata reason) external {
        if (bytes(reason).length > MAX_TEXT_LENGTH) revert TextTooLong();
        Escrow storage escrow = _escrow(escrowId);
        if (escrow.buyer != _msgSender()) revert NotBuyer(escrowId);
        if (escrow.status == EscrowStatus.Disputed) revert EscrowDisputed(escrowId);
        if (escrow.status != EscrowStatus.Funded) revert EscrowNotOpen(escrowId, escrow.status);
        if (block.timestamp >= escrow.releaseAfter) revert ProtectionWindowClosed(escrowId);

        escrow.status = EscrowStatus.Disputed;
        _notes[escrowId].reason = reason;
        emit DisputeOpened(escrowId, escrow.buyer, reason);
    }

    // =======================================================================================
    // Seller
    // =======================================================================================

    /// @inheritdoc IProtectedPay
    function respond(bytes32 escrowId, string calldata response) external {
        if (bytes(response).length == 0) revert EmptyText();
        if (bytes(response).length > MAX_TEXT_LENGTH) revert TextTooLong();
        Escrow storage escrow = _escrow(escrowId);
        if (escrow.vendor != _msgSender()) revert NotVendor(escrowId);
        if (escrow.status != EscrowStatus.Disputed) revert EscrowNotDisputed(escrowId);
        _notes[escrowId].response = response;
        emit VendorResponded(escrowId, escrow.vendor, response);
    }

    /// @inheritdoc IProtectedPay
    function refund(bytes32 escrowId) external nonReentrant {
        Escrow storage escrow = _openEscrow(escrowId);
        if (escrow.vendor != _msgSender()) revert NotVendor(escrowId);
        uint128 amount = escrow.amount;
        _settle(escrow, EscrowStatus.Refunded, amount);
        emit EscrowRefunded(escrowId, escrow.buyer, amount);
    }

    /// @inheritdoc IProtectedPay
    function claim(bytes32 escrowId) external nonReentrant {
        Escrow storage escrow = _escrow(escrowId);
        if (escrow.status == EscrowStatus.Disputed) revert EscrowDisputed(escrowId);
        if (escrow.status != EscrowStatus.Funded) revert EscrowNotOpen(escrowId, escrow.status);
        if (block.timestamp < escrow.releaseAfter) {
            revert ReleaseNotDue(escrowId, escrow.releaseAfter);
        }
        _settle(escrow, EscrowStatus.Claimed, 0);
        emit EscrowClaimed(escrowId, escrow.vendor, escrow.amount);
    }

    // =======================================================================================
    // Resolver
    // =======================================================================================

    /// @inheritdoc IProtectedPay
    function resolveDispute(bytes32 escrowId, uint128 refundAmount, string calldata note)
        external
        nonReentrant
    {
        address resolver = _msgSender();
        if (!_isResolver(resolver)) revert NotResolver(resolver);
        if (bytes(note).length > MAX_TEXT_LENGTH) revert TextTooLong();
        Escrow storage escrow = _escrow(escrowId);
        if (escrow.status != EscrowStatus.Disputed) revert EscrowNotDisputed(escrowId);
        if (refundAmount > escrow.amount) revert RefundExceedsAmount(refundAmount, escrow.amount);

        _notes[escrowId].resolution = note;
        uint128 toVendor = _settle(escrow, EscrowStatus.Resolved, refundAmount);
        emit DisputeResolved(escrowId, resolver, refundAmount, toVendor, note);
    }

    // =======================================================================================
    // Views
    // =======================================================================================

    /// @inheritdoc IProtectedPay
    function escrowIdOf(address vendor, bytes32 orderHash) public pure returns (bytes32) {
        return keccak256(abi.encode(vendor, orderHash));
    }

    /// @inheritdoc IProtectedPay
    /// @dev An unfunded id returns an empty escrow with status `None` rather than reverting, so
    ///      apps can ask "is this receipt paid?" in one call.
    function getEscrow(bytes32 escrowId) external view returns (Escrow memory) {
        return _escrows[escrowId];
    }

    /// @inheritdoc IProtectedPay
    function disputeNotesOf(bytes32 escrowId) external view returns (DisputeNotes memory) {
        return _notes[escrowId];
    }

    /// @inheritdoc IProtectedPay
    function quoteQie(uint128 amount) external view returns (QieQuote memory quote) {
        (, int256 answer,, uint256 updatedAt,) = priceFeed.latestRoundData();
        quote.price = answer;
        quote.priceDecimals = _feedDecimals;
        quote.priceUpdatedAt = updatedAt;
        quote.priceFresh = _isFresh(answer, updatedAt);
        if (quote.priceFresh) quote.maxQieIn = _maxQieIn(amount, uint256(answer));
        (, quote.qieIn) = _routerQuote(amount);
    }

    /// @inheritdoc IProtectedPay
    function isResolver(address account) external view returns (bool) {
        return _isResolver(account);
    }

    function escrowCount() external view returns (uint256) {
        return _escrowIds.length;
    }

    function escrowIdsPage(uint256 offset, uint256 limit)
        external
        view
        returns (bytes32[] memory)
    {
        return _page(_escrowIds, offset, limit);
    }

    function vendorEscrowCount(address vendor) external view returns (uint256) {
        return _vendorEscrows[vendor].length;
    }

    function escrowIdsOfVendor(address vendor, uint256 offset, uint256 limit)
        external
        view
        returns (bytes32[] memory)
    {
        return _page(_vendorEscrows[vendor], offset, limit);
    }

    function buyerEscrowCount(address buyer) external view returns (uint256) {
        return _buyerEscrows[buyer].length;
    }

    function escrowIdsOfBuyer(address buyer, uint256 offset, uint256 limit)
        external
        view
        returns (bytes32[] memory)
    {
        return _page(_buyerEscrows[buyer], offset, limit);
    }

    // =======================================================================================
    // Internal
    // =======================================================================================

    /// @dev Validates a receipt the caller is paying and opens its escrow (without moving money).
    function _create(ITradeLog.Receipt calldata receipt, bytes calldata vendorSignature)
        private
        returns (bytes32 escrowId)
    {
        if (fundingPaused) revert FundingPaused();
        address buyer = _msgSender();
        if (receipt.buyer != buyer) revert BuyerMismatch(receipt.buyer, buyer);
        if (receipt.vendor == buyer) revert SelfTrade();
        if (receipt.currency != CURRENCY) revert UnsupportedCurrency(receipt.currency);
        if (receipt.amount == 0) revert ZeroAmount();
        if (block.timestamp > receipt.deadline) revert ReceiptExpired(receipt.deadline);
        if (!registry.isRegistered(receipt.vendor)) revert VendorNotRegistered(receipt.vendor);
        if (tradeLog.isOrderRecorded(receipt.vendor, receipt.orderHash)) {
            revert OrderAlreadyRecorded(receipt.orderHash);
        }
        escrowId = escrowIdOf(receipt.vendor, receipt.orderHash);
        if (_escrows[escrowId].status != EscrowStatus.None) revert EscrowExists(escrowId);
        if (
            !SignatureChecker.isValidSignatureNow(
                receipt.vendor, tradeLog.receiptDigest(receipt), vendorSignature
            )
        ) revert InvalidVendorSignature();

        uint64 nowTs = uint64(block.timestamp);
        _escrows[escrowId] = Escrow({
            vendor: receipt.vendor,
            fundedAt: nowTs,
            status: EscrowStatus.Funded,
            buyer: buyer,
            releaseAfter: nowTs + releaseDelay,
            orderHash: receipt.orderHash,
            amount: receipt.amount,
            deadline: receipt.deadline,
            closedAt: 0,
            refunded: 0,
            qieSpent: 0
        });
        _escrowIds.push(escrowId);
        _vendorEscrows[receipt.vendor].push(escrowId);
        _buyerEscrows[buyer].push(escrowId);
    }

    function _emitFunded(bytes32 escrowId, uint256 qieSpent) private {
        Escrow storage escrow = _escrows[escrowId];
        emit EscrowFunded(
            escrowId,
            escrow.vendor,
            escrow.buyer,
            escrow.orderHash,
            escrow.amount,
            escrow.releaseAfter,
            qieSpent
        );
    }

    /// @dev Closes an escrow and pays it out: `toBuyer` to the buyer, the rest to the seller.
    function _settle(Escrow storage escrow, EscrowStatus status, uint128 toBuyer)
        private
        returns (uint128 toVendor)
    {
        escrow.status = status;
        escrow.closedAt = uint64(block.timestamp);
        escrow.refunded = toBuyer;
        toVendor = escrow.amount - toBuyer;
        if (toBuyer != 0) token.safeTransfer(escrow.buyer, toBuyer);
        if (toVendor != 0) token.safeTransfer(escrow.vendor, toVendor);
    }

    function _requireReceived(uint256 balanceBefore, uint256 expected) private view {
        uint256 received = token.balanceOf(address(this)) - balanceBefore;
        if (received < expected) revert SwapShortfall(received, expected);
    }

    /// @dev The most QIE the oracle allows for `amount` tokens. Reverts if the price is unusable.
    function _oracleMaxQieIn(uint128 amount) private view returns (uint256) {
        (, int256 answer,, uint256 updatedAt,) = priceFeed.latestRoundData();
        if (answer <= 0) revert InvalidPrice(answer);
        if (!_isFresh(answer, updatedAt)) revert StalePrice(updatedAt, maxPriceAge);
        return _maxQieIn(amount, uint256(answer));
    }

    function _isFresh(int256 answer, uint256 updatedAt) private view returns (bool) {
        return
            answer > 0 && updatedAt <= block.timestamp && block.timestamp - updatedAt <= maxPriceAge;
    }

    /// @dev Fair QIE for `amount` tokens at `price` (rounded up), plus the slippage allowance.
    function _maxQieIn(uint128 amount, uint256 price) private view returns (uint256) {
        uint256 fair = Math.mulDiv(amount, _quoteScale, price, Math.Rounding.Ceil);
        return Math.mulDiv(fair, BPS + maxSlippageBps, BPS);
    }

    function _routerQuote(uint128 amount) private view returns (bool ok, uint256 qieIn) {
        try router.getAmountsIn(amount, _path()) returns (uint256[] memory amounts) {
            if (amounts.length == 2 && amounts[0] != 0) return (true, amounts[0]);
        } catch {}
        return (false, 0);
    }

    function _path() private view returns (address[] memory path) {
        path = new address[](2);
        path[0] = wrappedQie;
        path[1] = address(token);
    }

    function _isResolver(address account) private view returns (bool) {
        return account == owner() || registry.isAttester(account);
    }

    function _escrow(bytes32 escrowId) private view returns (Escrow storage escrow) {
        escrow = _escrows[escrowId];
        if (escrow.status == EscrowStatus.None) revert UnknownEscrow(escrowId);
    }

    /// @dev An escrow still holding money: funded, or frozen by a dispute.
    function _openEscrow(bytes32 escrowId) private view returns (Escrow storage escrow) {
        escrow = _escrow(escrowId);
        if (escrow.status != EscrowStatus.Funded && escrow.status != EscrowStatus.Disputed) {
            revert EscrowNotOpen(escrowId, escrow.status);
        }
    }

    function _page(bytes32[] storage ids, uint256 offset, uint256 limit)
        private
        view
        returns (bytes32[] memory page)
    {
        (uint256 start, uint256 end) = Paging.bounds(ids.length, offset, limit);
        page = new bytes32[](end - start);
        for (uint256 i = start; i < end; ++i) {
            page[i - start] = ids[i];
        }
    }

    // =======================================================================================
    // ERC-2771 plumbing
    // =======================================================================================

    function _msgSender() internal view override(Context, ERC2771Context) returns (address) {
        return ERC2771Context._msgSender();
    }

    function _msgData() internal view override(Context, ERC2771Context) returns (bytes calldata) {
        return ERC2771Context._msgData();
    }

    function _contextSuffixLength()
        internal
        view
        override(Context, ERC2771Context)
        returns (uint256)
    {
        return ERC2771Context._contextSuffixLength();
    }
}
