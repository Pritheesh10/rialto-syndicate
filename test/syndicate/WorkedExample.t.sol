// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {SyndicateBase} from "./SyndicateBase.t.sol";
import {SRequest, SStatus, CState} from "../../src/syndicate/SyndicateTypes.sol";
import {Scorebook} from "../../src/syndicate/Scorebook.sol";

/// docs/03-design.md "Worked numbers", reproduced to the unit.
contract WorkedExampleTest is SyndicateBase {
    function test_clearing_matchesTheDoc() public {
        uint256 id = _workedExample();
        market.award(id);

        SRequest memory r = market.get(id);
        assertEq(uint8(r.status), uint8(SStatus.Funded));
        assertEq(r.clearingRateBps, 900, "clearing 9.0%");
        assertEq(r.members, 3);
        assertEq(_fill(id, 0), 2_000 * USDC, "A fills the last 2,000");
        assertEq(_fill(id, 1), 0, "B unfilled");
        assertEq(_fill(id, 2), 4_000 * USDC, "C capped at 40%");
        assertEq(_fill(id, 3), 4_000 * USDC, "D capped at 40%");
        // 10,000 x (1 + 0.09 x 14/365) = 10,034.52, rounded down per position
        assertEq(r.repayTotal, 10_034_520_547);
    }

    function test_cashNeverRestsInTheMarket() public {
        uint256 id = _workedExample();
        uint256 before = cash.balanceOf(borrower);
        market.award(id);
        assertEq(cash.balanceOf(address(market)), 0);
        assertEq(cash.balanceOf(borrower) - before, PRINCIPAL);
        assertEq(cash.balanceOf(address(escrow)), 0, "every deposit refunded");
    }

    function test_scoring_repaid() public {
        uint256 id = _workedExample();
        market.award(id);
        vm.warp(block.timestamp + 1 days);
        vm.prank(borrower);
        market.repay(id);

        // per unit weight: A -0.0032, B -0.0040, C +0.0008, D -0.0008
        // weights: A 2,500  B 750  C 4,500  D 4,250 (USDC)
        assertEq(scorebook.skillOf(A), -8 * int256(USDC));
        assertEq(scorebook.skillOf(B), -3 * int256(USDC));
        assertEq(scorebook.skillOf(C), 3_600_000);
        assertEq(scorebook.skillOf(D), -3_400_000);
    }

    function test_scoring_defaulted() public {
        uint256 id = _workedExample();
        market.award(id);
        vm.warp(block.timestamp + TERM + 1);
        market.claim(id);

        // per unit weight: A +0.0768, B +0.0760, C -0.0392, D +0.0392
        assertEq(scorebook.skillOf(A), 192 * int256(USDC));
        assertEq(scorebook.skillOf(B), 57 * int256(USDC));
        assertEq(scorebook.skillOf(C), -176_400_000);
        assertEq(scorebook.skillOf(D), 166_600_000);
    }

    function test_baselines_leaveOneOut() public {
        uint256 id = _workedExample();
        market.award(id);
        Scorebook.Stats memory s;
        (uint256 a,) = scorebook.baselineOf(market.commitmentsOf(id), 0, RESERVE);
        (uint256 b,) = scorebook.baselineOf(market.commitmentsOf(id), 1, RESERVE);
        (uint256 c,) = scorebook.baselineOf(market.commitmentsOf(id), 2, RESERVE);
        (uint256 d,) = scorebook.baselineOf(market.commitmentsOf(id), 3, RESERVE);
        assertEq(a, 200, "A against C and D: an even split, 2%");
        assertEq(b, 300, "B against C, D, A: 3%");
        assertEq(c, 300, "C against D and A: 3%");
        assertEq(d, 100, "D against C and A: 1%");
        s = scorebook.statsOf(A);
        assertEq(s.loans, 0);
    }

    function test_defaultSplitsCollateralProRata() public {
        uint256 id = _workedExample();
        market.award(id);
        vm.warp(block.timestamp + TERM + 1);
        market.claim(id);
        assertEq(bond.balanceOf(A), 2_400e18, "A: 20% of 12,000");
        assertEq(bond.balanceOf(C), 4_800e18);
        assertEq(bond.balanceOf(D), 4_800e18);
        assertEq(bond.balanceOf(address(market)), 0);
    }

    /// "If D revokes its allowance before award": D forfeits 50, B and A refill, clearing moves to 9.5%.
    function test_revocation_refillsAndMovesTheRate() public {
        uint256 id = _workedExample();
        vm.prank(D);
        cash.approve(address(market), 0);

        uint256 before = cash.balanceOf(borrower);
        market.award(id);

        SRequest memory r = market.get(id);
        assertEq(uint8(r.status), uint8(SStatus.Funded));
        assertEq(r.clearingRateBps, 950);
        assertEq(_fill(id, 0), 4_000 * USDC, "A now fills its whole capped bid");
        assertEq(_fill(id, 1), 2_000 * USDC, "B takes the rest");
        assertEq(_fill(id, 2), 4_000 * USDC);
        assertEq(_fill(id, 3), 0);
        assertEq(uint8(_state(id, 3)), uint8(CState.Failed));
        assertEq(cash.balanceOf(borrower) - before, PRINCIPAL + 50 * USDC, "principal plus D's forfeited deposit");
        assertGt(market.suspendedUntil(D), block.timestamp);
    }
}
