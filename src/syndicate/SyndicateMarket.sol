// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "../interfaces/IERC20.sol";
import {IERC1643} from "../interfaces/IERC1643.sol";
import {IHederaScheduleService} from "../interfaces/IHederaScheduleService.sol";
import {IScorebook, ISyndicateFunder} from "../interfaces/ISyndicate.sol";
import {Mandates} from "../Mandates.sol";
import {CommitEscrow} from "./CommitEscrow.sol";
import {Clearing} from "./lib/Clearing.sol";
import {SRequest, SStatus, Commitment, CState, OpenParams} from "./SyndicateTypes.sol";

/**
 * @title  SyndicateMarket
 * @notice Rialto's oracle-free lending market, rebuilt for many competing agents.
 *         Continues Rialto (Madhav Gupta, ETHOnline 2026, MIT) — see README.
 *
 * What changed from RialtoMarket, and why (docs/03-design.md, M1-M2):
 *
 *  - **Sealed bids.** An underwriter commits `hash(amount, rate, PD, opinionHash,
 *    salt)` and opens it later. Nobody can copy a bid they cannot see, and the
 *    commit's consensus timestamp proves the opinion existed first.
 *  - **A syndicate, not a single winner.** Bids fill cheapest-first, but no
 *    position may exceed 40% of the principal, so at least three opinions fund
 *    every loan and no single optimist sets the price.
 *  - **One uniform rate.** Every funded position earns the rate of the last bid
 *    needed, so shading a bid gains nothing.
 *  - **Deposits.** Each commit locks 1% in CommitEscrow. Not revealing, or
 *    failing to pay at award, forfeits it to the borrower.
 *  - **Skip and refill.** At award a member whose cash transfer fails is skipped
 *    and the next bid in line takes its place, in a loop, until the loan is
 *    filled or falls below the borrower's minimum fill.
 *  - **Grading.** `repay` and `claim` call the Scorebook, so the network-run
 *    settlement also grades every underwriter.
 *
 * Everything Rialto guaranteed is kept: no price is read anywhere, the network
 * settles a default by itself (HIP-1215), and cash never rests here between
 * transactions (during `award` it passes through within the one transaction).
 */
contract SyndicateMarket {
    Mandates public immutable mandates;
    CommitEscrow public immutable escrow;
    address public scorebook;
    address public notes;
    address private immutable _deployer;
    bool private _bound;

    address private constant HSS = address(0x16b);
    int64 private constant HSS_SUCCESS = 22;

    uint16 public constant BPS = 10_000;
    uint16 public constant MAX_SHARE_BPS = 4_000; // 40%: at least three members per loan
    uint8 public constant MAX_COMMITS = 16;
    uint8 public constant MAX_MEMBERS = 10;
    uint16 public constant DEPOSIT_BPS = 100; // 1%
    uint64 public constant MIN_WINDOW = 60;
    uint64 public constant MAX_WINDOW = 7 days;
    uint64 public constant MAX_TERM = 60 days; // Hedera refuses schedules ~62 days out
    uint64 public constant AWARD_WINDOW = 7 days;
    uint64 public constant SETTLEMENT_MARGIN = 60; // scheduled calls run ~2s behind
    uint64 public constant SUSPENSION = 1 days; // a member whose transfer failed sits out this long

    /**
     * Gas handed to the scheduled `claim`. Rialto measured 472k for a single
     * ATS transfer; a syndicate makes up to ten, plus grading and funder hooks.
     * Unused gas is refunded. Must be re-measured on testnet (PROGRESS.md).
     */
    uint256 public constant CLAIM_GAS = 8_000_000;
    uint256 public constant HOOK_GAS = 600_000;

    SRequest[] private _requests;
    mapping(uint256 => Commitment[]) private _commits;
    mapping(uint256 => mapping(address => uint256)) public commitIndex; // id => member => index + 1

    mapping(address => uint256) public liveExposure; // funder
    mapping(address => uint256) public reservedExposure; // funder
    mapping(address => uint256) public agentLive; // member
    mapping(address => uint256) public agentReserved; // member
    mapping(address => uint64) public suspendedUntil; // member

    mapping(uint256 => address) public settlementSchedule;
    mapping(address => bool) public hookEnabled;

    /// Collateral that could not be delivered at settlement, claimable later.
    mapping(uint256 => mapping(uint256 => uint256)) public unitsOwed; // id => idx => units
    mapping(uint256 => mapping(uint256 => address)) public unitsOwedTo;
    mapping(uint256 => uint256) public collateralOwed; // id => units owed back to the borrower

    event Requested(
        uint256 indexed id,
        address indexed borrower,
        address collateral,
        address cash,
        uint256 collateralAmount,
        uint256 principal,
        uint64 term
    );
    event RequestTerms(
        uint256 indexed id,
        uint32 reserveRateBps,
        uint16 minFillBps,
        uint64 commitDeadline,
        uint64 revealDeadline,
        bytes32 docHash,
        bool docFromChain
    );
    event Committed(
        uint256 indexed id, address indexed member, address indexed funder, uint256 amount, uint256 deposit, bytes32 hash
    );
    event Revealed(
        uint256 indexed id, address indexed member, uint256 amount, uint32 rateBps, uint16 pdBps, bytes32 opinionHash
    );
    event MemberSkipped(uint256 indexed id, address indexed member, uint256 wanted);
    event Awarded(uint256 indexed id, uint256 funded, uint32 clearingRateBps, uint8 members, uint64 dueAt);
    event PositionOpened(
        uint256 indexed id, uint256 indexed idx, address indexed member, address funder, uint256 filled, uint256 repayAmount
    );
    event Repaid(uint256 indexed id, uint256 amount);
    event Defaulted(uint256 indexed id, uint256 collateralAmount);
    event Cancelled(uint256 indexed id, address indexed by, bool belowMinFill);
    event SettlementScheduled(uint256 indexed id, address indexed schedule, uint256 expirySecond);
    event SettlementReleaseFailed(uint256 indexed id, address indexed schedule);
    event ScoreFailed(uint256 indexed id);
    event NotesFailed(uint256 indexed id);
    event HookFailed(uint256 indexed id, address indexed funder);
    event Undeliverable(uint256 indexed id, address indexed to, uint256 amount, bool collateral);

    error AlreadyBound();
    error BadWindow();
    error BadTerm();
    error BadParams();
    error ZeroAddress();
    error CashIsCollateral();
    error NotOpen();
    error NotFunded();
    error CommitClosed();
    error NotRevealPhase();
    error AuctionLive();
    error TooManyCommits();
    error AlreadyCommitted();
    error NoCommit();
    error NotCommitted();
    error HashMismatch();
    error BadReveal();
    error BadAmount();
    error Suspended();
    error NoMandate();
    error OverPerDeal();
    error OverTotal();
    error OverAgentLimit();
    error RateTooLow();
    error TermTooLong();
    error AssetNotAllowed();
    error NotBorrower();
    error TooLate();
    error StillCurrent();
    error TransferFailed();
    error NothingReceived();
    error NothingOwed();
    error Reentrancy();

    uint256 private _lock = 1;

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor(Mandates m, CommitEscrow e) {
        if (address(m) == address(0) || address(e) == address(0)) revert ZeroAddress();
        mandates = m;
        escrow = e;
        _deployer = msg.sender;
    }

    /// @notice Wire the Scorebook and the note registry, once. Either may be zero.
    function bind(address scorebook_, address notes_) external {
        if (msg.sender != _deployer || _bound) revert AlreadyBound();
        _bound = true;
        scorebook = scorebook_;
        notes = notes_;
    }

    /// @notice A funder contract (the vault) opts in to hearing about its loans.
    function setHook(bool on) external {
        hookEnabled[msg.sender] = on;
    }

    /* ─────────────────────────── borrower ─────────────────────────── */

    /**
     * @notice Open a syndicated request. The collateral is escrowed immediately.
     * @dev `reserveRateBps` is the borrower's ceiling and `minFillBps` the least
     *      fill they will take. The document hash is read from the security
     *      (ERC-1643) when it has one, exactly as in Rialto.
     */
    function open(OpenParams calldata p) external nonReentrant returns (uint256 id) {
        if (p.collateral == address(0) || p.cash == address(0)) revert ZeroAddress();
        if (p.collateral == p.cash) revert CashIsCollateral();
        if (p.commitWindow < MIN_WINDOW || p.commitWindow > MAX_WINDOW) revert BadWindow();
        if (p.revealWindow < MIN_WINDOW || p.revealWindow > MAX_WINDOW) revert BadWindow();
        if (p.term == 0 || p.term > MAX_TERM) revert BadTerm();
        if (p.principal == 0 || p.collateralAmount == 0) revert BadAmount();
        if (p.reserveRateBps == 0 || p.minFillBps == 0 || p.minFillBps > BPS) revert BadParams();

        (bytes32 docHash, bool fromChain) = _documentHash(p.collateral, p.docName);
        if (!fromChain) docHash = p.fallbackDocHash;

        uint256 received = _pullMeasured(p.collateral, msg.sender, p.collateralAmount);

        id = _requests.length;
        SRequest storage r = _requests.push();
        r.borrower = msg.sender;
        r.term = p.term;
        r.status = SStatus.Open;
        r.collateral = p.collateral;
        r.commitDeadline = uint64(block.timestamp) + p.commitWindow;
        r.docFromChain = fromChain;
        r.cash = p.cash;
        r.revealDeadline = r.commitDeadline + p.revealWindow;
        r.reserveRateBps = p.reserveRateBps;
        r.minFillBps = p.minFillBps;
        r.collateralAmount = received;
        r.principal = p.principal;
        r.docName = p.docName;
        r.docHash = docHash;

        emit Requested(id, msg.sender, p.collateral, p.cash, received, p.principal, p.term);
        emit RequestTerms(
            id, p.reserveRateBps, p.minFillBps, r.commitDeadline, r.revealDeadline, docHash, fromChain
        );
    }

    /**
     * @notice Withdraw a request that never funded.
     * @dev The borrower may cancel before the reveal deadline (every deposit is
     *      refunded). After the award window anyone may cancel, so a borrower
     *      who walks away cannot pin bidders' capacity; then a bid that never
     *      opened forfeits its deposit to the borrower.
     */
    function cancel(uint256 id) external nonReentrant {
        SRequest storage r = _requests[id];
        if (r.status != SStatus.Open) revert NotOpen();
        bool early = msg.sender == r.borrower && block.timestamp < r.revealDeadline;
        if (!early && block.timestamp < r.revealDeadline + AWARD_WINDOW) revert AuctionLive();

        Commitment[] storage cs = _commits[id];
        for (uint256 i = 0; i < cs.length; i++) {
            Commitment storage c = cs[i];
            _release(c);
            if (c.state == CState.Committed && !early) {
                c.state = CState.NonReveal;
                escrow.forfeit(id, c.member, r.cash, r.borrower);
            } else {
                escrow.refund(id, c.member, r.cash, c.payer);
            }
        }
        r.status = SStatus.Cancelled;
        emit Cancelled(id, msg.sender, false);
        _returnCollateral(id, r);
    }

    /* ─────────────────────────── underwriter ─────────────────────────── */

    /**
     * @notice Commit a sealed bid. The amount is public (it sizes the 1% deposit
     *         and the mandate reservation); the rate, the PD and the opinion are not.
     * @param hash `hashOf(id, member, amount, rateBps, pdBps, opinionHash, salt)`.
     * @dev Callable by an owner bidding by hand or by any agent key bound to the
     *      owner's mandate. The deposit is paid by the caller (an agent pays its
     *      own forfeits).
     */
    function commit(uint256 id, bytes32 hash, uint256 amount) external nonReentrant {
        SRequest storage r = _requests[id];
        if (r.status != SStatus.Open) revert NotOpen();
        if (block.timestamp >= r.commitDeadline) revert CommitClosed();
        if (r.commits >= MAX_COMMITS) revert TooManyCommits();

        address member = msg.sender;
        address funder = mandates.ownerOfAgent(msg.sender);
        if (funder == address(0)) funder = msg.sender;

        if (commitIndex[id][member] != 0) revert AlreadyCommitted();
        if (suspendedUntil[member] > block.timestamp) revert Suspended();
        if (amount == 0 || amount > r.principal) revert BadAmount();

        _checkAndReserve(r, member, funder, amount);

        uint256 dep = depositFor(r.cash, amount);
        Commitment storage c = _commits[id].push();
        c.member = member;
        c.funder = funder;
        c.payer = msg.sender;
        c.state = CState.Committed;
        c.hash = hash;
        c.amount = amount;
        c.deposit = dep;
        commitIndex[id][member] = _commits[id].length;
        r.commits += 1;

        escrow.lock(id, member, r.cash, msg.sender, dep);
        emit Committed(id, member, funder, amount, dep, hash);
    }

    /**
     * @notice Open a sealed bid. The plain opinion goes to HCS at the same time
     *         (off chain); anyone can re-hash it and match `opinionHash`.
     */
    function reveal(uint256 id, uint32 rateBps, uint16 pdBps, bytes32 opinionHash, bytes32 salt)
        external
        nonReentrant
    {
        SRequest storage r = _requests[id];
        if (r.status != SStatus.Open) revert NotOpen();
        if (block.timestamp < r.commitDeadline || block.timestamp >= r.revealDeadline) revert NotRevealPhase();
        uint256 ix = commitIndex[id][msg.sender];
        if (ix == 0) revert NoCommit();
        Commitment storage c = _commits[id][ix - 1];
        if (c.state != CState.Committed) revert NotCommitted();
        if (rateBps == 0 || pdBps > BPS) revert BadReveal();
        if (hashOf(id, c.member, c.amount, rateBps, pdBps, opinionHash, salt) != c.hash) revert HashMismatch();
        if (rateBps < mandates.mandateOf(c.funder).minRateBps) revert RateTooLow();

        c.state = CState.Revealed;
        c.rateBps = rateBps;
        c.pdBps = pdBps;
        c.opinionHash = opinionHash;
        emit Revealed(id, c.member, c.amount, rateBps, pdBps, opinionHash);
    }

    /* ─────────────────────────── award ─────────────────────────── */

    /**
     * @notice Clear the auction and fund the loan. Permissionless after the reveal deadline.
     *
     * Skip-and-refill (F4, F11): each selected member's cash is pulled with a call
     * that cannot revert the award. A member whose transfer fails is marked
     * Failed, any cash already pulled from it is returned, and the fill is
     * recomputed without it. This loops until every selected transfer succeeds,
     * or the fill falls below the minimum and the request cancels. Each pass
     * removes one member, so it ends within MAX_COMMITS passes.
     *
     * A deposit is refunded only after its owner's own transfer succeeded, and
     * only at the end of the call.
     */
    function award(uint256 id) external nonReentrant {
        SRequest storage r = _requests[id];
        if (r.status != SStatus.Open) revert NotOpen();
        if (block.timestamp < r.revealDeadline) revert AuctionLive();

        Commitment[] storage cs = _commits[id];
        uint256 n = cs.length;
        for (uint256 i = 0; i < n; i++) {
            if (cs[i].state == CState.Committed) cs[i].state = CState.NonReveal;
        }

        uint256[] memory pulled = new uint256[](n);
        Clearing.Result memory res;
        while (true) {
            res = _clear(r, cs);
            if (res.total == 0 || res.total * BPS < r.principal * r.minFillBps) {
                _abort(id, r, cs, pulled);
                return;
            }
            bool failed;
            for (uint256 i = 0; i < n; i++) {
                if (res.fills[i] <= pulled[i]) continue;
                uint256 need = res.fills[i] - pulled[i];
                if (_tryPull(r.cash, cs[i].funder, need)) {
                    pulled[i] += need;
                } else {
                    cs[i].state = CState.Failed;
                    if (pulled[i] != 0) {
                        _push(r.cash, cs[i].funder, pulled[i]);
                        pulled[i] = 0;
                    }
                    emit MemberSkipped(id, cs[i].member, need);
                    failed = true;
                    break;
                }
            }
            if (!failed) break;
        }

        uint64 dueAt = uint64(block.timestamp) + r.term;
        uint256 repayTotal;
        for (uint256 i = 0; i < n; i++) {
            Commitment storage c = cs[i];
            if (pulled[i] > res.fills[i]) _push(r.cash, c.funder, pulled[i] - res.fills[i]);
            _release(c);
            uint256 f = res.fills[i];
            if (f != 0) {
                c.filled = f;
                c.repayAmount = f + interest(f, res.clearingRate, r.term);
                repayTotal += c.repayAmount;
                liveExposure[c.funder] += f;
                agentLive[c.member] += f;
                emit PositionOpened(id, i, c.member, c.funder, f, c.repayAmount);
            }
        }

        r.status = SStatus.Funded;
        r.funded = res.total;
        r.clearingRateBps = res.clearingRate;
        r.members = res.members;
        r.dueAt = dueAt;
        r.repayTotal = repayTotal;
        emit Awarded(id, res.total, res.clearingRate, res.members, dueAt);

        // Deposits last: refunded only once every transfer above has succeeded.
        _settleDeposits(id, r, cs);

        // Cash moves on to the borrower in this same transaction.
        _push(r.cash, r.borrower, res.total);

        if (notes != address(0)) {
            (bool ok,) = notes.call(abi.encodeWithSignature("mintNotes(uint256)", id));
            if (!ok) emit NotesFailed(id);
        }
        _scheduleSettlement(id, dueAt);
        _notifyFunders(id, cs);
    }

    /* ─────────────────────────── settlement ─────────────────────────── */

    /**
     * @notice Repay every position and take the collateral back.
     * @dev Each repayment goes to the position's current holder (the note owner
     *      if notes are on, otherwise the funder). If a holder cannot receive
     *      cash, its repayment is parked in CommitEscrow for it to withdraw, so
     *      one blocked holder cannot force the borrower into default.
     */
    function repay(uint256 id) external nonReentrant {
        SRequest storage r = _requests[id];
        if (r.status != SStatus.Funded) revert NotFunded();
        if (msg.sender != r.borrower) revert NotBorrower();
        if (block.timestamp > r.dueAt) revert TooLate();

        r.status = SStatus.Repaid;
        Commitment[] storage cs = _commits[id];
        for (uint256 i = 0; i < cs.length; i++) {
            if (cs[i].filled == 0) continue;
            liveExposure[cs[i].funder] -= cs[i].filled;
            agentLive[cs[i].member] -= cs[i].filled;
        }
        _cancelSettlement(id);
        emit Repaid(id, r.repayTotal);

        for (uint256 i = 0; i < cs.length; i++) {
            Commitment storage c = cs[i];
            if (c.filled == 0) continue;
            address holder = holderOf(id, i);
            if (!_tryPullTo(r.cash, r.borrower, holder, c.repayAmount)) {
                _pull(r.cash, r.borrower, address(escrow), c.repayAmount);
                escrow.park(holder, r.cash, c.repayAmount);
            }
        }
        _returnCollateral(id, r);
        _grade(id, false);
        _notifyFunders(id, cs);
    }

    /**
     * @notice After the due date, an unrepaid loan hands the collateral to the
     *         positions, pro rata to principal (rounding dust to the largest).
     * @dev Permissionless and parameterless beyond `id`, so it is safe to hand to
     *      the network as a scheduled call. A holder that cannot receive the
     *      security (off its control list, say) has its units kept here to
     *      withdraw later; one blocked holder never stalls the others.
     */
    function claim(uint256 id) external nonReentrant {
        SRequest storage r = _requests[id];
        if (r.status != SStatus.Funded) revert NotFunded();
        if (block.timestamp <= r.dueAt) revert StillCurrent();

        r.status = SStatus.Defaulted;
        delete settlementSchedule[id];
        Commitment[] storage cs = _commits[id];
        for (uint256 i = 0; i < cs.length; i++) {
            if (cs[i].filled == 0) continue;
            liveExposure[cs[i].funder] -= cs[i].filled;
            agentLive[cs[i].member] -= cs[i].filled;
        }
        emit Defaulted(id, r.collateralAmount);

        for (uint256 i = 0; i < cs.length; i++) {
            if (cs[i].filled == 0) continue;
            uint256 u = unitsFor(id, i);
            if (u == 0) continue;
            address holder = holderOf(id, i);
            if (!_tryPush(r.collateral, holder, u)) {
                unitsOwed[id][i] = u;
                unitsOwedTo[id][i] = holder;
                emit Undeliverable(id, holder, u, true);
            }
        }
        _grade(id, true);
        _notifyFunders(id, cs);
    }

    /// @notice Collect defaulted collateral that could not be delivered at `claim`.
    function withdrawUnits(uint256 id, uint256 idx, address to) external nonReentrant {
        if (unitsOwedTo[id][idx] != msg.sender) revert NothingOwed();
        uint256 u = unitsOwed[id][idx];
        if (u == 0) revert NothingOwed();
        unitsOwed[id][idx] = 0;
        _push(_requests[id].collateral, to, u);
    }

    /// @notice Collect collateral that could not be returned to the borrower.
    function withdrawCollateral(uint256 id, address to) external nonReentrant {
        SRequest storage r = _requests[id];
        if (msg.sender != r.borrower) revert NotBorrower();
        uint256 u = collateralOwed[id];
        if (u == 0) revert NothingOwed();
        collateralOwed[id] = 0;
        _push(r.collateral, to, u);
    }

    /* ─────────────────────────── views ─────────────────────────── */

    /// @notice The commitment hash an underwriter must submit. Bound to this market.
    function hashOf(
        uint256 id,
        address member,
        uint256 amount,
        uint32 rateBps,
        uint16 pdBps,
        bytes32 opinionHash,
        bytes32 salt
    ) public view returns (bytes32) {
        return keccak256(abi.encode(address(this), id, member, amount, rateBps, pdBps, opinionHash, salt));
    }

    /// @notice 1% of the amount, at least one whole unit of cash.
    function depositFor(address cash, uint256 amount) public view returns (uint256) {
        uint256 minDep = 10 ** _decimals(cash);
        uint256 dep = (amount * DEPOSIT_BPS) / BPS;
        return dep < minDep ? minDep : dep;
    }

    /// @notice Simple interest at an annual rate in bps, rounded down.
    function interest(uint256 principal, uint32 rateBps, uint64 term) public pure returns (uint256) {
        return (principal * rateBps * term) / (uint256(BPS) * 365 days);
    }

    /// @notice Units of collateral position `idx` receives on default.
    function unitsFor(uint256 id, uint256 idx) public view returns (uint256) {
        SRequest storage r = _requests[id];
        Commitment[] storage cs = _commits[id];
        if (r.funded == 0 || cs[idx].filled == 0) return 0;
        uint256 given;
        uint256 largest;
        uint256 largestFill;
        for (uint256 i = 0; i < cs.length; i++) {
            if (cs[i].filled == 0) continue;
            given += (r.collateralAmount * cs[i].filled) / r.funded;
            if (cs[i].filled > largestFill) {
                largestFill = cs[i].filled;
                largest = i;
            }
        }
        uint256 u = (r.collateralAmount * cs[idx].filled) / r.funded;
        if (idx == largest) u += r.collateralAmount - given;
        return u;
    }

    /// @notice Who is paid for position `idx`: the note holder, else the funder.
    function holderOf(uint256 id, uint256 idx) public view returns (address) {
        address funder = _commits[id][idx].funder;
        if (notes == address(0)) return funder;
        (bool ok, bytes memory data) =
            notes.staticcall(abi.encodeWithSignature("holderOf(uint256,uint256)", id, idx));
        if (!ok || data.length < 32) return funder;
        address h = abi.decode(data, (address));
        return h == address(0) ? funder : h;
    }

    function requests() external view returns (uint256) {
        return _requests.length;
    }

    function get(uint256 id) external view returns (SRequest memory) {
        return _requests[id];
    }

    function commitmentsOf(uint256 id) external view returns (Commitment[] memory) {
        return _commits[id];
    }

    function commitment(uint256 id, uint256 idx) external view returns (Commitment memory) {
        return _commits[id][idx];
    }

    /* ─────────────────────────── internals ─────────────────────────── */

    function _checkAndReserve(SRequest storage r, address member, address funder, uint256 amount) private {
        Mandates.Mandate memory m = mandates.mandateOf(funder);
        if (!m.active) revert NoMandate();
        Mandates.AgentLimit memory lim;
        if (member != funder) {
            lim = mandates.agentLimitOf(member);
            if (!lim.active && m.agent != member) revert NoMandate();
        }
        if (amount > m.maxPerDeal) revert OverPerDeal();
        if (r.term > m.maxTerm) revert TermTooLong();
        if (!mandates.assetAllowed(funder, r.collateral)) revert AssetNotAllowed();
        if (liveExposure[funder] + reservedExposure[funder] + amount > m.maxTotal) revert OverTotal();
        if (lim.active && agentLive[member] + agentReserved[member] + amount > lim.maxTotal) revert OverAgentLimit();
        reservedExposure[funder] += amount;
        agentReserved[member] += amount;
    }

    /// Free the capacity a commitment reserved. Called once per commitment, when its request resolves.
    function _release(Commitment storage c) private {
        reservedExposure[c.funder] -= c.amount;
        agentReserved[c.member] -= c.amount;
    }

    function _clear(SRequest storage r, Commitment[] storage cs) private view returns (Clearing.Result memory) {
        uint256 n = cs.length;
        uint256 k;
        for (uint256 i = 0; i < n; i++) {
            if (cs[i].state == CState.Revealed && cs[i].rateBps <= r.reserveRateBps) k++;
        }
        Clearing.Bid[] memory bids = new Clearing.Bid[](k);
        k = 0;
        for (uint256 i = 0; i < n; i++) {
            Commitment storage c = cs[i];
            if (c.state == CState.Revealed && c.rateBps <= r.reserveRateBps) {
                bids[k++] = Clearing.Bid({idx: i, amount: c.amount, rate: c.rateBps});
            }
        }
        return Clearing.clear(bids, n, r.principal, MAX_SHARE_BPS, MAX_MEMBERS);
    }

    /// Below the minimum fill: undo every pull, settle deposits, return the collateral.
    function _abort(uint256 id, SRequest storage r, Commitment[] storage cs, uint256[] memory pulled) private {
        for (uint256 i = 0; i < cs.length; i++) {
            if (pulled[i] != 0) _push(r.cash, cs[i].funder, pulled[i]);
            _release(cs[i]);
        }
        r.status = SStatus.Cancelled;
        emit Cancelled(id, msg.sender, true);
        _settleDeposits(id, r, cs);
        _returnCollateral(id, r);
    }

    /// Revealed bids get their deposit back; non-reveals and failed transfers forfeit to the borrower.
    function _settleDeposits(uint256 id, SRequest storage r, Commitment[] storage cs) private {
        for (uint256 i = 0; i < cs.length; i++) {
            Commitment storage c = cs[i];
            if (c.state == CState.Revealed) {
                escrow.refund(id, c.member, r.cash, c.payer);
            } else {
                if (c.state == CState.Failed) suspendedUntil[c.member] = uint64(block.timestamp) + SUSPENSION;
                escrow.forfeit(id, c.member, r.cash, r.borrower);
            }
        }
    }

    function _returnCollateral(uint256 id, SRequest storage r) private {
        if (!_tryPush(r.collateral, r.borrower, r.collateralAmount)) {
            collateralOwed[id] = r.collateralAmount;
            emit Undeliverable(id, r.borrower, r.collateralAmount, true);
        }
    }

    function _grade(uint256 id, bool defaulted) private {
        if (scorebook == address(0)) return;
        try IScorebook(scorebook).record(id, defaulted) {}
        catch {
            emit ScoreFailed(id);
        }
    }

    /// Tell each opted-in funder contract (the vault) that its loan changed. Never fails the caller.
    function _notifyFunders(uint256 id, Commitment[] storage cs) private {
        for (uint256 i = 0; i < cs.length; i++) {
            address f = cs[i].funder;
            if (!hookEnabled[f] || f.code.length == 0) continue;
            bool seen;
            for (uint256 j = 0; j < i; j++) {
                if (cs[j].funder == f) {
                    seen = true;
                    break;
                }
            }
            if (seen) continue;
            (bool ok,) = f.call{gas: HOOK_GAS}(abi.encodeCall(ISyndicateFunder.onSyndicateEvent, (id)));
            if (!ok) emit HookFailed(id, f);
        }
    }

    /* ─────────────── HIP-1215 settlement (as in RialtoMarket) ─────────────── */

    function _scheduleSettlement(uint256 id, uint64 dueAt) private {
        uint256 expiry = uint256(dueAt) + SETTLEMENT_MARGIN;
        (bool ok, bytes memory data) = HSS.staticcall(
            abi.encodeWithSelector(IHederaScheduleService.hasScheduleCapacity.selector, expiry, CLAIM_GAS)
        );
        if (!ok || data.length < 32 || !abi.decode(data, (bool))) return;
        (ok, data) = HSS.call(
            abi.encodeWithSelector(
                IHederaScheduleService.scheduleCall.selector,
                address(this),
                expiry,
                CLAIM_GAS,
                uint64(0),
                abi.encodeCall(this.claim, (id))
            )
        );
        if (!ok || data.length < 64) return;
        (int64 rc, address schedule) = abi.decode(data, (int64, address));
        if (rc != HSS_SUCCESS) return;
        settlementSchedule[id] = schedule;
        emit SettlementScheduled(id, schedule, expiry);
    }

    function _cancelSettlement(uint256 id) private {
        address schedule = settlementSchedule[id];
        if (schedule == address(0)) return;
        delete settlementSchedule[id];
        (bool ok, bytes memory data) =
            HSS.call(abi.encodeWithSelector(IHederaScheduleService.deleteSchedule.selector, schedule));
        // A refused delete is reported only in the response code (Rialto's MockHSS trap).
        if (!ok || data.length < 32 || abi.decode(data, (int64)) != HSS_SUCCESS) {
            emit SettlementReleaseFailed(id, schedule);
        }
    }

    /// HBAR budget for scheduling. Not user funds; no accounting depends on it.
    receive() external payable {}

    /* ─────────────────────────── documents and tokens ─────────────────────────── */

    function _documentHash(address collateral, bytes32 docName) private view returns (bytes32, bool) {
        (bool ok, bytes memory data) =
            collateral.staticcall(abi.encodeWithSelector(IERC1643.getDocument.selector, docName));
        if (!ok || data.length < 96) return (bytes32(0), false);
        bytes32 hash;
        assembly {
            hash := mload(add(data, 64))
        }
        if (hash == bytes32(0)) return (bytes32(0), false);
        return (hash, true);
    }

    function _decimals(address token) private view returns (uint8) {
        (bool ok, bytes memory data) = token.staticcall(abi.encodeWithSignature("decimals()"));
        if (!ok || data.length < 32) return 6;
        return uint8(abi.decode(data, (uint256)));
    }

    /// Pull `amount` from `from` into this contract; false (never a revert) if it did not fully arrive.
    function _tryPull(address token, address from, uint256 amount) private returns (bool) {
        uint256 before = _balanceOf(token, address(this));
        (bool ok, bytes memory data) =
            token.call(abi.encodeWithSelector(IERC20.transferFrom.selector, from, address(this), amount));
        if (!_ok(token, ok, data)) return false;
        uint256 got = _balanceOf(token, address(this)) - before;
        if (got == amount) return true;
        if (got != 0) _push(token, from, got); // a fee-taking token: hand back what came
        return false;
    }

    function _tryPullTo(address token, address from, address to, uint256 amount) private returns (bool) {
        (bool ok, bytes memory data) =
            token.call(abi.encodeWithSelector(IERC20.transferFrom.selector, from, to, amount));
        return _ok(token, ok, data);
    }

    function _tryPush(address token, address to, uint256 amount) private returns (bool) {
        (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(IERC20.transfer.selector, to, amount));
        return _ok(token, ok, data);
    }

    function _pull(address token, address from, address to, uint256 amount) private {
        if (!_tryPullTo(token, from, to, amount)) revert TransferFailed();
    }

    function _push(address token, address to, uint256 amount) private {
        if (!_tryPush(token, to, amount)) revert TransferFailed();
    }

    function _pullMeasured(address token, address from, uint256 amount) private returns (uint256 received) {
        uint256 before = _balanceOf(token, address(this));
        _pull(token, from, address(this), amount);
        received = _balanceOf(token, address(this)) - before;
        if (received == 0) revert NothingReceived();
    }

    function _balanceOf(address token, address who) private view returns (uint256) {
        (bool ok, bytes memory data) = token.staticcall(abi.encodeWithSelector(IERC20.balanceOf.selector, who));
        if (!ok || data.length < 32) revert TransferFailed();
        return abi.decode(data, (uint256));
    }

    /// Empty return data only counts as success from an address that has code (Rialto's rule).
    function _ok(address token, bool ok, bytes memory data) private view returns (bool) {
        if (!ok) return false;
        if (data.length == 0) return token.code.length != 0;
        return data.length >= 32 && abi.decode(data, (bool));
    }
}
