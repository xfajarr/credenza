// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {ProtectionPool} from "../src/ProtectionPool.sol";
import {JobEscrow} from "../src/JobEscrow.sol";
import {Settlement} from "../src/Settlement.sol";

/// forge script script/Deploy.s.sol --rpc-url $HEDERA_RPC_URL --private-key $HEDERA_PRIVATE_KEY --broadcast
contract Deploy is Script {
    function run() external {
        vm.startBroadcast();
        ProtectionPool pool = new ProtectionPool();
        JobEscrow escrow = new JobEscrow(pool);
        Settlement settle = new Settlement(escrow, 1e8); // 1 HBAR (tinybars)
        pool.setEscrow(address(escrow));
        escrow.setSettlement(address(settle));
        vm.stopBroadcast();
        console.log("ProtectionPool", address(pool));
        console.log("JobEscrow", address(escrow));
        console.log("Settlement", address(settle));
    }
}
