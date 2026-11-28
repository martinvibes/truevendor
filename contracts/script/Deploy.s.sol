// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {ERC2771Forwarder} from "@openzeppelin/contracts/metatx/ERC2771Forwarder.sol";

import {QieIdAdapter} from "../src/QieIdAdapter.sol";
import {TradeLog} from "../src/TradeLog.sol";
import {TrueVendorRegistry} from "../src/TrueVendorRegistry.sol";
import {IQieNameMetadata} from "../src/interfaces/IQieNameMetadata.sol";

/// @notice Deploys the TrueVendor stack to QIE Mainnet and records the addresses.
///
///   forge script script/Deploy.s.sol --rpc-url qie --broadcast --slow
///
/// Environment:
///   DEPLOYER_PRIVATE_KEY  funded deployer (required)
///   OWNER                 registry owner (default: deployer)
///   ATTESTER              first attester (optional; usually the web app's attester key)
///   ATTESTER_LABEL        public label for that attester (default: "TrueVendor Verify")
contract Deploy is Script {
    uint256 internal constant QIE_MAINNET = 1990;
    address internal constant QIE_ID_FREE = 0x8777d01d509D0eA71FB38F88F79867da558d5018;
    address internal constant QIE_ID_PREMIUM = 0xCFBcBCA93c607590b211c81C7DBcdbd7eD6CC6ED;

    struct Deployment {
        address forwarder;
        address adapter;
        address registry;
        address tradeLog;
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
        if (attester != address(0)) registry.setAttester(attester, true, attesterLabel);
        if (owner != deployer) registry.transferOwnership(owner); // Ownable2Step: owner must accept
        vm.stopBroadcast();

        deployment = Deployment({
            forwarder: address(forwarder),
            adapter: address(adapter),
            registry: address(registry),
            tradeLog: address(tradeLog)
        });
        _write(deployment, startBlock);
    }

    function _write(Deployment memory deployment, uint256 startBlock) internal {
        string memory key = "deployment";
        vm.serializeUint(key, "chainId", block.chainid);
        vm.serializeUint(key, "startBlock", startBlock);
        vm.serializeAddress(key, "forwarder", deployment.forwarder);
        vm.serializeAddress(key, "qieIdAdapter", deployment.adapter);
        vm.serializeAddress(key, "registry", deployment.registry);
        string memory json = vm.serializeAddress(key, "tradeLog", deployment.tradeLog);

        string memory path =
            string.concat(vm.projectRoot(), "/deployments/", vm.toString(block.chainid), ".json");
        vm.writeJson(json, path);
        console2.log("Deployment written to", path);
    }
}
