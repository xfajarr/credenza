// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title CredenzaMarket
/// @notice A risk market for AI agents. Hirers escrow job payments, provider agents
/// post first-loss stake, underwriters back providers. A trusted runner posts test
/// results. A failed job refunds the hirer and pays compensation from the provider's
/// first-loss stake first, then from its underwriters. The price of that cover (the
/// spread) is computed on-chain and is the agent's trust score.
/// @dev Amounts are raw msg.value units. On Hedera those are tinybars (1 HBAR = 1e8);
/// `UNIT` is the size of one HBAR in those units and is only used by the spread formula.
contract CredenzaMarket {
    enum Status {
        Open,
        Submitted,
        Passed,
        Failed
    }

    struct Job {
        address hirer;
        address provider;
        uint256 amount;
        uint64 deadline;
        bytes32 testHash;
        bytes32 outputHash;
        Status status;
        bool settled;
    }

    uint256 public constant BASE_BPS = 300;
    uint256 public constant FIRST_LOSS_BPS_PER_UNIT = 5;
    uint256 public constant MAX_FIRST_LOSS_DISCOUNT = 200;
    uint256 public constant FAIL_BPS = 400;
    uint256 public constant NO_BACKING_BPS = 500;
    uint64 public constant MIN_DEADLINE = 300; // seconds ahead of now
    uint64 public constant MAX_DEADLINE = 1 days; // bounds how long a job can lock stakes
    uint256 public constant MAX_UNDERWRITERS = 20; // bounds the loops in settle

    uint256 public immutable UNIT;
    address public immutable runner;

    Job[] private _jobs;

    mapping(address => uint256) public firstLossOf;
    mapping(address => uint256) public totalBackingOf;
    mapping(address => mapping(address => uint256)) public backingOf;
    mapping(address => address[]) private _underwriters;
    mapping(address => mapping(address => bool)) private _listed;
    /// Unsettled jobs per provider. While any is open, the provider's stakes are locked:
    /// nobody can withdraw cover a pending result may need, or add backing to collect
    /// a premium on a result that is already known.
    mapping(address => uint256) public openJobs;

    // Last three runner-posted outcomes per provider: 0 = none, 1 = pass, 2 = fail.
    mapping(address => uint8[3]) private _outcomes;
    mapping(address => uint8) private _nextOutcome;

    event JobCreated(uint256 indexed id, address indexed hirer, address indexed provider, uint256 amount);
    event OutputSubmitted(uint256 indexed id, bytes32 outputHash);
    event ResultPosted(uint256 indexed id, bool passed);
    event Settled(uint256 indexed id, uint256 refunded, uint256 paidOut);
    event Staked(address indexed provider, address indexed who, uint256 amount, bool firstLoss);
    event WithdrawRequested(address indexed provider, address indexed who);

    error NotRunner();
    error NotProvider();
    error SelfHire();
    error DeadlineTooSoon();
    error DeadlineTooFar();
    error ZeroAmount();
    error WrongStatus();
    error PastDeadline();
    error AlreadySettled();
    error NotSettleable();
    error NothingToWithdraw();
    error TransferFailed();
    error StakeLocked();
    error StakeTooSmall();
    error TooManyUnderwriters();

    constructor(uint256 unit, address runner_) {
        UNIT = unit;
        runner = runner_;
    }

    function createJob(address provider, uint64 deadline, bytes32 testHash) external payable returns (uint256 id) {
        if (msg.value == 0) revert ZeroAmount();
        if (provider == msg.sender) revert SelfHire();
        if (deadline < block.timestamp + MIN_DEADLINE) revert DeadlineTooSoon();
        if (deadline > block.timestamp + MAX_DEADLINE) revert DeadlineTooFar();
        id = _jobs.length;
        openJobs[provider] += 1;
        _jobs.push(
            Job({
                hirer: msg.sender,
                provider: provider,
                amount: msg.value,
                deadline: deadline,
                testHash: testHash,
                outputHash: bytes32(0),
                status: Status.Open,
                settled: false
            })
        );
        emit JobCreated(id, msg.sender, provider, msg.value);
    }

    function submitOutput(uint256 id, bytes32 outputHash) external {
        Job storage j = _jobs[id];
        if (msg.sender != j.provider) revert NotProvider();
        if (j.status != Status.Open) revert WrongStatus();
        if (block.timestamp > j.deadline) revert PastDeadline();
        j.outputHash = outputHash;
        j.status = Status.Submitted;
        emit OutputSubmitted(id, outputHash);
    }

    function postResult(uint256 id, bool passed) external {
        if (msg.sender != runner) revert NotRunner();
        Job storage j = _jobs[id];
        if (j.settled || j.status != Status.Submitted) revert WrongStatus();
        j.status = passed ? Status.Passed : Status.Failed;
        _recordOutcome(j.provider, passed);
        emit ResultPosted(id, passed);
    }

    /// @notice Settle a job. Anyone may call: stakes are locked while it is open, so the
    /// caller cannot change who pays or who earns.
    /// Passed: provider is paid, minus a premium to its underwriters.
    /// Failed (posted by the runner): hirer is refunded and compensated, capped at the stakes held.
    /// Expired without a result: hirer is refunded only.
    function settle(uint256 id) external {
        Job storage j = _jobs[id];
        if (j.settled) revert AlreadySettled();
        if (j.status != Status.Passed && j.status != Status.Failed && block.timestamp <= j.deadline) {
            revert NotSettleable();
        }
        openJobs[j.provider] -= 1;

        if (j.status == Status.Passed) {
            j.settled = true;
            uint256 premium = _payPremium(j.provider, j.amount);
            uint256 payout = j.amount - premium;
            emit Settled(id, 0, payout);
            _send(j.provider, payout);
        } else if (j.status == Status.Failed) {
            j.settled = true;
            uint256 compensation = _takeCompensation(j.provider, j.amount);
            uint256 refunded = j.amount + compensation;
            emit Settled(id, refunded, 0);
            _send(j.hirer, refunded);
        } else {
            j.settled = true;
            emit Settled(id, j.amount, 0);
            _send(j.hirer, j.amount);
        }
    }

    function stakeFirstLoss() external payable {
        if (msg.value == 0) revert ZeroAmount();
        firstLossOf[msg.sender] += msg.value;
        emit Staked(msg.sender, msg.sender, msg.value, true);
    }

    function stakeUnderwriter(address provider) external payable {
        if (msg.value == 0) revert ZeroAmount();
        if (openJobs[provider] > 0) revert StakeLocked();
        if (!_listed[provider][msg.sender]) {
            if (msg.value < UNIT) revert StakeTooSmall();
            if (_underwriters[provider].length >= MAX_UNDERWRITERS) revert TooManyUnderwriters();
            _listed[provider][msg.sender] = true;
            _underwriters[provider].push(msg.sender);
        }
        backingOf[provider][msg.sender] += msg.value;
        totalBackingOf[provider] += msg.value;
        emit Staked(provider, msg.sender, msg.value, false);
    }

    /// @notice Underwriter pulls all of its backing from a provider, once none of the
    /// provider's jobs is open, and leaves its underwriter list.
    function requestWithdraw(address provider) external {
        if (openJobs[provider] > 0) revert StakeLocked();
        uint256 amount = backingOf[provider][msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        backingOf[provider][msg.sender] = 0;
        totalBackingOf[provider] -= amount;
        _unlist(provider, msg.sender);
        emit WithdrawRequested(provider, msg.sender);
        _send(msg.sender, amount);
    }

    /// @notice Provider pulls all of its first-loss stake, once none of its jobs is open.
    function withdrawFirstLoss() external {
        if (openJobs[msg.sender] > 0) revert StakeLocked();
        uint256 amount = firstLossOf[msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        firstLossOf[msg.sender] = 0;
        emit WithdrawRequested(msg.sender, msg.sender);
        _send(msg.sender, amount);
    }

    function jobCount() external view returns (uint256) {
        return _jobs.length;
    }

    function getJob(uint256 id) external view returns (Job memory) {
        return _jobs[id];
    }

    function underwritersOf(address provider) external view returns (address[] memory) {
        return _underwriters[provider];
    }

    function getSpread(address provider)
        public
        view
        returns (uint256 bps, uint256 firstLoss, uint256 backing, uint256 recentFails)
    {
        firstLoss = firstLossOf[provider];
        backing = totalBackingOf[provider];
        recentFails = _recentFails(provider);
        uint256 discount = (firstLoss / UNIT) * FIRST_LOSS_BPS_PER_UNIT;
        if (discount > MAX_FIRST_LOSS_DISCOUNT) discount = MAX_FIRST_LOSS_DISCOUNT;
        bps = BASE_BPS - discount + FAIL_BPS * recentFails + (backing == 0 ? NO_BACKING_BPS : 0);
    }

    function _unlist(address provider, address who) internal {
        address[] storage uws = _underwriters[provider];
        for (uint256 i = 0; i < uws.length; i++) {
            if (uws[i] == who) {
                uws[i] = uws[uws.length - 1];
                uws.pop();
                break;
            }
        }
        _listed[provider][who] = false;
    }

    function _recordOutcome(address provider, bool passed) internal {
        uint8 i = _nextOutcome[provider];
        _outcomes[provider][i] = passed ? 1 : 2;
        _nextOutcome[provider] = (i + 1) % 3;
    }

    function _recentFails(address provider) internal view returns (uint256 n) {
        uint8[3] storage o = _outcomes[provider];
        for (uint256 i = 0; i < 3; i++) {
            if (o[i] == 2) n++;
        }
    }

    /// @dev Credits the premium to underwriters pro rata; returns the amount credited.
    function _payPremium(address provider, uint256 amount) internal returns (uint256 paid) {
        uint256 total = totalBackingOf[provider];
        if (total == 0) return 0;
        (uint256 bps,,,) = getSpread(provider);
        uint256 premium = (amount * bps) / 10000;
        address[] storage uws = _underwriters[provider];
        for (uint256 i = 0; i < uws.length; i++) {
            uint256 b = backingOf[provider][uws[i]];
            if (b == 0) continue;
            uint256 share = (premium * b) / total;
            backingOf[provider][uws[i]] = b + share;
            paid += share;
        }
        totalBackingOf[provider] = total + paid;
    }

    /// @dev Takes up to `amount` from first-loss, then from underwriters pro rata.
    function _takeCompensation(address provider, uint256 amount) internal returns (uint256 taken) {
        uint256 fl = firstLossOf[provider];
        uint256 fromFirstLoss = amount < fl ? amount : fl;
        firstLossOf[provider] = fl - fromFirstLoss;
        taken = fromFirstLoss;

        uint256 rest = amount - fromFirstLoss;
        uint256 total = totalBackingOf[provider];
        if (rest == 0 || total == 0) return taken;
        if (rest > total) rest = total;

        address[] storage uws = _underwriters[provider];
        uint256 cut;
        for (uint256 i = 0; i < uws.length; i++) {
            uint256 b = backingOf[provider][uws[i]];
            if (b == 0) continue;
            uint256 share = (rest * b) / total;
            backingOf[provider][uws[i]] = b - share;
            cut += share;
        }
        // Rounding dust: take it from the first underwriter that can cover it.
        uint256 dust = rest - cut;
        for (uint256 i = 0; i < uws.length && dust > 0; i++) {
            uint256 b = backingOf[provider][uws[i]];
            uint256 d = dust < b ? dust : b;
            backingOf[provider][uws[i]] = b - d;
            dust -= d;
            cut += d;
        }
        totalBackingOf[provider] = total - cut;
        taken += cut;
    }

    function _send(address to, uint256 amount) internal {
        if (amount == 0) return;
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
