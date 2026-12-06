// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ProtectionPool
/// @notice Holds provider first-loss stakes and underwriter capital. Underwriters post
/// quotes (agent, capacity, rate). Protection for a job is filled from the cheapest
/// quotes first; the agent spread = weighted avg rate of quotes actually filled.
contract ProtectionPool {
    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_SPREAD_BPS = 10_000; // no stake => max spread (never picked)
    uint256 public constant LEVERAGE = 4; // one capital can back up to 4x exposure
    uint256 public constant LOCK = 24 hours;

    struct Quote {
        address underwriter;
        address agent;
        uint256 capacity; // remaining protection this quote can cover
        uint16 rateBps;
        bool active;
    }

    struct Underwriter {
        uint256 capital;
        uint256 exposure; // protection currently backed
        uint256 lockedUntil;
        bool exiting; // withdraw requested: no new fills
    }

    struct Fill {
        address underwriter;
        uint256 amount;
    }

    address public escrow; // JobEscrow, only caller allowed to buy/settle protection
    address public owner;

    mapping(address => uint256) public firstLoss; // provider agent => stake
    mapping(address => Underwriter) public underwriters;
    mapping(address => uint256) public lastSpreadBps; // agent => spread of last filled job
    Quote[] public quotes;
    mapping(uint256 => Fill[]) internal fills; // jobId => fills
    mapping(uint256 => address) public jobAgent;
    mapping(uint256 => uint256) public jobProtection;

    event FirstLossStaked(address indexed agent, uint256 amount);
    event CapitalDeposited(address indexed underwriter, uint256 amount);
    event QuotePosted(uint256 indexed quoteId, address indexed underwriter, address indexed agent, uint256 capacity, uint16 rateBps);
    event QuoteCancelled(uint256 indexed quoteId);
    event ExitRequested(address indexed underwriter);
    event Withdrawn(address indexed underwriter, uint256 amount);
    event ProtectionBought(uint256 indexed jobId, address indexed agent, uint256 amount, uint256 premium, uint256 spreadBps);
    event ProtectionReleased(uint256 indexed jobId);
    event ClaimPaid(uint256 indexed jobId, address indexed to, uint256 fromStake, uint256 fromUnderwriters);

    error NotEscrow();
    error NotOwner();
    error BadRate();
    error InsufficientCapacity();
    error Locked();
    error NotYours();

    modifier onlyEscrow() {
        if (msg.sender != escrow) revert NotEscrow();
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function setEscrow(address e) external {
        if (msg.sender != owner) revert NotOwner();
        escrow = e;
    }

    // ---------------- providers ----------------

    function stakeFirstLoss() external payable {
        firstLoss[msg.sender] += msg.value;
        emit FirstLossStaked(msg.sender, msg.value);
    }

    // ---------------- underwriters ----------------

    function deposit() external payable {
        Underwriter storage u = underwriters[msg.sender];
        u.capital += msg.value;
        u.lockedUntil = block.timestamp + LOCK;
        u.exiting = false;
        emit CapitalDeposited(msg.sender, msg.value);
    }

    function postQuote(address agent, uint256 capacity, uint16 rateBps) external returns (uint256 id) {
        if (rateBps == 0 || rateBps > MAX_SPREAD_BPS) revert BadRate();
        id = quotes.length;
        quotes.push(Quote(msg.sender, agent, capacity, rateBps, true));
        emit QuotePosted(id, msg.sender, agent, capacity, rateBps);
    }

    function cancelQuote(uint256 id) external {
        if (quotes[id].underwriter != msg.sender) revert NotYours();
        quotes[id].active = false;
        emit QuoteCancelled(id);
    }

    /// @notice Stop backing new jobs immediately; withdraw allowed after lock and when no exposure.
    function requestExit() external {
        underwriters[msg.sender].exiting = true;
        emit ExitRequested(msg.sender);
    }

    function withdraw(uint256 amount) external {
        Underwriter storage u = underwriters[msg.sender];
        if (block.timestamp < u.lockedUntil) revert Locked();
        // keep enough capital for current exposure (at leverage)
        uint256 required = (u.exposure + LEVERAGE - 1) / LEVERAGE;
        if (u.capital < amount + required) revert Locked();
        u.capital -= amount;
        (bool ok,) = msg.sender.call{value: amount}("");
        require(ok);
        emit Withdrawn(msg.sender, amount);
    }

    function _available(Quote storage q) internal view returns (uint256) {
        if (!q.active) return 0;
        Underwriter storage u = underwriters[q.underwriter];
        if (u.exiting) return 0;
        uint256 max = u.capital * LEVERAGE;
        uint256 room = max > u.exposure ? max - u.exposure : 0;
        return q.capacity < room ? q.capacity : room;
    }

    // ---------------- pricing ----------------

    /// @notice Spread (bps) the agent would pay for `amount` of protection right now.
    function quoteSpread(address agent, uint256 amount) public view returns (uint256 spreadBps) {
        if (firstLoss[agent] == 0 || amount == 0) return MAX_SPREAD_BPS;
        uint256 n = quotes.length;
        bool[] memory used = new bool[](n);
        uint256 left = amount;
        uint256 weighted;
        while (left > 0) {
            (uint256 best, uint256 avail) = _cheapest(agent, used);
            if (avail == 0) return MAX_SPREAD_BPS;
            used[best] = true;
            uint256 take = avail < left ? avail : left;
            weighted += take * quotes[best].rateBps;
            left -= take;
        }
        return weighted / amount;
    }

    function _cheapest(address agent, bool[] memory used) internal view returns (uint256 best, uint256 avail) {
        uint16 bestRate = type(uint16).max;
        for (uint256 i; i < quotes.length; ++i) {
            Quote storage q = quotes[i];
            if (used[i] || q.agent != agent) continue;
            uint256 a = _available(q);
            if (a > 0 && q.rateBps < bestRate) {
                bestRate = q.rateBps;
                best = i;
                avail = a;
            }
        }
    }

    // ---------------- escrow hooks ----------------

    /// @notice Fill protection from cheapest quotes. Premium is sent as msg.value and
    /// credited to underwriters' capital pro-rata to their fill.
    function buyProtection(uint256 jobId, address agent, uint256 amount) external payable onlyEscrow returns (uint256 spreadBps) {
        if (firstLoss[agent] == 0) revert InsufficientCapacity();
        uint256 n = quotes.length;
        bool[] memory used = new bool[](n);
        uint256 left = amount;
        uint256 weighted;
        while (left > 0) {
            (uint256 best, uint256 avail) = _cheapest(agent, used);
            if (avail == 0) revert InsufficientCapacity();
            used[best] = true;
            Quote storage q = quotes[best];
            uint256 take = avail < left ? avail : left;
            q.capacity -= take;
            underwriters[q.underwriter].exposure += take;
            fills[jobId].push(Fill(q.underwriter, take));
            weighted += take * q.rateBps;
            left -= take;
        }
        spreadBps = amount == 0 ? 0 : weighted / amount;
        uint256 premium = (amount * spreadBps) / BPS;
        require(msg.value >= premium, "premium");
        // distribute premium pro-rata
        Fill[] storage f = fills[jobId];
        for (uint256 i; i < f.length; ++i) {
            underwriters[f[i].underwriter].capital += (msg.value * f[i].amount) / amount;
        }
        lastSpreadBps[agent] = spreadBps;
        jobAgent[jobId] = agent;
        jobProtection[jobId] = amount;
        emit ProtectionBought(jobId, agent, amount, premium, spreadBps);
    }

    /// @notice Job succeeded: free underwriter exposure.
    function release(uint256 jobId) external onlyEscrow {
        Fill[] storage f = fills[jobId];
        for (uint256 i; i < f.length; ++i) {
            underwriters[f[i].underwriter].exposure -= f[i].amount;
        }
        delete fills[jobId];
        emit ProtectionReleased(jobId);
    }

    /// @notice Job failed: pay `to` the protection amount, first from agent stake, then underwriters.
    function payClaim(uint256 jobId, address to) external onlyEscrow returns (uint256 paid) {
        address agent = jobAgent[jobId];
        uint256 amount = jobProtection[jobId];
        uint256 fromStake = firstLoss[agent] < amount ? firstLoss[agent] : amount;
        firstLoss[agent] -= fromStake;
        uint256 rest = amount - fromStake;
        uint256 fromUw;
        Fill[] storage f = fills[jobId];
        for (uint256 i; i < f.length; ++i) {
            Underwriter storage u = underwriters[f[i].underwriter];
            u.exposure -= f[i].amount;
            if (rest > 0) {
                uint256 share = (rest * f[i].amount) / amount;
                if (share > u.capital) share = u.capital;
                u.capital -= share;
                fromUw += share;
            }
        }
        delete fills[jobId];
        paid = fromStake + fromUw;
        (bool ok,) = to.call{value: paid}("");
        require(ok);
        emit ClaimPaid(jobId, to, fromStake, fromUw);
    }

    function quotesLength() external view returns (uint256) {
        return quotes.length;
    }

    function getFills(uint256 jobId) external view returns (Fill[] memory) {
        return fills[jobId];
    }
}
