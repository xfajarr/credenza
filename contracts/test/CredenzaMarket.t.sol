// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {CredenzaMarket} from "../src/CredenzaMarket.sol";

/// Reenters settle/withdraw when it receives a payout.
contract Reenterer {
    CredenzaMarket public market;
    uint256 public jobId;
    address public provider;
    uint8 public mode; // 1 = reenter settle, 2 = reenter withdraw
    bool public reentered;

    constructor(CredenzaMarket m) {
        market = m;
    }

    function arm(uint8 m, uint256 id, address p) external {
        mode = m;
        jobId = id;
        provider = p;
    }

    function hire(address p, uint64 deadline) external payable returns (uint256) {
        return market.createJob{value: msg.value}(p, deadline, keccak256("t"));
    }

    function back(address p) external payable {
        market.stakeUnderwriter{value: msg.value}(p);
    }

    receive() external payable {
        if (reentered) return;
        reentered = true;
        if (mode == 1) {
            try market.settle(jobId) {} catch {}
        } else if (mode == 2) {
            try market.requestWithdraw(provider) {} catch {}
        }
    }
}

contract CredenzaMarketTest is Test {
    uint256 constant UNIT = 1 ether; // one "HBAR" in test units
    CredenzaMarket market;

    address runner = makeAddr("runner");
    address hirer = makeAddr("hirer");
    address good = makeAddr("agent-good");
    address bad = makeAddr("agent-bad");
    address bot = makeAddr("bot");

    bytes32 constant TEST_HASH = keccak256("suite");

    function setUp() public {
        market = new CredenzaMarket(UNIT, runner);
        vm.deal(hirer, 100 * UNIT);
        vm.deal(good, 100 * UNIT);
        vm.deal(bad, 100 * UNIT);
        vm.deal(bot, 100 * UNIT);
    }

    function _stakeFirstLoss(address p, uint256 amt) internal {
        vm.prank(p);
        market.stakeFirstLoss{value: amt}();
    }

    function _back(address p, uint256 amt) internal {
        vm.prank(bot);
        market.stakeUnderwriter{value: amt}(p);
    }

    function _job(address p, uint256 amt) internal returns (uint256 id) {
        uint64 deadline = uint64(block.timestamp + 1 hours);
        vm.prank(hirer);
        id = market.createJob{value: amt}(p, deadline, TEST_HASH);
    }

    function _runToResult(address p, uint256 amt, bool passed) internal returns (uint256 id) {
        id = _job(p, amt);
        vm.prank(p);
        market.submitOutput(id, keccak256("out"));
        vm.prank(runner);
        market.postResult(id, passed);
    }

    function _spread(address p) internal view returns (uint256 bps) {
        (bps,,,) = market.getSpread(p);
    }

    function test_failedJob_refundsAndCompensatesFromFirstLoss() public {
        _stakeFirstLoss(bad, 20 * UNIT);
        _back(bad, 10 * UNIT);
        uint256 id = _runToResult(bad, 2 * UNIT, false);
        uint256 before = hirer.balance;

        market.settle(id);

        assertEq(hirer.balance - before, 4 * UNIT, "refund + compensation");
        (, uint256 fl, uint256 backing,) = market.getSpread(bad);
        assertEq(fl, 18 * UNIT, "first-loss drops by compensation");
        assertEq(backing, 10 * UNIT, "backing untouched while first-loss covers it");
        CredenzaMarket.Job memory j = market.getJob(id);
        assertEq(uint8(j.status), uint8(CredenzaMarket.Status.Failed));
        assertTrue(j.settled);
    }

    function test_failedJob_shortfallComesFromBacking() public {
        _stakeFirstLoss(bad, 1 * UNIT);
        _back(bad, 10 * UNIT);
        uint256 id = _runToResult(bad, 3 * UNIT, false);
        uint256 before = hirer.balance;

        market.settle(id);

        assertEq(hirer.balance - before, 6 * UNIT);
        (, uint256 fl, uint256 backing,) = market.getSpread(bad);
        assertEq(fl, 0);
        assertEq(backing, 8 * UNIT);
        assertEq(market.backingOf(bad, bot), 8 * UNIT);
    }

    function test_failedJob_compensationSplitProRataAcrossUnderwriters() public {
        address bot2 = makeAddr("bot2");
        vm.deal(bot2, 10 * UNIT);
        _back(bad, 6 * UNIT);
        vm.prank(bot2);
        market.stakeUnderwriter{value: 2 * UNIT}(bad);
        uint256 id = _runToResult(bad, 4 * UNIT, false);

        market.settle(id);

        assertEq(market.backingOf(bad, bot), 3 * UNIT);
        assertEq(market.backingOf(bad, bot2), 1 * UNIT);
    }

    function test_failedJob_zeroStakesRefundsOnlyWithoutRevert() public {
        uint256 id = _runToResult(bad, 2 * UNIT, false);
        uint256 before = hirer.balance;

        market.settle(id);

        assertEq(hirer.balance - before, 2 * UNIT);
    }

    function test_failedJob_compensationCappedAtStakes() public {
        _stakeFirstLoss(bad, 1 * UNIT);
        _back(bad, 1 * UNIT);
        uint256 id = _runToResult(bad, 5 * UNIT, false);
        uint256 before = hirer.balance;

        market.settle(id);

        assertEq(hirer.balance - before, 7 * UNIT, "5 refund + 2 available");
        assertEq(address(market).balance, 0);
    }

    function test_passedJob_paysProviderMinusPremiumToUnderwriter() public {
        _stakeFirstLoss(good, 10 * UNIT);
        _back(good, 10 * UNIT);
        assertEq(_spread(good), 250);
        uint256 id = _runToResult(good, 4 * UNIT, true);
        uint256 before = good.balance;

        market.settle(id);

        uint256 premium = (4 * UNIT * 250) / 10000;
        assertEq(good.balance - before, 4 * UNIT - premium);
        assertEq(market.backingOf(good, bot), 10 * UNIT + premium);
    }

    function test_passedJob_noBackingMeansNoPremium() public {
        uint256 id = _runToResult(good, 4 * UNIT, true);
        uint256 before = good.balance;
        market.settle(id);
        assertEq(good.balance - before, 4 * UNIT);
    }

    function test_spread_ordersByRiskAndJumpsAfterFailAndWithdraw() public {
        _stakeFirstLoss(bad, 20 * UNIT);
        _stakeFirstLoss(good, 10 * UNIT);
        _back(bad, 10 * UNIT);
        _back(good, 10 * UNIT);
        assertEq(_spread(bad), 200);
        assertEq(_spread(good), 250);

        uint256 id = _runToResult(bad, 2 * UNIT, false);
        market.settle(id);
        assertEq(_spread(bad), 610, "18 first-loss, one recent fail");

        vm.prank(bot);
        market.requestWithdraw(bad);
        assertEq(_spread(bad), 1110, "no backing adds 500");
        assertGt(_spread(bad), _spread(good));
    }

    function test_spread_onlyLastThreeResultsCount() public {
        _back(bad, 10 * UNIT);
        market.settle(_runToResult(bad, 1 * UNIT, false));
        for (uint256 i = 0; i < 3; i++) {
            market.settle(_runToResult(bad, 1 * UNIT, true));
        }
        (,,, uint256 fails) = market.getSpread(bad);
        assertEq(fails, 0);
    }

    function test_postResult_onlyRunner() public {
        uint256 id = _job(bad, 1 * UNIT);
        vm.prank(bad);
        market.submitOutput(id, keccak256("o"));
        vm.prank(hirer);
        vm.expectRevert(CredenzaMarket.NotRunner.selector);
        market.postResult(id, false);
    }

    function test_submitOutput_onlyProvider() public {
        uint256 id = _job(bad, 1 * UNIT);
        vm.prank(good);
        vm.expectRevert(CredenzaMarket.NotProvider.selector);
        market.submitOutput(id, keccak256("o"));
    }

    function test_settleTwice_reverts() public {
        uint256 id = _runToResult(bad, 1 * UNIT, false);
        market.settle(id);
        vm.expectRevert(CredenzaMarket.AlreadySettled.selector);
        market.settle(id);
    }

    function test_settleOpenBeforeDeadline_reverts() public {
        uint256 id = _job(bad, 1 * UNIT);
        vm.expectRevert(CredenzaMarket.NotSettleable.selector);
        market.settle(id);
    }

    function test_expiredJob_refundsOnlyAndLeavesStakes() public {
        _stakeFirstLoss(bad, 20 * UNIT);
        _back(bad, 10 * UNIT);
        uint256 id = _job(bad, 2 * UNIT);
        vm.warp(block.timestamp + 2 hours);
        uint256 before = hirer.balance;

        market.settle(id);

        assertEq(hirer.balance - before, 2 * UNIT);
        (, uint256 fl, uint256 backing, uint256 fails) = market.getSpread(bad);
        assertEq(fl, 20 * UNIT);
        assertEq(backing, 10 * UNIT);
        assertEq(fails, 0);
        CredenzaMarket.Job memory j = market.getJob(id);
        assertEq(uint8(j.status), uint8(CredenzaMarket.Status.Open), "expired is not a failure");
        assertTrue(j.settled);
    }

    function test_createJob_rejectsShortDeadline() public {
        vm.prank(hirer);
        vm.expectRevert(CredenzaMarket.DeadlineTooSoon.selector);
        market.createJob{value: UNIT}(bad, uint64(block.timestamp + 60), TEST_HASH);
    }

    function test_createJob_rejectsSelfHire() public {
        vm.prank(bad);
        vm.expectRevert(CredenzaMarket.SelfHire.selector);
        market.createJob{value: UNIT}(bad, uint64(block.timestamp + 1 hours), TEST_HASH);
    }

    function test_underwriterWithdraw_returnsBacking() public {
        _back(bad, 10 * UNIT);
        uint256 before = bot.balance;
        vm.prank(bot);
        market.requestWithdraw(bad);
        assertEq(bot.balance - before, 10 * UNIT);
        assertEq(market.backingOf(bad, bot), 0);
    }

    function test_withdrawWithNothing_reverts() public {
        vm.prank(bot);
        vm.expectRevert(CredenzaMarket.NothingToWithdraw.selector);
        market.requestWithdraw(bad);
    }

    function test_providerWithdrawsFirstLoss() public {
        _stakeFirstLoss(bad, 5 * UNIT);
        uint256 before = bad.balance;
        vm.prank(bad);
        market.withdrawFirstLoss();
        assertEq(bad.balance - before, 5 * UNIT);
    }

    // --- review fixes: locked stakes, bounded underwriter list, bounded deadline ---

    function test_failedResult_providerCannotWithdrawFirstLossBeforeSettle() public {
        _stakeFirstLoss(bad, 20 * UNIT);
        uint256 id = _runToResult(bad, 2 * UNIT, false);
        vm.prank(bad);
        vm.expectRevert(CredenzaMarket.StakeLocked.selector);
        market.withdrawFirstLoss();

        uint256 before = hirer.balance;
        market.settle(id);
        assertEq(hirer.balance - before, 4 * UNIT, "compensation still paid");
    }

    function test_openJob_underwriterCannotWithdrawUntilSettled() public {
        _back(bad, 10 * UNIT);
        uint256 id = _runToResult(bad, 2 * UNIT, false);
        vm.prank(bot);
        vm.expectRevert(CredenzaMarket.StakeLocked.selector);
        market.requestWithdraw(bad);

        market.settle(id);
        vm.prank(bot);
        market.requestWithdraw(bad);
        assertEq(market.backingOf(bad, bot), 0);
    }

    function test_passedResult_noJustInTimeBacking() public {
        _back(good, 10 * UNIT);
        uint256 id = _runToResult(good, 4 * UNIT, true);
        address attacker = makeAddr("attacker");
        vm.deal(attacker, 10 * UNIT);
        vm.prank(attacker);
        vm.expectRevert(CredenzaMarket.StakeLocked.selector);
        market.stakeUnderwriter{value: 5 * UNIT}(good);

        assertEq(_spread(good), 300, "backed, no first-loss, no fails");
        market.settle(id);
        uint256 premium = (4 * UNIT * 300) / 10000;
        assertEq(market.backingOf(good, bot), 10 * UNIT + premium, "the whole premium goes to the backer at hire time");
    }

    function test_expiredJob_unlocksStakes() public {
        _stakeFirstLoss(bad, 5 * UNIT);
        uint256 id = _job(bad, 1 * UNIT);
        vm.warp(block.timestamp + 2 hours);
        market.settle(id);
        assertEq(market.openJobs(bad), 0);
        vm.prank(bad);
        market.withdrawFirstLoss();
    }

    function test_underwriter_minimumStake() public {
        vm.prank(bot);
        vm.expectRevert(CredenzaMarket.StakeTooSmall.selector);
        market.stakeUnderwriter{value: UNIT - 1}(bad);
    }

    function test_underwriterList_capped_andWithdrawFreesSlot() public {
        uint256 cap = market.MAX_UNDERWRITERS();
        for (uint256 i = 0; i < cap; i++) {
            address u = address(uint160(0x1000 + i));
            vm.deal(u, UNIT);
            vm.prank(u);
            market.stakeUnderwriter{value: UNIT}(bad);
        }
        address late = makeAddr("late");
        vm.deal(late, 2 * UNIT);
        vm.prank(late);
        vm.expectRevert(CredenzaMarket.TooManyUnderwriters.selector);
        market.stakeUnderwriter{value: UNIT}(bad);

        vm.prank(address(uint160(0x1000)));
        market.requestWithdraw(bad);
        assertEq(market.underwritersOf(bad).length, cap - 1);
        vm.prank(late);
        market.stakeUnderwriter{value: UNIT}(bad);
        assertEq(market.underwritersOf(bad).length, cap);

        // settle over a full list still pays out
        uint256 id = _runToResult(bad, 2 * UNIT, false);
        uint256 before = hirer.balance;
        market.settle(id);
        assertEq(hirer.balance - before, 4 * UNIT);
    }

    function test_createJob_rejectsFarDeadline() public {
        vm.prank(hirer);
        vm.expectRevert(CredenzaMarket.DeadlineTooFar.selector);
        market.createJob{value: UNIT}(bad, uint64(block.timestamp + 2 days), TEST_HASH);
    }

    function test_postResult_rejectsSettledExpiredJob() public {
        uint256 id = _job(bad, 1 * UNIT);
        vm.prank(bad);
        market.submitOutput(id, keccak256("o"));
        vm.warp(block.timestamp + 2 hours);
        market.settle(id);
        vm.prank(runner);
        vm.expectRevert(CredenzaMarket.WrongStatus.selector);
        market.postResult(id, false);
    }

    function test_reenteringHirerCannotSettleTwice() public {
        Reenterer r = new Reenterer(market);
        vm.deal(address(r), 10 * UNIT);
        _stakeFirstLoss(bad, 20 * UNIT);
        uint256 id = r.hire{value: 2 * UNIT}(bad, uint64(block.timestamp + 1 hours));
        vm.prank(bad);
        market.submitOutput(id, keccak256("o"));
        vm.prank(runner);
        market.postResult(id, false);
        r.arm(1, id, bad);

        market.settle(id);

        assertTrue(r.reentered());
        // the test contract paid the 2 for the hire, so r gains refund + compensation once
        assertEq(address(r).balance, 10 * UNIT + 4 * UNIT, "paid once");
    }

    function test_reenteringUnderwriterCannotWithdrawTwice() public {
        Reenterer r = new Reenterer(market);
        vm.deal(address(r), 10 * UNIT);
        r.back{value: 5 * UNIT}(bad);
        r.arm(2, 0, bad);

        vm.prank(address(r));
        market.requestWithdraw(bad);

        // the test contract funded the 5 of backing, so r gains it back once
        assertEq(address(r).balance, 15 * UNIT, "got its 5 back once");
        assertEq(address(market).balance, 0);
    }
}
