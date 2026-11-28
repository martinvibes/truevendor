// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IQieIdResolver} from "./interfaces/IQieIdResolver.sol";
import {IQieNameMetadata} from "./interfaces/IQieNameMetadata.sol";
import {HexStrings} from "./libraries/HexStrings.sol";

/// @title QieIdAdapter
/// @notice Reads QIE ID records from every QIE ID metadata contract with the same priority
///         order as the official QIE ID resolver (record keys first, then contracts: free
///         QIE Wallet names before premium Hovr names).
/// @dev A reverting or empty source is treated as "no record" so one contract's behaviour for
///      unknown names (the Hovr contract reverts) can never block resolution from another.
contract QieIdAdapter is IQieIdResolver {
    error NoMetadataSources();
    error ZeroSource();

    string private constant KEY_EVM = "evm";
    /// @dev Legacy key that older QIE IDs use for the same EVM address.
    string private constant KEY_EVM_LEGACY = "qie";

    IQieNameMetadata[] private _sources;

    /// @param sources_ QIE ID metadata contracts, highest priority first.
    constructor(IQieNameMetadata[] memory sources_) {
        uint256 count = sources_.length;
        if (count == 0) revert NoMetadataSources();
        for (uint256 i; i < count; ++i) {
            if (address(sources_[i]) == address(0)) revert ZeroSource();
            _sources.push(sources_[i]);
        }
    }

    /// @notice The metadata contracts this adapter reads, highest priority first.
    function sources() external view returns (IQieNameMetadata[] memory) {
        return _sources;
    }

    /// @inheritdoc IQieIdResolver
    function resolveAddress(string calldata name) external view returns (address) {
        address resolved = _addressForKey(name, KEY_EVM);
        if (resolved != address(0)) return resolved;
        return _addressForKey(name, KEY_EVM_LEGACY);
    }

    /// @inheritdoc IQieIdResolver
    function resolveRecord(string calldata name, string calldata key)
        external
        view
        returns (string memory)
    {
        uint256 count = _sources.length;
        for (uint256 i; i < count; ++i) {
            string memory value = _read(_sources[i], name, key);
            if (bytes(value).length != 0 && !HexStrings.isZeroAddress(value)) return value;
        }
        return "";
    }

    function _addressForKey(string calldata name, string memory key)
        private
        view
        returns (address)
    {
        uint256 count = _sources.length;
        for (uint256 i; i < count; ++i) {
            (bool ok, address parsed) = HexStrings.parseAddress(_read(_sources[i], name, key));
            if (ok && parsed != address(0)) return parsed;
        }
        return address(0);
    }

    function _read(IQieNameMetadata source, string calldata name, string memory key)
        private
        view
        returns (string memory)
    {
        try source.resolveMetadata(name, key) returns (string memory value) {
            return value;
        } catch {
            return "";
        }
    }
}
