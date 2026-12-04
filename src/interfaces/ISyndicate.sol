// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {SRequest, Commitment} from "../syndicate/SyndicateTypes.sol";

/// Read side of SyndicateMarket, used by the Scorebook, the vault and the note registry.
interface ISyndicateMarketView {
    function get(uint256 id) external view returns (SRequest memory);
    function commitmentsOf(uint256 id) external view returns (Commitment[] memory);
    function unitsFor(uint256 id, uint256 idx) external view returns (uint256);
}

interface IScorebook {
    function record(uint256 id, bool defaulted) external;
}

interface INoteRegistry {
    function mintNotes(uint256 id) external;
    function holderOf(uint256 id, uint256 idx) external view returns (address);
}

/// A funder contract (the vault) that wants to hear about its loans as they change.
interface ISyndicateFunder {
    function onSyndicateEvent(uint256 id) external;
}
