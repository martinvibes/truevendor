// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title QieNames
/// @notice Validation for normalised QIE IDs (`^[a-z0-9-]+\.qie$`).
/// @dev QIE ID lookups are case-sensitive, so only the canonical lowercase form is accepted.
library QieNames {
    /// @notice Longest accepted name: a 64-character label plus the ".qie" suffix.
    uint256 internal constant MAX_LENGTH = 68;

    function isValid(string memory name) internal pure returns (bool) {
        bytes memory raw = bytes(name);
        uint256 length = raw.length;
        if (length < 5 || length > MAX_LENGTH) return false;
        if (
            raw[length - 4] != "." || raw[length - 3] != "q" || raw[length - 2] != "i"
                || raw[length - 1] != "e"
        ) return false;

        uint256 labelLength = length - 4;
        for (uint256 i; i < labelLength; ++i) {
            bytes1 char = raw[i];
            bool allowed =
                (char >= "a" && char <= "z") || (char >= "0" && char <= "9") || char == "-";
            if (!allowed) return false;
        }
        return true;
    }
}
