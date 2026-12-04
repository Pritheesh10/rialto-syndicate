// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {SyndicateMarket} from "../../../src/syndicate/SyndicateMarket.sol";
import {SRequest, SStatus, OpenParams} from "../../../src/syndicate/SyndicateTypes.sol";
import {MockERC20, MockSecurity} from "../../mocks/Tokens.sol";

/// Drives the market through random but well-formed lifecycles.
contract SyndicateHandler is Test {
    SyndicateMarket public market;
    MockERC20 public cash;
    MockSecurity public bond;
    address public borrower;
    address[] public actors;

    struct Sealed {
        uint256 amount;
        uint32 rate;
        uint16 pd;
        bool committed;
    }

    mapping(uint256 => mapping(address => Sealed)) public sealedBids;
    uint256 public opened;

    constructor(SyndicateMarket m, MockERC20 c, MockSecurity b, address br, address[] memory a) {
        market = m;
        cash = c;
        bond = b;
        borrower = br;
        actors = a;
    }

    function actorCount() external view returns (uint256) {
        return actors.length;
    }

    function open(uint64 principalRaw, uint16 minFillRaw) external {
        if (opened >= 12) return;
        OpenParams memory p = OpenParams({
            collateral: address(bond),
            collateralAmount: 1_000e18,
            cash: address(cash),
            principal: bound(principalRaw, 1_000e6, 20_000e6),
            term: 7 days,
            commitWindow: 60,
            revealWindow: 60,
            reserveRateBps: 1_500,
            minFillBps: uint16(bound(minFillRaw, 1_000, 10_000)),
            docName: bytes32("prospectus"),
            fallbackDocHash: bytes32(0)
        });
        vm.prank(borrower);
        market.open(p);
        opened++;
    }

    function commit(uint256 actorSeed, uint256 idSeed, uint64 amountRaw, uint32 rateRaw, uint16 pdRaw) external {
        if (opened == 0) return;
        uint256 id = idSeed % opened;
        address u = actors[actorSeed % actors.length];
        SRequest memory r = market.get(id);
        if (r.status != SStatus.Open || block.timestamp >= r.commitDeadline) return;
        if (sealedBids[id][u].committed) return;
        uint256 amount = bound(amountRaw, 100e6, r.principal);
        uint32 rate = uint32(bound(rateRaw, 100, 2_000));
        uint16 pd = uint16(bound(pdRaw, 0, 10_000));
        bytes32 h = market.hashOf(id, u, amount, rate, pd, bytes32(0), bytes32(uint256(uint160(u))));
        vm.prank(u);
        try market.commit(id, h, amount) {
            sealedBids[id][u] = Sealed(amount, rate, pd, true);
        } catch {}
    }

    function reveal(uint256 actorSeed, uint256 idSeed) external {
        if (opened == 0) return;
        uint256 id = idSeed % opened;
        address u = actors[actorSeed % actors.length];
        Sealed memory s = sealedBids[id][u];
        if (!s.committed) return;
        vm.prank(u);
        try market.reveal(id, s.rate, s.pd, bytes32(0), bytes32(uint256(uint160(u)))) {} catch {}
    }

    function award(uint256 idSeed) external {
        if (opened == 0) return;
        try market.award(idSeed % opened) {} catch {}
    }

    function repay(uint256 idSeed) external {
        if (opened == 0) return;
        vm.prank(borrower);
        try market.repay(idSeed % opened) {} catch {}
    }

    function claim(uint256 idSeed) external {
        if (opened == 0) return;
        try market.claim(idSeed % opened) {} catch {}
    }

    function cancel(uint256 idSeed, bool asBorrower) external {
        if (opened == 0) return;
        if (asBorrower) vm.prank(borrower);
        try market.cancel(idSeed % opened) {} catch {}
    }

    /// Walk away: revoke (or restore) the cash allowance to the market.
    function toggleAllowance(uint256 actorSeed, bool on) external {
        address u = actors[actorSeed % actors.length];
        vm.prank(u);
        cash.approve(address(market), on ? type(uint256).max : 0);
    }

    function warp(uint32 secs) external {
        vm.warp(block.timestamp + bound(secs, 1, 10 days));
    }
}
