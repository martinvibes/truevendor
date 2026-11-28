// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title IQieNameMetadata
/// @notice Minimal interface of the QIE ID metadata contracts deployed on QIE Mainnet.
/// @dev Two deployments exist: free (QIE Wallet) names and premium (Hovr) names.
///      `resolveMetadata("alice.qie", "evm")` returns the record as a string, e.g. "0xabc…".
///      Known record keys: `evm`, `qie` (legacy EVM key), `tron`, `bitcoin`, `solana`.
///      The premium contract reverts with "Metadata:domain expired" for unknown names, while the
///      free contract returns an empty string — callers must treat both as "no record".
interface IQieNameMetadata {
    function resolveMetadata(string calldata name, string calldata key)
        external
        view
        returns (string memory);
}
