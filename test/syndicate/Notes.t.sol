// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {SyndicateBase} from "./SyndicateBase.t.sol";
import {NoteRegistry} from "../../src/syndicate/NoteRegistry.sol";
import {ComplianceLens, IRialtoMarketView} from "../../src/ComplianceLens.sol";
import {SStatus} from "../../src/syndicate/SyndicateTypes.sol";
import {MockHTS, MockHtsNft} from "../mocks/MockHTS.sol";

/// M5: positions as HTS NFT notes, KYC-gated by the bond's own control list.
contract NotesTest is SyndicateBase {
    address constant HTS_ADDR = address(0x167);
    NoteRegistry registry;
    MockHtsNft nft;
    address buyer = makeAddr("buyer");

    function _deployNotes() internal override returns (address) {
        MockHTS impl = new MockHTS();
        vm.etch(HTS_ADDR, address(impl).code);
        ComplianceLens lens = new ComplianceLens(IRialtoMarketView(address(1)));
        registry = new NoteRegistry(lens);
        return address(registry);
    }

    function setUp() public override {
        super.setUp();
        registry.bind(address(market));
        nft = MockHtsNft(registry.createCollection(address(bond), "ACME27 loan notes", "nACME27"));
        address[5] memory who = [A, B, C, D, buyer];
        for (uint256 i = 0; i < who.length; i++) {
            vm.prank(who[i]);
            MockHTS(HTS_ADDR).associateToken(who[i], address(nft));
        }
        cash.mint(buyer, 100_000 * USDC);
    }

    function _serial(uint256 id, uint256 idx) internal view returns (uint256) {
        (, int64 s) = registry.noteOf(id, idx);
        return uint256(uint64(s));
    }

    function test_award_mintsOneNotePerPosition() public {
        uint256 id = _workedExample();
        market.award(id);
        assertEq(nft.totalSupply(), 3);
        assertEq(nft.ownerOf(_serial(id, 0)), A);
        assertEq(nft.ownerOf(_serial(id, 2)), C);
        assertEq(nft.ownerOf(_serial(id, 3)), D);
        assertEq(registry.holderOf(id, 0), A);
        assertEq(market.holderOf(id, 0), A);
    }

    /// Hedera rejects NFT metadata over 100 bytes; the first testnet notes failed with METADATA_TOO_LONG.
    function test_noteMetadata_fitsHtsLimit_andNamesThePosition() public {
        uint256 id = _workedExample();
        market.award(id);
        bytes memory meta = nft.metadataOf(int64(uint64(_serial(id, 2))));
        assertEq(meta.length, 38, "8 + 2 + 14 + 14 bytes");
        assertLe(meta.length, 100);
        uint64 loanId;
        uint16 idx;
        assembly {
            let w := mload(add(meta, 32))
            loanId := shr(192, w)
            idx := and(shr(176, w), 0xffff)
        }
        assertEq(loanId, id);
        assertEq(idx, 2);
    }

    function test_soldNote_repaymentGoesToTheBuyer() public {
        uint256 id = _workedExample();
        market.award(id);
        registry.approveHolder(address(bond), buyer); // passes the bond's control list
        uint256 serial = _serial(id, 0);
        vm.prank(A);
        nft.transferFrom(A, buyer, serial); // on Hedera: the DvP scheduled transaction
        assertEq(market.holderOf(id, 0), buyer);

        uint256 before = cash.balanceOf(buyer);
        uint256 aBefore = cash.balanceOf(A);
        vm.prank(borrower);
        market.repay(id);
        assertEq(cash.balanceOf(buyer) - before, market.commitment(id, 0).repayAmount);
        assertEq(cash.balanceOf(A), aBefore, "the seller is out");
    }

    function test_soldNote_defaultUnitsGoToTheBuyer() public {
        uint256 id = _workedExample();
        market.award(id);
        registry.approveHolder(address(bond), buyer);
        uint256 serial = _serial(id, 0);
        vm.prank(A);
        nft.transferFrom(A, buyer, serial);
        vm.warp(block.timestamp + TERM + 1);
        market.claim(id);
        assertEq(bond.balanceOf(buyer), 2_400e18);
        assertEq(bond.balanceOf(A), 0);
    }

    /// A8: a note can never reach an account the bond would refuse.
    function test_ineligibleBuyerCannotHoldANote() public {
        uint256 id = _workedExample();
        market.award(id);
        bond.setAddressFrozen(buyer, true);
        vm.expectRevert(NoteRegistry.NotEligible.selector);
        registry.approveHolder(address(bond), buyer);
        uint256 serial = _serial(id, 0);
        vm.prank(A);
        vm.expectRevert(bytes("transfer refused"));
        nft.transferFrom(A, buyer, serial);
    }

    function test_revokeHolder_whenTheBondNoLongerAcceptsThem() public {
        registry.approveHolder(address(bond), buyer);
        vm.expectRevert(NoteRegistry.StillEligible.selector);
        registry.revokeHolder(address(bond), buyer);
        bond.setAddressFrozen(buyer, true);
        registry.revokeHolder(address(bond), buyer);
        assertFalse(nft.kyc(buyer));
    }

    function test_undeliverableNote_staysInTreasury_andThePositionPaysItsFunder() public {
        address noAssoc = makeAddr("not-associated");
        _underwriter(noAssoc);
        uint256 id = _open();
        _commit(noAssoc, id, 4_000 * USDC, 400, 100);
        _commit(A, id, 4_000 * USDC, 500, 200);
        _commit(C, id, 4_000 * USDC, 600, 300);
        _toReveal(id);
        _reveal(noAssoc, id, 400, 100);
        _reveal(A, id, 500, 200);
        _reveal(C, id, 600, 300);
        _toAward(id);
        market.award(id);
        assertEq(nft.ownerOf(_serial(id, 0)), address(registry));
        assertEq(market.holderOf(id, 0), noAssoc, "falls back to the funder");
        uint256 before = cash.balanceOf(noAssoc);
        vm.prank(borrower);
        market.repay(id);
        assertEq(cash.balanceOf(noAssoc) - before, market.commitment(id, 0).repayAmount);
    }

    function test_onlyTheMarketMints() public {
        vm.expectRevert(NoteRegistry.OnlyMarket.selector);
        registry.mintNotes(0);
    }

    function test_collectionOncePerBond() public {
        vm.expectRevert(NoteRegistry.CollectionExists.selector);
        registry.createCollection(address(bond), "again", "x");
    }

    function test_bondWithoutCollection_awardsWithoutNotes() public {
        // a second bond with no note collection
        bond = new typeof_MockSecurity().make();
        bond.setDocument(PROSPECTUS, "ipfs://p", DOC_HASH);
        bond.mint(borrower, 1_000_000e18);
        vm.prank(borrower);
        bond.approve(address(market), type(uint256).max);
        address[3] memory us = [A, C, D];
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(us[i]);
            mandates.allowAsset(address(bond), true);
        }
        uint256 id = _open();
        _commit(A, id, 4_000 * USDC, 900, 600);
        _commit(C, id, 4_000 * USDC, 400, 100);
        _commit(D, id, 4_000 * USDC, 600, 300);
        _toReveal(id);
        _reveal(A, id, 900, 600);
        _reveal(C, id, 400, 100);
        _reveal(D, id, 600, 300);
        _toAward(id);
        market.award(id);
        assertEq(uint8(market.get(id).status), uint8(SStatus.Funded));
        assertEq(market.holderOf(id, 0), A);
    }
}

import {MockSecurity} from "../mocks/Tokens.sol";

contract typeof_MockSecurity {
    function make() external returns (MockSecurity s) {
        s = new MockSecurity("Other 2028", "OTH28", 18);
    }
}
