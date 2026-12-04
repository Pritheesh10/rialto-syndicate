// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";
import {Mandates} from "../../src/Mandates.sol";
import {ComplianceLens, IRialtoMarketView} from "../../src/ComplianceLens.sol";
import {SyndicateMarket} from "../../src/syndicate/SyndicateMarket.sol";
import {CommitEscrow} from "../../src/syndicate/CommitEscrow.sol";
import {Scorebook} from "../../src/syndicate/Scorebook.sol";
import {NoteRegistry} from "../../src/syndicate/NoteRegistry.sol";
import {SyndicateVault} from "../../src/syndicate/SyndicateVault.sol";

/**
 * Deploy the Rialto Syndicate contracts. Rialto v1 (RialtoMarket) stays where it is.
 *
 *   forge script script/syndicate/DeploySyndicate.s.sol:DeploySyndicate \
 *     --rpc-url $HEDERA_TESTNET_RPC --broadcast -g 2500
 *
 * `-g 2500` is Rialto's hard-won flag: Hedera's relay under-reports deployment
 * gas, and forge's default margin runs out mid-constructor (script/Deploy.s.sol).
 *
 * Environment:
 *   PRIVATE_KEY            deployer (also the vault admin, whose only power is allowing assets)
 *   CASH_ADDRESS           the cash token (an ERC-20 contract, not a raw HTS id; see RialtoMarket._check)
 *   MANDATES_ADDRESS       optional: reuse a Mandates (must be the Syndicate version with agent limits)
 *   PAIR_CAP               optional, default 2: positive skill per agent per borrower/bond, in loans
 *   VAULT_EPOCH_SECONDS    optional, default 86400
 *   VAULT_PRIOR            optional, default 0 (skill units: cash base units)
 *   VAULT_PROBATION_BPS    optional, default 200 (2%)
 *   NOTES                  optional, default true: deploy the HTS note registry
 *
 * Afterwards: send each of SyndicateMarket and SyndicateVault a little HBAR so they can
 * pay for scheduling (script/syndicate/fund-scheduling.sh), create a note collection
 * per bond (script/syndicate/create-note-collection.sh), and allow each bond in the
 * vault (script/syndicate/vault-allow-asset.sh).
 */
contract DeploySyndicate is Script {
    struct Deployed {
        address mandates;
        address escrow;
        address scorebook;
        address market;
        address lens;
        address notes;
        address vault;
        address shares;
    }

    function run() external returns (Deployed memory d) {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address cash = vm.envAddress("CASH_ADDRESS");
        console2.log("deployer", vm.addr(pk));
        console2.log("chainid ", block.chainid);

        vm.startBroadcast(pk);
        d = deploy(
            cash,
            vm.envOr("MANDATES_ADDRESS", address(0)),
            vm.envOr("PAIR_CAP", uint256(2)),
            uint64(vm.envOr("VAULT_EPOCH_SECONDS", uint256(1 days))),
            vm.envOr("VAULT_PRIOR", int256(0)),
            uint16(vm.envOr("VAULT_PROBATION_BPS", uint256(200))),
            vm.envOr("NOTES", true)
        );
        vm.stopBroadcast();

        console2.log("");
        console2.log("SYNDICATE_MANDATES_ADDRESS=", d.mandates);
        console2.log("COMMIT_ESCROW_ADDRESS=     ", d.escrow);
        console2.log("SCOREBOOK_ADDRESS=         ", d.scorebook);
        console2.log("SYNDICATE_MARKET_ADDRESS=  ", d.market);
        console2.log("SYNDICATE_LENS_ADDRESS=    ", d.lens);
        console2.log("NOTE_REGISTRY_ADDRESS=     ", d.notes);
        console2.log("VAULT_ADDRESS=             ", d.vault);
        console2.log("VAULT_SHARES_ADDRESS=      ", d.shares);
    }

    /// Plain deployment, also used by tests and by the gym (through its own TypeScript deployer).
    function deploy(
        address cash,
        address mandatesAddr,
        uint256 pairCap,
        uint64 epoch,
        int256 prior,
        uint16 probationBps,
        bool withNotes
    ) public returns (Deployed memory d) {
        Mandates mandates =
            mandatesAddr != address(0) && mandatesAddr.code.length > 0 ? Mandates(mandatesAddr) : new Mandates();
        CommitEscrow escrow = new CommitEscrow();
        Scorebook scorebook = new Scorebook(pairCap);
        SyndicateMarket market = new SyndicateMarket(mandates, escrow);
        escrow.bind(address(market));
        scorebook.bind(address(market));

        // The lens only answers standingOf(security, account) for the registry; its
        // market pointer is unused there, so it points at the Syndicate market.
        ComplianceLens lens = new ComplianceLens(IRialtoMarketView(address(market)));
        NoteRegistry notes;
        if (withNotes) {
            notes = new NoteRegistry(lens);
            notes.bind(address(market));
        }
        market.bind(address(scorebook), address(notes));

        SyndicateVault vault =
            new SyndicateVault(cash, market, scorebook, "Rialto Syndicate Vault", "rSYND", epoch, prior, probationBps);

        d = Deployed({
            mandates: address(mandates),
            escrow: address(escrow),
            scorebook: address(scorebook),
            market: address(market),
            lens: address(lens),
            notes: address(notes),
            vault: address(vault),
            shares: address(vault.shares())
        });
    }
}
