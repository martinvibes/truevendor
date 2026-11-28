// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title Paging
/// @notice Bounds helper for paginated view functions.
library Paging {
    /// @notice Largest page any view returns, keeping `eth_call` gas predictable.
    uint256 internal constant MAX_PAGE = 200;

    /// @return start First index (inclusive).
    /// @return end Last index (exclusive); `end - start <= MAX_PAGE`.
    function bounds(uint256 total, uint256 offset, uint256 limit)
        internal
        pure
        returns (uint256 start, uint256 end)
    {
        if (offset >= total) return (total, total);
        if (limit > MAX_PAGE) limit = MAX_PAGE;
        start = offset;
        end = total - offset < limit ? total : offset + limit;
    }
}
