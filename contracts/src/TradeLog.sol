// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC2771Context} from "@openzeppelin/contracts/metatx/ERC2771Context.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

import {ITradeLog} from "./interfaces/ITradeLog.sol";
import {ITrueVendorRegistry} from "./interfaces/ITrueVendorRegistry.sol";
import {Paging} from "./libraries/Paging.sol";

/// @title TradeLog
/// @notice Records delivery receipts that both the vendor and the buyer signed, and lets the
///         buyer flag a dispute afterwards. A vendor's public track record (trades, distinct
///         buyers, open disputes) is derived only from these two-party receipts.
/// @dev Receipts are EIP-712 messages verified with `SignatureChecker`, so both EOAs and
///      ERC-1271 smart accounts (e.g. Safe) can sign. Anyone may submit a fully signed receipt,
///      which lets a relayer sponsor gas. Dispute actions accept ERC-2771 forwarded calls.
contract TradeLog is ITradeLog, EIP712, ERC2771Context {
    /// @notice How long after a receipt is recorded the buyer may open a dispute.
    uint64 public constant DISPUTE_WINDOW = 60 days;
    uint256 public constant MAX_TEXT_LENGTH = 280;

    bytes32 public constant RECEIPT_TYPEHASH = keccak256(
        "Receipt(address vendor,address buyer,bytes32 orderHash,uint128 amount,bytes8 currency,uint64 deadline)"
    );

    ITrueVendorRegistry public immutable registry;

    Trade[] private _trades;
    mapping(address vendor => VendorStats) private _stats;
    mapping(address vendor => uint256[] tradeIds) private _vendorTrades;
    mapping(address vendor => mapping(address buyer => bool)) private _hasTraded;
    /// @dev Stored as `tradeId + 1` so that 0 means "not recorded".
    mapping(address vendor => mapping(bytes32 orderHash => uint256 tradeIdPlusOne)) private
        _tradeByOrder;
    mapping(uint256 tradeId => DisputeNotes) private _notes;

    constructor(ITrueVendorRegistry registry_, address trustedForwarder_)
        EIP712("TrueVendor TradeLog", "1")
        ERC2771Context(trustedForwarder_)
    {
        if (address(registry_) == address(0) || trustedForwarder_ == address(0)) {
            revert ZeroAddress();
        }
        registry = registry_;
    }

    // =======================================================================================
    // Mutations
    // =======================================================================================

    /// @inheritdoc ITradeLog
    function record(
        Receipt calldata receipt,
        bytes calldata vendorSignature,
        bytes calldata buyerSignature
    ) external returns (uint256 tradeId) {
        if (block.timestamp > receipt.deadline) revert ReceiptExpired(receipt.deadline);
        if (receipt.buyer == address(0)) revert ZeroAddress();
        if (receipt.vendor == receipt.buyer) revert SelfTrade();
        if (!registry.isRegistered(receipt.vendor)) revert VendorNotRegistered(receipt.vendor);
        if (_tradeByOrder[receipt.vendor][receipt.orderHash] != 0) {
            revert OrderAlreadyRecorded(receipt.orderHash);
        }

        bytes32 digest = _receiptDigest(receipt);
        if (!SignatureChecker.isValidSignatureNow(receipt.vendor, digest, vendorSignature)) {
            revert InvalidVendorSignature();
        }
        if (!SignatureChecker.isValidSignatureNow(receipt.buyer, digest, buyerSignature)) {
            revert InvalidBuyerSignature();
        }

        tradeId = _trades.length;
        _tradeByOrder[receipt.vendor][receipt.orderHash] = tradeId + 1;
        uint64 nowTs = uint64(block.timestamp);
        _trades.push(
            Trade({
                vendor: receipt.vendor,
                buyer: receipt.buyer,
                orderHash: receipt.orderHash,
                amount: receipt.amount,
                currency: receipt.currency,
                recordedAt: nowTs,
                dispute: DisputeStatus.None
            })
        );
        _vendorTrades[receipt.vendor].push(tradeId);

        VendorStats storage stats = _stats[receipt.vendor];
        stats.trades += 1;
        if (!_hasTraded[receipt.vendor][receipt.buyer]) {
            _hasTraded[receipt.vendor][receipt.buyer] = true;
            stats.distinctBuyers += 1;
        }
        if (stats.firstTradeAt == 0) stats.firstTradeAt = nowTs;
        stats.lastTradeAt = nowTs;

        emit TradeRecorded(
            tradeId,
            receipt.vendor,
            receipt.buyer,
            receipt.orderHash,
            receipt.amount,
            receipt.currency
        );
    }

    /// @inheritdoc ITradeLog
    function openDispute(uint256 tradeId, string calldata reason) external {
        if (bytes(reason).length > MAX_TEXT_LENGTH) revert TextTooLong();
        Trade storage trade = _trade(tradeId);
        if (trade.buyer != _msgSender()) revert NotBuyer(tradeId);
        if (trade.dispute != DisputeStatus.None) revert DisputeAlreadyOpened(tradeId);
        if (block.timestamp > trade.recordedAt + DISPUTE_WINDOW) {
            revert DisputeWindowClosed(tradeId);
        }

        trade.dispute = DisputeStatus.Open;
        _notes[tradeId].reason = reason;
        VendorStats storage stats = _stats[trade.vendor];
        stats.openDisputes += 1;
        stats.totalDisputes += 1;
        emit DisputeOpened(tradeId, trade.buyer, reason);
    }

    /// @inheritdoc ITradeLog
    function withdrawDispute(uint256 tradeId) external {
        Trade storage trade = _trade(tradeId);
        if (trade.buyer != _msgSender()) revert NotBuyer(tradeId);
        if (trade.dispute != DisputeStatus.Open) revert NoOpenDispute(tradeId);

        trade.dispute = DisputeStatus.Withdrawn;
        _stats[trade.vendor].openDisputes -= 1;
        emit DisputeWithdrawn(tradeId, trade.buyer);
    }

    /// @inheritdoc ITradeLog
    function respond(uint256 tradeId, string calldata response) external {
        if (bytes(response).length == 0) revert EmptyText();
        if (bytes(response).length > MAX_TEXT_LENGTH) revert TextTooLong();
        Trade storage trade = _trade(tradeId);
        if (trade.vendor != _msgSender()) revert NotVendor(tradeId);
        if (trade.dispute != DisputeStatus.Open) revert NoOpenDispute(tradeId);
        _notes[tradeId].response = response;
        emit VendorResponded(tradeId, trade.vendor, response);
    }

    // =======================================================================================
    // Views
    // =======================================================================================

    /// @inheritdoc ITradeLog
    function receiptDigest(Receipt calldata receipt) external view returns (bytes32) {
        return _receiptDigest(receipt);
    }

    function getTrade(uint256 tradeId) external view returns (Trade memory) {
        return _trade(tradeId);
    }

    function tradeCount() external view returns (uint256) {
        return _trades.length;
    }

    function statsOf(address vendor) external view returns (VendorStats memory) {
        return _stats[vendor];
    }

    function hasTraded(address vendor, address buyer) external view returns (bool) {
        return _hasTraded[vendor][buyer];
    }

    function isOrderRecorded(address vendor, bytes32 orderHash) external view returns (bool) {
        return _tradeByOrder[vendor][orderHash] != 0;
    }

    /// @inheritdoc ITradeLog
    function tradeIdOf(address vendor, bytes32 orderHash) external view returns (uint256) {
        uint256 idPlusOne = _tradeByOrder[vendor][orderHash];
        if (idPlusOne == 0) revert UnknownOrder(vendor, orderHash);
        return idPlusOne - 1;
    }

    function tradeIdsOf(address vendor, uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory page)
    {
        uint256[] storage ids = _vendorTrades[vendor];
        (uint256 start, uint256 end) = Paging.bounds(ids.length, offset, limit);
        page = new uint256[](end - start);
        for (uint256 i = start; i < end; ++i) {
            page[i - start] = ids[i];
        }
    }

    /// @inheritdoc ITradeLog
    function disputeNotesOf(uint256 tradeId) external view returns (DisputeNotes memory) {
        _trade(tradeId);
        return _notes[tradeId];
    }

    // =======================================================================================
    // Internal
    // =======================================================================================

    function _receiptDigest(Receipt calldata receipt) private view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    RECEIPT_TYPEHASH,
                    receipt.vendor,
                    receipt.buyer,
                    receipt.orderHash,
                    receipt.amount,
                    receipt.currency,
                    receipt.deadline
                )
            )
        );
    }

    function _trade(uint256 tradeId) private view returns (Trade storage) {
        if (tradeId >= _trades.length) revert UnknownTrade(tradeId);
        return _trades[tradeId];
    }
}
