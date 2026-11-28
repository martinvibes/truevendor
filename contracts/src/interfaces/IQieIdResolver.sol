// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title IQieIdResolver
/// @notice Normalised, failure-tolerant view over every QIE ID metadata contract.
interface IQieIdResolver {
    /// @notice The EVM address `name` currently resolves to, or `address(0)` if it has none.
    function resolveAddress(string calldata name) external view returns (address);

    /// @notice The first non-empty record stored under `key` for `name`, or "" if none exists.
    function resolveRecord(string calldata name, string calldata key)
        external
        view
        returns (string memory);
}
