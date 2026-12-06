// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {SyndicateMarket} from "../../src/syndicate/SyndicateMarket.sol";
import {Scorebook} from "../../src/syndicate/Scorebook.sol";
import {SyndicateVault} from "../../src/syndicate/SyndicateVault.sol";

/**
 * A second SyndicateVault on the live SyndicateMarket, with a short epoch, so the
 * self-rescheduling HIP-1215 rebalance can be watched recursing within minutes
 * instead of once a day. The production vault (DEPLOYMENTS.md) keeps its 1-day epoch;
 * epochLength is immutable, so a short clock needs its own instance.
 *
 * The market's funder hook is per vault (`setHook` keys on msg.sender), so both
 * vaults coexist on one market.
 *
 *   env: PRIVATE_KEY, CASH_ADDRESS, SYNDICATE_MARKET_ADDRESS, SCOREBOOK_ADDRESS,
 *        FAST_EPOCH_SECONDS (default 180), VAULT_PRIOR, VAULT_PROBATION_BPS
 *   forge script script/syndicate/DeployFastVault.s.sol:DeployFastVault \
 *     --rpc-url $HEDERA_TESTNET_RPC --broadcast -g 2500
 */
contract DeployFastVault is Script {
    function run() external returns (SyndicateVault vault) {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address cash = vm.envAddress("CASH_ADDRESS");
        SyndicateMarket market = SyndicateMarket(payable(vm.envAddress("SYNDICATE_MARKET_ADDRESS")));
        Scorebook scorebook = Scorebook(vm.envAddress("SCOREBOOK_ADDRESS"));
        uint64 epoch = uint64(vm.envOr("FAST_EPOCH_SECONDS", uint256(180)));
        // 1,000 dUSD, as in the Credit Gym: with prior 0, agents tied at skill 0 get no allocation.
        int256 prior = vm.envOr("FAST_VAULT_PRIOR", int256(1_000e6));
        uint16 probation = uint16(vm.envOr("VAULT_PROBATION_BPS", uint256(200)));

        vm.startBroadcast(pk);
        vault = new SyndicateVault(cash, market, scorebook, "Rialto Syndicate Fast-Clock Vault", "rsFAST", epoch, prior, probation);
        vm.stopBroadcast();

        console2.log("FAST_VAULT_ADDRESS=%s", address(vault));
        console2.log("FAST_VAULT_SHARES_ADDRESS=%s", address(vault.shares()));
        console2.log("epochLength (s)", uint256(epoch));
    }
}
