// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

import {TrueVendorRegistry} from "../src/TrueVendorRegistry.sol";
import {IQieIdResolver} from "../src/interfaces/IQieIdResolver.sol";
import {ITrueVendorRegistry} from "../src/interfaces/ITrueVendorRegistry.sol";
import {BaseTest} from "./utils/BaseTest.sol";

contract TrueVendorRegistryTest is BaseTest {
    ITrueVendorRegistry.Platform internal constant INSTAGRAM =
        ITrueVendorRegistry.Platform.Instagram;
    ITrueVendorRegistry.Platform internal constant WHATSAPP = ITrueVendorRegistry.Platform.WhatsApp;

    // =======================================================================================
    // Construction & attesters
    // =======================================================================================

    function test_constructorRejectsZeroAddresses() public {
        vm.expectRevert(ITrueVendorRegistry.ZeroAddress.selector);
        new TrueVendorRegistry(IQieIdResolver(address(0)), address(forwarder), owner);
        vm.expectRevert(ITrueVendorRegistry.ZeroAddress.selector);
        new TrueVendorRegistry(adapter, address(0), owner);
    }

    function test_ownerManagesAttesters() public {
        vm.expectEmit(address(registry));
        emit ITrueVendorRegistry.AttesterUpdated(stranger, true, "ScamWatchNG");
        vm.prank(owner);
        registry.setAttester(stranger, true, "ScamWatchNG");
        assertTrue(registry.isAttester(stranger));
        assertEq(registry.attesterLabel(stranger), "ScamWatchNG");

        vm.prank(owner);
        registry.setAttester(stranger, false, "");
        assertFalse(registry.isAttester(stranger));
    }

    function test_onlyOwnerManagesAttesters() public {
        vm.expectRevert(
            abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger)
        );
        vm.prank(stranger);
        registry.setAttester(stranger, true, "me");
    }

    function test_setAttesterValidatesInput() public {
        vm.startPrank(owner);
        vm.expectRevert(ITrueVendorRegistry.ZeroAddress.selector);
        registry.setAttester(address(0), true, "x");
        vm.expectRevert(ITrueVendorRegistry.LabelTooLong.selector);
        registry.setAttester(stranger, true, string(new bytes(65)));
        vm.stopPrank();
    }

    function test_ownershipTransferIsTwoStep() public {
        vm.prank(owner);
        registry.transferOwnership(stranger);
        assertEq(registry.owner(), owner);
        vm.prank(stranger);
        registry.acceptOwnership();
        assertEq(registry.owner(), stranger);
    }

    // =======================================================================================
    // Registration
    // =======================================================================================

    function test_registerWithOwnedQieName() public {
        vm.expectEmit(address(registry));
        emit ITrueVendorRegistry.VendorRegistered(vendor, VENDOR_NAME);
        _register(vendor, VENDOR_NAME);

        assertTrue(registry.isRegistered(vendor));
        assertEq(registry.getVendor(vendor).qieName, VENDOR_NAME);
        assertEq(registry.getVendor(vendor).registeredAt, block.timestamp);
        assertEq(registry.vendorOfName(VENDOR_NAME), vendor);
        assertTrue(registry.isNameCurrent(vendor));
        assertEq(registry.vendorCount(), 1);
    }

    function test_registerRejectsNameOwnedBySomeoneElse() public {
        vm.expectRevert(
            abi.encodeWithSelector(
                ITrueVendorRegistry.NameNotOwned.selector, VENDOR_NAME, vendor, clone
            )
        );
        _register(clone, VENDOR_NAME);
    }

    function test_registerRejectsUnknownName() public {
        vm.expectRevert(
            abi.encodeWithSelector(
                ITrueVendorRegistry.NameNotOwned.selector, "ghost.qie", address(0), vendor
            )
        );
        _register(vendor, "ghost.qie");
    }

    function test_registerRejectsNonCanonicalName() public {
        vm.expectRevert(
            abi.encodeWithSelector(ITrueVendorRegistry.InvalidQieName.selector, "AdaFashion.qie")
        );
        _register(vendor, "AdaFashion.qie");
    }

    function test_reRegisteringSameNameIsIdempotent() public {
        _register(vendor, VENDOR_NAME);
        _register(vendor, VENDOR_NAME);
        assertEq(registry.vendorCount(), 1);
    }

    function test_vendorCanMoveToANewName() public {
        _register(vendor, VENDOR_NAME);
        premiumNames.setRecord("ada.qie", "evm", Strings.toHexString(vendor));

        vm.expectEmit(address(registry));
        emit ITrueVendorRegistry.VendorNameChanged(vendor, VENDOR_NAME, "ada.qie");
        _register(vendor, "ada.qie");

        assertEq(registry.getVendor(vendor).qieName, "ada.qie");
        assertEq(registry.vendorOfName("ada.qie"), vendor);
        assertEq(registry.vendorOfName(VENDOR_NAME), address(0));
        assertEq(registry.vendorCount(), 1);
    }

    function test_transferredNameIsReleasedFromPreviousHolder() public {
        _register(vendor, VENDOR_NAME);
        // The name is sold: QIE ID now resolves it to the clone's wallet.
        premiumNames.setRecord(VENDOR_NAME, "evm", Strings.toHexString(clone));
        assertFalse(registry.isNameCurrent(vendor));

        vm.expectEmit(address(registry));
        emit ITrueVendorRegistry.VendorNameReleased(vendor, VENDOR_NAME);
        _register(clone, VENDOR_NAME);

        assertEq(registry.vendorOfName(VENDOR_NAME), clone);
        assertEq(registry.getVendor(vendor).qieName, "");
        assertFalse(registry.isNameCurrent(vendor));
        assertTrue(registry.isNameCurrent(clone));
    }

    function test_isNameCurrentIsFalseForUnregistered() public view {
        assertFalse(registry.isNameCurrent(stranger));
    }

    // =======================================================================================
    // Binding requests
    // =======================================================================================

    function test_requestBindingRequiresRegistration() public {
        vm.expectRevert(abi.encodeWithSelector(ITrueVendorRegistry.NotRegistered.selector, vendor));
        _request(vendor, INSTAGRAM, HANDLE);
    }

    function test_requestBindingStoresPendingRequest() public {
        _register(vendor, VENDOR_NAME);
        vm.expectEmit(address(registry));
        emit ITrueVendorRegistry.BindingRequested(
            0, vendor, INSTAGRAM, keccak256(bytes(HANDLE)), HANDLE
        );
        uint256 id = _request(vendor, INSTAGRAM, HANDLE);

        ITrueVendorRegistry.BindingRequest memory request = registry.getRequest(id);
        assertEq(request.vendor, vendor);
        assertEq(uint8(request.status), uint8(ITrueVendorRegistry.RequestStatus.Pending));
        assertEq(request.display, HANDLE);
        assertEq(registry.requestCount(), 1);
    }

    function test_requestBindingRejectsUnnormalisedHandle() public {
        _register(vendor, VENDOR_NAME);
        vm.expectRevert(ITrueVendorRegistry.InvalidHandle.selector);
        vm.prank(vendor);
        registry.requestBinding(INSTAGRAM, keccak256("@Ada.Fashion"), "@Ada.Fashion");
    }

    function test_requestBindingRejectsMismatchedSubject() public {
        _register(vendor, VENDOR_NAME);
        vm.expectRevert(ITrueVendorRegistry.InvalidSubject.selector);
        vm.prank(vendor);
        registry.requestBinding(INSTAGRAM, keccak256("someone.else"), HANDLE);
    }

    function test_whatsappUsesOpaqueCommitmentAndMaskedHint() public {
        _register(vendor, VENDOR_NAME);
        bytes32 commitment = keccak256("hmac(+2348031234567)");
        vm.prank(vendor);
        uint256 id = registry.requestBinding(WHATSAPP, commitment, "+234 *** *** 4567");
        bytes32 key = _approve(id);

        (address bound, bool active) = registry.lookup(WHATSAPP, commitment);
        assertEq(bound, vendor);
        assertTrue(active);
        assertEq(registry.getBinding(key).display, "+234 *** *** 4567");
    }

    function test_whatsappRejectsEmptyCommitmentAndLongHint() public {
        _register(vendor, VENDOR_NAME);
        vm.startPrank(vendor);
        vm.expectRevert(ITrueVendorRegistry.InvalidSubject.selector);
        registry.requestBinding(WHATSAPP, bytes32(0), "+234 *** 4567");
        vm.expectRevert(ITrueVendorRegistry.InvalidHandle.selector);
        registry.requestBinding(WHATSAPP, keccak256("c"), "+2348031234567 (leaks the full number)");
        vm.stopPrank();
    }

    function test_vendorCanCancelOwnPendingRequest() public {
        _register(vendor, VENDOR_NAME);
        uint256 id = _request(vendor, INSTAGRAM, HANDLE);

        vm.expectRevert(abi.encodeWithSelector(ITrueVendorRegistry.NotRequestOwner.selector, id));
        vm.prank(stranger);
        registry.cancelRequest(id);

        vm.prank(vendor);
        registry.cancelRequest(id);
        assertEq(
            uint8(registry.getRequest(id).status),
            uint8(ITrueVendorRegistry.RequestStatus.Cancelled)
        );

        vm.expectRevert(
            abi.encodeWithSelector(
                ITrueVendorRegistry.RequestNotPending.selector,
                id,
                ITrueVendorRegistry.RequestStatus.Cancelled
            )
        );
        _approve(id);
    }

    function test_duplicateRequestForSameChannelIsRejected() public {
        _register(vendor, VENDOR_NAME);
        uint256 id = _request(vendor, INSTAGRAM, HANDLE);

        vm.expectRevert(
            abi.encodeWithSelector(ITrueVendorRegistry.RequestAlreadyPending.selector, id)
        );
        _request(vendor, INSTAGRAM, HANDLE);

        // A different platform, or another vendor's claim on the same handle, is independent.
        _request(vendor, ITrueVendorRegistry.Platform.TikTok, HANDLE);
        _register(clone, CLONE_NAME);
        _request(clone, INSTAGRAM, HANDLE);
    }

    function test_decidedRequestFreesTheChannelForANewRequest() public {
        _register(vendor, VENDOR_NAME);

        uint256 cancelled = _request(vendor, INSTAGRAM, HANDLE);
        vm.prank(vendor);
        registry.cancelRequest(cancelled);

        uint256 rejected = _request(vendor, INSTAGRAM, HANDLE);
        vm.prank(attester);
        registry.rejectRequest(rejected, "code not found in bio");

        _approve(_request(vendor, INSTAGRAM, HANDLE));
        // Renewal before expiry is a fresh request.
        _request(vendor, INSTAGRAM, HANDLE);
        assertEq(registry.requestCount(), 4);
    }

    function test_getRequestRevertsForUnknownId() public {
        vm.expectRevert(abi.encodeWithSelector(ITrueVendorRegistry.UnknownRequest.selector, 7));
        registry.getRequest(7);
    }

    // =======================================================================================
    // Approval
    // =======================================================================================

    function test_attesterApprovesRequestIntoActiveBinding() public {
        _register(vendor, VENDOR_NAME);
        uint256 id = _request(vendor, INSTAGRAM, HANDLE);
        bytes32 expectedKey = registry.bindingKey(INSTAGRAM, keccak256(bytes(HANDLE)));
        uint64 expiry = uint64(block.timestamp + 180 days);

        vm.expectEmit(address(registry));
        emit ITrueVendorRegistry.HandleBound(expectedKey, vendor, attester, id, expiry);
        vm.prank(attester);
        bytes32 key = registry.approveRequest(id, expiry);

        assertEq(key, expectedKey);
        ITrueVendorRegistry.Binding memory binding = registry.getBinding(key);
        assertEq(binding.vendor, vendor);
        assertEq(binding.attester, attester);
        assertEq(binding.display, HANDLE);
        assertTrue(registry.isBindingActive(key));
        assertEq(registry.bindingCount(), 1);
        assertEq(registry.bindingKeysOf(vendor).length, 1);
        assertEq(
            uint8(registry.getRequest(id).status), uint8(ITrueVendorRegistry.RequestStatus.Approved)
        );
    }

    function test_onlyAttesterCanApprove() public {
        _register(vendor, VENDOR_NAME);
        uint256 id = _request(vendor, INSTAGRAM, HANDLE);
        vm.expectRevert(abi.encodeWithSelector(ITrueVendorRegistry.NotAttester.selector, vendor));
        vm.prank(vendor);
        registry.approveRequest(id, uint64(block.timestamp + 1 days));
    }

    function test_approveValidatesExpiry() public {
        _register(vendor, VENDOR_NAME);
        uint256 id = _request(vendor, INSTAGRAM, HANDLE);
        uint64 tooLate = uint64(block.timestamp + 366 days);

        vm.startPrank(attester);
        vm.expectRevert(
            abi.encodeWithSelector(
                ITrueVendorRegistry.InvalidExpiry.selector, uint64(block.timestamp)
            )
        );
        registry.approveRequest(id, uint64(block.timestamp));
        vm.expectRevert(abi.encodeWithSelector(ITrueVendorRegistry.InvalidExpiry.selector, tooLate));
        registry.approveRequest(id, tooLate);
        vm.stopPrank();
    }

    /// @notice The core anti-clone property: a handle verified for one seller cannot also be
    ///         verified for a lookalike seller while the first binding is active.
    function test_cloneCannotBindAHandleAlreadyBoundToTheRealVendor() public {
        _register(vendor, VENDOR_NAME);
        _register(clone, CLONE_NAME);
        bytes32 key = _bind(vendor, INSTAGRAM, HANDLE);

        uint256 cloneRequest = _request(clone, INSTAGRAM, HANDLE);
        vm.expectRevert(
            abi.encodeWithSelector(
                ITrueVendorRegistry.SubjectBoundToOtherVendor.selector, key, vendor
            )
        );
        _approve(cloneRequest);
    }

    function test_subjectCanMoveVendorsOnlyAfterRevocation() public {
        _register(vendor, VENDOR_NAME);
        _register(clone, CLONE_NAME);
        bytes32 key = _bind(vendor, INSTAGRAM, HANDLE);

        vm.prank(attester);
        registry.revokeBinding(key, "Account sold");
        _bind(clone, INSTAGRAM, HANDLE);

        assertEq(registry.getBinding(key).vendor, clone);
        assertEq(registry.bindingCount(), 1, "key is listed once");
        assertEq(registry.bindingKeysOf(clone).length, 1);
    }

    function test_subjectCanMoveVendorsAfterExpiry() public {
        _register(vendor, VENDOR_NAME);
        _register(clone, CLONE_NAME);
        bytes32 key = _bind(vendor, INSTAGRAM, HANDLE);

        vm.warp(block.timestamp + 181 days);
        assertFalse(registry.isBindingActive(key));
        _bind(clone, INSTAGRAM, HANDLE);
        assertEq(registry.getBinding(key).vendor, clone);
    }

    function test_reVerificationRenewsBindingWithoutDuplicateListing() public {
        _register(vendor, VENDOR_NAME);
        bytes32 key = _bind(vendor, INSTAGRAM, HANDLE);
        vm.warp(block.timestamp + 170 days);
        _bind(vendor, INSTAGRAM, HANDLE);

        assertEq(registry.getBinding(key).expiresAt, block.timestamp + 180 days);
        assertEq(registry.bindingKeysOf(vendor).length, 1);
        assertEq(registry.bindingCount(), 1);
    }

    function test_samehandleOnDifferentPlatformsAreIndependent() public {
        _register(vendor, VENDOR_NAME);
        _register(clone, CLONE_NAME);
        bytes32 instagram = _bind(vendor, INSTAGRAM, HANDLE);
        bytes32 tiktok = _bind(clone, ITrueVendorRegistry.Platform.TikTok, HANDLE);
        assertTrue(instagram != tiktok);
        assertEq(registry.bindingCount(), 2);
    }

    function test_attesterRejectsRequest() public {
        _register(vendor, VENDOR_NAME);
        uint256 id = _request(vendor, INSTAGRAM, HANDLE);

        vm.expectEmit(address(registry));
        emit ITrueVendorRegistry.BindingRequestRejected(id, attester, "Code not found in bio");
        vm.prank(attester);
        registry.rejectRequest(id, "Code not found in bio");
        assertEq(
            uint8(registry.getRequest(id).status), uint8(ITrueVendorRegistry.RequestStatus.Rejected)
        );

        vm.expectRevert(abi.encodeWithSelector(ITrueVendorRegistry.NotAttester.selector, stranger));
        vm.prank(stranger);
        registry.rejectRequest(id, "x");
    }

    function test_rejectRequestLimitsReasonLength() public {
        _register(vendor, VENDOR_NAME);
        uint256 id = _request(vendor, INSTAGRAM, HANDLE);
        vm.expectRevert(ITrueVendorRegistry.ReasonTooLong.selector);
        vm.prank(attester);
        registry.rejectRequest(id, string(new bytes(281)));
    }

    // =======================================================================================
    // Revocation
    // =======================================================================================

    function test_vendorCanUnlinkOwnBinding() public {
        _register(vendor, VENDOR_NAME);
        bytes32 key = _bind(vendor, INSTAGRAM, HANDLE);
        vm.expectEmit(address(registry));
        emit ITrueVendorRegistry.BindingRevoked(key, vendor, vendor, "Closed this page");
        vm.prank(vendor);
        registry.revokeBinding(key, "Closed this page");
        assertFalse(registry.isBindingActive(key));
    }

    function test_ownerCanRevoke() public {
        _register(vendor, VENDOR_NAME);
        bytes32 key = _bind(vendor, INSTAGRAM, HANDLE);
        vm.prank(owner);
        registry.revokeBinding(key, "Court order");
        assertFalse(registry.isBindingActive(key));
    }

    function test_strangerCannotRevoke() public {
        _register(vendor, VENDOR_NAME);
        bytes32 key = _bind(vendor, INSTAGRAM, HANDLE);
        vm.expectRevert(
            abi.encodeWithSelector(
                ITrueVendorRegistry.NotAuthorizedToRevoke.selector, key, stranger
            )
        );
        vm.prank(stranger);
        registry.revokeBinding(key, "griefing");
    }

    function test_cannotRevokeTwiceOrUnknown() public {
        _register(vendor, VENDOR_NAME);
        bytes32 key = _bind(vendor, INSTAGRAM, HANDLE);
        vm.startPrank(attester);
        registry.revokeBinding(key, "fraud report");
        vm.expectRevert(abi.encodeWithSelector(ITrueVendorRegistry.BindingNotActive.selector, key));
        registry.revokeBinding(key, "again");
        vm.expectRevert(
            abi.encodeWithSelector(ITrueVendorRegistry.BindingNotActive.selector, bytes32(0))
        );
        registry.revokeBinding(bytes32(0), "unknown");
        vm.stopPrank();
    }

    // =======================================================================================
    // Pagination
    // =======================================================================================

    function test_pagesVendorsBindingsAndRequests() public {
        for (uint256 i; i < 5; ++i) {
            address account = vm.addr(1000 + i);
            string memory name = string.concat("seller", Strings.toString(i), ".qie");
            premiumNames.setRecord(name, "evm", Strings.toHexString(account));
            _register(account, name);
            _bind(account, INSTAGRAM, string.concat("seller", Strings.toString(i)));
        }

        address[] memory vendors = registry.vendorsPage(1, 2);
        assertEq(vendors.length, 2);
        assertEq(vendors[0], vm.addr(1001));
        assertEq(registry.vendorsPage(4, 10).length, 1);
        assertEq(registry.vendorsPage(5, 10).length, 0);
        assertEq(registry.bindingKeysPage(0, 100).length, 5);
        assertEq(registry.requestsPage(3, 100).length, 2);
        assertEq(registry.requestsPage(0, 100)[4].display, "seller4");
    }

    // =======================================================================================
    // Sponsored gas (ERC-2771)
    // =======================================================================================

    function test_vendorOnboardsWithoutHoldingGas() public {
        assertEq(vendor.balance, 0);
        address relayer = makeAddr("relayer");

        vm.prank(relayer);
        forwarder.execute(
            _forwardRequest(
                vendorKey, address(registry), abi.encodeCall(registry.register, (VENDOR_NAME))
            )
        );
        assertTrue(registry.isRegistered(vendor));

        bytes memory requestCall =
            abi.encodeCall(registry.requestBinding, (INSTAGRAM, keccak256(bytes(HANDLE)), HANDLE));
        vm.prank(relayer);
        forwarder.execute(_forwardRequest(vendorKey, address(registry), requestCall));
        assertEq(registry.getRequest(0).vendor, vendor);
    }

    // =======================================================================================
    // Payee bank accounts
    // =======================================================================================

    bytes32 internal constant ACCOUNT_A = keccak256("nuban:0123456789");
    bytes32 internal constant ACCOUNT_B = keccak256("nuban:9876543210");
    bytes32 internal constant ACCOUNT_C = keccak256("nuban:5555555555");

    function test_vendorPublishesAPayeeAccountWithoutAnAttester() public {
        _register(vendor, VENDOR_NAME);
        vm.warp(1_800_000_000);
        vm.expectEmit(address(registry));
        emit ITrueVendorRegistry.PayeeAccountAdded(
            vendor, ACCOUNT_A, "GTBank \u00b7\u00b7\u00b7\u00b76789"
        );
        vm.prank(vendor);
        registry.addPayeeAccount(ACCOUNT_A, "GTBank \u00b7\u00b7\u00b7\u00b76789");

        assertTrue(registry.hasPayeeAccount(vendor, ACCOUNT_A));
        assertFalse(registry.hasPayeeAccount(clone, ACCOUNT_A));
        ITrueVendorRegistry.PayeeAccount[] memory accounts = registry.payeeAccountsOf(vendor);
        assertEq(accounts.length, 1);
        assertEq(accounts[0].subject, ACCOUNT_A);
        assertEq(accounts[0].addedAt, 1_800_000_000);
        assertEq(accounts[0].display, "GTBank \u00b7\u00b7\u00b7\u00b76789");
    }

    function test_addPayeeAccountRequiresRegistration() public {
        vm.expectRevert(abi.encodeWithSelector(ITrueVendorRegistry.NotRegistered.selector, clone));
        vm.prank(clone);
        registry.addPayeeAccount(ACCOUNT_A, "GTBank 6789");
    }

    function test_addPayeeAccountValidatesInput() public {
        _register(vendor, VENDOR_NAME);
        vm.startPrank(vendor);
        vm.expectRevert(ITrueVendorRegistry.InvalidPayeeAccount.selector);
        registry.addPayeeAccount(bytes32(0), "GTBank 6789");
        vm.expectRevert(ITrueVendorRegistry.InvalidPayeeDisplay.selector);
        registry.addPayeeAccount(ACCOUNT_A, "");
        vm.expectRevert(ITrueVendorRegistry.InvalidPayeeDisplay.selector);
        registry.addPayeeAccount(ACCOUNT_A, string(new bytes(49)));
        registry.addPayeeAccount(ACCOUNT_A, string(new bytes(48)));
        vm.expectRevert(
            abi.encodeWithSelector(ITrueVendorRegistry.PayeeAccountExists.selector, ACCOUNT_A)
        );
        registry.addPayeeAccount(ACCOUNT_A, "again");
        vm.stopPrank();
    }

    function test_payeeAccountsAreCapped() public {
        _register(vendor, VENDOR_NAME);
        uint256 max = registry.MAX_PAYEE_ACCOUNTS();
        vm.startPrank(vendor);
        for (uint256 i; i < max; ++i) {
            registry.addPayeeAccount(bytes32(i + 1), "Bank 0000");
        }
        vm.expectRevert(
            abi.encodeWithSelector(ITrueVendorRegistry.TooManyPayeeAccounts.selector, max)
        );
        registry.addPayeeAccount(bytes32(max + 1), "Bank 0000");
        // Removing one frees a slot.
        registry.removePayeeAccount(bytes32(uint256(1)));
        registry.addPayeeAccount(bytes32(max + 1), "Bank 0000");
        vm.stopPrank();
        assertEq(registry.payeeAccountsOf(vendor).length, max);
    }

    function test_vendorRemovesAPayeeAccountAndTheListStaysConsistent() public {
        _register(vendor, VENDOR_NAME);
        vm.startPrank(vendor);
        registry.addPayeeAccount(ACCOUNT_A, "Bank A");
        registry.addPayeeAccount(ACCOUNT_B, "Bank B");
        registry.addPayeeAccount(ACCOUNT_C, "Bank C");

        vm.expectEmit(address(registry));
        emit ITrueVendorRegistry.PayeeAccountRemoved(vendor, ACCOUNT_A);
        registry.removePayeeAccount(ACCOUNT_A);
        vm.stopPrank();

        ITrueVendorRegistry.PayeeAccount[] memory accounts = registry.payeeAccountsOf(vendor);
        assertEq(accounts.length, 2);
        assertEq(accounts[0].subject, ACCOUNT_C, "last account moved into the gap");
        assertEq(accounts[0].display, "Bank C");
        assertEq(accounts[1].subject, ACCOUNT_B);
        assertFalse(registry.hasPayeeAccount(vendor, ACCOUNT_A));

        // The moved account's index was updated: removing it again works.
        vm.startPrank(vendor);
        registry.removePayeeAccount(ACCOUNT_C);
        registry.removePayeeAccount(ACCOUNT_B);
        vm.stopPrank();
        assertEq(registry.payeeAccountsOf(vendor).length, 0);

        // And an account can be published again after removal.
        vm.prank(vendor);
        registry.addPayeeAccount(ACCOUNT_A, "Bank A");
        assertTrue(registry.hasPayeeAccount(vendor, ACCOUNT_A));
    }

    function test_onlyTheVendorCanRemoveTheirAccount() public {
        _register(vendor, VENDOR_NAME);
        vm.prank(vendor);
        registry.addPayeeAccount(ACCOUNT_A, "Bank A");
        // Attesters and the owner have no say over self-published accounts.
        for (uint256 i; i < 3; ++i) {
            address caller = i == 0 ? clone : i == 1 ? attester : owner;
            vm.expectRevert(
                abi.encodeWithSelector(ITrueVendorRegistry.UnknownPayeeAccount.selector, ACCOUNT_A)
            );
            vm.prank(caller);
            registry.removePayeeAccount(ACCOUNT_A);
        }
        assertTrue(registry.hasPayeeAccount(vendor, ACCOUNT_A));
    }

    function test_severalVendorsMayListTheSameAccount() public {
        _register(vendor, VENDOR_NAME);
        _register(clone, CLONE_NAME);
        vm.prank(vendor);
        registry.addPayeeAccount(ACCOUNT_A, "Bank A");
        // No first-come squatting: a self-asserted claim can't lock out the real owner.
        vm.prank(clone);
        registry.addPayeeAccount(ACCOUNT_A, "Bank A");
        assertTrue(registry.hasPayeeAccount(vendor, ACCOUNT_A));
        assertTrue(registry.hasPayeeAccount(clone, ACCOUNT_A));
    }

    function test_vendorPublishesAnAccountWithoutHoldingGas() public {
        _register(vendor, VENDOR_NAME);
        vm.prank(makeAddr("relayer"));
        forwarder.execute(
            _forwardRequest(
                vendorKey,
                address(registry),
                abi.encodeCall(registry.addPayeeAccount, (ACCOUNT_A, "GTBank 6789"))
            )
        );
        assertTrue(registry.hasPayeeAccount(vendor, ACCOUNT_A));
    }

    function testFuzz_addRemoveKeepsIndexConsistent(uint8 seed) public {
        _register(vendor, VENDOR_NAME);
        vm.startPrank(vendor);
        for (uint256 i; i < 6; ++i) {
            registry.addPayeeAccount(bytes32(i + 1), "Bank");
        }
        uint256 removeAt = uint256(seed) % 6;
        registry.removePayeeAccount(bytes32(removeAt + 1));
        vm.stopPrank();

        ITrueVendorRegistry.PayeeAccount[] memory accounts = registry.payeeAccountsOf(vendor);
        assertEq(accounts.length, 5);
        for (uint256 i; i < accounts.length; ++i) {
            assertTrue(accounts[i].subject != bytes32(removeAt + 1));
            assertTrue(registry.hasPayeeAccount(vendor, accounts[i].subject));
        }
        assertFalse(registry.hasPayeeAccount(vendor, bytes32(removeAt + 1)));
    }
}
