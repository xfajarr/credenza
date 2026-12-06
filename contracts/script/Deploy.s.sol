// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {CredenzaMarket} from "../src/CredenzaMarket.sol";

/// Deploys CredenzaMarket with the deployer as the trusted test runner.
/// Hedera testnet: forge script script/Deploy.s.sol --rpc-url hedera --broadcast
/// Env: PRIVATE_KEY (hex), MARKET_UNIT (optional, default 1e8 = one HBAR in tinybars).
contract Deploy is Script {
    function run() external returns (CredenzaMarket market) {
        uint256 key = vm.envUint("PRIVATE_KEY");
        uint256 unit = vm.envOr("MARKET_UNIT", uint256(1e8));
        address deployer = vm.addr(key);
        vm.startBroadcast(key);
        market = new CredenzaMarket(unit, deployer);
        vm.stopBroadcast();
        console2.log("CredenzaMarket:", address(market));
        console2.log("runner:", deployer);
    }
}
