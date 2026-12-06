// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {SyndicateBase} from "./SyndicateBase.t.sol";
import {SyndicateVault} from "../../src/syndicate/SyndicateVault.sol";
import {SidePockets} from "../../src/syndicate/SidePockets.sol";
import {SRequest, SStatus} from "../../src/syndicate/SyndicateTypes.sol";
import {MockHSS} from "../mocks/MockHSS.sol";

contract VaultTest is SyndicateBase {
    SyndicateVault vault;
    address dep1 = makeAddr("depositor1");
    address dep2 = makeAddr("depositor2");
    address late = makeAddr("late-depositor");
    address op = makeAddr("operator");
    address kA = makeAddr("vault-agent-A");
    address kB = makeAddr("vault-agent-B");
    address kC = makeAddr("vault-agent-C");

    function setUp() public override {
        super.setUp();
        vault = new SyndicateVault(address(cash), market, scorebook, "Syndicate Vault", "SYND", 1 days, 0, 200);
        vault.allowAsset(address(bond), true);
        address[6] memory people = [dep1, dep2, late, op, kA, kB];
        for (uint256 i = 0; i < people.length; i++) {
            cash.mint(people[i], 1_000_000 * USDC);
            vm.startPrank(people[i]);
            cash.approve(address(vault), type(uint256).max);
            cash.approve(address(escrow), type(uint256).max);
            vm.stopPrank();
        }
        cash.mint(kC, 1_000 * USDC);
        vm.prank(kC);
        cash.approve(address(escrow), type(uint256).max);
        saltOf[kA] = bytes32("kA");
        saltOf[kB] = bytes32("kB");
        saltOf[kC] = bytes32("kC");
        vm.prank(dep1);
        vault.deposit(100_000 * USDC, dep1);
    }

    function _register(address key, uint256 stake) internal {
        vm.prank(op);
        vault.registerAgent(key, stake);
    }

    /// The worked example, with agent A lending the vault's cash.
    function _vaultExample() internal returns (uint256 id) {
        id = _open();
        _commit(kA, id, 4_000 * USDC, 900, 600);
        _commit(C, id, 6_000 * USDC, 400, 100);
        _commit(D, id, 5_000 * USDC, 600, 300);
        _toReveal(id);
        _reveal(kA, id, 900, 600);
        _reveal(C, id, 400, 100);
        _reveal(D, id, 600, 300);
        _toAward(id);
        market.award(id);
    }

    function test_deposit_firstDepositorAtPar() public view {
        assertEq(vault.nav(), 100_000 * USDC);
        assertApproxEqRel(vault.shares().balanceOf(dep1), 100_000 * USDC * 1e3, 1e15);
    }

    function test_register_startsOnProbation_andBootstrapShares() public {
        _register(kA, 500 * USDC);
        _register(kB, 5_000 * USDC);
        assertEq(vault.agentCount(), 2);
        assertEq(mandates.agentLimitOf(kA).maxTotal, 2_000 * USDC, "2% of NAV");

        vault.rebalance();
        // nobody scored yet: 2% each plus an equal split of the rest, capped at 10x stake
        assertEq(mandates.agentLimitOf(kA).maxTotal, 5_000 * USDC, "capped at 10 x 500");
        assertEq(mandates.agentLimitOf(kB).maxTotal, 50_000 * USDC, "capped at 10 x 5,000");
    }

    function test_award_vaultCashLendsAndNavIsUnchanged() public {
        _register(kA, 500 * USDC);
        vault.rebalance();
        _vaultExample();
        assertEq(vault.outstanding(), 2_000 * USDC, "tracked by the market's hook");
        assertEq(vault.nav(), 100_000 * USDC);
        (,,,,, uint256 agentOut,) = vault.agents(kA);
        assertEq(agentOut, 2_000 * USDC);
    }

    function test_repay_interestRaisesNav_andPaysAFee() public {
        _register(kA, 500 * USDC);
        vault.rebalance();
        uint256 id = _vaultExample();
        vm.prank(borrower);
        market.repay(id);
        uint256 interest = market.commitment(id, 0).repayAmount - 2_000 * USDC;
        uint256 fee = interest / 10;
        assertEq(vault.outstanding(), 0);
        assertEq(vault.nav(), 100_000 * USDC + interest - fee);
        (,,,, uint256 fees,,) = vault.agents(kA);
        assertEq(fees, fee);
        uint256 before = cash.balanceOf(op);
        vm.prank(op);
        vault.claimFees(kA, op);
        assertEq(cash.balanceOf(op) - before, fee);
    }

    /// docs/03-design.md "Default with the vault as A's backer", step by step.
    function test_default_writeDown_sidePocket_recovery() public {
        _register(kA, 500 * USDC);
        vault.rebalance();
        uint256 id = _vaultExample();

        vm.warp(block.timestamp + TERM + 1);
        market.claim(id); // the same call grades, settles and (via the hook) writes down

        // 1. write down 2,000 at once: the 500 stake first, 1,500 hits the share price
        assertEq(vault.nav(), 98_500 * USDC);
        (, uint256 stake, uint256 slashed,,,,) = vault.agents(kA);
        assertEq(stake, 0);
        assertEq(slashed, 500 * USDC);
        // 2. 2,400 units into a side pocket, booked at zero
        assertEq(vault.pocketCount(), 1);
        SidePockets.Pocket memory p = vault.pocket(0);
        assertEq(p.units, 2_400e18);
        assertEq(bond.balanceOf(address(vault)), 2_400e18);
        assertEq(p.holderLoss, 1_500 * USDC);

        // a late depositor buys in after the write-down
        vm.prank(late);
        vault.deposit(10_000 * USDC, late);

        // 3. the bond redeems at maturity for 2,400 cash
        address issuer = makeAddr("issuer");
        cash.mint(issuer, 2_400 * USDC);
        vm.startPrank(issuer);
        cash.approve(address(vault), type(uint256).max);
        vault.recover(0, 2_400 * USDC);
        vm.stopPrank();

        p = vault.pocket(0);
        assertEq(p.holderRecovered, 1_500 * USDC, "holders first, up to their loss");
        assertEq(p.stakeRestored, 500 * USDC, "then the agent's stake");
        assertEq(p.holderPool, 1_900 * USDC, "1,500 + 400 surplus");
        (, stake,,,,,) = vault.agents(kA);
        assertEq(stake, 500 * USDC);

        assertEq(vault.claimable(0, late), 0, "late depositor gets none of it");
        uint256 before = cash.balanceOf(dep1);
        vm.prank(dep1);
        vault.claimPocket(0);
        assertApproxEqAbs(cash.balanceOf(dep1) - before, 1_900 * USDC, 1);
        assertLe(vault.pocketReserved(), 1);
    }

    function test_noPriceIsEverRead_defaultedUnitsNotInNav() public {
        _register(kA, 500 * USDC);
        vault.rebalance();
        uint256 id = _vaultExample();
        vm.warp(block.timestamp + TERM + 1);
        market.claim(id);
        // the vault holds 2,400 units, yet NAV is exactly idle cash (no live loans)
        assertEq(vault.nav(), vault.idle());
        assertGt(bond.balanceOf(address(vault)), 0);
    }

    function test_rebalance_movesCapitalToTheAccurateAgent() public {
        // kA forecasts carefully (6%), kB is a skimmer (1%); both lend from the vault
        _register(kA, 5_000 * USDC);
        _register(kB, 5_000 * USDC);
        vault.rebalance();

        uint256 id = _open();
        _commit(kA, id, 4_000 * USDC, 900, 600);
        _commit(kB, id, 4_000 * USDC, 400, 100);
        _commit(D, id, 4_000 * USDC, 600, 300);
        _toReveal(id);
        _reveal(kA, id, 900, 600);
        _reveal(kB, id, 400, 100);
        _reveal(D, id, 600, 300);
        _toAward(id);
        market.award(id);
        vm.warp(block.timestamp + TERM + 1);
        market.claim(id); // a default: the careful forecast scores, the skimmer loses

        assertGt(scorebook.skillOf(kA), 0);
        assertLt(scorebook.skillOf(kB), 0);
        vm.warp(vault.nextEpoch());
        vault.rebalance();
        assertGt(mandates.agentLimitOf(kA).maxTotal, 0);
        assertEq(mandates.agentLimitOf(kB).maxTotal, 0, "negative skill with prior 0 gets nothing");
    }

    function test_rebalance_isTooEarlyBeforeTheEpoch() public {
        vault.rebalance();
        vm.expectRevert(SyndicateVault.TooEarly.selector);
        vault.rebalance();
    }

    function test_rebalance_schedulesItsOwnNextRun_andTheNetworkRunsIt() public {
        MockHSS hss = _installHSS();
        _register(kA, 500 * USDC);
        vault.rebalance();
        assertEq(hss.count(), 1);
        assertEq(vault.epoch(), 1);
        vm.warp(vault.nextEpoch());
        (bool ok,) = hss.fire(0);
        assertTrue(ok, "the scheduled rebalance ran");
        assertEq(vault.epoch(), 2);
        assertEq(hss.count(), 2, "and booked the one after");
    }

    /// On Hedera a scheduled call sees block.timestamp about one block behind its
    /// expiry second; booking exactly nextEpoch made the testnet call revert TooEarly.
    function test_rebalance_scheduleSurvivesTheBlockTimestampLag() public {
        MockHSS hss = _installHSS();
        _register(kA, 500 * USDC);
        vault.rebalance();
        (, uint256 expiry,,,,) = hss.scheduled(0);
        assertEq(expiry, uint256(vault.nextEpoch()) + vault.SCHEDULE_MARGIN());
        vm.warp(expiry - 2);
        (bool ok,) = hss.fire(0);
        assertTrue(ok, "runs even when the block is 2 s behind its expiry");
        assertEq(vault.epoch(), 2);
    }

    function test_withdraw_paidAtEpochEnd_fromIdleCash() public {
        vm.prank(dep2);
        vault.deposit(50_000 * USDC, dep2);
        uint256 s = vault.shares().balanceOf(dep2);
        vm.prank(dep2);
        vault.requestWithdraw(s);
        assertEq(vault.shares().balanceOf(dep2), s, "nothing paid yet");
        uint256 before = cash.balanceOf(dep2);
        vault.rebalance();
        assertApproxEqAbs(cash.balanceOf(dep2) - before, 50_000 * USDC, 1);
        assertEq(vault.shares().balanceOf(dep2), 0);
    }

    function test_withdraw_neverTakesCashPromisedToOpenCommits() public {
        _register(kA, 500 * USDC);
        vault.rebalance();
        uint256 id = _open();
        _commit(kA, id, 4_000 * USDC, 900, 600);
        assertEq(vault.withdrawable(), vault.idle() - 4_000 * USDC);
    }

    function test_retire_thenWithdrawStake() public {
        _register(kA, 500 * USDC);
        vm.prank(op);
        vault.retireAgent(kA);
        assertEq(mandates.agentLimitOf(kA).maxTotal, 0);
        uint256 before = cash.balanceOf(op);
        vm.prank(op);
        vault.withdrawStake(kA, op);
        assertEq(cash.balanceOf(op) - before, 500 * USDC);
    }

    function test_onlyTheMarketMayCallTheHook() public {
        vm.expectRevert(SyndicateVault.OnlyMarket.selector);
        vault.onSyndicateEvent(0);
    }

    function test_onlyAdminAllowsAssets() public {
        vm.prank(stranger);
        vm.expectRevert(SyndicateVault.NotAdmin.selector);
        vault.allowAsset(address(bond), true);
    }

    /// Invariant 6: a side pocket never pays out more than the cash it received.
    function testFuzz_pocketNeverPaysMoreThanItReceived(uint64 rec1, uint64 rec2, uint64 dep2Amount) public {
        vm.prank(dep2);
        vault.deposit(bound(dep2Amount, 1 * USDC, 200_000 * USDC), dep2);
        _register(kA, 500 * USDC);
        vault.rebalance();
        uint256 id = _vaultExample();
        vm.warp(block.timestamp + TERM + 1);
        market.claim(id);

        address payer = makeAddr("payer");
        cash.mint(payer, 10_000_000 * USDC);
        vm.startPrank(payer);
        cash.approve(address(vault), type(uint256).max);
        uint256 r1 = bound(rec1, 1, 5_000 * USDC);
        uint256 r2 = bound(rec2, 1, 5_000 * USDC);
        vault.recover(0, r1);
        vault.recover(0, r2);
        vm.stopPrank();

        uint256 paid;
        address[2] memory hs = [dep1, dep2];
        for (uint256 i = 0; i < 2; i++) {
            uint256 c = vault.claimable(0, hs[i]);
            if (c == 0) continue;
            uint256 b = cash.balanceOf(hs[i]);
            vm.prank(hs[i]);
            vault.claimPocket(0);
            paid += cash.balanceOf(hs[i]) - b;
        }
        SidePockets.Pocket memory p = vault.pocket(0);
        assertLe(paid + p.stakeRestored, r1 + r2);
        assertLe(paid, p.holderPool);
        assertEq(p.recovered, r1 + r2);
    }
}
