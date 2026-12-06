// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";
import {SyndicateMarket} from "../../src/syndicate/SyndicateMarket.sol";
import {CommitEscrow} from "../../src/syndicate/CommitEscrow.sol";
import {Scorebook} from "../../src/syndicate/Scorebook.sol";
import {NoteRegistry} from "../../src/syndicate/NoteRegistry.sol";
import {ComplianceLens, IRialtoMarketView} from "../../src/ComplianceLens.sol";

/**
 * Finish a DeploySyndicate run that stopped after the market (Hashio dropped a receipt):
 * bind escrow and Scorebook, deploy the lens and the note registry, bind the market.
 * No vault: on this stack agents lend from their own balances, so notes reach their keys.
 *
 *   NS_ESCROW, NS_SCOREBOOK, NS_MARKET   addresses from the stopped run
 */
contract FinishNotesStack is Script {
    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        CommitEscrow escrow = CommitEscrow(vm.envAddress("NS_ESCROW"));
        Scorebook scorebook = Scorebook(vm.envAddress("NS_SCOREBOOK"));
        SyndicateMarket market = SyndicateMarket(payable(vm.envAddress("NS_MARKET")));

        vm.startBroadcast(pk);
        if (escrow.market() == address(0)) escrow.bind(address(market));
        if (!vm.envOr("NS_SCOREBOOK_BOUND", false)) scorebook.bind(address(market));
        ComplianceLens lens = new ComplianceLens(IRialtoMarketView(address(market)));
        NoteRegistry notes = new NoteRegistry(lens);
        notes.bind(address(market));
        market.bind(address(scorebook), address(notes));
        vm.stopBroadcast();

        console2.log("NS_LENS_ADDRESS=", address(lens));
        console2.log("NS_NOTE_REGISTRY_ADDRESS=", address(notes));
    }
}
