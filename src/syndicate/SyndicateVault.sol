// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "../interfaces/IERC20.sol";
import {IHederaScheduleService} from "../interfaces/IHederaScheduleService.sol";
import {ISyndicateFunder} from "../interfaces/ISyndicate.sol";
import {Mandates} from "../Mandates.sol";
import {SyndicateMarket} from "./SyndicateMarket.sol";
import {Scorebook} from "./Scorebook.sol";
import {VaultShares} from "./VaultShares.sol";
import {SidePockets} from "./SidePockets.sol";
import {SRequest, SStatus, Commitment} from "./SyndicateTypes.sol";

/**
 * @title  SyndicateVault
 * @notice Capital follows accuracy (docs/03-design.md, M4).
 *
 * Passive lenders deposit cash and get shares. Underwriting agents post a
 * first-loss stake and lend the vault's cash through SyndicateMarket. Every
 * epoch the vault resizes each agent's limit in proportion to
 * `max(0, skill + prior)` from the Scorebook, never above 10x its stake. New
 * agents start on probation at a small slice of the vault.
 *
 * The epoch clock runs itself: `rebalance()` ends by booking its own next run
 * with the Hedera Schedule Service (HIP-1215). If the network has no capacity,
 * anyone may call `rebalance()` once the epoch has passed.
 *
 * No price is read anywhere. A default is written down 100% at once (stake
 * first), the bond units are booked at zero in a side pocket, and value comes
 * back only as cash (see SidePockets).
 *
 * NAV = idle cash + principal of live loans. Stakes, unpaid fees and cash held
 * for pocket holders are kept out of it; defaulted collateral is never in it.
 */
contract SyndicateVault is SidePockets, ISyndicateFunder {
    address private constant HSS = address(0x16b);
    int64 private constant HSS_SUCCESS = 22;
    uint256 public constant REBALANCE_GAS = 6_000_000;
    /// Scheduled calls run with block.timestamp a block (~2 s) behind their expiry second,
    /// so a call booked for exactly nextEpoch reverts TooEarly. Book it a little later.
    uint64 public constant SCHEDULE_MARGIN = 10;
    uint256 public constant FEE_BPS = 1_000; // 10% of the interest an agent earns for the vault
    uint256 public constant STAKE_MULTIPLE = 10; // allocation <= 10 x first-loss stake
    uint256 private constant VIRTUAL_SHARES = 1e3; // blunts the first-depositor inflation attack

    address public immutable cash;
    VaultShares public immutable shares;
    SyndicateMarket public immutable market;
    Mandates public immutable mandates;
    Scorebook public immutable scorebook;
    address public immutable admin; // may only allow collateral assets
    uint64 public immutable epochLength;
    int256 public immutable prior;
    uint16 public immutable probationBps;

    uint64 public nextEpoch;
    uint256 public epoch;
    address public nextSchedule;

    struct Agent {
        address operator; // who staked, and who may retire it and collect fees
        uint256 stake;
        uint256 slashed;
        uint256 allocation;
        uint256 fees;
        uint256 outstanding; // vault principal this agent has lent and is still live
        bool active;
    }

    mapping(address => Agent) public agents;
    address[] public agentList;

    uint256 public outstanding;
    uint256 public totalStakes;
    uint256 public totalFees;

    mapping(uint256 => uint8) public loanState; // 0 unseen, 1 live, 2 settled
    uint256[] public openLoans;

    struct Withdrawal {
        address owner;
        uint256 shares;
    }

    Withdrawal[] public queue;
    uint256 public queueHead;

    event Deposited(address indexed from, address indexed to, uint256 assets, uint256 shares);
    event WithdrawRequested(address indexed owner, uint256 shares, uint256 position);
    event Withdrawn(address indexed owner, uint256 shares, uint256 assets);
    event AgentRegistered(address indexed agent, address indexed operator, uint256 stake);
    event AgentRetired(address indexed agent);
    event StakeChanged(address indexed agent, uint256 stake);
    event AllocationSet(uint256 indexed epoch, address indexed agent, uint256 allocation, int256 skill, bool probation);
    event Rebalanced(uint256 indexed epoch, uint256 nav, uint64 nextEpoch);
    event RebalanceScheduled(uint256 indexed epoch, address schedule, uint256 at);
    event LoanTracked(uint256 indexed id, uint256 principal);
    event LoanRepaid(uint256 indexed id, uint256 principal, uint256 interest, uint256 fees);
    event LoanWrittenDown(uint256 indexed id, address indexed agent, uint256 principal, uint256 fromStake);

    error TooEarly();
    error NotOperator();
    error NotAdmin();
    error AlreadyRegistered();
    error StillActive();
    error StillLending();
    error ZeroAmount();
    error TransferFailed();
    error OnlyMarket();

    constructor(
        address cash_,
        SyndicateMarket market_,
        Scorebook scorebook_,
        string memory name_,
        string memory symbol_,
        uint64 epochLength_,
        int256 prior_,
        uint16 probationBps_
    ) {
        cash = cash_;
        market = market_;
        mandates = market_.mandates();
        scorebook = scorebook_;
        admin = msg.sender;
        epochLength = epochLength_;
        prior = prior_;
        probationBps = probationBps_;
        shares = new VaultShares(name_, symbol_, _decimals(cash_));
        nextEpoch = uint64(block.timestamp);

        (bool ok, bytes memory data) =
            cash_.call(abi.encodeWithSignature("approve(address,uint256)", address(market_), type(uint256).max));
        if (!_ok(cash_, ok, data)) revert TransferFailed();
        market_.setHook(true);
        mandates.setMandate(address(0), 0, 0, 0, market_.MAX_TERM());
    }

    /* ─────────────────────────── depositors ─────────────────────────── */

    function deposit(uint256 assets, address to) external returns (uint256 minted) {
        if (assets == 0) revert ZeroAmount();
        minted = convertToShares(assets);
        if (minted == 0) revert ZeroAmount();
        _pull(msg.sender, assets);
        shares.mint(to, minted);
        _syncMandate();
        emit Deposited(msg.sender, to, assets, minted);
    }

    /// @notice Queue shares for withdrawal. Paid at the next epoch end, from idle cash, first come first served.
    function requestWithdraw(uint256 amount) external {
        if (amount == 0) revert ZeroAmount();
        queue.push(Withdrawal({owner: msg.sender, shares: amount}));
        emit WithdrawRequested(msg.sender, amount, queue.length - 1);
    }

    /// @notice Claim this holder's share of a side pocket's recoveries.
    function claimPocket(uint256 pocketId) external {
        uint256 due = _claim(pocketId, msg.sender);
        _push(msg.sender, due);
    }

    /**
     * @notice Pay cash into a side pocket: the bond's ATS redemption, or the
     *         proceeds of selling its units. Anyone may pay; nobody can take.
     */
    function recover(uint256 pocketId, uint256 amount) external {
        if (pocketId >= _pockets.length) revert NoPocket();
        if (amount == 0) revert ZeroAmount();
        _pull(msg.sender, amount);
        _allocateRecovery(pocketId, amount);
    }

    /* ─────────────────────────── agents ─────────────────────────── */

    /// @notice Register an underwriting agent key with a first-loss stake. It starts on probation.
    function registerAgent(address agentKey, uint256 stake) external {
        if (agents[agentKey].operator != address(0)) revert AlreadyRegistered();
        if (stake == 0) revert ZeroAmount();
        _pull(msg.sender, stake);
        agents[agentKey] = Agent({
            operator: msg.sender,
            stake: stake,
            slashed: 0,
            allocation: 0,
            fees: 0,
            outstanding: 0,
            active: true
        });
        agentList.push(agentKey);
        totalStakes += stake;
        uint256 alloc = _min((nav() * probationBps) / 10_000, stake * STAKE_MULTIPLE);
        agents[agentKey].allocation = alloc;
        mandates.setAgentLimit(agentKey, alloc);
        emit AgentRegistered(agentKey, msg.sender, stake);
        emit AllocationSet(epoch, agentKey, alloc, 0, true);
    }

    function addStake(address agentKey, uint256 amount) external {
        if (agents[agentKey].operator == address(0)) revert NotOperator();
        _pull(msg.sender, amount);
        agents[agentKey].stake += amount;
        totalStakes += amount;
        emit StakeChanged(agentKey, agents[agentKey].stake);
    }

    function retireAgent(address agentKey) external {
        Agent storage a = agents[agentKey];
        if (msg.sender != a.operator) revert NotOperator();
        a.active = false;
        a.allocation = 0;
        mandates.setAgentLimit(agentKey, 0);
        emit AgentRetired(agentKey);
    }

    /// @notice Return a retired agent's stake once none of its loans is still live.
    function withdrawStake(address agentKey, address to) external {
        Agent storage a = agents[agentKey];
        if (msg.sender != a.operator) revert NotOperator();
        if (a.active) revert StillActive();
        if (a.outstanding != 0) revert StillLending();
        uint256 s = a.stake;
        a.stake = 0;
        totalStakes -= s;
        _push(to, s);
        emit StakeChanged(agentKey, 0);
    }

    function claimFees(address agentKey, address to) external {
        Agent storage a = agents[agentKey];
        if (msg.sender != a.operator) revert NotOperator();
        uint256 f = a.fees;
        a.fees = 0;
        totalFees -= f;
        _push(to, f);
    }

    /// @notice Allow a collateral security for the vault's lending. The admin's only power.
    function allowAsset(address asset, bool allowed) external {
        if (msg.sender != admin) revert NotAdmin();
        mandates.allowAsset(asset, allowed);
    }

    /* ─────────────────────────── the epoch clock ─────────────────────────── */

    /**
     * @notice Settle finished loans, pay queued withdrawals, re-size every agent,
     *         and book the next epoch with the network. Permissionless once due.
     */
    function rebalance() external {
        if (block.timestamp < nextEpoch) revert TooEarly();
        _syncOpenLoans();
        _processWithdrawals();
        _allocate();
        _syncMandate();
        epoch += 1;
        nextEpoch = uint64(block.timestamp) + epochLength;
        emit Rebalanced(epoch, nav(), nextEpoch);
        _scheduleNext();
    }

    function _allocate() private {
        uint256 n = agentList.length;
        uint256 navNow = nav();
        uint256 probationEach = (navNow * probationBps) / 10_000;
        uint256[] memory w = new uint256[](n);
        bool[] memory onProbation = new bool[](n);
        uint256 probTotal;
        uint256 probCount;
        uint256 wTotal;
        uint256 scored;

        for (uint256 i = 0; i < n; i++) {
            Agent storage a = agents[agentList[i]];
            if (!a.active) continue;
            Scorebook.Stats memory s = scorebook.statsOf(agentList[i]);
            if (s.loans == 0) {
                onProbation[i] = true;
                probCount++;
                probTotal += _min(probationEach, a.stake * STAKE_MULTIPLE);
            } else {
                scored++;
                int256 v = s.skill + prior;
                w[i] = v > 0 ? uint256(v) : 0;
                wTotal += w[i];
            }
        }
        uint256 pool = navNow > probTotal ? navNow - probTotal : 0;

        for (uint256 i = 0; i < n; i++) {
            address key = agentList[i];
            Agent storage a = agents[key];
            uint256 alloc;
            if (a.active) {
                uint256 cap = a.stake * STAKE_MULTIPLE;
                if (onProbation[i]) {
                    // Bootstrap: while nobody has a score yet, probation agents share the whole vault.
                    uint256 extra = scored == 0 && probCount != 0 ? pool / probCount : 0;
                    alloc = _min(probationEach + extra, cap);
                } else if (wTotal != 0) {
                    alloc = _min((pool * w[i]) / wTotal, cap);
                }
            }
            a.allocation = alloc;
            mandates.setAgentLimit(key, alloc);
            emit AllocationSet(epoch + 1, key, alloc, scorebook.skillOf(key), onProbation[i]);
        }
    }

    function _processWithdrawals() private {
        while (queueHead < queue.length) {
            Withdrawal storage q = queue[queueHead];
            uint256 bal = shares.balanceOf(q.owner);
            uint256 s = q.shares < bal ? q.shares : bal;
            if (s == 0) {
                queueHead++;
                continue;
            }
            uint256 assets = convertToAssets(s);
            if (assets > withdrawable()) break;
            shares.burn(q.owner, s);
            _push(q.owner, assets);
            emit Withdrawn(q.owner, s, assets);
            queueHead++;
        }
    }

    function _scheduleNext() private {
        uint256 at = uint256(nextEpoch) + SCHEDULE_MARGIN;
        (bool ok, bytes memory data) = HSS.staticcall(
            abi.encodeWithSelector(IHederaScheduleService.hasScheduleCapacity.selector, at, REBALANCE_GAS)
        );
        if (!ok || data.length < 32 || !abi.decode(data, (bool))) return;
        (ok, data) = HSS.call(
            abi.encodeWithSelector(
                IHederaScheduleService.scheduleCall.selector,
                address(this),
                at,
                REBALANCE_GAS,
                uint64(0),
                abi.encodeCall(this.rebalance, ())
            )
        );
        if (!ok || data.length < 64) return;
        (int64 rc, address schedule) = abi.decode(data, (int64, address));
        if (rc != HSS_SUCCESS) return;
        nextSchedule = schedule;
        emit RebalanceScheduled(epoch, schedule, at);
    }

    /// HBAR budget for scheduling the next epoch.
    receive() external payable {}

    /**
     * @notice Associate the vault with an HTS note collection so it can hold its
     *         notes (Hedera requires association before receiving a token). Permissionless.
     */
    function associate(address token) external {
        (bool ok,) = address(0x167).call(abi.encodeWithSignature("associateToken(address,address)", address(this), token));
        ok; // best effort: a failed association only means notes stay in the treasury and pay the vault anyway
    }

    /* ─────────────────────────── loan bookkeeping ─────────────────────────── */

    /// @notice The market tells the vault when one of its loans changes.
    function onSyndicateEvent(uint256 id) external {
        if (msg.sender != address(market)) revert OnlyMarket();
        sync(id);
    }

    /// @notice Bring the vault's books in line with a loan's state. Permissionless and idempotent.
    function sync(uint256 id) public {
        uint8 st = loanState[id];
        if (st == 2) return;
        SRequest memory r = market.get(id);
        if (r.status == SStatus.Open || r.status == SStatus.Cancelled) return;
        Commitment[] memory cs = market.commitmentsOf(id);

        if (st == 0) {
            uint256 total;
            for (uint256 i = 0; i < cs.length; i++) {
                if (cs[i].funder != address(this) || cs[i].filled == 0) continue;
                agents[cs[i].member].outstanding += cs[i].filled;
                total += cs[i].filled;
            }
            if (total == 0) {
                loanState[id] = 2; // not ours
                return;
            }
            outstanding += total;
            loanState[id] = 1;
            openLoans.push(id);
            emit LoanTracked(id, total);
        }
        if (r.status == SStatus.Repaid) _settleRepaid(id, cs);
        else if (r.status == SStatus.Defaulted) _settleDefaulted(id, r, cs);
    }

    function _settleRepaid(uint256 id, Commitment[] memory cs) private {
        loanState[id] = 2;
        uint256 principal;
        uint256 interestSum;
        uint256 feeSum;
        for (uint256 i = 0; i < cs.length; i++) {
            if (cs[i].funder != address(this) || cs[i].filled == 0) continue;
            Agent storage a = agents[cs[i].member];
            a.outstanding -= cs[i].filled;
            principal += cs[i].filled;
            uint256 interest = cs[i].repayAmount - cs[i].filled;
            uint256 fee = (interest * FEE_BPS) / 10_000;
            a.fees += fee;
            interestSum += interest;
            feeSum += fee;
        }
        outstanding -= principal;
        totalFees += feeSum;
        emit LoanRepaid(id, principal, interestSum, feeSum);
    }

    function _settleDefaulted(uint256 id, SRequest memory r, Commitment[] memory cs) private {
        loanState[id] = 2;
        uint256 snap = shares.snapshot();
        for (uint256 i = 0; i < cs.length; i++) {
            if (cs[i].funder != address(this) || cs[i].filled == 0) continue;
            address key = cs[i].member;
            Agent storage a = agents[key];
            uint256 f = cs[i].filled;
            a.outstanding -= f;
            outstanding -= f;
            uint256 fromStake = _min(a.stake, f);
            a.stake -= fromStake;
            a.slashed += fromStake;
            totalStakes -= fromStake;
            _openPocket(id, i, key, r.collateral, market.unitsFor(id, i), f - fromStake, fromStake, snap);
            emit LoanWrittenDown(id, key, f, fromStake);
        }
    }

    function _syncOpenLoans() private {
        uint256 i = 0;
        while (i < openLoans.length) {
            uint256 id = openLoans[i];
            sync(id);
            if (loanState[id] == 2) {
                openLoans[i] = openLoans[openLoans.length - 1];
                openLoans.pop();
            } else {
                i++;
            }
        }
    }

    /// The vault may lend up to its NAV in total; each agent is held to its own limit.
    function _syncMandate() private {
        uint256 v = nav();
        mandates.setMandate(address(0), v, v, 0, market.MAX_TERM());
    }

    /* ─────────────────────────── accounting views ─────────────────────────── */

    function nav() public view returns (uint256) {
        return idle() + outstanding;
    }

    function idle() public view returns (uint256) {
        uint256 bal = _balance();
        uint256 held = totalStakes + totalFees + pocketReserved;
        return bal > held ? bal - held : 0;
    }

    /// Idle cash not promised to commitments still open in the market.
    function withdrawable() public view returns (uint256) {
        uint256 i = idle();
        uint256 reserved = market.reservedExposure(address(this));
        return i > reserved ? i - reserved : 0;
    }

    function convertToShares(uint256 assets) public view returns (uint256) {
        return (assets * (shares.totalSupply() + VIRTUAL_SHARES)) / (nav() + 1);
    }

    function convertToAssets(uint256 amount) public view returns (uint256) {
        return (amount * (nav() + 1)) / (shares.totalSupply() + VIRTUAL_SHARES);
    }

    function agentCount() external view returns (uint256) {
        return agentList.length;
    }

    function openLoanCount() external view returns (uint256) {
        return openLoans.length;
    }

    function queueLength() external view returns (uint256) {
        return queue.length;
    }

    /* ─────────────────────────── SidePockets hooks ─────────────────────────── */

    function _shares() internal view override returns (VaultShares) {
        return shares;
    }

    function _restoreStake(address agent, uint256 amount) internal override {
        Agent storage a = agents[agent];
        a.stake += amount;
        a.slashed -= amount;
        totalStakes += amount;
        emit StakeChanged(agent, a.stake);
    }

    /* ─────────────────────────── tokens ─────────────────────────── */

    function _pull(address from, uint256 amount) private {
        uint256 before = _balance();
        (bool ok, bytes memory data) =
            cash.call(abi.encodeWithSelector(IERC20.transferFrom.selector, from, address(this), amount));
        if (!_ok(cash, ok, data) || _balance() - before != amount) revert TransferFailed();
    }

    function _push(address to, uint256 amount) private {
        if (amount == 0) return;
        (bool ok, bytes memory data) = cash.call(abi.encodeWithSelector(IERC20.transfer.selector, to, amount));
        if (!_ok(cash, ok, data)) revert TransferFailed();
    }

    function _balance() private view returns (uint256) {
        (bool ok, bytes memory data) = cash.staticcall(abi.encodeWithSelector(IERC20.balanceOf.selector, address(this)));
        if (!ok || data.length < 32) revert TransferFailed();
        return abi.decode(data, (uint256));
    }

    function _decimals(address token) private view returns (uint8) {
        (bool ok, bytes memory data) = token.staticcall(abi.encodeWithSignature("decimals()"));
        if (!ok || data.length < 32) return 6;
        return uint8(abi.decode(data, (uint256)));
    }

    function _ok(address token, bool ok, bytes memory data) private view returns (bool) {
        if (!ok) return false;
        if (data.length == 0) return token.code.length != 0;
        return data.length >= 32 && abi.decode(data, (bool));
    }
}
