// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IHederaTokenService} from "../../src/interfaces/IHederaTokenService.sol";

/**
 * A stand-in NFT for an HTS token, exposing the ERC-721 facade calls Hedera
 * gives every HTS NFT (HIP-218): `ownerOf`, `balanceOf`, `transferFrom`.
 * KYC is enforced on every transfer, as HTS does for a token with a KYC key.
 */
contract MockHtsNft {
    string public name;
    string public symbol;
    address public immutable hts;
    address public immutable treasury;
    address public immutable kycKey;
    address public immutable supplyKey;

    int64 public totalSupply;
    mapping(int64 => address) private _owner;
    mapping(int64 => bytes) public metadataOf;
    mapping(address => uint256) public balanceOf;
    mapping(address => bool) public kyc;
    mapping(address => bool) public associated;

    constructor(string memory n, string memory s, address t, address k, address sk) {
        name = n;
        symbol = s;
        hts = msg.sender;
        treasury = t;
        kycKey = k;
        supplyKey = sk;
        kyc[t] = true;
        associated[t] = true;
    }

    modifier onlyHts() {
        require(msg.sender == hts, "only HTS");
        _;
    }

    function ownerOf(uint256 serial) external view returns (address o) {
        o = _owner[int64(int256(serial))];
        require(o != address(0), "no such serial");
    }

    function htsMint(bytes calldata meta) external onlyHts returns (int64 serial) {
        totalSupply += 1;
        serial = totalSupply;
        _owner[serial] = treasury;
        metadataOf[serial] = meta;
        balanceOf[treasury] += 1;
    }

    function htsMove(address from, address to, int64 serial) external onlyHts returns (bool) {
        return _move(from, to, serial);
    }

    function htsSetKyc(address a, bool on) external onlyHts {
        kyc[a] = on;
    }

    function htsAssociate(address a) external onlyHts {
        associated[a] = true;
    }

    /// The holder-initiated path a DvP trade uses (on Hedera, a CryptoTransfer).
    function transferFrom(address from, address to, uint256 serial) external {
        require(msg.sender == from, "not owner");
        require(_move(from, to, int64(int256(serial))), "transfer refused");
    }

    function _move(address from, address to, int64 serial) private returns (bool) {
        if (_owner[serial] != from) return false;
        if (!kyc[to] || !kyc[from] || !associated[to]) return false;
        _owner[serial] = to;
        balanceOf[from] -= 1;
        balanceOf[to] += 1;
        return true;
    }
}

/**
 * A stand-in for the Hedera Token Service at 0x…0167. Tests etch it there.
 * Like the real service it returns response codes instead of reverting, and it
 * checks that the caller holds the relevant key.
 */
contract MockHTS {
    int64 public constant METADATA_TOO_LONG = 233;
    int64 public constant SUCCESS = 22;
    int64 public constant INVALID_SIGNATURE = 7;
    int64 public constant ACCOUNT_KYC_NOT_GRANTED = 176;
    int64 public constant TOKEN_NOT_ASSOCIATED = 184;

    bool public failCreate;

    function setFailCreate(bool f) external {
        failCreate = f;
    }

    function createNonFungibleToken(IHederaTokenService.HederaToken memory t)
        external
        payable
        returns (int64, address)
    {
        if (failCreate) return (INVALID_SIGNATURE, address(0));
        address kycKey;
        address supplyKey;
        for (uint256 i = 0; i < t.tokenKeys.length; i++) {
            if (t.tokenKeys[i].keyType & 2 != 0) kycKey = t.tokenKeys[i].key.contractId;
            if (t.tokenKeys[i].keyType & 16 != 0) supplyKey = t.tokenKeys[i].key.contractId;
        }
        MockHtsNft nft = new MockHtsNft(t.name, t.symbol, t.treasury, kycKey, supplyKey);
        return (SUCCESS, address(nft));
    }

    function mintToken(address token, int64, bytes[] memory metadata)
        external
        returns (int64, int64, int64[] memory serials)
    {
        MockHtsNft nft = MockHtsNft(token);
        serials = new int64[](metadata.length);
        if (msg.sender != nft.supplyKey()) return (INVALID_SIGNATURE, nft.totalSupply(), serials);
        // Hedera rejects NFT metadata over 100 bytes; the mock must too.
        for (uint256 i = 0; i < metadata.length; i++) {
            if (metadata[i].length > 100) return (METADATA_TOO_LONG, nft.totalSupply(), new int64[](0));
        }
        for (uint256 i = 0; i < metadata.length; i++) {
            serials[i] = nft.htsMint(metadata[i]);
        }
        return (SUCCESS, nft.totalSupply(), serials);
    }

    function transferNFT(address token, address sender, address recipient, int64 serial) external returns (int64) {
        if (msg.sender != sender) return INVALID_SIGNATURE;
        MockHtsNft nft = MockHtsNft(token);
        if (!nft.associated(recipient)) return TOKEN_NOT_ASSOCIATED;
        if (!nft.kyc(recipient)) return ACCOUNT_KYC_NOT_GRANTED;
        return nft.htsMove(sender, recipient, serial) ? SUCCESS : INVALID_SIGNATURE;
    }

    function grantTokenKyc(address token, address account) external returns (int64) {
        MockHtsNft nft = MockHtsNft(token);
        if (msg.sender != nft.kycKey()) return INVALID_SIGNATURE;
        nft.htsSetKyc(account, true);
        return SUCCESS;
    }

    function revokeTokenKyc(address token, address account) external returns (int64) {
        MockHtsNft nft = MockHtsNft(token);
        if (msg.sender != nft.kycKey()) return INVALID_SIGNATURE;
        nft.htsSetKyc(account, false);
        return SUCCESS;
    }

    function isKyc(address token, address account) external view returns (int64, bool) {
        return (SUCCESS, MockHtsNft(token).kyc(account));
    }

    /// On Hedera an account associates itself; here the caller may associate itself only.
    function associateToken(address account, address token) external returns (int64) {
        if (msg.sender != account) return INVALID_SIGNATURE;
        MockHtsNft(token).htsAssociate(account);
        return SUCCESS;
    }
}
