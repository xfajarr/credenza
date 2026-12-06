// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ProtectionPool} from "./ProtectionPool.sol";

/// @title JobEscrow
/// @notice Recruiter locks payment + buys protection; provider submits output; Settlement
/// reports the objective outcome (test suite pass/fail). Missed deadline = fail.
contract JobEscrow {
    enum Status {
        None,
        Open,
        Submitted,
        Passed,
        Failed
    }

    struct Job {
        address recruiter;
        address provider;
        uint256 value; // escrowed payment
        uint256 protection;
        uint256 spreadBps;
        bytes32 testSuiteHash; // locked at creation (incl. canary answers)
        bytes32 outputHash;
        uint64 deadline;
        Status status;
    }

    ProtectionPool public immutable pool;
    address public settlement;
    address public owner;
    Job[] public jobs;

    event JobCreated(uint256 indexed jobId, address indexed recruiter, address indexed provider, uint256 value, uint256 protection, uint256 spreadBps, bytes32 testSuiteHash, uint64 deadline);
    event OutputSubmitted(uint256 indexed jobId, bytes32 outputHash, string outputURI);
    event JobResolved(uint256 indexed jobId, bool passed, uint256 claimPaid);

    error NotOwner();
    error NotSettlement();
    error BadState();
    error TooMuchProtection();
    error PastDeadline();
    error NotProvider();

    constructor(ProtectionPool _pool) {
        pool = _pool;
        owner = msg.sender;
    }

    function setSettlement(address s) external {
        if (msg.sender != owner) revert NotOwner();
        settlement = s;
    }

    /// @notice Premium the recruiter must add on top of job value.
    function premiumFor(address provider, uint256 protection) public view returns (uint256 premium, uint256 spreadBps) {
        if (protection == 0) return (0, 0);
        spreadBps = pool.quoteSpread(provider, protection);
        premium = (protection * spreadBps) / pool.BPS();
    }

    /// @param value job payment; msg.value must be value + premium.
    function createJob(address provider, uint256 value, uint256 protection, bytes32 testSuiteHash, uint64 deadline)
        external
        payable
        returns (uint256 jobId)
    {
        // anti-sabotage: only this recruiter buys, max = escrow value
        if (protection > value) revert TooMuchProtection();
        (uint256 premium,) = premiumFor(provider, protection);
        require(msg.value == value + premium, "value");
        jobId = jobs.length;
        uint256 spread;
        if (protection > 0) spread = pool.buyProtection{value: premium}(jobId, provider, protection);
        jobs.push(Job(msg.sender, provider, value, protection, spread, testSuiteHash, 0, deadline, Status.Open));
        emit JobCreated(jobId, msg.sender, provider, value, protection, spread, testSuiteHash, deadline);
    }

    function submitOutput(uint256 jobId, bytes32 outputHash, string calldata outputURI) external {
        Job storage j = jobs[jobId];
        if (msg.sender != j.provider) revert NotProvider();
        if (j.status != Status.Open) revert BadState();
        if (block.timestamp > j.deadline) revert PastDeadline();
        j.outputHash = outputHash;
        j.status = Status.Submitted;
        emit OutputSubmitted(jobId, outputHash, outputURI);
    }

    /// @notice Called by Settlement after the test suite verdict is final.
    function resolve(uint256 jobId, bool passed) external {
        if (msg.sender != settlement) revert NotSettlement();
        if (jobs[jobId].status != Status.Submitted) revert BadState();
        _resolve(jobId, passed);
    }

    /// @notice Anyone can fail a job whose provider missed the deadline.
    function expire(uint256 jobId) external {
        Job storage j = jobs[jobId];
        if (j.status != Status.Open || block.timestamp <= j.deadline) revert BadState();
        _resolve(jobId, false);
    }

    function _resolve(uint256 jobId, bool passed) internal {
        Job storage j = jobs[jobId];
        uint256 claim;
        if (passed) {
            j.status = Status.Passed;
            if (j.protection > 0) pool.release(jobId);
            _send(j.provider, j.value);
        } else {
            j.status = Status.Failed;
            _send(j.recruiter, j.value);
            if (j.protection > 0) claim = pool.payClaim(jobId, j.recruiter);
        }
        emit JobResolved(jobId, passed, claim);
    }

    function _send(address to, uint256 amt) internal {
        (bool ok,) = to.call{value: amt}("");
        require(ok, "send");
    }

    function jobsLength() external view returns (uint256) {
        return jobs.length;
    }

    function getJob(uint256 jobId) external view returns (Job memory) {
        return jobs[jobId];
    }
}
