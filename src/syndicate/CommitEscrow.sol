// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "../interfaces/IERC20.sol";

/**
 * @title  CommitEscrow
 * @notice Holds the 1% commit deposits of a sealed syndicate auction, so the
 *         market itself never holds cash between transactions (Rialto's rule).
 *
 * A deposit is the price of an option: commit, see the other reveals, then walk
 * away. Without it walking away is free. It is refunded once the bid is opened
 * (and, if selected, once its own cash transfer has succeeded), and forfeited to
 * the borrower otherwise.
 *
 * Payments out never revert. If a refund or forfeit cannot be delivered (the
 * recipient is blocked on the cash token, say), it is kept here as a balance the
 * recipient can withdraw later. One account's problem must never freeze another
 * account's money. The market also parks repayments here when a note holder
 * cannot receive cash directly, for the same reason.
 */
contract CommitEscrow {
    address public market;
    address private immutable _deployer;

    /// requestId => member => deposit still held for an open request
    mapping(uint256 => mapping(address => uint256)) public depositOf;
    /// account => cash token => undeliverable money waiting to be withdrawn
    mapping(address => mapping(address => uint256)) public owed;
    /// cash token => total of live deposits (invariant: equals the open requests' deposits)
    mapping(address => uint256) public liveDeposits;

    event Locked(uint256 indexed id, address indexed member, address payer, uint256 amount);
    event Refunded(uint256 indexed id, address indexed member, address to, uint256 amount);
    event Forfeited(uint256 indexed id, address indexed member, address to, uint256 amount);
    event Parked(address indexed account, address indexed cash, uint256 amount);
    event Withdrawn(address indexed account, address indexed cash, uint256 amount);

    error OnlyMarket();
    error AlreadyBound();
    error TransferFailed();
    error NothingOwed();

    constructor() {
        _deployer = msg.sender;
    }

    /// @notice Set the market once. Two-step because the market needs this address too.
    function bind(address m) external {
        if (msg.sender != _deployer || market != address(0) || m == address(0)) revert AlreadyBound();
        market = m;
    }

    modifier onlyMarket() {
        if (msg.sender != market) revert OnlyMarket();
        _;
    }

    /// @notice Pull a deposit from `payer`. Reverts if it does not fully arrive.
    function lock(uint256 id, address member, address cash, address payer, uint256 amount) external onlyMarket {
        uint256 before = _balance(cash);
        (bool ok, bytes memory data) =
            cash.call(abi.encodeWithSelector(IERC20.transferFrom.selector, payer, address(this), amount));
        if (!_ok(cash, ok, data) || _balance(cash) - before != amount) revert TransferFailed();
        depositOf[id][member] += amount;
        liveDeposits[cash] += amount;
        emit Locked(id, member, payer, amount);
    }

    function refund(uint256 id, address member, address cash, address to) external onlyMarket {
        uint256 amount = _take(id, member, cash);
        if (amount == 0) return;
        _deliver(cash, to, amount);
        emit Refunded(id, member, to, amount);
    }

    function forfeit(uint256 id, address member, address cash, address to) external onlyMarket {
        uint256 amount = _take(id, member, cash);
        if (amount == 0) return;
        _deliver(cash, to, amount);
        emit Forfeited(id, member, to, amount);
    }

    /**
     * @notice Accept money for `account` that could not be paid to it directly.
     * @dev The market pulls the payer's cash straight here, so this only books it.
     */
    function park(address account, address cash, uint256 amount) external onlyMarket {
        owed[account][cash] += amount;
        emit Parked(account, cash, amount);
    }

    /// @notice Withdraw undeliverable money to the caller, or to another address of theirs.
    function withdraw(address cash, address to) external {
        uint256 amount = owed[msg.sender][cash];
        if (amount == 0) revert NothingOwed();
        owed[msg.sender][cash] = 0;
        (bool ok, bytes memory data) = cash.call(abi.encodeWithSelector(IERC20.transfer.selector, to, amount));
        if (!_ok(cash, ok, data)) revert TransferFailed();
        emit Withdrawn(msg.sender, cash, amount);
    }

    function _take(uint256 id, address member, address cash) private returns (uint256 amount) {
        amount = depositOf[id][member];
        if (amount == 0) return 0;
        depositOf[id][member] = 0;
        liveDeposits[cash] -= amount;
    }

    function _deliver(address cash, address to, uint256 amount) private {
        (bool ok, bytes memory data) = cash.call(abi.encodeWithSelector(IERC20.transfer.selector, to, amount));
        if (!_ok(cash, ok, data)) {
            owed[to][cash] += amount;
            emit Parked(to, cash, amount);
        }
    }

    function _balance(address token) private view returns (uint256) {
        (bool ok, bytes memory data) = token.staticcall(abi.encodeWithSelector(IERC20.balanceOf.selector, address(this)));
        if (!ok || data.length < 32) revert TransferFailed();
        return abi.decode(data, (uint256));
    }

    /// Same rule as RialtoMarket._check: empty return data only counts from an address with code.
    function _ok(address token, bool ok, bytes memory data) private view returns (bool) {
        if (!ok) return false;
        if (data.length == 0) return token.code.length != 0;
        return data.length >= 32 && abi.decode(data, (bool));
    }
}
