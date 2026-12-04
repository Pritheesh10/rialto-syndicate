// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Mandates} from "../../../src/Mandates.sol";
import {SyndicateMarket} from "../../../src/syndicate/SyndicateMarket.sol";
import {CommitEscrow} from "../../../src/syndicate/CommitEscrow.sol";
import {Scorebook} from "../../../src/syndicate/Scorebook.sol";
import {SRequest, SStatus, Commitment, CState} from "../../../src/syndicate/SyndicateTypes.sol";
import {MockERC20, MockSecurity} from "../../mocks/Tokens.sol";
import {SyndicateHandler} from "./SyndicateHandler.sol";

/// Rialto's money invariants, plus the Syndicate's new ones (docs/05-threat-model.md).
contract SyndicateInvariants is Test {
    Mandates mandates;
    CommitEscrow escrow;
    Scorebook scorebook;
    SyndicateMarket market;
    MockERC20 cash;
    MockSecurity bond;
    SyndicateHandler handler;
    address borrower = makeAddr("borrower");
    address[] actors;

    function setUp() public {
        mandates = new Mandates();
        escrow = new CommitEscrow();
        scorebook = new Scorebook(2);
        market = new SyndicateMarket(mandates, escrow);
        escrow.bind(address(market));
        scorebook.bind(address(market));
        market.bind(address(scorebook), address(0));
        cash = new MockERC20("USD Coin", "USDC", 6);
        bond = new MockSecurity("Bond", "BND", 18);
        bond.mint(borrower, 1_000_000e18);
        cash.mint(borrower, 10_000_000e6);
        vm.startPrank(borrower);
        bond.approve(address(market), type(uint256).max);
        cash.approve(address(market), type(uint256).max);
        vm.stopPrank();

        for (uint256 i = 0; i < 6; i++) {
            address u = makeAddr(string(abi.encode("actor", i)));
            actors.push(u);
            cash.mint(u, 10_000_000e6);
            vm.startPrank(u);
            cash.approve(address(market), type(uint256).max);
            cash.approve(address(escrow), type(uint256).max);
            mandates.setMandate(address(0), 50_000e6, 100_000e6, 100, 60 days);
            mandates.allowAsset(address(bond), true);
            vm.stopPrank();
        }
        handler = new SyndicateHandler(market, cash, bond, borrower, actors);
        targetContract(address(handler));
    }

    /// Cash never rests in the market between transactions.
    function invariant_marketHoldsNoCash() public view {
        assertEq(cash.balanceOf(address(market)), 0);
    }

    /// CommitEscrow holds exactly the deposits of requests still Open (plus parked money).
    function invariant_escrowHoldsOpenDeposits() public view {
        uint256 open;
        for (uint256 id = 0; id < market.requests(); id++) {
            SRequest memory r = market.get(id);
            Commitment[] memory cs = market.commitmentsOf(id);
            for (uint256 i = 0; i < cs.length; i++) {
                uint256 held = escrow.depositOf(id, cs[i].member);
                if (r.status == SStatus.Open) {
                    assertEq(held, cs[i].deposit);
                    open += held;
                } else {
                    assertEq(held, 0);
                }
            }
        }
        assertEq(escrow.liveDeposits(address(cash)), open);
        assertGe(cash.balanceOf(address(escrow)), open);
    }

    /// Reserved and live exposure match the book exactly.
    function invariant_exposureMatchesTheBook() public view {
        for (uint256 a = 0; a < actors.length; a++) {
            uint256 reserved;
            uint256 live;
            for (uint256 id = 0; id < market.requests(); id++) {
                SRequest memory r = market.get(id);
                Commitment[] memory cs = market.commitmentsOf(id);
                for (uint256 i = 0; i < cs.length; i++) {
                    if (cs[i].funder != actors[a]) continue;
                    if (r.status == SStatus.Open) reserved += cs[i].amount;
                    if (r.status == SStatus.Funded) live += cs[i].filled;
                }
            }
            assertEq(market.reservedExposure(actors[a]), reserved, "reserved");
            assertEq(market.liveExposure(actors[a]), live, "live");
        }
    }

    /// No fill exceeds 40%; fills add up to the funded amount; at most ten members.
    function invariant_fillsRespectTheCap() public view {
        for (uint256 id = 0; id < market.requests(); id++) {
            SRequest memory r = market.get(id);
            Commitment[] memory cs = market.commitmentsOf(id);
            uint256 sum;
            uint256 members;
            for (uint256 i = 0; i < cs.length; i++) {
                assertLe(cs[i].filled, (r.principal * 4_000) / 10_000);
                if (cs[i].filled != 0) {
                    members++;
                    assertEq(uint8(cs[i].state), uint8(CState.Revealed), "only paid, revealed bids fund");
                    assertLe(cs[i].rateBps, r.clearingRateBps);
                }
                sum += cs[i].filled;
            }
            assertEq(sum, r.funded);
            assertLe(members, 10);
            if (r.status == SStatus.Funded || r.status == SStatus.Repaid || r.status == SStatus.Defaulted) {
                assertGe(r.funded * 10_000, r.principal * r.minFillBps, "never below the minimum fill");
            }
        }
    }

    /// The market holds exactly the collateral of requests still Open or Funded.
    function invariant_collateralAccounted() public view {
        uint256 held;
        for (uint256 id = 0; id < market.requests(); id++) {
            SRequest memory r = market.get(id);
            if (r.status == SStatus.Open || r.status == SStatus.Funded) held += r.collateralAmount;
        }
        assertEq(bond.balanceOf(address(market)), held);
    }

    /// Every ended loan is graded exactly once; nothing open or cancelled is.
    function invariant_gradedOnlyAtTheEnd() public view {
        for (uint256 id = 0; id < market.requests(); id++) {
            SStatus s = market.get(id).status;
            bool ended = s == SStatus.Repaid || s == SStatus.Defaulted;
            assertEq(scorebook.recorded(id), ended);
        }
    }

    /// The handler can actually reach every ending, so the invariants above are not vacuous.
    function test_handlerReachesEveryEnding() public {
        for (uint256 k = 0; k < 4; k++) {
            handler.open(10_000e6, 6_000);
            for (uint256 a = 0; a < 4; a++) {
                handler.commit(a, k, 4_000e6, uint32(500 + a), uint16(300));
            }
        }
        handler.warp(61);
        for (uint256 k = 0; k < 3; k++) {
            for (uint256 a = 0; a < 4; a++) {
                handler.reveal(a, k);
            }
        }
        handler.warp(61);
        handler.award(0);
        handler.award(1);
        handler.award(2);
        handler.repay(0);
        assertEq(uint8(market.get(0).status), uint8(SStatus.Repaid));
        assertEq(uint8(market.get(1).status), uint8(SStatus.Funded));
        handler.warp(8 days);
        handler.claim(1);
        assertEq(uint8(market.get(1).status), uint8(SStatus.Defaulted));
        handler.warp(7 days);
        handler.cancel(3, false);
        assertEq(uint8(market.get(3).status), uint8(SStatus.Cancelled));
        invariant_escrowHoldsOpenDeposits();
        invariant_exposureMatchesTheBook();
        invariant_gradedOnlyAtTheEnd();
    }
}
