// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC2771Forwarder} from "@openzeppelin/contracts/metatx/ERC2771Forwarder.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

import {QieIdAdapter} from "../../src/QieIdAdapter.sol";
import {TradeLog} from "../../src/TradeLog.sol";
import {TrueVendorRegistry} from "../../src/TrueVendorRegistry.sol";
import {IQieNameMetadata} from "../../src/interfaces/IQieNameMetadata.sol";
import {ITradeLog} from "../../src/interfaces/ITradeLog.sol";
import {ITrueVendorRegistry} from "../../src/interfaces/ITrueVendorRegistry.sol";
import {MockQieNameMetadata} from "../mocks/MockQieNameMetadata.sol";

/// @notice Shared deployment and helpers: a free-names source, a premium-names source that
///         reverts on unknown names (like QIE Mainnet's Hovr contract), and the full stack.
abstract contract BaseTest is Test {
    MockQieNameMetadata internal freeNames;
    MockQieNameMetadata internal premiumNames;
    QieIdAdapter internal adapter;
    ERC2771Forwarder internal forwarder;
    TrueVendorRegistry internal registry;
    TradeLog internal tradeLog;

    address internal owner = makeAddr("owner");
    address internal attester = makeAddr("attester");
    address internal stranger = makeAddr("stranger");

    uint256 internal vendorKey = 0xA11CE;
    address internal vendor = vm.addr(vendorKey);
    uint256 internal cloneKey = 0xC10E;
    address internal clone = vm.addr(cloneKey);
    uint256 internal buyerKey = 0xB0B;
    address internal buyer = vm.addr(buyerKey);

    string internal constant VENDOR_NAME = "adafashion.qie";
    string internal constant CLONE_NAME = "adaafashion.qie";
    string internal constant HANDLE = "ada.fashion";

    function setUp() public virtual {
        vm.warp(1_767_225_600); // 2026-01-01, so expiry arithmetic never underflows

        freeNames = new MockQieNameMetadata(false);
        premiumNames = new MockQieNameMetadata(true);
        IQieNameMetadata[] memory sources = new IQieNameMetadata[](2);
        sources[0] = freeNames;
        sources[1] = premiumNames;
        adapter = new QieIdAdapter(sources);

        forwarder = new ERC2771Forwarder("TrueVendorForwarder");
        registry = new TrueVendorRegistry(adapter, address(forwarder), owner);
        tradeLog = new TradeLog(registry, address(forwarder));

        vm.prank(owner);
        registry.setAttester(attester, true, "TrueVendor Verify");

        premiumNames.setRecord(VENDOR_NAME, "evm", Strings.toHexString(vendor));
        premiumNames.setRecord(CLONE_NAME, "evm", Strings.toHexString(clone));
    }

    // -------------------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------------------

    function _register(address account, string memory name) internal {
        vm.prank(account);
        registry.register(name);
    }

    function _request(address account, ITrueVendorRegistry.Platform platform, string memory handle)
        internal
        returns (uint256 requestId)
    {
        vm.prank(account);
        requestId = registry.requestBinding(platform, keccak256(bytes(handle)), handle);
    }

    function _approve(uint256 requestId) internal returns (bytes32 key) {
        vm.prank(attester);
        key = registry.approveRequest(requestId, uint64(block.timestamp + 180 days));
    }

    function _bind(address account, ITrueVendorRegistry.Platform platform, string memory handle)
        internal
        returns (bytes32 key)
    {
        key = _approve(_request(account, platform, handle));
    }

    function _signReceipt(uint256 privateKey, ITradeLog.Receipt memory receipt)
        internal
        view
        returns (bytes memory)
    {
        bytes32 digest = tradeLog.receiptDigest(receipt);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(privateKey, digest);
        return abi.encodePacked(r, s, v);
    }

    function _receipt(bytes32 orderHash) internal view returns (ITradeLog.Receipt memory) {
        return ITradeLog.Receipt({
            vendor: vendor,
            buyer: buyer,
            orderHash: orderHash,
            amount: 2_500_000,
            currency: bytes8("NGN"),
            deadline: uint64(block.timestamp + 1 days)
        });
    }

    /// @dev Builds and signs an ERC-2771 forward request so tests can exercise sponsored gas.
    function _forwardRequest(uint256 signerKey, address target, bytes memory data)
        internal
        view
        returns (ERC2771Forwarder.ForwardRequestData memory request)
    {
        request = ERC2771Forwarder.ForwardRequestData({
            from: vm.addr(signerKey),
            to: target,
            value: 0,
            gas: 500_000,
            deadline: uint48(block.timestamp + 1 hours),
            data: data,
            signature: ""
        });
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, _forwardDigest(request));
        request.signature = abi.encodePacked(r, s, v);
    }

    function _forwardDigest(ERC2771Forwarder.ForwardRequestData memory request)
        private
        view
        returns (bytes32)
    {
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "ForwardRequest(address from,address to,uint256 value,uint256 gas,uint256 nonce,uint48 deadline,bytes data)"
                ),
                request.from,
                request.to,
                request.value,
                request.gas,
                forwarder.nonces(request.from),
                request.deadline,
                keccak256(request.data)
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", _forwarderDomainSeparator(), structHash));
    }

    function _forwarderDomainSeparator() private view returns (bytes32) {
        (, string memory name, string memory version, uint256 chainId, address verifying,,) =
            forwarder.eip712Domain();
        return keccak256(
            abi.encode(
                keccak256(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                ),
                keccak256(bytes(name)),
                keccak256(bytes(version)),
                chainId,
                verifying
            )
        );
    }
}
