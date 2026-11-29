// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ERC2771Context} from "@openzeppelin/contracts/metatx/ERC2771Context.sol";
import {Context} from "@openzeppelin/contracts/utils/Context.sol";

import {IQieIdResolver} from "./interfaces/IQieIdResolver.sol";
import {ITrueVendorRegistry} from "./interfaces/ITrueVendorRegistry.sol";
import {Handles} from "./libraries/Handles.sol";
import {Paging} from "./libraries/Paging.sol";
import {QieNames} from "./libraries/QieNames.sol";

/// @title TrueVendorRegistry
/// @notice A Confirmation-of-Payee registry for social-commerce sellers on QIE.
///
///         1. A seller registers with a QIE ID they control (checked live against QIE ID).
///         2. The seller requests a binding for each sales channel (Instagram handle, WhatsApp
///            number, …) after placing a one-time code in that channel's bio.
///         3. An attester checks the code and approves the request. Each subject can be bound
///            to exactly one seller at a time, so a cloned page can never share the real
///            seller's verified status.
///         4. Optionally, the seller publishes the bank accounts they take payment into, so a
///            buyer can check an account number against them. These are self-asserted (no
///            attester) and stored only as keyed commitments with a masked label.
///
/// @dev Every vendor action supports gas sponsorship through an ERC-2771 trusted forwarder.
///      Bindings expire (max {MAX_BINDING_TTL}) because handles can be sold or hijacked.
contract TrueVendorRegistry is ITrueVendorRegistry, Ownable2Step, ERC2771Context {
    /// @notice Longest validity an attester may grant a binding before re-verification.
    uint64 public constant MAX_BINDING_TTL = 365 days;
    /// @notice Longest masked display hint accepted for private (phone) subjects.
    uint256 public constant MAX_PRIVATE_HINT_LENGTH = 24;
    uint256 public constant MAX_REASON_LENGTH = 280;
    uint256 public constant MAX_LABEL_LENGTH = 64;
    /// @notice Most bank accounts one vendor may publish.
    uint256 public constant MAX_PAYEE_ACCOUNTS = 10;
    /// @notice Longest masked bank-account label, in bytes (e.g. "GTBank ····6789" is 22).
    uint256 public constant MAX_PAYEE_DISPLAY_LENGTH = 48;

    IQieIdResolver private immutable _resolver;

    mapping(address account => string label) private _attesterLabels;
    mapping(address account => bool enabled) private _attesters;

    mapping(address vendor => Vendor) private _vendors;
    mapping(bytes32 nameHash => address vendor) private _vendorByName;
    address[] private _vendorList;

    mapping(bytes32 key => Binding) private _bindings;
    bytes32[] private _bindingKeys;
    mapping(address vendor => bytes32[] keys) private _vendorBindingKeys;
    mapping(address vendor => mapping(bytes32 key => bool listed)) private _listedForVendor;

    BindingRequest[] private _requests;
    /// @dev Open request per vendor and channel, stored as `requestId + 1` (0 = none). Keeps the
    ///      attester queue free of duplicates.
    mapping(address vendor => mapping(bytes32 key => uint256 requestIdPlusOne)) private _openRequest;

    mapping(address vendor => PayeeAccount[] accounts) private _payeeAccounts;
    /// @dev Position of each account in `_payeeAccounts[vendor]`, stored as `index + 1` (0 = none).
    mapping(address vendor => mapping(bytes32 subject => uint256 indexPlusOne)) private
        _payeeAccountIndex;

    modifier onlyAttester() {
        address sender = _msgSender();
        if (!_attesters[sender]) revert NotAttester(sender);
        _;
    }

    /// @param resolver_ QIE ID resolver used to prove name ownership.
    /// @param trustedForwarder_ ERC-2771 forwarder for sponsored transactions.
    /// @param initialOwner Account that manages the attester set.
    constructor(IQieIdResolver resolver_, address trustedForwarder_, address initialOwner)
        Ownable(initialOwner)
        ERC2771Context(trustedForwarder_)
    {
        if (address(resolver_) == address(0) || trustedForwarder_ == address(0)) {
            revert ZeroAddress();
        }
        _resolver = resolver_;
    }

    // =======================================================================================
    // Owner
    // =======================================================================================

    /// @notice Adds, relabels or removes an attester.
    /// @param label Public name shown to buyers next to bindings this attester approved.
    function setAttester(address account, bool enabled, string calldata label) external onlyOwner {
        if (account == address(0)) revert ZeroAddress();
        if (bytes(label).length > MAX_LABEL_LENGTH) revert LabelTooLong();
        _attesters[account] = enabled;
        _attesterLabels[account] = label;
        emit AttesterUpdated(account, enabled, label);
    }

    // =======================================================================================
    // Vendor lifecycle
    // =======================================================================================

    /// @notice Registers the caller as a vendor under `qieName`, or moves them to a new name.
    /// @dev The name must currently resolve to the caller on QIE ID. If another vendor held the
    ///      name, the successful resolution proves they no longer control it, so it is released.
    function register(string calldata qieName) external {
        address vendor = _msgSender();
        if (!QieNames.isValid(qieName)) revert InvalidQieName(qieName);

        address resolved = _resolver.resolveAddress(qieName);
        if (resolved != vendor) revert NameNotOwned(qieName, resolved, vendor);

        bytes32 nameHash = keccak256(bytes(qieName));
        address previousHolder = _vendorByName[nameHash];
        if (previousHolder != address(0) && previousHolder != vendor) {
            _vendors[previousHolder].qieName = "";
            _vendors[previousHolder].updatedAt = uint64(block.timestamp);
            emit VendorNameReleased(previousHolder, qieName);
        }
        _vendorByName[nameHash] = vendor;

        Vendor storage record = _vendors[vendor];
        uint64 nowTs = uint64(block.timestamp);
        if (record.registeredAt == 0) {
            record.registeredAt = nowTs;
            record.updatedAt = nowTs;
            record.qieName = qieName;
            _vendorList.push(vendor);
            emit VendorRegistered(vendor, qieName);
            return;
        }

        string memory previousName = record.qieName;
        bytes32 previousHash = keccak256(bytes(previousName));
        if (previousHash == nameHash) return; // already registered under this name

        if (bytes(previousName).length != 0 && _vendorByName[previousHash] == vendor) {
            delete _vendorByName[previousHash];
        }
        record.qieName = qieName;
        record.updatedAt = nowTs;
        emit VendorNameChanged(vendor, previousName, qieName);
    }

    /// @notice Asks attesters to bind a sales channel to the caller.
    /// @param subject For public platforms, `keccak256(bytes(display))`. For WhatsApp, an
    ///        attester-keyed commitment to the E.164 phone number.
    /// @param display The normalised handle, or a masked phone hint for WhatsApp.
    function requestBinding(Platform platform, bytes32 subject, string calldata display)
        external
        returns (uint256 requestId)
    {
        address vendor = _msgSender();
        if (_vendors[vendor].registeredAt == 0) revert NotRegistered(vendor);
        _validateSubject(platform, subject, display);
        bytes32 key = _bindingKey(platform, subject);
        uint256 open = _openRequest[vendor][key];
        if (open != 0) revert RequestAlreadyPending(open - 1);

        requestId = _requests.length;
        _openRequest[vendor][key] = requestId + 1;
        _requests.push(
            BindingRequest({
                vendor: vendor,
                platform: platform,
                status: RequestStatus.Pending,
                createdAt: uint64(block.timestamp),
                decidedAt: 0,
                decidedBy: address(0),
                subject: subject,
                display: display
            })
        );
        emit BindingRequested(requestId, vendor, platform, subject, display);
    }

    /// @notice Withdraws one of the caller's pending requests.
    function cancelRequest(uint256 requestId) external {
        BindingRequest storage request = _pendingRequest(requestId);
        if (request.vendor != _msgSender()) revert NotRequestOwner(requestId);
        _close(request, RequestStatus.Cancelled);
        emit BindingRequestCancelled(requestId);
    }

    // =======================================================================================
    // Attester actions
    // =======================================================================================

    /// @notice Approves a pending request after the attester has verified control of the
    ///         channel, binding its subject to the requesting vendor until `expiresAt`.
    /// @dev Reverts if the subject is actively bound to a different vendor: that binding must
    ///      be revoked first, which leaves a public audit trail of every ownership change.
    function approveRequest(uint256 requestId, uint64 expiresAt)
        external
        onlyAttester
        returns (bytes32 key)
    {
        BindingRequest storage request = _pendingRequest(requestId);
        if (expiresAt <= block.timestamp || expiresAt > block.timestamp + MAX_BINDING_TTL) {
            revert InvalidExpiry(expiresAt);
        }

        key = _bindingKey(request.platform, request.subject);
        Binding storage binding = _bindings[key];
        address current = binding.vendor;
        if (current != address(0) && current != request.vendor && _isActive(binding)) {
            revert SubjectBoundToOtherVendor(key, current);
        }
        if (current == address(0)) _bindingKeys.push(key);
        if (!_listedForVendor[request.vendor][key]) {
            _listedForVendor[request.vendor][key] = true;
            _vendorBindingKeys[request.vendor].push(key);
        }

        address attester = _msgSender();
        _bindings[key] = Binding({
            vendor: request.vendor,
            platform: request.platform,
            boundAt: uint64(block.timestamp),
            expiresAt: expiresAt,
            attester: attester,
            revoked: false,
            subject: request.subject,
            display: request.display
        });

        _close(request, RequestStatus.Approved);
        emit HandleBound(key, request.vendor, attester, requestId, expiresAt);
    }

    /// @notice Rejects a pending request, e.g. when the verification code was not found.
    function rejectRequest(uint256 requestId, string calldata reason) external onlyAttester {
        if (bytes(reason).length > MAX_REASON_LENGTH) revert ReasonTooLong();
        _close(_pendingRequest(requestId), RequestStatus.Rejected);
        emit BindingRequestRejected(requestId, _msgSender(), reason);
    }

    /// @notice Revokes an active binding. Callable by any attester, the owner, or the bound
    ///         vendor (to unlink a channel they no longer control).
    function revokeBinding(bytes32 key, string calldata reason) external {
        if (bytes(reason).length > MAX_REASON_LENGTH) revert ReasonTooLong();
        Binding storage binding = _bindings[key];
        if (binding.vendor == address(0) || binding.revoked) revert BindingNotActive(key);

        address caller = _msgSender();
        if (caller != binding.vendor && !_attesters[caller] && caller != owner()) {
            revert NotAuthorizedToRevoke(key, caller);
        }
        binding.revoked = true;
        emit BindingRevoked(key, binding.vendor, caller, reason);
    }

    // =======================================================================================
    // Payee bank accounts (self-asserted)
    // =======================================================================================

    /// @notice Publishes a bank account the caller takes payment into.
    /// @param subject Keyed commitment to the account number, computed by the app (the number
    ///        itself never goes on-chain).
    /// @param display Masked label shown to buyers, e.g. "GTBank ····6789".
    function addPayeeAccount(bytes32 subject, string calldata display) external {
        address vendor = _msgSender();
        if (_vendors[vendor].registeredAt == 0) revert NotRegistered(vendor);
        if (subject == bytes32(0)) revert InvalidPayeeAccount();
        uint256 length = bytes(display).length;
        if (length == 0 || length > MAX_PAYEE_DISPLAY_LENGTH) revert InvalidPayeeDisplay();
        if (_payeeAccountIndex[vendor][subject] != 0) revert PayeeAccountExists(subject);
        PayeeAccount[] storage accounts = _payeeAccounts[vendor];
        if (accounts.length >= MAX_PAYEE_ACCOUNTS) revert TooManyPayeeAccounts(MAX_PAYEE_ACCOUNTS);

        accounts.push(
            PayeeAccount({subject: subject, addedAt: uint64(block.timestamp), display: display})
        );
        _payeeAccountIndex[vendor][subject] = accounts.length;
        emit PayeeAccountAdded(vendor, subject, display);
    }

    /// @notice Withdraws one of the caller's published bank accounts.
    function removePayeeAccount(bytes32 subject) external {
        address vendor = _msgSender();
        uint256 indexPlusOne = _payeeAccountIndex[vendor][subject];
        if (indexPlusOne == 0) revert UnknownPayeeAccount(subject);

        PayeeAccount[] storage accounts = _payeeAccounts[vendor];
        uint256 last = accounts.length - 1;
        if (indexPlusOne - 1 != last) {
            PayeeAccount storage moved = accounts[last];
            accounts[indexPlusOne - 1] = moved;
            _payeeAccountIndex[vendor][moved.subject] = indexPlusOne;
        }
        accounts.pop();
        delete _payeeAccountIndex[vendor][subject];
        emit PayeeAccountRemoved(vendor, subject);
    }

    // =======================================================================================
    // Views
    // =======================================================================================

    function resolver() external view returns (IQieIdResolver) {
        return _resolver;
    }

    function isAttester(address account) external view returns (bool) {
        return _attesters[account];
    }

    function attesterLabel(address account) external view returns (string memory) {
        return _attesterLabels[account];
    }

    function isRegistered(address vendor) external view returns (bool) {
        return _vendors[vendor].registeredAt != 0;
    }

    function getVendor(address vendor) external view returns (Vendor memory) {
        return _vendors[vendor];
    }

    function vendorOfName(string calldata qieName) external view returns (address) {
        return _vendorByName[keccak256(bytes(qieName))];
    }

    /// @notice Whether the vendor's registered QIE ID still resolves to them right now.
    /// @dev QIE IDs can expire or be transferred; buyers should never rely on a stale name.
    function isNameCurrent(address vendor) external view returns (bool) {
        string memory name = _vendors[vendor].qieName;
        if (bytes(name).length == 0) return false;
        return _resolver.resolveAddress(name) == vendor;
    }

    function vendorCount() external view returns (uint256) {
        return _vendorList.length;
    }

    function vendorsPage(uint256 offset, uint256 limit)
        external
        view
        returns (address[] memory page)
    {
        (uint256 start, uint256 end) = Paging.bounds(_vendorList.length, offset, limit);
        page = new address[](end - start);
        for (uint256 i = start; i < end; ++i) {
            page[i - start] = _vendorList[i];
        }
    }

    function bindingKey(Platform platform, bytes32 subject) external pure returns (bytes32) {
        return _bindingKey(platform, subject);
    }

    function getBinding(bytes32 key) external view returns (Binding memory) {
        return _bindings[key];
    }

    function isBindingActive(bytes32 key) external view returns (bool) {
        return _isActive(_bindings[key]);
    }

    function lookup(Platform platform, bytes32 subject)
        external
        view
        returns (address vendor, bool active)
    {
        Binding storage binding = _bindings[_bindingKey(platform, subject)];
        return (binding.vendor, _isActive(binding));
    }

    function bindingCount() external view returns (uint256) {
        return _bindingKeys.length;
    }

    function bindingKeysPage(uint256 offset, uint256 limit)
        external
        view
        returns (bytes32[] memory page)
    {
        (uint256 start, uint256 end) = Paging.bounds(_bindingKeys.length, offset, limit);
        page = new bytes32[](end - start);
        for (uint256 i = start; i < end; ++i) {
            page[i - start] = _bindingKeys[i];
        }
    }

    /// @notice Every key ever bound to `vendor`. A key may since have been revoked, expired or
    ///         re-bound to someone else — check `getBinding(key).vendor` and `isBindingActive`.
    function bindingKeysOf(address vendor) external view returns (bytes32[] memory) {
        return _vendorBindingKeys[vendor];
    }

    function requestCount() external view returns (uint256) {
        return _requests.length;
    }

    function getRequest(uint256 requestId) external view returns (BindingRequest memory) {
        if (requestId >= _requests.length) revert UnknownRequest(requestId);
        return _requests[requestId];
    }

    function payeeAccountsOf(address vendor) external view returns (PayeeAccount[] memory) {
        return _payeeAccounts[vendor];
    }

    function hasPayeeAccount(address vendor, bytes32 subject) external view returns (bool) {
        return _payeeAccountIndex[vendor][subject] != 0;
    }

    function requestsPage(uint256 offset, uint256 limit)
        external
        view
        returns (BindingRequest[] memory page)
    {
        (uint256 start, uint256 end) = Paging.bounds(_requests.length, offset, limit);
        page = new BindingRequest[](end - start);
        for (uint256 i = start; i < end; ++i) {
            page[i - start] = _requests[i];
        }
    }

    // =======================================================================================
    // Internal
    // =======================================================================================

    function _bindingKey(Platform platform, bytes32 subject) private pure returns (bytes32) {
        return keccak256(abi.encode(platform, subject));
    }

    function _isActive(Binding storage binding) private view returns (bool) {
        return
            binding.vendor != address(0) && !binding.revoked && binding.expiresAt > block.timestamp;
    }

    /// @dev Records the decision on a pending request and frees its channel for a new request.
    function _close(BindingRequest storage request, RequestStatus status) private {
        request.status = status;
        request.decidedAt = uint64(block.timestamp);
        request.decidedBy = _msgSender();
        delete _openRequest[request.vendor][_bindingKey(request.platform, request.subject)];
    }

    function _pendingRequest(uint256 requestId) private view returns (BindingRequest storage) {
        if (requestId >= _requests.length) revert UnknownRequest(requestId);
        BindingRequest storage request = _requests[requestId];
        if (request.status != RequestStatus.Pending) {
            revert RequestNotPending(requestId, request.status);
        }
        return request;
    }

    function _validateSubject(Platform platform, bytes32 subject, string calldata display)
        private
        pure
    {
        if (platform == Platform.WhatsApp) {
            if (subject == bytes32(0)) revert InvalidSubject();
            if (bytes(display).length > MAX_PRIVATE_HINT_LENGTH) revert InvalidHandle();
            return;
        }
        if (!Handles.isNormalized(display)) revert InvalidHandle();
        if (subject != Handles.subjectOf(display)) revert InvalidSubject();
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
