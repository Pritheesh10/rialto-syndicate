// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {SyndicateBase} from "./SyndicateBase.t.sol";
import {SyndicateMarket} from "../../src/syndicate/SyndicateMarket.sol";
import {CommitEscrow} from "../../src/syndicate/CommitEscrow.sol";
import {Scorebook} from "../../src/syndicate/Scorebook.sol";
import {SRequest, SStatus, CState, OpenParams} from "../../src/syndicate/SyndicateTypes.sol";
import {BlockingERC20} from "../mocks/BlockingERC20.sol";

/// Threat A13 / A19 (docs/05-threat-model.md): members who walk away at award.
contract GriefTest is SyndicateBase {
    /// Six bidders, 2,500 each at rising rates.
    function _sixBidders() internal returns (uint256 id) {
        id = _open();
        address[6] memory us = [A, B, C, D, E, F];
        for (uint256 i = 0; i < 6; i++) {
            _commit(us[i], id, 2_500 * USDC, uint32(500 + 100 * i), 300);
        }
        _toReveal(id);
        for (uint256 i = 0; i < 6; i++) {
            _reveal(us[i], id, uint32(500 + 100 * i), 300);
        }
        _toAward(id);
    }

    function _revoke(address u) internal {
        vm.prank(u);
        cash.approve(address(market), 0);
    }

    function test_twoSimultaneousRevocations_refill() public {
        uint256 id = _sixBidders();
        _revoke(A);
        _revoke(C);
        uint256 before = cash.balanceOf(borrower);
        market.award(id);

        assertEq(uint8(market.get(id).status), uint8(SStatus.Funded));
        assertEq(uint8(_state(id, 0)), uint8(CState.Failed));
        assertEq(uint8(_state(id, 2)), uint8(CState.Failed));
        // B, D, E, F fill 2,500 each; clearing at F's 10%
        assertEq(_fill(id, 1), 2_500 * USDC);
        assertEq(_fill(id, 5), 2_500 * USDC);
        assertEq(market.get(id).clearingRateBps, 1_000);
        assertEq(cash.balanceOf(borrower) - before, PRINCIPAL + 50 * USDC, "two 25 USDC forfeits");
        assertEq(cash.balanceOf(address(market)), 0);
        assertEq(cash.balanceOf(address(escrow)), 0);
    }

    function test_threeSimultaneousRevocations_stillCloses() public {
        uint256 id = _sixBidders();
        _revoke(A);
        _revoke(B);
        _revoke(D);
        uint256 before = cash.balanceOf(borrower);
        market.award(id);

        SRequest memory r = market.get(id);
        assertEq(uint8(r.status), uint8(SStatus.Funded));
        assertEq(r.members, 3);
        assertEq(r.funded, 7_500 * USDC, "75% >= 60% minimum");
        assertEq(r.clearingRateBps, 1_000);
        assertEq(cash.balanceOf(borrower) - before, 7_500 * USDC + 75 * USDC);
        for (uint256 i = 0; i < 6; i++) {
            assertEq(escrow.depositOf(id, market.commitment(id, i).member), 0);
        }
        assertEq(market.reservedExposure(A) + market.reservedExposure(B) + market.reservedExposure(D), 0);
    }

    /// Four walk away: A and B alone reach 50% < 60%, so the request cancels.
    function test_revocationsBelowMinimum_cancelAndUndoEveryPull() public {
        uint256 id = _sixBidders();
        _revoke(C);
        _revoke(D);
        _revoke(E);
        _revoke(F);
        uint256 aBefore = cash.balanceOf(A);
        uint256 brBefore = cash.balanceOf(borrower);
        market.award(id);

        assertEq(uint8(market.get(id).status), uint8(SStatus.Cancelled));
        assertEq(cash.balanceOf(A) - aBefore, 25 * USDC, "A's pull returned, its deposit refunded");
        assertEq(cash.balanceOf(borrower) - brBefore, 100 * USDC, "only the four forfeits");
        assertEq(cash.balanceOf(address(market)), 0);
        assertEq(bond.balanceOf(address(market)), 0);
        assertEq(market.liveExposure(A), 0);
    }

    /// A member at the margin is pulled once, then must pay more after a refill, and fails.
    function test_failureOnSecondPull_returnsItsFirstPull() public {
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 400, 300);
        _commit(B, id, 4_000 * USDC, 500, 300);
        _commit(C, id, 4_000 * USDC, 900, 300);
        _commit(D, id, 4_000 * USDC, 900, 300);
        _toReveal(id);
        _reveal(A, id, 400, 300);
        _reveal(B, id, 500, 300);
        _reveal(C, id, 900, 300);
        _reveal(D, id, 900, 300);
        _toAward(id);
        // C and D share the last 2,000 (1,000 each). D will fail; C must then pay 2,000.
        vm.prank(C);
        cash.approve(address(market), 1_000 * USDC);
        _revoke(D);
        // B now fails too, so C would need a bigger share it cannot pay
        uint256 cBefore = cash.balanceOf(C);
        market.award(id);
        // After D fails, C needs 2,000 but only approved 1,000: C fails, its first 1,000 is returned.
        assertEq(uint8(_state(id, 2)), uint8(CState.Failed));
        assertEq(uint8(_state(id, 3)), uint8(CState.Failed));
        assertEq(uint8(market.get(id).status), uint8(SStatus.Funded));
        assertEq(market.get(id).funded, 8_000 * USDC);
        assertEq(cBefore - cash.balanceOf(C), 0, "C lost its deposit to escrow earlier, nothing more");
        assertEq(cash.balanceOf(address(market)), 0);
    }

    /// A note holder that cannot receive cash does not force the borrower into default.
    function test_blockedHolderAtRepay_isParkedInEscrow() public {
        BlockingERC20 bcash = new BlockingERC20("USD Coin", "USDC", 6);
        bcash.mint(borrower, 1_000_000 * USDC);
        vm.prank(borrower);
        bcash.approve(address(market), type(uint256).max);
        address[4] memory us = [A, B, C, D];
        for (uint256 i = 0; i < 4; i++) {
            bcash.mint(us[i], 100_000 * USDC);
            vm.startPrank(us[i]);
            bcash.approve(address(market), type(uint256).max);
            bcash.approve(address(escrow), type(uint256).max);
            vm.stopPrank();
        }
        OpenParams memory p = _params();
        p.cash = address(bcash);
        vm.prank(borrower);
        uint256 id = market.open(p);
        _commit(A, id, 4_000 * USDC, 900, 600);
        _commit(B, id, 3_000 * USDC, 950, 700);
        _commit(C, id, 6_000 * USDC, 400, 100);
        _commit(D, id, 5_000 * USDC, 600, 300);
        _toReveal(id);
        _reveal(A, id, 900, 600);
        _reveal(B, id, 950, 700);
        _reveal(C, id, 400, 100);
        _reveal(D, id, 600, 300);
        _toAward(id);
        market.award(id);

        bcash.setBlocked(C, true);
        vm.prank(borrower);
        market.repay(id);
        assertEq(uint8(market.get(id).status), uint8(SStatus.Repaid));
        uint256 owedC = market.commitment(id, 2).repayAmount;
        assertEq(escrow.owed(C, address(bcash)), owedC);

        bcash.setBlocked(C, false);
        uint256 before = bcash.balanceOf(C);
        vm.prank(C);
        escrow.withdraw(address(bcash), C);
        assertEq(bcash.balanceOf(C) - before, owedC);
    }

    /// A borrower blocked on the cash token still gets forfeits later: never a frozen deposit.
    function test_blockedBorrowerForfeit_isParked() public {
        BlockingERC20 bcash = new BlockingERC20("USD Coin", "USDC", 6);
        bcash.mint(A, 100_000 * USDC);
        vm.startPrank(A);
        bcash.approve(address(market), type(uint256).max);
        bcash.approve(address(escrow), type(uint256).max);
        vm.stopPrank();
        OpenParams memory p = _params();
        p.cash = address(bcash);
        vm.prank(borrower);
        uint256 id = market.open(p);
        _commit(A, id, 4_000 * USDC, 900, 600);
        bcash.setBlocked(borrower, true);
        vm.warp(market.get(id).revealDeadline + market.AWARD_WINDOW());
        market.cancel(id); // A never revealed: forfeits to the blocked borrower
        assertEq(escrow.owed(borrower, address(bcash)), 40 * USDC);
        assertEq(bcash.balanceOf(address(escrow)), 40 * USDC);
    }
}
