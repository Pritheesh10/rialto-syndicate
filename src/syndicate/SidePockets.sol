// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {VaultShares} from "./VaultShares.sol";

/**
 * @title  SidePockets
 * @notice How the vault accounts for a default without ever pricing the bond (F2, F5).
 *
 * At default the vault writes the position down 100% at once; the agent's
 * first-loss stake absorbs the loss first and the rest lowers the share price.
 * The bond units it receives are booked at zero and parked in a pocket tied to
 * a share snapshot taken at the default.
 *
 * Value comes back only as cash (the bond's own ATS redemption, or a sale of the
 * units), paid into the pocket with `recover`. Each recovery pays, in order:
 *   1. the pocket's shareholders, up to the loss they took;
 *   2. the agent's slashed stake;
 *   3. any surplus to the pocket's shareholders.
 * Shareholders as of the snapshot claim their part; later buyers get nothing.
 */
abstract contract SidePockets {
    struct Pocket {
        uint256 loanId;
        uint256 positionIdx;
        address agent;
        address collateral;
        uint256 units; // bond units received, booked at zero
        uint256 holderLoss; // loss the shareholders took
        uint256 stakeSlashed; // loss the agent's stake took
        uint256 snapshotId;
        uint256 recovered; // cash received so far
        uint256 holderRecovered; // part 1 paid towards holderLoss
        uint256 stakeRestored; // part 2 paid back to the agent's stake
        uint256 holderPool; // everything shareholders may claim (parts 1 and 3)
    }

    Pocket[] internal _pockets;
    mapping(uint256 => mapping(address => uint256)) public pocketClaimed;
    /// Cash recovered for pocket holders and not yet claimed: not part of NAV.
    uint256 public pocketReserved;

    event PocketOpened(
        uint256 indexed pocketId, uint256 indexed loanId, address indexed agent, uint256 units, uint256 holderLoss
    );
    event Recovered(uint256 indexed pocketId, address indexed from, uint256 amount, uint256 toHolders, uint256 toStake);
    event PocketClaimed(uint256 indexed pocketId, address indexed holder, uint256 amount);

    error NoPocket();
    error NothingToClaim();

    function _shares() internal view virtual returns (VaultShares);
    function _restoreStake(address agent, uint256 amount) internal virtual;

    function _openPocket(
        uint256 loanId,
        uint256 idx,
        address agent,
        address collateral,
        uint256 units,
        uint256 holderLoss,
        uint256 stakeSlashed,
        uint256 snapshotId
    ) internal returns (uint256 id) {
        id = _pockets.length;
        Pocket storage p = _pockets.push();
        p.loanId = loanId;
        p.positionIdx = idx;
        p.agent = agent;
        p.collateral = collateral;
        p.units = units;
        p.holderLoss = holderLoss;
        p.stakeSlashed = stakeSlashed;
        p.snapshotId = snapshotId;
        emit PocketOpened(id, loanId, agent, units, holderLoss);
    }

    /// Split a cash recovery between the pocket's holders and the agent's stake.
    function _allocateRecovery(uint256 pocketId, uint256 amount) internal {
        Pocket storage p = _pockets[pocketId];
        p.recovered += amount;

        uint256 toHolders = _min(amount, p.holderLoss - p.holderRecovered);
        p.holderRecovered += toHolders;
        uint256 rest = amount - toHolders;

        uint256 toStake = _min(rest, p.stakeSlashed - p.stakeRestored);
        p.stakeRestored += toStake;
        rest -= toStake;
        if (toStake != 0) _restoreStake(p.agent, toStake);

        toHolders += rest; // surplus
        p.holderPool += toHolders;
        pocketReserved += toHolders;
        emit Recovered(pocketId, msg.sender, amount, toHolders, toStake);
    }

    /// What `holder` may still claim from a pocket.
    function claimable(uint256 pocketId, address holder) public view returns (uint256) {
        Pocket storage p = _pockets[pocketId];
        VaultShares s = _shares();
        uint256 supply = s.totalSupplyAt(p.snapshotId);
        if (supply == 0) return 0;
        uint256 entitled = (p.holderPool * s.balanceOfAt(holder, p.snapshotId)) / supply;
        uint256 done = pocketClaimed[pocketId][holder];
        return entitled > done ? entitled - done : 0;
    }

    function _claim(uint256 pocketId, address holder) internal returns (uint256 due) {
        if (pocketId >= _pockets.length) revert NoPocket();
        due = claimable(pocketId, holder);
        if (due == 0) revert NothingToClaim();
        pocketClaimed[pocketId][holder] += due;
        pocketReserved -= due;
        emit PocketClaimed(pocketId, holder, due);
    }

    function pocket(uint256 pocketId) external view returns (Pocket memory) {
        return _pockets[pocketId];
    }

    function pocketCount() external view returns (uint256) {
        return _pockets.length;
    }

    function _min(uint256 a, uint256 b) internal pure returns (uint256) {
        return a < b ? a : b;
    }
}
