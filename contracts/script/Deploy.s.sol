// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {ERC2771Forwarder} from "@openzeppelin/contracts/metatx/ERC2771Forwarder.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";

import {ProtectedPay} from "../src/ProtectedPay.sol";
import {QieIdAdapter} from "../src/QieIdAdapter.sol";
import {TradeLog} from "../src/TradeLog.sol";
import {TrueVendorRegistry} from "../src/TrueVendorRegistry.sol";
import {IAggregatorV3} from "../src/interfaces/IAggregatorV3.sol";
import {IQieDexRouter} from "../src/interfaces/IQieDexRouter.sol";
import {IQieNameMetadata} from "../src/interfaces/IQieNameMetadata.sol";

/// @notice Deploys the TrueVendor stack to QIE Mainnet and records the addresses.
///
///   forge script script/Deploy.s.sol --rpc-url qie --broadcast --slow
///
/// Environment:
///   DEPLOYER_PRIVATE_KEY  funded deployer (required)
///   OWNER                 registry and ProtectedPay owner (default: deployer)
///   ATTESTER              first attester (optional; usually the web app's attester key)
///   ATTESTER_LABEL        public label for that attester (default: "TrueVendor Verify")
///   PROTECTED_PAY_RELEASE_DELAY     seconds before a silent buyer's payment can be claimed
///                                   (default: 14 days)
///   PROTECTED_PAY_MAX_PRICE_AGE     oldest QIE/USD answer accepted for native-QIE payments, in
///                                   seconds (default: 48 hours)
///   PROTECTED_PAY_MAX_SLIPPAGE_BPS  most a QIEDEX swap may cost over the oracle price
///                                   (default: 500 = 5%)
contract Deploy is Script {
    uint256 internal constant QIE_MAINNET = 1990;
    address internal constant QIE_ID_FREE = 0x8777d01d509D0eA71FB38F88F79867da558d5018;
    address internal constant QIE_ID_PREMIUM = 0xCFBcBCA93c607590b211c81C7DBcdbd7eD6CC6ED;
    /// @dev QUSDC (6 decimals, no EIP-2612 permit), QIEDEX's Uniswap-V2 router and the QIE
    ///      Oracle's QIE/USD feed on QIE Mainnet.
    address internal constant QUSDC = 0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5;
    address internal constant QIEDEX_ROUTER = 0x08cd2e72e156D8563B4351eb4065C262A9f553Ef;
    address internal constant QIE_USD_FEED = 0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17;

    struct Deployment {
        address forwarder;
        address adapter;
        address registry;
        address tradeLog;
        address protectedPay;
    }

    function run() external returns (Deployment memory deployment) {
        require(block.chainid == QIE_MAINNET, "Deploy: not QIE Mainnet (chain 1990)");

        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer = vm.addr(deployerKey);
        address owner = vm.envOr("OWNER", deployer);
        address attester = vm.envOr("ATTESTER", address(0));
        string memory attesterLabel = vm.envOr("ATTESTER_LABEL", string("TrueVendor Verify"));

        IQieNameMetadata[] memory sources = new IQieNameMetadata[](2);
        sources[0] = IQieNameMetadata(QIE_ID_FREE);
        sources[1] = IQieNameMetadata(QIE_ID_PREMIUM);

        uint256 startBlock = block.number;
        vm.startBroadcast(deployerKey);
        ERC2771Forwarder forwarder = new ERC2771Forwarder("TrueVendorForwarder");
        QieIdAdapter adapter = new QieIdAdapter(sources);
        // Deployer owns the registry until attesters are configured, then hands it over.
        TrueVendorRegistry registry = new TrueVendorRegistry(adapter, address(forwarder), deployer);
        TradeLog tradeLog = new TradeLog(registry, address(forwarder));
        ProtectedPay protectedPay = new ProtectedPay(
            tradeLog,
            IERC20Metadata(QUSDC),
            IQieDexRouter(QIEDEX_ROUTER),
            IAggregatorV3(QIE_USD_FEED),
            address(forwarder),
            deployer
        );
        _configure(protectedPay);
        if (attester != address(0)) registry.setAttester(attester, true, attesterLabel);
        if (owner != deployer) {
            // Ownable2Step: the new owner must call acceptOwnership() on both.
            registry.transferOwnership(owner);
            protectedPay.transferOwnership(owner);
        }
        vm.stopBroadcast();

        deployment = Deployment({
            forwarder: address(forwarder),
            adapter: address(adapter),
            registry: address(registry),
            tradeLog: address(tradeLog),
            protectedPay: address(protectedPay)
        });
        _write(deployment, startBlock);
    }

    /// @dev Applies any ProtectedPay settings that differ from the contract's defaults.
    function _configure(ProtectedPay protectedPay) internal {
        uint64 releaseDelay = uint64(
            vm.envOr("PROTECTED_PAY_RELEASE_DELAY", uint256(protectedPay.DEFAULT_RELEASE_DELAY()))
        );
        uint64 maxPriceAge = uint64(
            vm.envOr("PROTECTED_PAY_MAX_PRICE_AGE", uint256(protectedPay.DEFAULT_MAX_PRICE_AGE()))
        );
        uint16 maxSlippageBps = uint16(
            vm.envOr(
                "PROTECTED_PAY_MAX_SLIPPAGE_BPS", uint256(protectedPay.DEFAULT_MAX_SLIPPAGE_BPS())
            )
        );
        if (releaseDelay != protectedPay.releaseDelay()) protectedPay.setReleaseDelay(releaseDelay);
        if (maxPriceAge != protectedPay.maxPriceAge()) protectedPay.setMaxPriceAge(maxPriceAge);
        if (maxSlippageBps != protectedPay.maxSlippageBps()) {
            protectedPay.setMaxSlippageBps(maxSlippageBps);
        }
    }

    function _write(Deployment memory deployment, uint256 startBlock) internal {
        string memory key = "deployment";
        vm.serializeUint(key, "chainId", block.chainid);
        vm.serializeUint(key, "startBlock", startBlock);
        vm.serializeAddress(key, "forwarder", deployment.forwarder);
        vm.serializeAddress(key, "qieIdAdapter", deployment.adapter);
        vm.serializeAddress(key, "registry", deployment.registry);
        vm.serializeAddress(key, "tradeLog", deployment.tradeLog);
        vm.serializeAddress(key, "protectedPay", deployment.protectedPay);
        vm.serializeAddress(key, "qusdc", QUSDC);
        vm.serializeAddress(key, "qiedexRouter", QIEDEX_ROUTER);
        string memory json = vm.serializeAddress(key, "qieUsdOracle", QIE_USD_FEED);

        string memory path =
            string.concat(vm.projectRoot(), "/deployments/", vm.toString(block.chainid), ".json");
        vm.writeJson(json, path);
        console2.log("Deployment written to", path);
    }
}
