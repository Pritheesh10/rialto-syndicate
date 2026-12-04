// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {DeploySyndicate} from "../../script/syndicate/DeploySyndicate.s.sol";
import {SyndicateMarket} from "../../src/syndicate/SyndicateMarket.sol";
import {CommitEscrow} from "../../src/syndicate/CommitEscrow.sol";
import {Scorebook} from "../../src/syndicate/Scorebook.sol";
import {NoteRegistry} from "../../src/syndicate/NoteRegistry.sol";
import {SyndicateVault} from "../../src/syndicate/SyndicateVault.sol";
import {MockERC20} from "../mocks/Tokens.sol";

contract DeploySyndicateTest is Test {
    function test_deployWiresEverything() public {
        MockERC20 cash = new MockERC20("USD Coin", "USDC", 6);
        DeploySyndicate s = new DeploySyndicate();
        DeploySyndicate.Deployed memory d = s.deploy(address(cash), address(0), 2, 1 days, 0, 200, true);

        SyndicateMarket m = SyndicateMarket(payable(d.market));
        assertEq(address(m.mandates()), d.mandates);
        assertEq(address(m.escrow()), d.escrow);
        assertEq(m.scorebook(), d.scorebook);
        assertEq(m.notes(), d.notes);
        assertEq(CommitEscrow(d.escrow).market(), d.market);
        assertEq(Scorebook(d.scorebook).market(), d.market);
        assertEq(NoteRegistry(payable(d.notes)).market(), d.market);
        SyndicateVault v = SyndicateVault(payable(d.vault));
        assertEq(address(v.market()), d.market);
        assertEq(address(v.shares()), d.shares);
        assertTrue(m.hookEnabled(d.vault));
        assertEq(v.admin(), address(s));
    }

    function test_deployWithoutNotes() public {
        MockERC20 cash = new MockERC20("USD Coin", "USDC", 6);
        DeploySyndicate s = new DeploySyndicate();
        DeploySyndicate.Deployed memory d = s.deploy(address(cash), address(0), 0, 1 hours, 5e6, 500, false);
        assertEq(d.notes, address(0));
        assertEq(SyndicateMarket(payable(d.market)).notes(), address(0));
    }
}
