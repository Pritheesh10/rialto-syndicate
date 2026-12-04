// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/**
 * @title  VaultShares
 * @notice ERC-20 shares of the SyndicateVault, with snapshots.
 *
 * Snapshots exist for one reason: side pockets. When a loan defaults the vault
 * takes a snapshot, and any cash later recovered from that default belongs to
 * whoever held shares at that moment. Someone who buys shares cheaply just after
 * the write-down cannot collect a recovery they never risked (F5).
 *
 * Only the vault mints, burns and snapshots.
 */
contract VaultShares {
    string public name;
    string public symbol;
    uint8 public immutable decimals;
    address public immutable vault;

    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    uint256 public currentSnapshot;

    struct Snaps {
        uint256[] ids;
        uint256[] values;
    }

    mapping(address => Snaps) private _accountSnaps;
    Snaps private _supplySnaps;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event Snapshot(uint256 id);

    error OnlyVault();
    error Insufficient();
    error BadSnapshot();

    constructor(string memory n, string memory s, uint8 d) {
        name = n;
        symbol = s;
        decimals = d;
        vault = msg.sender;
    }

    modifier onlyVault() {
        if (msg.sender != vault) revert OnlyVault();
        _;
    }

    function snapshot() external onlyVault returns (uint256) {
        currentSnapshot += 1;
        emit Snapshot(currentSnapshot);
        return currentSnapshot;
    }

    function mint(address to, uint256 amount) external onlyVault {
        _update(address(0), to, amount);
    }

    function burn(address from, uint256 amount) external onlyVault {
        _update(from, address(0), amount);
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _update(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        if (a < amount) revert Insufficient();
        if (a != type(uint256).max) allowance[from][msg.sender] = a - amount;
        _update(from, to, amount);
        return true;
    }

    function balanceOfAt(address account, uint256 id) external view returns (uint256) {
        (bool found, uint256 v) = _valueAt(id, _accountSnaps[account]);
        return found ? v : balanceOf[account];
    }

    function totalSupplyAt(uint256 id) external view returns (uint256) {
        (bool found, uint256 v) = _valueAt(id, _supplySnaps);
        return found ? v : totalSupply;
    }

    function _update(address from, address to, uint256 amount) private {
        if (from != address(0)) {
            _record(_accountSnaps[from], balanceOf[from]);
            if (balanceOf[from] < amount) revert Insufficient();
            balanceOf[from] -= amount;
        } else {
            _record(_supplySnaps, totalSupply);
            totalSupply += amount;
        }
        if (to != address(0)) {
            _record(_accountSnaps[to], balanceOf[to]);
            balanceOf[to] += amount;
        } else {
            _record(_supplySnaps, totalSupply);
            totalSupply -= amount;
        }
        emit Transfer(from, to, amount);
    }

    /// Before a value changes, remember what it was at the latest snapshot (once per snapshot).
    function _record(Snaps storage s, uint256 value) private {
        uint256 cur = currentSnapshot;
        if (cur == 0) return;
        uint256 n = s.ids.length;
        if (n == 0 || s.ids[n - 1] < cur) {
            s.ids.push(cur);
            s.values.push(value);
        }
    }

    /// The first record at or after `id` holds the value as of snapshot `id`.
    function _valueAt(uint256 id, Snaps storage s) private view returns (bool, uint256) {
        if (id == 0 || id > currentSnapshot) revert BadSnapshot();
        uint256 lo = 0;
        uint256 hi = s.ids.length;
        while (lo < hi) {
            uint256 mid = (lo + hi) / 2;
            if (s.ids[mid] < id) lo = mid + 1;
            else hi = mid;
        }
        if (lo == s.ids.length) return (false, 0);
        return (true, s.values[lo]);
    }
}
