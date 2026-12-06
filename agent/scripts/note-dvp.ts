import { config as loadEnv } from "dotenv";
loadEnv({ path: new URL("../../.env", import.meta.url) });
loadEnv();
import {
  Client,
  PrivateKey,
  TokenAssociateTransaction,
  TokenCreateTransaction,
  TokenId,
  TokenSupplyType,
  TokenType,
  TopicCreateTransaction,
  TopicMessageSubmitTransaction,
} from "@hashgraph/sdk";
import { createPublicClient, createWalletClient, http, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hederaTestnet } from "../src/config.js";
import { acceptDvp, proposeDvp, type NoteOffer } from "../src/notes.js";

/**
 * Phase 2: trade one Syndicate loan note between two agents, atomically, on Hedera testnet.
 *
 *   1. read the HTS note minted at award for (loan, position) and who holds it
 *   2. the buyer gets note KYC through NoteRegistry.approveHolder (checked against the bond's control list)
 *   3. an HTS fungible cash token is created (buyer as treasury) and the seller is associated with it
 *   4. the seller posts the offer to the HCS note board
 *   5. the seller ScheduleCreates "NFT seller->buyer, cash buyer->seller"; the buyer ScheduleSigns;
 *      Hedera executes both legs together or neither
 *   6. NoteRegistry.holderOf now returns the buyer, so repay/claim pays the buyer
 *
 *   usage: npx tsx scripts/note-dvp.ts <loanId> <positionIdx> <sellerPersona> <buyerPersona> [price]
 *   env:   <PERSONA>_AGENT_KEY, <PERSONA>_ACCOUNT_ID, NOTE_REGISTRY_ADDRESS, BOND_ADDRESS,
 *          optional NOTE_BOARD_TOPIC_ID, DVP_CASH_TOKEN (0.0.x HTS token; created if empty)
 */

const reg = parseAbi([
  "function noteOf(uint256 id, uint256 idx) view returns (address token, int64 serial)",
  "function holderOf(uint256 id, uint256 idx) view returns (address)",
  "function approveHolder(address collateral, address account)",
  "function eligible(address collateral, address account) view returns (bool)",
]);

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);
const evmToId = (a: string) => `0.0.${BigInt(a).toString()}`;

function party(persona: string) {
  const P = persona.toUpperCase();
  const key = process.env[`${P}_AGENT_KEY`];
  const account = process.env[`${P}_ACCOUNT_ID`];
  if (!key || !account) throw new Error(`${P}_AGENT_KEY and ${P}_ACCOUNT_ID must be set`);
  const pk = (key.startsWith("0x") ? key : `0x${key}`) as Hex;
  const sdkKey = PrivateKey.fromStringECDSA(pk.slice(2));
  return {
    persona,
    account,
    evm: privateKeyToAccount(pk).address,
    viem: privateKeyToAccount(pk),
    sdkKey,
    client: Client.forTestnet().setOperator(account, sdkKey),
  };
}

async function main() {
  const [loanArg, idxArg, sellerName, buyerName, priceArg] = process.argv.slice(2);
  if (!loanArg || !idxArg || !sellerName || !buyerName) {
    throw new Error("usage: note-dvp.ts <loanId> <positionIdx> <sellerPersona> <buyerPersona> [price]");
  }
  const loanId = BigInt(loanArg);
  const idx = BigInt(idxArg);
  const price = BigInt(priceArg ?? "1000000");
  const registry = process.env.NOTE_REGISTRY_ADDRESS as Address;
  const bond = process.env.BOND_ADDRESS as Address;
  const pub = createPublicClient({ chain: hederaTestnet, transport: http() });
  const seller = party(sellerName);
  const buyer = party(buyerName);

  const [tokenAddr, serial] = (await pub.readContract({ address: registry, abi: reg, functionName: "noteOf", args: [loanId, idx] })) as [Address, bigint];
  if (/^0x0{40}$/.test(tokenAddr)) throw new Error(`no note for loan ${loanId} position ${idx}: create the collection before award`);
  const noteToken = evmToId(tokenAddr);
  const holder = (await pub.readContract({ address: registry, abi: reg, functionName: "holderOf", args: [loanId, idx] })) as Address;
  log("note", noteToken, "serial", serial, "holder", holder);
  if (holder.toLowerCase() !== seller.evm.toLowerCase()) throw new Error(`seller ${seller.evm} does not hold the note (holder ${holder})`);

  // 2. buyer note KYC, gated by the bond's own compliance
  const eligible = await pub.readContract({ address: registry, abi: reg, functionName: "eligible", args: [bond, buyer.evm] });
  log("buyer eligible for the bond:", eligible);
  const w = createWalletClient({ account: buyer.viem, chain: hederaTestnet, transport: http() });
  const kycTx = await w.writeContract({ address: registry, abi: reg, functionName: "approveHolder", args: [bond, buyer.evm], gas: 1_000_000n });
  await pub.waitForTransactionReceipt({ hash: kycTx });
  log("approveHolder tx", `https://hashscan.io/testnet/transaction/${kycTx}`);

  // buyer must be associated with the note token
  try {
    const a = await new TokenAssociateTransaction().setAccountId(buyer.account).setTokenIds([TokenId.fromString(noteToken)]).execute(buyer.client);
    log("buyer associated with note token:", (await a.getReceipt(buyer.client)).status.toString());
  } catch (e) {
    log("buyer note association:", (e as Error).message.split("\n")[0]);
  }

  // 3. cash leg: an HTS fungible token
  let cashToken = process.env.DVP_CASH_TOKEN ?? "";
  if (!cashToken) {
    const t = await new TokenCreateTransaction()
      .setTokenName("Syndicate demo USD (HTS)")
      .setTokenSymbol("sdUSD")
      .setDecimals(6)
      .setInitialSupply(1_000_000_000_000)
      .setTokenType(TokenType.FungibleCommon)
      .setSupplyType(TokenSupplyType.Infinite)
      .setTreasuryAccountId(buyer.account)
      .execute(buyer.client);
    cashToken = (await t.getReceipt(buyer.client)).tokenId!.toString();
    log("created HTS cash token", cashToken, `https://hashscan.io/testnet/token/${cashToken}`);
  }
  try {
    const a = await new TokenAssociateTransaction().setAccountId(seller.account).setTokenIds([TokenId.fromString(cashToken)]).execute(seller.client);
    log("seller associated with cash token:", (await a.getReceipt(seller.client)).status.toString());
  } catch (e) {
    log("seller cash association:", (e as Error).message.split("\n")[0]);
  }

  // 4. the offer on the HCS note board
  let board = process.env.NOTE_BOARD_TOPIC_ID ?? "";
  if (!board) {
    const r = await (await new TopicCreateTransaction().setTopicMemo("Rialto Syndicate note board: offers for loan notes").execute(seller.client)).getReceipt(seller.client);
    board = r.topicId!.toString();
    log("created note board topic", board, "(set NOTE_BOARD_TOPIC_ID)");
  }
  const offer: NoteOffer = {
    kind: "rialto-syndicate/note-offer@1",
    noteToken,
    serial: Number(serial),
    loanId: loanId.toString(),
    positionIdx: Number(idx),
    seller: seller.account,
    buyer: buyer.account,
    cashToken,
    price: price.toString(),
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  };
  const msg = await (await new TopicMessageSubmitTransaction().setTopicId(board).setMessage(JSON.stringify(offer)).execute(seller.client)).getReceipt(seller.client);
  log("offer posted to", board, "sequence", msg.topicSequenceNumber?.toString());

  // 5. atomic DvP
  const terms = { noteToken, serial: Number(serial), seller: seller.account, buyer: buyer.account, cashToken, price };
  const scheduleId = await proposeDvp(seller.client, terms);
  log("seller ScheduleCreate:", scheduleId.toString(), `https://hashscan.io/testnet/schedule/${scheduleId}`);
  const status = await acceptDvp(buyer.client, scheduleId);
  log("buyer ScheduleSign:", status);

  // 6. who gets paid now
  await new Promise((r) => setTimeout(r, 6000));
  const after = (await pub.readContract({ address: registry, abi: reg, functionName: "holderOf", args: [loanId, idx] })) as Address;
  log("holderOf after DvP:", after, after.toLowerCase() === buyer.evm.toLowerCase() ? "(buyer: repay/claim now pays the buyer)" : "(unchanged)");
  console.log(JSON.stringify({ noteToken, serial: Number(serial), cashToken, board, scheduleId: scheduleId.toString(), kycTx, holderAfter: after }));
  seller.client.close();
  buyer.client.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
