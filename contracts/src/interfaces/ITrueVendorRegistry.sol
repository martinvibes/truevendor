// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IQieIdResolver} from "./IQieIdResolver.sol";

/// @title ITrueVendorRegistry
/// @notice Binds sellers' social handles and phone numbers to their QIE ID so buyers can
///         confirm who they are paying before money moves.
interface ITrueVendorRegistry {
    // ---------------------------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------------------------

    /// @dev WhatsApp is a private platform: its subject is a keyed commitment to the phone
    ///      number (never the number itself) and `display` is a masked hint.
    enum Platform {
        Instagram,
        TikTok,
        X,
        Facebook,
        Telegram,
        WhatsApp
    }

    enum RequestStatus {
        None,
        Pending,
        Approved,
        Rejected,
        Cancelled
    }

    struct Vendor {
        string qieName;
        uint64 registeredAt;
        uint64 updatedAt;
    }

    struct Binding {
        address vendor;
        Platform platform;
        uint64 boundAt;
        uint64 expiresAt;
        address attester;
        bool revoked;
        bytes32 subject;
        string display;
    }

    struct BindingRequest {
        address vendor;
        Platform platform;
        RequestStatus status;
        uint64 createdAt;
        uint64 decidedAt;
        address decidedBy;
        bytes32 subject;
        string display;
    }

    // ---------------------------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------------------------

    event AttesterUpdated(address indexed attester, bool enabled, string label);
    event VendorRegistered(address indexed vendor, string qieName);
    event VendorNameChanged(address indexed vendor, string previousName, string qieName);
    event VendorNameReleased(address indexed previousHolder, string qieName);
    event BindingRequested(
        uint256 indexed requestId,
        address indexed vendor,
        Platform platform,
        bytes32 subject,
        string display
    );
    event BindingRequestRejected(
        uint256 indexed requestId, address indexed attester, string reason
    );
    event BindingRequestCancelled(uint256 indexed requestId);
    event HandleBound(
        bytes32 indexed key,
        address indexed vendor,
        address indexed attester,
        uint256 requestId,
        uint64 expiresAt
    );
    event BindingRevoked(
        bytes32 indexed key, address indexed vendor, address indexed by, string reason
    );

    // ---------------------------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------------------------

    error ZeroAddress();
    error NotAttester(address account);
    error InvalidQieName(string name);
    error NameNotOwned(string name, address resolved, address caller);
    error NotRegistered(address vendor);
    error InvalidHandle();
    error InvalidSubject();
    error InvalidExpiry(uint64 expiresAt);
    error UnknownRequest(uint256 requestId);
    error RequestNotPending(uint256 requestId, RequestStatus status);
    error NotRequestOwner(uint256 requestId);
    error RequestAlreadyPending(uint256 requestId);
    error SubjectBoundToOtherVendor(bytes32 key, address vendor);
    error BindingNotActive(bytes32 key);
    error NotAuthorizedToRevoke(bytes32 key, address caller);
    error ReasonTooLong();
    error LabelTooLong();

    // ---------------------------------------------------------------------------------------
    // Vendor lifecycle
    // ---------------------------------------------------------------------------------------

    function register(string calldata qieName) external;

    function requestBinding(Platform platform, bytes32 subject, string calldata display)
        external
        returns (uint256 requestId);

    function cancelRequest(uint256 requestId) external;

    // ---------------------------------------------------------------------------------------
    // Attester actions
    // ---------------------------------------------------------------------------------------

    function approveRequest(uint256 requestId, uint64 expiresAt) external returns (bytes32 key);

    function rejectRequest(uint256 requestId, string calldata reason) external;

    function revokeBinding(bytes32 key, string calldata reason) external;

    // ---------------------------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------------------------

    function resolver() external view returns (IQieIdResolver);

    function isAttester(address account) external view returns (bool);

    function attesterLabel(address account) external view returns (string memory);

    function isRegistered(address vendor) external view returns (bool);

    function getVendor(address vendor) external view returns (Vendor memory);

    function vendorOfName(string calldata qieName) external view returns (address);

    function isNameCurrent(address vendor) external view returns (bool);

    function vendorCount() external view returns (uint256);

    function vendorsPage(uint256 offset, uint256 limit) external view returns (address[] memory);

    function bindingKey(Platform platform, bytes32 subject) external pure returns (bytes32);

    function getBinding(bytes32 key) external view returns (Binding memory);

    function isBindingActive(bytes32 key) external view returns (bool);

    function lookup(Platform platform, bytes32 subject)
        external
        view
        returns (address vendor, bool active);

    function bindingCount() external view returns (uint256);

    function bindingKeysPage(uint256 offset, uint256 limit)
        external
        view
        returns (bytes32[] memory);

    function bindingKeysOf(address vendor) external view returns (bytes32[] memory);

    function requestCount() external view returns (uint256);

    function getRequest(uint256 requestId) external view returns (BindingRequest memory);

    function requestsPage(uint256 offset, uint256 limit)
        external
        view
        returns (BindingRequest[] memory);
}
