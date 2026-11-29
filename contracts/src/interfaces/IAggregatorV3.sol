// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title IAggregatorV3
/// @notice Chainlink's `AggregatorV3Interface`, as served by the QIE Oracle. The QIE/USD feed on
///         QIE Mainnet is `0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17` (8 decimals). It updates on
///         price deviation, so it can legitimately go hours without a new round.
interface IAggregatorV3 {
    function decimals() external view returns (uint8);

    function description() external view returns (string memory);

    function latestRoundData()
        external
        view
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        );
}
