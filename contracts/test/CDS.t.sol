// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ProtectionPool} from "../src/ProtectionPool.sol";
import {JobEscrow} from "../src/JobEscrow.sol";
import {Settlement} from "../src/Settlement.sol";

contract CDSTest is Test {
    ProtectionPool pool;
    JobEscrow escrow;
    Settlement settle;

    address recruiter = makeAddr("recruiter");
    address provider = makeAddr("provider");
    address uwA = makeAddr("uwA");
    address uwB = makeAddr("uwB");
    address runner = makeAddr("runner");
    bytes32 suite = keccak256("suite-v1");

    function setUp() public {
        pool = new ProtectionPool();
        escrow = new JobEscrow(pool);
        settle = new Settlement(escrow, 1);
        pool.setEscrow(address(escrow));
        escrow.setSettlement(address(settle));

        vm.deal(recruiter, 100 ether);
        vm.deal(provider, 10 ether);
        vm.deal(uwA, 10 ether);
        vm.deal(uwB, 10 ether);
        vm.deal(runner, 1 ether);

        vm.prank(provider);
        pool.stakeFirstLoss{value: 1 ether}();

        vm.startPrank(uwA);
        pool.deposit{value: 2 ether}();
        pool.postQuote(provider, 5 ether, 200); // 2%
        vm.stopPrank();
        vm.startPrank(uwB);
        pool.deposit{value: 2 ether}();
        pool.postQuote(provider, 5 ether, 300); // 3%
        vm.stopPrank();

        vm.prank(runner);
        settle.bond{value: 0.1 ether}();
    }

    function _create(uint256 value, uint256 prot) internal returns (uint256 id) {
        (uint256 premium,) = escrow.premiumFor(provider, prot);
        vm.prank(recruiter);
        id = escrow.createJob{value: value + premium}(provider, value, prot, suite, uint64(block.timestamp + 1 hours));
    }

    function test_spreadUsesCheapestQuotesFirst() public view {
        assertEq(pool.quoteSpread(provider, 3 ether), 200);
        // 5 @2% + 3 @3% => (10+9)/8 = 2.375%
        assertEq(pool.quoteSpread(provider, 8 ether), 237);
    }

    function test_noStakeMaxSpread() public {
        assertEq(pool.quoteSpread(makeAddr("sybil"), 1 ether), pool.MAX_SPREAD_BPS());
    }

    function test_passPaysProvider() public {
        uint256 id = _create(3 ether, 3 ether);
        vm.prank(provider);
        escrow.submitOutput(id, keccak256("out"), "ipfs://out");
        vm.prank(runner);
        settle.report(id, true, keccak256("proof"));
        vm.warp(block.timestamp + 11 minutes);
        uint256 before = provider.balance;
        settle.finalize(id);
        assertEq(provider.balance - before, 3 ether);
        (, uint256 exposure,,) = pool.underwriters(uwA);
        assertEq(exposure, 0);
    }

    function test_failRefundsAndPaysClaimFromStakeFirst() public {
        uint256 id = _create(3 ether, 3 ether);
        uint256 before = recruiter.balance;
        vm.prank(provider);
        escrow.submitOutput(id, keccak256("bad"), "ipfs://bad");
        vm.prank(runner);
        settle.report(id, false, keccak256("proof"));
        vm.warp(block.timestamp + 11 minutes);
        settle.finalize(id);
        // refund 3 + claim 3 (1 from stake, 2 from uwA)
        assertEq(recruiter.balance - before, 6 ether);
        assertEq(pool.firstLoss(provider), 0);
    }

    function test_deadlineMissFails() public {
        uint256 id = _create(1 ether, 1 ether);
        vm.warp(block.timestamp + 2 hours);
        escrow.expire(id);
        assertEq(uint8(escrow.getJob(id).status), uint8(JobEscrow.Status.Failed));
    }

    function test_cannotOverProtect() public {
        vm.prank(recruiter);
        vm.expectRevert(JobEscrow.TooMuchProtection.selector);
        escrow.createJob{value: 1 ether}(provider, 1 ether, 2 ether, suite, uint64(block.timestamp + 1));
    }

    function test_exitingUnderwriterNotFilled() public {
        vm.prank(uwA);
        pool.requestExit();
        assertEq(pool.quoteSpread(provider, 1 ether), 300);
    }

    function test_withdrawLocked24h() public {
        vm.prank(uwA);
        vm.expectRevert(ProtectionPool.Locked.selector);
        pool.withdraw(1 ether);
        vm.warp(block.timestamp + 25 hours);
        vm.prank(uwA);
        pool.withdraw(1 ether);
    }

    function test_disputeSlashesWrongRunner() public {
        uint256 id = _create(1 ether, 1 ether);
        vm.prank(provider);
        escrow.submitOutput(id, keccak256("out"), "");
        vm.prank(runner);
        settle.report(id, false, bytes32(0));
        vm.prank(provider);
        settle.dispute(id);
        settle.arbitrate(id, true);
        assertEq(settle.runnerBond(runner), 0);
        assertEq(uint8(escrow.getJob(id).status), uint8(JobEscrow.Status.Passed));
    }
}
