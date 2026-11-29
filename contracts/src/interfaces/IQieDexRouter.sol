// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title IQieDexRouter
/// @notice The slice of QIEDEX's Uniswap-V2 router (`UniswapV2Router02`) that ProtectedPay uses.
///         On QIE Mainnet: `0x08cd2e72e156D8563B4351eb4065C262A9f553Ef`.
interface IQieDexRouter {
    /// @notice Wrapped QIE (WQIE), the native-asset leg of every QIE pair.
    function WETH() external view returns (address);

    function getAmountsIn(uint256 amountOut, address[] calldata path)
        external
        view
        returns (uint256[] memory amounts);

    /// @notice Buys exactly `amountOut` of `path[last]` with native QIE and refunds any unspent
    ///         QIE to the caller.
    function swapETHForExactTokens(
        uint256 amountOut,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external payable returns (uint256[] memory amounts);
}
