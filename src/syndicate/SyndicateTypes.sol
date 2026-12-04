// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice A syndicated request has the same five endings as a Rialto v1 request.
enum SStatus {
    Open, // commit, then reveal
    Funded, // cash delivered to the borrower, term running
    Repaid, // borrower paid every position, collateral returned
    Defaulted, // term passed unpaid, collateral split among the positions
    Cancelled // never funded; deposits refunded or forfeited, collateral returned
}

/// @notice Where one sealed bid stands.
enum CState {
    Committed, // hash on chain, numbers still sealed
    Revealed, // numbers opened and matched to the hash
    NonReveal, // never opened: deposit forfeited, scored as a total miss
    Failed // opened, selected, but its cash transfer failed at award: skipped and refilled
}

/**
 * @notice One syndicated funding request.
 * @dev Field order is chosen for packing. Rates are uint32 (not Rialto's uint16)
 *      because a three-minute gym loan annualises to rates above 655%.
 */
struct SRequest {
    // slot 0
    address borrower;
    uint64 term;
    SStatus status;
    uint8 commits;
    uint8 members; // funded positions after award
    // slot 1
    address collateral;
    uint64 commitDeadline;
    bool docFromChain;
    // slot 2
    address cash;
    uint64 revealDeadline;
    // slot 3
    uint64 dueAt;
    uint32 reserveRateBps; // the borrower's ceiling: bids above it are ignored
    uint32 clearingRateBps; // uniform rate every funded position earns
    uint16 minFillBps; // below this fill the request cancels
    // slots 4+
    uint256 collateralAmount;
    uint256 principal; // the amount sought
    uint256 funded; // the amount actually lent (>= principal * minFillBps)
    uint256 repayTotal; // sum of every position's repayment
    bytes32 docName;
    bytes32 docHash;
}

/**
 * @notice One sealed bid, and after award, one position.
 * @dev `member` is the identity being scored: the agent key that bid, or the
 *      owner bidding by hand. `funder` is whose capital lends (the mandate owner).
 *      `payer` paid the commit deposit and receives its refund.
 */
struct Commitment {
    address member;
    address funder;
    address payer;
    CState state;
    uint32 rateBps;
    uint16 pdBps; // stated probability of default, 0..10000
    bytes32 hash;
    bytes32 opinionHash;
    uint256 amount; // public at commit: it sizes the deposit and the mandate reservation
    uint256 deposit;
    uint256 filled; // principal funded by this position (0 if unfilled)
    uint256 repayAmount; // filled plus interest at the clearing rate
}

/// @notice Arguments to `SyndicateMarket.open`, bundled to keep the call readable.
struct OpenParams {
    address collateral;
    uint256 collateralAmount;
    address cash;
    uint256 principal;
    uint64 term;
    uint64 commitWindow;
    uint64 revealWindow;
    uint32 reserveRateBps;
    uint16 minFillBps;
    bytes32 docName;
    bytes32 fallbackDocHash; // used only when the collateral exposes no ERC-1643 document
}
