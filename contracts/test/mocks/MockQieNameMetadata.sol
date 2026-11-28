// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IQieNameMetadata} from "../../src/interfaces/IQieNameMetadata.sol";

/// @notice Stand-in for a QIE ID metadata contract. `revertOnUnknown` mimics the premium (Hovr)
///         contract, which reverts for names it does not know; otherwise it mimics the free
///         contract, which returns "".
contract MockQieNameMetadata is IQieNameMetadata {
    bool public immutable revertOnUnknown;

    mapping(bytes32 => string) private _records;
    mapping(bytes32 => bool) private _known;

    constructor(bool revertOnUnknown_) {
        revertOnUnknown = revertOnUnknown_;
    }

    function setRecord(string calldata name, string calldata key, string calldata value) external {
        _known[keccak256(bytes(name))] = true;
        _records[keccak256(abi.encode(name, key))] = value;
    }

    function resolveMetadata(string calldata name, string calldata key)
        external
        view
        returns (string memory)
    {
        if (revertOnUnknown && !_known[keccak256(bytes(name))]) {
            revert("Metadata:domain expired");
        }
        return _records[keccak256(abi.encode(name, key))];
    }
}
