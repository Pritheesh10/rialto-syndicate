// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {SRequest, Commitment, CState} from "./SyndicateTypes.sol";
import {ISyndicateMarketView} from "../interfaces/ISyndicate.sol";
import {ScoreMath} from "./lib/ScoreMath.sol";

/**
 * @title  Scorebook
 * @notice Grades every underwriter's default forecast when a loan ends, inside
 *         the same call that settles it (`repay`, or the HIP-1215 `claim`).
 *
 * The score is *relative* Brier skill (docs/03-design.md, M3):
 *
 *     skill_i += w_i * (B(m_-i) - B(p_i))
 *
 * where `m_-i` is the principal-weighted median PD of the *other* funded lenders
 * (leave-one-out, so nobody moves their own yardstick). With fewer than two
 * other funded lenders it falls back to the median of the other revealed bids at
 * or under the reserve. A bid that never reveals, or whose cash transfer failed
 * at award, scores as a total miss (B = 1).
 *
 * It grades PD only. A rate also prices loss-given-default, which an oracle-free
 * system cannot score; realised P&L is kept beside skill for that reason and is
 * never used for allocation.
 *
 * Insider farming is capped: an agent's *positive* skill from one borrower, or
 * from one collateral security, counts for at most `pairCap` loans.
 * Negative skill always counts.
 */
contract Scorebook {
    struct Stats {
        int256 skill; // cash base units x Brier difference
        int256 pnl; // realised, defaulted collateral counted at zero
        uint64 loans; // loans scored
        uint64 penalties; // non-reveals and failed transfers
        uint256 brierSum; // sum of own Brier losses, bps^2
        uint256 weightSum;
    }

    address public market;
    address private immutable _deployer;
    uint256 public immutable pairCap; // 0 disables the cap

    mapping(address => Stats) private _stats;
    mapping(address => mapping(address => uint256)) public perBorrower; // member => borrower => loans
    mapping(address => mapping(address => uint256)) public perCollateral; // member => collateral => loans
    mapping(uint256 => bool) public recorded;
    address[] private _members;
    mapping(address => bool) private _known;

    event Scored(
        uint256 indexed id,
        address indexed member,
        uint256 weight,
        uint256 brier,
        uint256 baselinePd,
        int256 delta,
        bool capped
    );
    event Recorded(uint256 indexed id, bool defaulted);

    error OnlyMarket();
    error AlreadyBound();

    constructor(uint256 pairCap_) {
        _deployer = msg.sender;
        pairCap = pairCap_;
    }

    function bind(address m) external {
        if (msg.sender != _deployer || market != address(0) || m == address(0)) revert AlreadyBound();
        market = m;
    }

    /// @notice Grade every bid on a loan that just ended. Market only; once per loan.
    function record(uint256 id, bool defaulted) external {
        if (msg.sender != market) revert OnlyMarket();
        if (recorded[id]) return;
        recorded[id] = true;

        ISyndicateMarketView m = ISyndicateMarketView(market);
        SRequest memory r = m.get(id);
        Commitment[] memory cs = m.commitmentsOf(id);

        for (uint256 i = 0; i < cs.length; i++) {
            _scoreOne(id, r, cs, i, defaulted);
        }
        emit Recorded(id, defaulted);
    }

    function _scoreOne(uint256 id, SRequest memory r, Commitment[] memory cs, uint256 i, bool defaulted) private {
        Commitment memory c = cs[i];
        uint256 w;
        uint256 own;
        bool penalty;

        if (c.state == CState.NonReveal) {
            w = c.amount / 4;
            own = ScoreMath.B_MAX;
            penalty = true;
        } else if (c.state == CState.Failed) {
            w = c.amount;
            own = ScoreMath.B_MAX;
            penalty = true;
        } else if (c.state == CState.Revealed && c.rateBps <= r.reserveRateBps) {
            w = ScoreMath.weight(c.amount, c.filled, c.rateBps, r.clearingRateBps);
            own = ScoreMath.brier(c.pdBps, defaulted);
        }
        if (w == 0) return;

        (uint256 base, bool ok) = baselineOf(cs, i, r.reserveRateBps);
        if (!ok) return;

        int256 d = ScoreMath.delta(w, ScoreMath.brier(base, defaulted), own);
        bool capped;
        if (pairCap != 0 && d > 0) {
            if (perBorrower[c.member][r.borrower] >= pairCap || perCollateral[c.member][r.collateral] >= pairCap) {
                d = 0;
                capped = true;
            }
        }
        perBorrower[c.member][r.borrower] += 1;
        perCollateral[c.member][r.collateral] += 1;

        if (!_known[c.member]) {
            _known[c.member] = true;
            _members.push(c.member);
        }
        Stats storage s = _stats[c.member];
        s.skill += d;
        s.loans += 1;
        s.brierSum += own;
        s.weightSum += w;
        if (penalty) s.penalties += 1;
        if (c.filled != 0) {
            s.pnl += defaulted ? -int256(c.filled) : int256(c.repayAmount) - int256(c.filled);
        }
        emit Scored(id, c.member, w, own, base, d, capped);
    }

    /**
     * @notice The yardstick for bid `i`: principal-weighted median PD of the other
     *         funded lenders, or (with fewer than two) the plain median of the
     *         other revealed bids at or under the reserve.
     */
    function baselineOf(Commitment[] memory cs, uint256 i, uint32 reserve) public pure returns (uint256, bool) {
        uint256 n = cs.length;
        uint256[] memory vals = new uint256[](n);
        uint256[] memory w = new uint256[](n);
        uint256 k;
        for (uint256 j = 0; j < n; j++) {
            if (j == i || cs[j].filled == 0) continue;
            vals[k] = cs[j].pdBps;
            w[k] = cs[j].filled;
            k++;
        }
        if (k >= 2) return ScoreMath.weightedMedian(vals, w, k);

        k = 0;
        for (uint256 j = 0; j < n; j++) {
            if (j == i || cs[j].state != CState.Revealed || cs[j].rateBps > reserve) continue;
            vals[k] = cs[j].pdBps;
            k++;
        }
        return ScoreMath.median(vals, k);
    }

    /* ─────────────────────────── views ─────────────────────────── */

    function statsOf(address member) external view returns (Stats memory) {
        return _stats[member];
    }

    function skillOf(address member) external view returns (int256) {
        return _stats[member].skill;
    }

    function members() external view returns (address[] memory) {
        return _members;
    }
}
