// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {JobEscrow} from "./JobEscrow.sol";

/// @title Settlement
/// @notice Objective verdicts only. A bonded runner reports the test-suite result for a
/// submitted job (with proof hash, e.g. SP1 proof or runner log). Anyone party to the job
/// can dispute within DISPUTE_WINDOW; disputed verdicts go to the arbiter (owner) which
/// re-runs the locked test suite. A wrong runner loses its bond to the disputer.
contract Settlement {
    uint256 public constant DISPUTE_WINDOW = 10 minutes;
    /// @dev Hedera EVM msg.value is in tinybars (1e8 per HBAR), so set per chain.
    uint256 public immutable MIN_BOND;

    struct Report {
        address runner;
        bool passed;
        bytes32 proofHash;
        uint64 reportedAt;
        address disputer;
        bool finalized;
    }

    JobEscrow public immutable escrow;
    address public owner;
    mapping(address => uint256) public runnerBond;
    mapping(uint256 => Report) public reports;

    event RunnerBonded(address indexed runner, uint256 amount);
    event ResultReported(uint256 indexed jobId, address indexed runner, bool passed, bytes32 proofHash);
    event Disputed(uint256 indexed jobId, address indexed disputer);
    event Finalized(uint256 indexed jobId, bool passed, bool runnerSlashed);

    error NoBond();
    error AlreadyReported();
    error NotReported();
    error WindowOpen();
    error WindowClosed();
    error NotParty();
    error NotOwner();
    error Done();

    constructor(JobEscrow _escrow, uint256 minBond) {
        escrow = _escrow;
        MIN_BOND = minBond;
        owner = msg.sender;
    }

    function bond() external payable {
        runnerBond[msg.sender] += msg.value;
        emit RunnerBonded(msg.sender, msg.value);
    }

    function report(uint256 jobId, bool passed, bytes32 proofHash) external {
        if (runnerBond[msg.sender] < MIN_BOND) revert NoBond();
        if (reports[jobId].runner != address(0)) revert AlreadyReported();
        reports[jobId] = Report(msg.sender, passed, proofHash, uint64(block.timestamp), address(0), false);
        emit ResultReported(jobId, msg.sender, passed, proofHash);
    }

    function dispute(uint256 jobId) external {
        Report storage r = reports[jobId];
        if (r.runner == address(0)) revert NotReported();
        if (block.timestamp > r.reportedAt + DISPUTE_WINDOW) revert WindowClosed();
        JobEscrow.Job memory j = escrow.getJob(jobId);
        if (msg.sender != j.recruiter && msg.sender != j.provider) revert NotParty();
        r.disputer = msg.sender;
        emit Disputed(jobId, msg.sender);
    }

    /// @notice Finalize an undisputed report after the window.
    function finalize(uint256 jobId) external {
        Report storage r = reports[jobId];
        if (r.runner == address(0)) revert NotReported();
        if (r.finalized) revert Done();
        if (r.disputer != address(0)) revert WindowOpen();
        if (block.timestamp <= r.reportedAt + DISPUTE_WINDOW) revert WindowOpen();
        r.finalized = true;
        escrow.resolve(jobId, r.passed);
        emit Finalized(jobId, r.passed, false);
    }

    /// @notice Arbiter resolves a disputed report by re-running the locked test suite.
    function arbitrate(uint256 jobId, bool passed) external {
        if (msg.sender != owner) revert NotOwner();
        Report storage r = reports[jobId];
        if (r.disputer == address(0) || r.finalized) revert Done();
        r.finalized = true;
        bool slashed = passed != r.passed;
        if (slashed) {
            uint256 b = runnerBond[r.runner];
            runnerBond[r.runner] = 0;
            (bool ok,) = r.disputer.call{value: b}("");
            require(ok);
        }
        escrow.resolve(jobId, passed);
        emit Finalized(jobId, passed, slashed);
    }
}
