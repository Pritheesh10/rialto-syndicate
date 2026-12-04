// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Mandates} from "../../src/Mandates.sol";
import {SyndicateMarket} from "../../src/syndicate/SyndicateMarket.sol";
import {CommitEscrow} from "../../src/syndicate/CommitEscrow.sol";
import {Scorebook} from "../../src/syndicate/Scorebook.sol";
import {SRequest, SStatus, Commitment, CState, OpenParams} from "../../src/syndicate/SyndicateTypes.sol";
import {MockERC20, MockSecurity} from "../mocks/Tokens.sol";
import {MockHSS} from "../mocks/MockHSS.sol";

/// Shared fixture for the Syndicate suites. Numbers follow docs/03-design.md's worked example.
abstract contract SyndicateBase is Test {
    Mandates internal mandates;
    CommitEscrow internal escrow;
    Scorebook internal scorebook;
    SyndicateMarket internal market;
    MockSecurity internal bond;
    MockERC20 internal cash;

    address internal constant HSS_ADDR = address(0x16b);
    bytes32 internal constant PROSPECTUS = bytes32("prospectus");
    bytes32 internal constant DOC_HASH = keccak256("the document the issuer published");

    uint256 internal constant USDC = 1e6;
    uint256 internal constant PRINCIPAL = 10_000 * USDC;
    uint256 internal constant COLLATERAL = 12_000e18;
    uint64 internal constant TERM = 14 days;
    uint64 internal constant WINDOW = 60;
    uint32 internal constant RESERVE = 1_500; // 15% APR
    uint16 internal constant MIN_FILL = 6_000; // 60%

    address internal borrower = makeAddr("borrower");
    address internal A = makeAddr("A-careful");
    address internal B = makeAddr("B-careful2");
    address internal C = makeAddr("C-skimmer");
    address internal D = makeAddr("D-copycat");
    address internal E = makeAddr("E");
    address internal F = makeAddr("F");
    address internal stranger = makeAddr("stranger");

    mapping(address => bytes32) internal saltOf;
    mapping(address => bytes32) internal opinionOf;

    function setUp() public virtual {
        mandates = new Mandates();
        escrow = new CommitEscrow();
        scorebook = new Scorebook(2);
        market = new SyndicateMarket(mandates, escrow);
        escrow.bind(address(market));
        scorebook.bind(address(market));
        market.bind(address(scorebook), _deployNotes());

        bond = new MockSecurity("Acme 2027 Note", "ACME27", 18);
        cash = new MockERC20("USD Coin", "USDC", 6);
        bond.setDocument(PROSPECTUS, "ipfs://prospectus", DOC_HASH);
        bond.mint(borrower, 1_000_000e18);
        cash.mint(borrower, 1_000_000 * USDC);
        vm.startPrank(borrower);
        bond.approve(address(market), type(uint256).max);
        cash.approve(address(market), type(uint256).max);
        vm.stopPrank();

        address[6] memory us = [A, B, C, D, E, F];
        for (uint256 i = 0; i < us.length; i++) {
            _underwriter(us[i]);
        }
    }

    /// Suites that test notes deploy a registry here; the default runs without notes.
    function _deployNotes() internal virtual returns (address) {
        return address(0);
    }

    function _underwriter(address u) internal {
        cash.mint(u, 1_000_000 * USDC);
        vm.startPrank(u);
        cash.approve(address(market), type(uint256).max);
        cash.approve(address(escrow), type(uint256).max);
        mandates.setMandate(address(0), 500_000 * USDC, 1_000_000 * USDC, 100, 60 days);
        mandates.allowAsset(address(bond), true);
        vm.stopPrank();
        saltOf[u] = keccak256(abi.encode("salt", u));
        opinionOf[u] = keccak256(abi.encode("opinion", u));
    }

    function _params() internal view returns (OpenParams memory p) {
        p = OpenParams({
            collateral: address(bond),
            collateralAmount: COLLATERAL,
            cash: address(cash),
            principal: PRINCIPAL,
            term: TERM,
            commitWindow: WINDOW,
            revealWindow: WINDOW,
            reserveRateBps: RESERVE,
            minFillBps: MIN_FILL,
            docName: PROSPECTUS,
            fallbackDocHash: bytes32(0)
        });
    }

    function _open() internal returns (uint256 id) {
        vm.prank(borrower);
        id = market.open(_params());
    }

    function _commit(address u, uint256 id, uint256 amount, uint32 rate, uint16 pd) internal {
        bytes32 h = market.hashOf(id, u, amount, rate, pd, opinionOf[u], saltOf[u]);
        vm.prank(u);
        market.commit(id, h, amount);
    }

    function _reveal(address u, uint256 id, uint32 rate, uint16 pd) internal {
        vm.prank(u);
        market.reveal(id, rate, pd, opinionOf[u], saltOf[u]);
    }

    function _toReveal(uint256 id) internal {
        vm.warp(market.get(id).commitDeadline);
    }

    function _toAward(uint256 id) internal {
        vm.warp(market.get(id).revealDeadline);
    }

    /// The four bids of the worked example, committed and revealed.
    function _workedExample() internal returns (uint256 id) {
        id = _open();
        _commit(A, id, 4_000 * USDC, 900, 600);
        _commit(B, id, 3_000 * USDC, 950, 700);
        _commit(C, id, 6_000 * USDC, 400, 100);
        _commit(D, id, 5_000 * USDC, 600, 300);
        _toReveal(id);
        _reveal(A, id, 900, 600);
        _reveal(B, id, 950, 700);
        _reveal(C, id, 400, 100);
        _reveal(D, id, 600, 300);
        _toAward(id);
    }

    function _installHSS() internal returns (MockHSS hss) {
        MockHSS impl = new MockHSS();
        vm.etch(HSS_ADDR, address(impl).code);
        hss = MockHSS(HSS_ADDR);
        hss.setCapacity(true);
    }

    function _fill(uint256 id, uint256 idx) internal view returns (uint256) {
        return market.commitment(id, idx).filled;
    }

    function _state(uint256 id, uint256 idx) internal view returns (CState) {
        return market.commitment(id, idx).state;
    }
}
