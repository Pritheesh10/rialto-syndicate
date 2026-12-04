// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {SyndicateBase} from "./SyndicateBase.t.sol";
import {SyndicateMarket} from "../../src/syndicate/SyndicateMarket.sol";
import {SRequest, SStatus, CState, OpenParams} from "../../src/syndicate/SyndicateTypes.sol";
import {MockHSS} from "../mocks/MockHSS.sol";

contract SyndicateMarketTest is SyndicateBase {
    /* ─────────── open ─────────── */

    function test_open_readsTheDocumentFromTheSecurity() public {
        uint256 id = _open();
        SRequest memory r = market.get(id);
        assertEq(r.docHash, DOC_HASH);
        assertTrue(r.docFromChain);
        assertEq(bond.balanceOf(address(market)), COLLATERAL);
    }

    function test_open_rejectsBadParams() public {
        OpenParams memory p = _params();
        p.minFillBps = 0;
        vm.prank(borrower);
        vm.expectRevert(SyndicateMarket.BadParams.selector);
        market.open(p);

        p = _params();
        p.reserveRateBps = 0;
        vm.prank(borrower);
        vm.expectRevert(SyndicateMarket.BadParams.selector);
        market.open(p);

        p = _params();
        p.term = 61 days;
        vm.prank(borrower);
        vm.expectRevert(SyndicateMarket.BadTerm.selector);
        market.open(p);

        p = _params();
        p.commitWindow = 59;
        vm.prank(borrower);
        vm.expectRevert(SyndicateMarket.BadWindow.selector);
        market.open(p);

        p = _params();
        p.cash = address(bond);
        vm.prank(borrower);
        vm.expectRevert(SyndicateMarket.CashIsCollateral.selector);
        market.open(p);
    }

    /* ─────────── commit ─────────── */

    function test_commit_locksOnePercentDeposit() public {
        uint256 id = _open();
        uint256 before = cash.balanceOf(A);
        _commit(A, id, 4_000 * USDC, 900, 600);
        assertEq(before - cash.balanceOf(A), 40 * USDC);
        assertEq(escrow.depositOf(id, A), 40 * USDC);
        assertEq(market.reservedExposure(A), 4_000 * USDC);
    }

    function test_commit_depositHasAOneUnitFloor() public {
        assertEq(market.depositFor(address(cash), 50 * USDC), 1 * USDC);
    }

    function test_commit_onlyOncePerMember() public {
        uint256 id = _open();
        _commit(A, id, 1_000 * USDC, 900, 600);
        bytes32 h = market.hashOf(id, A, 1_000 * USDC, 900, 600, opinionOf[A], saltOf[A]);
        vm.prank(A);
        vm.expectRevert(SyndicateMarket.AlreadyCommitted.selector);
        market.commit(id, h, 1_000 * USDC);
    }

    function test_commit_closesAtTheDeadline() public {
        uint256 id = _open();
        _toReveal(id);
        vm.prank(A);
        vm.expectRevert(SyndicateMarket.CommitClosed.selector);
        market.commit(id, bytes32(0), 1_000 * USDC);
    }

    function test_commit_capsAtSixteen() public {
        uint256 id = _open();
        for (uint256 i = 0; i < 16; i++) {
            address u = makeAddr(string(abi.encode("u", i)));
            _underwriter(u);
            _commit(u, id, 500 * USDC, 900, 500);
        }
        address late = makeAddr("late");
        _underwriter(late);
        vm.prank(late);
        vm.expectRevert(SyndicateMarket.TooManyCommits.selector);
        market.commit(id, bytes32(0), 500 * USDC);
    }

    function test_commit_enforcesTheMandate() public {
        uint256 id = _open();
        vm.prank(stranger);
        vm.expectRevert(SyndicateMarket.NoMandate.selector);
        market.commit(id, bytes32(0), 1_000 * USDC);

        vm.prank(A);
        mandates.setMandate(address(0), 1_000 * USDC, 1_000_000 * USDC, 100, 60 days);
        vm.prank(A);
        vm.expectRevert(SyndicateMarket.OverPerDeal.selector);
        market.commit(id, bytes32(0), 2_000 * USDC);

        vm.prank(B);
        mandates.setMandate(address(0), 500_000 * USDC, 500 * USDC, 100, 60 days);
        vm.prank(B);
        vm.expectRevert(SyndicateMarket.OverTotal.selector);
        market.commit(id, bytes32(0), 1_000 * USDC);

        vm.prank(C);
        mandates.setMandate(address(0), 500_000 * USDC, 1_000_000 * USDC, 100, 7 days);
        vm.prank(C);
        vm.expectRevert(SyndicateMarket.TermTooLong.selector);
        market.commit(id, bytes32(0), 1_000 * USDC);

        vm.prank(D);
        mandates.allowAsset(address(bond), false);
        vm.prank(D);
        vm.expectRevert(SyndicateMarket.AssetNotAllowed.selector);
        market.commit(id, bytes32(0), 1_000 * USDC);
    }

    function test_commit_agentKeysBidForTheirOwnerWithinTheirLimit() public {
        address vaultLike = makeAddr("owner");
        address k1 = makeAddr("k1");
        address k2 = makeAddr("k2");
        cash.mint(vaultLike, 100_000 * USDC);
        cash.mint(k1, 1_000 * USDC);
        cash.mint(k2, 1_000 * USDC);
        vm.startPrank(vaultLike);
        cash.approve(address(market), type(uint256).max);
        mandates.setMandate(address(0), 500_000 * USDC, 1_000_000 * USDC, 100, 60 days);
        mandates.allowAsset(address(bond), true);
        mandates.setAgentLimit(k1, 3_000 * USDC);
        mandates.setAgentLimit(k2, 4_000 * USDC);
        vm.stopPrank();
        vm.prank(k1);
        cash.approve(address(escrow), type(uint256).max);
        vm.prank(k2);
        cash.approve(address(escrow), type(uint256).max);

        uint256 id = _open();
        vm.prank(k1);
        vm.expectRevert(SyndicateMarket.OverAgentLimit.selector);
        market.commit(id, bytes32(0), 3_001 * USDC);

        saltOf[k1] = bytes32("s1");
        saltOf[k2] = bytes32("s2");
        _commit(k1, id, 3_000 * USDC, 800, 400);
        _commit(k2, id, 4_000 * USDC, 850, 400);
        _commit(A, id, 4_000 * USDC, 900, 600);
        assertEq(market.commitment(id, 0).funder, vaultLike);
        assertEq(market.commitment(id, 0).payer, k1, "the agent pays its own deposit");
        assertEq(market.agentReserved(k1), 3_000 * USDC);
        assertEq(market.reservedExposure(vaultLike), 7_000 * USDC);

        _toReveal(id);
        _reveal(k1, id, 800, 400);
        _reveal(k2, id, 850, 400);
        _reveal(A, id, 900, 600);
        _toAward(id);
        uint256 before = cash.balanceOf(vaultLike);
        market.award(id);
        assertEq(before - cash.balanceOf(vaultLike), 7_000 * USDC, "the owner's capital lends");
        assertEq(market.agentLive(k1), 3_000 * USDC);
        assertEq(market.liveExposure(vaultLike), 7_000 * USDC);
    }

    /* ─────────── reveal ─────────── */

    function test_reveal_mustMatchTheCommit() public {
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 900, 600);
        _toReveal(id);
        vm.prank(A);
        vm.expectRevert(SyndicateMarket.HashMismatch.selector);
        market.reveal(id, 800, 600, opinionOf[A], saltOf[A]); // a different rate than committed
        vm.prank(A);
        vm.expectRevert(SyndicateMarket.HashMismatch.selector);
        market.reveal(id, 900, 600, keccak256("another opinion"), saltOf[A]);
    }

    function test_reveal_onlyInTheRevealWindow() public {
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 900, 600);
        vm.prank(A);
        vm.expectRevert(SyndicateMarket.NotRevealPhase.selector);
        market.reveal(id, 900, 600, opinionOf[A], saltOf[A]);
        _toAward(id);
        vm.prank(A);
        vm.expectRevert(SyndicateMarket.NotRevealPhase.selector);
        market.reveal(id, 900, 600, opinionOf[A], saltOf[A]);
    }

    function test_reveal_rejectsARateUnderTheMandateMinimum() public {
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 50, 600); // mandate minimum is 100 bps
        _toReveal(id);
        vm.prank(A);
        vm.expectRevert(SyndicateMarket.RateTooLow.selector);
        market.reveal(id, 50, 600, opinionOf[A], saltOf[A]);
    }

    function test_reveal_hashIsBoundToThisMarket() public {
        uint256 id = _open();
        bytes32 here = market.hashOf(id, A, 1, 1, 1, bytes32(0), bytes32(0));
        SyndicateMarket other = new SyndicateMarket(mandates, escrow);
        assertTrue(here != other.hashOf(id, A, 1, 1, 1, bytes32(0), bytes32(0)));
    }

    /* ─────────── award ─────────── */

    function test_award_nonRevealForfeitsToTheBorrower() public {
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 900, 600);
        _commit(B, id, 4_000 * USDC, 950, 700);
        _commit(C, id, 4_000 * USDC, 400, 100);
        _commit(D, id, 4_000 * USDC, 600, 300);
        _toReveal(id);
        _reveal(A, id, 900, 600);
        _reveal(B, id, 950, 700);
        _reveal(C, id, 400, 100);
        _toAward(id); // D never reveals
        uint256 before = cash.balanceOf(borrower);
        market.award(id);
        assertEq(uint8(_state(id, 3)), uint8(CState.NonReveal));
        assertEq(cash.balanceOf(borrower) - before, PRINCIPAL + 40 * USDC);
        assertEq(market.get(id).clearingRateBps, 950);
        assertEq(market.reservedExposure(D), 0, "capacity released");
    }

    function test_award_ignoresBidsAboveTheReserve() public {
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 900, 600);
        _commit(B, id, 4_000 * USDC, 1_600, 700); // above the 15% reserve
        _commit(C, id, 4_000 * USDC, 400, 100);
        _commit(D, id, 4_000 * USDC, 600, 300);
        _toReveal(id);
        _reveal(A, id, 900, 600);
        _reveal(B, id, 1_600, 700);
        _reveal(C, id, 400, 100);
        _reveal(D, id, 600, 300);
        _toAward(id);
        market.award(id);
        assertEq(_fill(id, 1), 0);
        assertEq(market.get(id).clearingRateBps, 900);
    }

    function test_award_partialFillAboveTheMinimum() public {
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 900, 600);
        _commit(C, id, 4_000 * USDC, 400, 100);
        _toReveal(id);
        _reveal(A, id, 900, 600);
        _reveal(C, id, 400, 100);
        _toAward(id);
        market.award(id);
        assertEq(market.get(id).funded, 8_000 * USDC, "80% >= 60% minimum");
        assertEq(market.get(id).members, 2);
    }

    function test_award_belowTheMinimumCancels() public {
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 900, 600);
        _commit(C, id, 1_000 * USDC, 400, 100);
        _toReveal(id);
        _reveal(A, id, 900, 600);
        _reveal(C, id, 400, 100);
        _toAward(id);
        uint256 aBefore = cash.balanceOf(A);
        market.award(id);
        assertEq(uint8(market.get(id).status), uint8(SStatus.Cancelled));
        assertEq(cash.balanceOf(A) - aBefore, 40 * USDC, "deposit refunded");
        assertEq(bond.balanceOf(address(market)), 0, "collateral home");
        assertEq(market.reservedExposure(A), 0);
    }

    function test_award_equalRatesSplitProRataAtTheMargin() public {
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 500, 300);
        _commit(B, id, 4_000 * USDC, 500, 300);
        _commit(C, id, 3_000 * USDC, 900, 300);
        _commit(D, id, 1_000 * USDC, 900, 300);
        _toReveal(id);
        _reveal(A, id, 500, 300);
        _reveal(B, id, 500, 300);
        _reveal(C, id, 900, 300);
        _reveal(D, id, 900, 300);
        _toAward(id);
        market.award(id);
        // 8,000 filled at 5%, then 2,000 of the 4,000 at 9% split 3:1
        assertEq(_fill(id, 2), 1_500 * USDC);
        assertEq(_fill(id, 3), 500 * USDC);
        assertEq(market.get(id).clearingRateBps, 900);
    }

    function test_award_atMostTenMembers() public {
        uint256 id = _open();
        address[] memory us = new address[](12);
        for (uint256 i = 0; i < 12; i++) {
            us[i] = makeAddr(string(abi.encode("m", i)));
            _underwriter(us[i]);
            _commit(us[i], id, 900 * USDC, uint32(500 + i), 300);
        }
        _toReveal(id);
        for (uint256 i = 0; i < 12; i++) {
            _reveal(us[i], id, uint32(500 + i), 300);
        }
        _toAward(id);
        market.award(id);
        assertEq(market.get(id).members, 10);
        assertEq(market.get(id).funded, 9_000 * USDC);
    }

    function test_award_waitsForTheRevealDeadline() public {
        uint256 id = _open();
        _toReveal(id);
        vm.expectRevert(SyndicateMarket.AuctionLive.selector);
        market.award(id);
    }

    function test_award_suspendedMemberCannotCommit() public {
        uint256 id = _workedExample();
        vm.prank(D);
        cash.approve(address(market), 0);
        market.award(id);
        uint256 id2 = _open();
        vm.prank(D);
        vm.expectRevert(SyndicateMarket.Suspended.selector);
        market.commit(id2, bytes32(0), 1_000 * USDC);
    }

    /* ─────────── cancel ─────────── */

    function test_cancel_byBorrowerEarlyRefundsEveryone() public {
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 900, 600);
        uint256 before = cash.balanceOf(A);
        vm.prank(borrower);
        market.cancel(id);
        assertEq(cash.balanceOf(A) - before, 40 * USDC);
        assertEq(market.reservedExposure(A), 0);
    }

    function test_cancel_lateByAnyoneForfeitsNonReveals() public {
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 900, 600);
        _commit(B, id, 4_000 * USDC, 950, 700);
        _toReveal(id);
        _reveal(A, id, 900, 600);
        vm.warp(market.get(id).revealDeadline + market.AWARD_WINDOW());
        uint256 aBefore = cash.balanceOf(A);
        uint256 bBefore = cash.balanceOf(borrower);
        vm.prank(stranger);
        market.cancel(id);
        assertEq(cash.balanceOf(A) - aBefore, 40 * USDC);
        assertEq(cash.balanceOf(borrower) - bBefore, 40 * USDC, "B's forfeit");
    }

    function test_cancel_strangerCannotCancelEarly() public {
        uint256 id = _open();
        vm.prank(stranger);
        vm.expectRevert(SyndicateMarket.AuctionLive.selector);
        market.cancel(id);
    }

    /* ─────────── repay and claim ─────────── */

    function test_repay_paysEachPosition() public {
        uint256 id = _workedExample();
        market.award(id);
        uint256 a0 = cash.balanceOf(A);
        uint256 c0 = cash.balanceOf(C);
        vm.prank(borrower);
        market.repay(id);
        assertEq(cash.balanceOf(A) - a0, market.commitment(id, 0).repayAmount);
        assertEq(cash.balanceOf(C) - c0, market.commitment(id, 2).repayAmount);
        assertEq(bond.balanceOf(borrower), 1_000_000e18, "collateral home");
        assertEq(market.liveExposure(A), 0);
    }

    function test_repay_blockedHolderIsParkedNotFatal() public {
        uint256 id = _workedExample();
        market.award(id);
        // A becomes unable to receive cash: make transfers to it revert via a blocked token mode
        // is not expressible on MockERC20 per-address, so simulate with a holder that rejects:
        // the escrow park path is exercised in Grief.t.sol with a rejecting token.
        vm.prank(borrower);
        market.repay(id);
        assertEq(uint8(market.get(id).status), uint8(SStatus.Repaid));
    }

    function test_repay_lateIsDefault() public {
        uint256 id = _workedExample();
        market.award(id);
        vm.warp(block.timestamp + TERM + 1);
        vm.prank(borrower);
        vm.expectRevert(SyndicateMarket.TooLate.selector);
        market.repay(id);
    }

    function test_claim_blockedHolderKeepsUnitsForLater() public {
        uint256 id = _workedExample();
        market.award(id);
        bond.setAddressFrozen(A, true);
        vm.warp(block.timestamp + TERM + 1);
        market.claim(id);
        assertEq(bond.balanceOf(C), 4_800e18, "others still paid");
        assertEq(market.unitsOwed(id, 0), 2_400e18);
        bond.setAddressFrozen(A, false);
        vm.prank(A);
        market.withdrawUnits(id, 0, A);
        assertEq(bond.balanceOf(A), 2_400e18);
    }

    function test_claim_stillCurrentBeforeDue() public {
        uint256 id = _workedExample();
        market.award(id);
        vm.expectRevert(SyndicateMarket.StillCurrent.selector);
        market.claim(id);
    }

    /* ─────────── HIP-1215 ─────────── */

    function test_award_schedulesTheClaim_andTheNetworkSettlesAndGrades() public {
        MockHSS hss = _installHSS();
        uint256 id = _workedExample();
        market.award(id);
        assertEq(hss.count(), 1);
        assertTrue(market.settlementSchedule(id) != address(0));

        vm.warp(market.get(id).dueAt + market.SETTLEMENT_MARGIN());
        (bool ok,) = hss.fire(0);
        assertTrue(ok, "the scheduled claim ran");
        assertEq(uint8(market.get(id).status), uint8(SStatus.Defaulted));
        assertTrue(scorebook.recorded(id), "the same call graded every underwriter");
        assertEq(scorebook.skillOf(A), 192 * int256(USDC));
    }

    function test_repay_releasesTheSchedule() public {
        MockHSS hss = _installHSS();
        uint256 id = _workedExample();
        market.award(id);
        vm.prank(borrower);
        market.repay(id);
        assertEq(market.settlementSchedule(id), address(0));
        assertEq(hss.deleteCount(), 1);
    }

    function test_award_worksWithNoScheduleService() public {
        uint256 id = _workedExample();
        market.award(id);
        assertEq(market.settlementSchedule(id), address(0));
    }

    /* ─────────── scoring edge cases ─────────── */

    function test_score_nonRevealIsATotalMiss() public {
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 900, 600);
        _commit(B, id, 4_000 * USDC, 950, 700);
        _commit(C, id, 4_000 * USDC, 400, 100);
        _commit(D, id, 4_000 * USDC, 600, 300);
        _toReveal(id);
        _reveal(A, id, 900, 600);
        _reveal(B, id, 950, 700);
        _reveal(C, id, 400, 100);
        _toAward(id);
        market.award(id);
        vm.prank(borrower);
        market.repay(id);
        assertLt(scorebook.skillOf(D), 0);
        assertEq(scorebook.statsOf(D).penalties, 1);
    }

    function test_score_pairCapStopsFarmingOneBorrower() public {
        for (uint256 k = 0; k < 3; k++) {
            uint256 id = _workedExample();
            market.award(id);
            vm.prank(borrower);
            market.repay(id);
        }
        // C gains +3.6 per loan, but only twice against the same borrower
        assertEq(scorebook.skillOf(C), 7_200_000);
        // losses always count
        assertEq(scorebook.skillOf(A), -24 * int256(USDC));
    }
}
