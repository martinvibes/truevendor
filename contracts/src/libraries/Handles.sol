// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title Handles
/// @notice On-chain guard for normalised social handles.
/// @dev Platform-specific rules (length limits, allowed separators) are enforced off-chain by the
///      TypeScript core package; the contract enforces the shared canonical alphabet so that two
///      spellings of the same handle can never produce two different subjects.
library Handles {
    uint256 internal constant MAX_LENGTH = 32;

    /// @notice Whether `handle` is lowercase, 1–32 chars, and uses only `[a-z0-9._]`.
    function isNormalized(string memory handle) internal pure returns (bool) {
        bytes memory raw = bytes(handle);
        uint256 length = raw.length;
        if (length == 0 || length > MAX_LENGTH) return false;

        for (uint256 i; i < length; ++i) {
            bytes1 char = raw[i];
            bool allowed = (char >= "a" && char <= "z") || (char >= "0" && char <= "9")
                || char == "." || char == "_";
            if (!allowed) return false;
        }
        return true;
    }

    /// @notice The subject hash a public handle is indexed under.
    function subjectOf(string memory handle) internal pure returns (bytes32) {
        return keccak256(bytes(handle));
    }
}
