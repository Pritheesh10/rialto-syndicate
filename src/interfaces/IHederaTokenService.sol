// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/**
 * @notice The subset of the Hedera Token Service system contract (`0x…0167`)
 *         that NoteRegistry uses. Struct layouts follow hashgraph/hedera-smart-contracts
 *         `IHederaTokenService.sol` so the ABI encoding matches the real service.
 *
 * Like the Schedule Service, every function returns a Hedera response code
 * (22 = SUCCESS) rather than reverting on a business failure. Call sites must
 * check the code. Verify each on testnet before relying on it (PROGRESS.md).
 */
interface IHederaTokenService {
    struct KeyValue {
        bool inheritAccountKey;
        address contractId;
        bytes ed25519;
        bytes ECDSA_secp256k1;
        address delegatableContractId;
    }

    /// keyType bits: 1 admin, 2 kyc, 4 freeze, 8 wipe, 16 supply, 32 fee schedule, 64 pause
    struct TokenKey {
        uint256 keyType;
        KeyValue key;
    }

    struct Expiry {
        int64 second;
        address autoRenewAccount;
        int64 autoRenewPeriod;
    }

    struct HederaToken {
        string name;
        string symbol;
        address treasury;
        string memo;
        bool tokenSupplyType; // true = finite
        int64 maxSupply;
        bool freezeDefault;
        TokenKey[] tokenKeys;
        Expiry expiry;
    }

    function createNonFungibleToken(HederaToken memory token)
        external
        payable
        returns (int64 responseCode, address tokenAddress);

    function mintToken(address token, int64 amount, bytes[] memory metadata)
        external
        returns (int64 responseCode, int64 newTotalSupply, int64[] memory serialNumbers);

    function transferNFT(address token, address sender, address recipient, int64 serialNumber)
        external
        returns (int64 responseCode);

    function grantTokenKyc(address token, address account) external returns (int64 responseCode);

    function revokeTokenKyc(address token, address account) external returns (int64 responseCode);

    function isKyc(address token, address account) external returns (int64 responseCode, bool kycGranted);

    function associateToken(address account, address token) external returns (int64 responseCode);
}
