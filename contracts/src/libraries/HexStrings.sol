// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title HexStrings
/// @notice Parses the string-encoded EVM addresses that QIE ID stores in its records.
library HexStrings {
    /// @notice Parses a `0x`-prefixed, 40-hex-digit string into an address (any letter case).
    /// @return ok Whether `value` is a well-formed address string.
    /// @return result The parsed address (`address(0)` when `ok` is false).
    function parseAddress(string memory value) internal pure returns (bool ok, address result) {
        bytes memory raw = bytes(value);
        if (raw.length != 42 || raw[0] != "0" || (raw[1] != "x" && raw[1] != "X")) {
            return (false, address(0));
        }

        uint160 acc;
        for (uint256 i = 2; i < 42; ++i) {
            (bool isHex, uint8 nibble) = _nibble(uint8(raw[i]));
            if (!isHex) return (false, address(0));
            acc = (acc << 4) | nibble;
        }
        return (true, address(acc));
    }

    /// @notice Whether `value` is a well-formed string encoding of the zero address.
    /// @dev QIE ID returns "0x000…000" for unset address records on premium names.
    function isZeroAddress(string memory value) internal pure returns (bool) {
        (bool ok, address parsed) = parseAddress(value);
        return ok && parsed == address(0);
    }

    function _nibble(uint8 char) private pure returns (bool, uint8) {
        if (char >= 0x30 && char <= 0x39) return (true, char - 0x30); // 0-9
        if (char >= 0x61 && char <= 0x66) return (true, char - 0x57); // a-f
        if (char >= 0x41 && char <= 0x46) return (true, char - 0x37); // A-F
        return (false, 0);
    }
}
