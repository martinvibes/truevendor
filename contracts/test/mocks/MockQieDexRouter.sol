// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IQieDexRouter} from "../../src/interfaces/IQieDexRouter.sol";
import {MockERC20} from "./MockERC20.sol";

/// @notice A fixed-rate stand-in for QIEDEX's Uniswap-V2 router with the same exact-output
///         semantics: it charges `getAmountsIn(...)[0]`, refunds the rest of `msg.value` to the
///         caller, and reverts when the value sent is too low. Knobs simulate a pool that charges
///         less than quoted, delivers short, or has no liquidity.
contract MockQieDexRouter is IQieDexRouter {
    address public immutable WETH;
    MockERC20 public immutable tokenOut;

    /// @notice QIE wei charged per smallest token unit.
    uint256 public qiePerUnit;
    /// @notice QIE wei the swap charges below its own quote (refunded to the caller).
    uint256 public discount;
    /// @notice Token units withheld from the swap output.
    uint256 public shortfall;
    bool public noLiquidity;

    constructor(address weth, MockERC20 tokenOut_, uint256 qiePerUnit_) {
        WETH = weth;
        tokenOut = tokenOut_;
        qiePerUnit = qiePerUnit_;
    }

    function setRate(uint256 qiePerUnit_) external {
        qiePerUnit = qiePerUnit_;
    }

    function setDiscount(uint256 discount_) external {
        discount = discount_;
    }

    function setShortfall(uint256 shortfall_) external {
        shortfall = shortfall_;
    }

    function setNoLiquidity(bool noLiquidity_) external {
        noLiquidity = noLiquidity_;
    }

    function getAmountsIn(uint256 amountOut, address[] calldata path)
        public
        view
        returns (uint256[] memory amounts)
    {
        require(!noLiquidity, "UniswapV2Library: INSUFFICIENT_LIQUIDITY");
        require(amountOut > 0, "UniswapV2Library: INSUFFICIENT_OUTPUT_AMOUNT");
        require(path.length == 2 && path[0] == WETH && path[1] == address(tokenOut), "bad path");
        amounts = new uint256[](2);
        amounts[0] = amountOut * qiePerUnit;
        amounts[1] = amountOut;
    }

    function swapETHForExactTokens(
        uint256 amountOut,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external payable returns (uint256[] memory amounts) {
        require(deadline >= block.timestamp, "UniswapV2Router: EXPIRED");
        amounts = getAmountsIn(amountOut, path);
        amounts[0] -= discount;
        require(amounts[0] <= msg.value, "UniswapV2Router: EXCESSIVE_INPUT_AMOUNT");
        tokenOut.mint(to, amountOut - shortfall);
        if (msg.value > amounts[0]) {
            (bool ok,) = msg.sender.call{value: msg.value - amounts[0]}("");
            require(ok, "TransferHelper: ETH_TRANSFER_FAILED");
        }
    }
}
