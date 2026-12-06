// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IHederaTokenService} from "../interfaces/IHederaTokenService.sol";
import {ISyndicateMarketView} from "../interfaces/ISyndicate.sol";
import {ComplianceLens} from "../ComplianceLens.sol";
import {SRequest, Commitment} from "./SyndicateTypes.sol";

/**
 * @title  NoteRegistry
 * @notice Loan positions as Hedera Token Service NFTs (docs/03-design.md, M5).
 *
 * Each funded position gets one NFT serial in its bond's note collection. The
 * market pays repayments, and on default the bond units, to whoever holds the
 * note at that moment, so a position can be sold mid-loan.
 *
 * **The registry is the collection's KYC key.** KYC is granted only to accounts
 * that pass the bond's own control list (read through Rialto's ComplianceLens),
 * so a note can never reach an account that could not legally receive the bond
 * on default (threat A8).
 *
 * Trading happens off this contract: agents agree a price on an HCS note board,
 * then a scheduled transaction moves the NFT one way and the cash the other,
 * atomically (agent/src/notes.ts). A trade's price is published and never read
 * by anything here: the system still consumes no price.
 *
 * Every HTS call is raw and checks the response code: the service returns codes
 * rather than reverting, and a failure here must never fail an award.
 */
contract NoteRegistry {
    address private constant HTS = address(0x167);
    int64 private constant SUCCESS = 22;
    uint256 private constant KEY_KYC = 2;
    uint256 private constant KEY_SUPPLY = 16;
    int64 private constant AUTO_RENEW = 7_776_000; // 90 days

    address public market;
    address private immutable _deployer;
    ComplianceLens public immutable lens;

    struct Note {
        address token;
        int64 serial;
    }

    mapping(address => address) public collectionOf; // collateral => HTS NFT token
    mapping(uint256 => mapping(uint256 => Note)) private _notes; // loan => position => note
    mapping(uint256 => bool) public minted;

    event CollectionCreated(address indexed collateral, address indexed token);
    event NoteMinted(uint256 indexed id, uint256 indexed idx, address indexed holder, address token, int64 serial);
    event NoteKept(uint256 indexed id, uint256 indexed idx, address funder, int64 code);
    event HolderApproved(address indexed collateral, address indexed account);
    event HolderRevoked(address indexed collateral, address indexed account);

    error AlreadyBound();
    error OnlyMarket();
    error CollectionExists();
    error NoCollection();
    error HtsFailed(int64 code);
    error NotEligible();
    error StillEligible();

    constructor(ComplianceLens lens_) {
        _deployer = msg.sender;
        lens = lens_;
    }

    function bind(address m) external {
        if (msg.sender != _deployer || market != address(0) || m == address(0)) revert AlreadyBound();
        market = m;
    }

    /**
     * @notice Create the note collection for one bond. Anyone may pay for it
     *         (HTS charges an HBAR fee, sent as value). Notes are only issued for
     *         bonds that have a collection; without one, positions pay their funder.
     */
    function createCollection(address collateral, string calldata name, string calldata symbol)
        external
        payable
        returns (address token)
    {
        if (collectionOf[collateral] != address(0)) revert CollectionExists();

        IHederaTokenService.TokenKey[] memory keys = new IHederaTokenService.TokenKey[](1);
        keys[0] = IHederaTokenService.TokenKey({
            keyType: KEY_KYC | KEY_SUPPLY,
            key: IHederaTokenService.KeyValue({
                inheritAccountKey: false,
                contractId: address(this),
                ed25519: "",
                ECDSA_secp256k1: "",
                delegatableContractId: address(0)
            })
        });
        IHederaTokenService.HederaToken memory t = IHederaTokenService.HederaToken({
            name: name,
            symbol: symbol,
            treasury: address(this),
            memo: "Rialto Syndicate loan notes",
            tokenSupplyType: false,
            maxSupply: 0,
            freezeDefault: false,
            tokenKeys: keys,
            expiry: IHederaTokenService.Expiry({second: 0, autoRenewAccount: address(this), autoRenewPeriod: AUTO_RENEW})
        });

        (bool ok, bytes memory data) = HTS.call{value: msg.value}(
            abi.encodeWithSelector(IHederaTokenService.createNonFungibleToken.selector, t)
        );
        if (!ok || data.length < 64) revert HtsFailed(-1);
        int64 rc;
        (rc, token) = abi.decode(data, (int64, address));
        if (rc != SUCCESS) revert HtsFailed(rc);
        collectionOf[collateral] = token;
        emit CollectionCreated(collateral, token);
    }

    /// @notice Mint one note per funded position and deliver it to the funder. Market only, at award.
    function mintNotes(uint256 id) external {
        if (msg.sender != market) revert OnlyMarket();
        if (minted[id]) return;
        minted[id] = true;

        ISyndicateMarketView m = ISyndicateMarketView(market);
        SRequest memory r = m.get(id);
        address token = collectionOf[r.collateral];
        if (token == address(0)) return;
        Commitment[] memory cs = m.commitmentsOf(id);

        for (uint256 i = 0; i < cs.length; i++) {
            if (cs[i].filled == 0) continue;
            // HTS caps NFT metadata at 100 bytes (abi.encode of four words is 128: METADATA_TOO_LONG).
            // Packed: loan id (8) | position (2) | filled (14) | repay (14) = 38 bytes.
            int64 serial = _mint(
                token, abi.encodePacked(uint64(id), uint16(i), uint112(cs[i].filled), uint112(cs[i].repayAmount))
            );
            if (serial == 0) continue;
            _notes[id][i] = Note({token: token, serial: serial});

            address funder = cs[i].funder;
            int64 rc = -1;
            if (eligible(r.collateral, funder)) {
                _hts(abi.encodeWithSelector(IHederaTokenService.grantTokenKyc.selector, token, funder));
                rc = _hts(
                    abi.encodeWithSelector(IHederaTokenService.transferNFT.selector, token, address(this), funder, serial)
                );
            }
            // A note that cannot be delivered stays in the treasury and the position keeps paying its funder.
            if (rc == SUCCESS) emit NoteMinted(id, i, funder, token, serial);
            else emit NoteKept(id, i, funder, rc);
        }
    }

    /**
     * @notice The account a position pays: the note's owner, or zero when there
     *         is no note or it never left the treasury (the market then pays the funder).
     */
    function holderOf(uint256 id, uint256 idx) external view returns (address) {
        Note memory n = _notes[id][idx];
        if (n.token == address(0)) return address(0);
        (bool ok, bytes memory data) =
            n.token.staticcall(abi.encodeWithSignature("ownerOf(uint256)", uint256(uint64(n.serial))));
        if (!ok || data.length < 32) return address(0);
        address owner = abi.decode(data, (address));
        return owner == address(this) ? address(0) : owner;
    }

    function noteOf(uint256 id, uint256 idx) external view returns (address token, int64 serial) {
        Note memory n = _notes[id][idx];
        return (n.token, n.serial);
    }

    /// @notice Grant note KYC to a would-be buyer who could legally receive the bond. Permissionless.
    function approveHolder(address collateral, address account) external {
        address token = collectionOf[collateral];
        if (token == address(0)) revert NoCollection();
        if (!eligible(collateral, account)) revert NotEligible();
        int64 rc = _hts(abi.encodeWithSelector(IHederaTokenService.grantTokenKyc.selector, token, account));
        if (rc != SUCCESS) revert HtsFailed(rc);
        emit HolderApproved(collateral, account);
    }

    /// @notice Revoke note KYC from an account the bond no longer accepts. Permissionless.
    function revokeHolder(address collateral, address account) external {
        address token = collectionOf[collateral];
        if (token == address(0)) revert NoCollection();
        if (eligible(collateral, account)) revert StillEligible();
        int64 rc = _hts(abi.encodeWithSelector(IHederaTokenService.revokeTokenKyc.selector, token, account));
        if (rc != SUCCESS) revert HtsFailed(rc);
        emit HolderRevoked(collateral, account);
    }

    /// @notice Whether `account` could receive the bond right now, per its control list and KYC.
    function eligible(address collateral, address account) public view returns (bool) {
        return lens.standingOf(collateral, account) == ComplianceLens.Standing.Ok;
    }

    function _mint(address token, bytes memory meta) private returns (int64) {
        bytes[] memory metas = new bytes[](1);
        metas[0] = meta;
        (bool ok, bytes memory data) =
            HTS.call(abi.encodeWithSelector(IHederaTokenService.mintToken.selector, token, int64(0), metas));
        if (!ok || data.length < 96) return 0;
        (int64 rc,, int64[] memory serials) = abi.decode(data, (int64, int64, int64[]));
        if (rc != SUCCESS || serials.length == 0) return 0;
        return serials[0];
    }

    function _hts(bytes memory call) private returns (int64) {
        (bool ok, bytes memory data) = HTS.call(call);
        if (!ok || data.length < 32) return -1;
        return abi.decode(data, (int64));
    }

    /// HBAR for HTS fees.
    receive() external payable {}
}
