// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {MockERC20} from "./Tokens.sol";

/// A cash token that can refuse to credit one address, the way a regulated
/// stablecoin blocks a sanctioned account.
contract BlockingERC20 is MockERC20 {
    mapping(address => bool) public blocked;

    constructor(string memory n, string memory s, uint8 d) MockERC20(n, s, d) {}

    function setBlocked(address a, bool b) external {
        blocked[a] = b;
    }

    function _move(address from, address to, uint256 amount) internal override {
        require(!blocked[to] && !blocked[from], "blocked");
        super._move(from, to, amount);
    }
}
