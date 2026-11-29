// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ITradeLog} from "./ITradeLog.sol";

/// @title IProtectedPay
/// @notice Escrow for paying a seller's signed receipt with buyer protection. The buyer funds a
///         receipt in QUSDC (or native QIE, swapped on QIEDEX), and the money is released to the
///         seller when the buyer confirms delivery, or after a release delay if the buyer stays
///         silent. Within that window the buyer can dispute, which freezes the funds until an
///         attester decides how to split them.
interface IProtectedPay {
    // ---------------------------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------------------------

    /// @dev `Confirmed`, `Claimed`, `Refunded` and `Resolved` are final.
    enum EscrowStatus {
        None,
        /// Holding the buyer's payment; the protection window is running.
        Funded,
        /// The buyer opened a dispute; frozen until resolved, refunded or confirmed.
        Disputed,
        /// The buyer confirmed delivery: paid to the seller and recorded in TradeLog.
        Confirmed,
        /// The buyer stayed silent past `releaseAfter`: paid to the seller, nothing recorded.
        Claimed,
        /// The seller refunded the buyer in full.
        Refunded,
        /// An attester split the payment after a dispute.
        Resolved
    }

    /// @param amount QUSDC held, in 6-decimal units (the receipt's `amount`).
    /// @param deadline The receipt's deadline. Confirming after it still releases the money, but
    ///        TradeLog can no longer record the trade.
    /// @param releaseAfter When the seller may claim a silent buyer's payment. Until then the
    ///        buyer may dispute.
    /// @param refunded QUSDC returned to the buyer when the escrow closed.
    /// @param qieSpent Native QIE the buyer paid when funding through QIEDEX (0 = paid in QUSDC).
    struct Escrow {
        address vendor;
        uint64 fundedAt;
        EscrowStatus status;
        address buyer;
        uint64 releaseAfter;
        bytes32 orderHash;
        uint128 amount;
        uint64 deadline;
        uint64 closedAt;
        uint128 refunded;
        uint128 qieSpent;
    }

    /// @notice What each side said about a dispute, and the resolver's note. Stored so apps
    ///         need no event indexer.
    struct DisputeNotes {
        string reason;
        string response;
        string resolution;
    }

    /// @notice A native-QIE price for a QUSDC amount.
    /// @param qieIn What QIEDEX charges right now for exactly `amount` QUSDC (0 if the pool can't
    ///        fill it).
    /// @param maxQieIn The most {fundWithQie} will spend: the oracle's fair price plus
    ///        `maxSlippageBps`. 0 while the price is stale or invalid.
    /// @param priceFresh Whether the oracle answer is positive and no older than `maxPriceAge`.
    struct QieQuote {
        uint256 qieIn;
        uint256 maxQieIn;
        int256 price;
        uint8 priceDecimals;
        uint256 priceUpdatedAt;
        bool priceFresh;
    }

    // ---------------------------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------------------------

    event EscrowFunded(
        bytes32 indexed escrowId,
        address indexed vendor,
        address indexed buyer,
        bytes32 orderHash,
        uint128 amount,
        uint64 releaseAfter,
        uint256 qieSpent
    );
    event DeliveryConfirmed(
        bytes32 indexed escrowId,
        address indexed vendor,
        address indexed buyer,
        uint128 amount,
        bool tradeRecorded,
        uint256 tradeId
    );
    event EscrowClaimed(bytes32 indexed escrowId, address indexed vendor, uint128 amount);
    event EscrowRefunded(bytes32 indexed escrowId, address indexed buyer, uint128 amount);
    event DisputeOpened(bytes32 indexed escrowId, address indexed buyer, string reason);
    event VendorResponded(bytes32 indexed escrowId, address indexed vendor, string response);
    event DisputeResolved(
        bytes32 indexed escrowId,
        address indexed resolver,
        uint128 toBuyer,
        uint128 toVendor,
        string note
    );
    event ReleaseDelayUpdated(uint64 releaseDelay);
    event MaxPriceAgeUpdated(uint64 maxPriceAge);
    event MaxSlippageUpdated(uint16 maxSlippageBps);
    event FundingPauseSet(bool paused);

    // ---------------------------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------------------------

    error ZeroAddress();
    error InvalidConfig();
    error FundingPaused();
    error BuyerMismatch(address buyer, address caller);
    error SelfTrade();
    error UnsupportedCurrency(bytes8 currency);
    error ZeroAmount();
    error ReceiptExpired(uint64 deadline);
    error VendorNotRegistered(address vendor);
    error OrderAlreadyRecorded(bytes32 orderHash);
    error EscrowExists(bytes32 escrowId);
    error InvalidVendorSignature();
    error InvalidBuyerSignature();
    error UnknownEscrow(bytes32 escrowId);
    error EscrowNotOpen(bytes32 escrowId, EscrowStatus status);
    error EscrowNotDisputed(bytes32 escrowId);
    error EscrowDisputed(bytes32 escrowId);
    error NotBuyer(bytes32 escrowId);
    error NotVendor(bytes32 escrowId);
    error NotResolver(address account);
    error ProtectionWindowClosed(bytes32 escrowId);
    error ReleaseNotDue(bytes32 escrowId, uint64 releaseAfter);
    error RefundExceedsAmount(uint128 refund, uint128 amount);
    error TextTooLong();
    error EmptyText();
    error InvalidPrice(int256 answer);
    error StalePrice(uint256 updatedAt, uint64 maxPriceAge);
    error NoLiquidity();
    error PriceAboveOracle(uint256 qieIn, uint256 maxQieIn);
    error InsufficientQie(uint256 required, uint256 sent);
    error SwapShortfall(uint256 received, uint256 expected);
    error UnexpectedQie();

    // ---------------------------------------------------------------------------------------
    // Buyer
    // ---------------------------------------------------------------------------------------

    /// @notice Pays a seller-signed receipt into escrow in QUSDC, pulled from the buyer.
    /// @dev The buyer approves this contract for `receipt.amount` QUSDC first (QUSDC has no
    ///      EIP-2612 permit). This call itself can be sponsored through the ERC-2771 forwarder.
    function fund(ITradeLog.Receipt calldata receipt, bytes calldata vendorSignature)
        external
        returns (bytes32 escrowId);

    /// @notice Pays a seller-signed receipt into escrow with native QIE, swapped on QIEDEX for
    ///         exactly `receipt.amount` QUSDC. `msg.value` is the most the buyer will spend; any
    ///         QIE not needed is refunded in the same transaction.
    function fundWithQie(ITradeLog.Receipt calldata receipt, bytes calldata vendorSignature)
        external
        payable
        returns (bytes32 escrowId, uint256 qieSpent);

    /// @notice Confirms delivery with the buyer's signature on the receipt, so anyone (e.g. a
    ///         gas-paying relayer) can submit it. Pays the seller and records the co-signed trade
    ///         in TradeLog. Recording is skipped, never blocking payment, if the receipt deadline
    ///         has passed or the order was already recorded.
    function confirmDelivery(
        bytes32 escrowId,
        bytes calldata vendorSignature,
        bytes calldata buyerSignature
    ) external returns (bool tradeRecorded, uint256 tradeId);

    /// @notice Freezes the payment. Only the buyer, only before `releaseAfter`, only once.
    function openDispute(bytes32 escrowId, string calldata reason) external;

    // ---------------------------------------------------------------------------------------
    // Seller
    // ---------------------------------------------------------------------------------------

    /// @notice The seller's public reply to an open dispute. Replying again replaces it.
    function respond(bytes32 escrowId, string calldata response) external;

    /// @notice Returns the full payment to the buyer in QUSDC. The seller may do this at any
    ///         time while the escrow is open, including during a dispute.
    function refund(bytes32 escrowId) external;

    /// @notice Pays the seller once the release delay has passed without a dispute. Anyone may
    ///         call it; the money only ever goes to the seller.
    function claim(bytes32 escrowId) external;

    // ---------------------------------------------------------------------------------------
    // Resolver
    // ---------------------------------------------------------------------------------------

    /// @notice Settles a dispute: `refundAmount` to the buyer, the rest to the seller. Callable
    ///         by a registry attester or the owner.
    function resolveDispute(bytes32 escrowId, uint128 refundAmount, string calldata note)
        external;

    // ---------------------------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------------------------

    /// @notice `keccak256(abi.encode(vendor, orderHash))`: one escrow per order, matching
    ///         TradeLog's one trade per order.
    function escrowIdOf(address vendor, bytes32 orderHash) external pure returns (bytes32);

    function getEscrow(bytes32 escrowId) external view returns (Escrow memory);

    function disputeNotesOf(bytes32 escrowId) external view returns (DisputeNotes memory);

    function quoteQie(uint128 amount) external view returns (QieQuote memory);

    function isResolver(address account) external view returns (bool);

    function escrowCount() external view returns (uint256);

    function escrowIdsPage(uint256 offset, uint256 limit)
        external
        view
        returns (bytes32[] memory);

    function vendorEscrowCount(address vendor) external view returns (uint256);

    function escrowIdsOfVendor(address vendor, uint256 offset, uint256 limit)
        external
        view
        returns (bytes32[] memory);

    function buyerEscrowCount(address buyer) external view returns (uint256);

    function escrowIdsOfBuyer(address buyer, uint256 offset, uint256 limit)
        external
        view
        returns (bytes32[] memory);
}
