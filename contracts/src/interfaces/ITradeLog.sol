// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title ITradeLog
/// @notice Delivery receipts co-signed by a vendor and a buyer. Each receipt is evidence that a
///         real buyer received what they paid for, which is what a vendor's track record is
///         built from.
interface ITradeLog {
    /// @notice The EIP-712 message both parties sign.
    /// @param orderHash Hash of the off-chain order details (item, payment reference, …); the
    ///        details stay private, the commitment is public. Unique per vendor.
    /// @param amount Optional order value in minor units (0 = undisclosed).
    /// @param currency Optional ISO-4217-style code, e.g. `bytes8("NGN")`.
    struct Receipt {
        address vendor;
        address buyer;
        bytes32 orderHash;
        uint128 amount;
        bytes8 currency;
        uint64 deadline;
    }

    enum DisputeStatus {
        None,
        Open,
        Withdrawn
    }

    struct Trade {
        address vendor;
        address buyer;
        bytes32 orderHash;
        uint128 amount;
        bytes8 currency;
        uint64 recordedAt;
        DisputeStatus dispute;
    }

    struct VendorStats {
        uint32 trades;
        uint32 distinctBuyers;
        uint32 openDisputes;
        uint32 totalDisputes;
        uint64 firstTradeAt;
        uint64 lastTradeAt;
    }

    event TradeRecorded(
        uint256 indexed tradeId,
        address indexed vendor,
        address indexed buyer,
        bytes32 orderHash,
        uint128 amount,
        bytes8 currency
    );
    event DisputeOpened(uint256 indexed tradeId, address indexed buyer, string reason);
    event DisputeWithdrawn(uint256 indexed tradeId, address indexed buyer);
    event VendorResponded(uint256 indexed tradeId, address indexed vendor, string response);

    error ZeroAddress();
    error ReceiptExpired(uint64 deadline);
    error VendorNotRegistered(address vendor);
    error SelfTrade();
    error InvalidVendorSignature();
    error InvalidBuyerSignature();
    error OrderAlreadyRecorded(bytes32 orderHash);
    error UnknownTrade(uint256 tradeId);
    error UnknownOrder(address vendor, bytes32 orderHash);
    error NotBuyer(uint256 tradeId);
    error NotVendor(uint256 tradeId);
    error DisputeWindowClosed(uint256 tradeId);
    error DisputeAlreadyOpened(uint256 tradeId);
    error NoOpenDispute(uint256 tradeId);
    error TextTooLong();

    function record(
        Receipt calldata receipt,
        bytes calldata vendorSignature,
        bytes calldata buyerSignature
    ) external returns (uint256 tradeId);

    function openDispute(uint256 tradeId, string calldata reason) external;

    function withdrawDispute(uint256 tradeId) external;

    function respond(uint256 tradeId, string calldata response) external;

    function receiptDigest(Receipt calldata receipt) external view returns (bytes32);

    function getTrade(uint256 tradeId) external view returns (Trade memory);

    function tradeCount() external view returns (uint256);

    function statsOf(address vendor) external view returns (VendorStats memory);

    function hasTraded(address vendor, address buyer) external view returns (bool);

    function isOrderRecorded(address vendor, bytes32 orderHash) external view returns (bool);

    /// @notice The trade recorded for a vendor's order, so a buyer holding the receipt link can
    ///         find it to open a dispute. Reverts with {UnknownOrder} if it was never recorded.
    function tradeIdOf(address vendor, bytes32 orderHash) external view returns (uint256);

    function tradeIdsOf(address vendor, uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory);
}
