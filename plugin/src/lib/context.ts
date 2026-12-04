import { ContractExecuteTransaction, ContractId, type Client, type Transaction } from "@hashgraph/sdk";
import { handleTransaction, type Context } from "hedera-agent-kit";
import { createPublicClient, encodeFunctionData, http, type Abi, type Address, type Hex } from "viem";
import type { BidStore } from "./store.js";

/**
 * What the plugin needs to know, and the two seams tests replace.
 *
 * Reads go to the JSON-RPC relay through viem. Writes are Hedera
 * ContractExecute transactions built here and handed to Agent Kit's own
 * `handleTransaction`, so the plugin follows whatever mode the agent runs in:
 * AUTONOMOUS signs and submits with the agent's operator key; RETURN_BYTES
 * hands back unsigned bytes for a human or a wallet to sign. The plugin never
 * sees a private key.
 */
export interface RialtoPluginOptions {
  /** SyndicateMarket EVM address. */
  market: Address;
  /** JSON-RPC relay, e.g. https://testnet.hashio.io/api. */
  rpcUrl?: string;
  /** Where sealed bids (salts) are kept until reveal. Losing one forfeits the 1% deposit. */
  store: BidStore;
  /**
   * The agent's EVM address as the market sees it (msg.sender). If omitted it is
   * looked up from the mirror node for context.accountId.
   */
  member?: Address;
  /** Optional HCS topic for opinions; when set, reveal_bid publishes the plain opinion there. */
  opinionTopicId?: string;
  /** Persona label written into each opinion. */
  persona?: string;
  /** Test seams. */
  reader?: Reader;
  submit?: Submit;
  fetchImpl?: typeof fetch;
}

export interface Reader {
  readContract(args: { address: Address; abi: Abi; functionName: string; args?: readonly unknown[] }): Promise<unknown>;
  getBlock(): Promise<{ timestamp: bigint }>;
}

export type Submit = (tx: Transaction, client: Client, context: Context) => Promise<unknown>;

/** Gas per call. Hedera charges at least 80% of the limit, so these are measured values with headroom, not blanket maximums. */
export const GAS = {
  approve: 120_000,
  commit: 450_000,
  reveal: 200_000,
} as const;

export function readerFor(opts: RialtoPluginOptions): Reader {
  if (opts.reader) return opts.reader;
  const client = createPublicClient({ transport: http(opts.rpcUrl ?? "https://testnet.hashio.io/api") });
  return {
    readContract: (a) => client.readContract(a as Parameters<typeof client.readContract>[0]) as Promise<unknown>,
    getBlock: () => client.getBlock(),
  };
}

export function submitter(opts: RialtoPluginOptions): Submit {
  return opts.submit ?? ((tx, client, context) => handleTransaction(tx, client, context));
}

/** A contract call as a Hedera transaction: the calldata is exactly what an EVM wallet would send. */
export function contractCall(to: Address, abi: Abi, functionName: string, args: readonly unknown[], gas: number): ContractExecuteTransaction {
  const data = encodeFunctionData({ abi, functionName, args });
  return new ContractExecuteTransaction()
    .setContractId(ContractId.fromEvmAddress(0, 0, to))
    .setGas(gas)
    .setFunctionParameters(Buffer.from(data.slice(2), "hex"));
}

export async function memberOf(opts: RialtoPluginOptions, context: Context): Promise<Address> {
  if (opts.member) return opts.member;
  if (context.accountId && context.mirrornodeService) {
    const acct = await context.mirrornodeService.getAccount(context.accountId);
    if (acct.evmAddress) return acct.evmAddress as Address;
  }
  throw new Error("set `member` in the plugin options, or run with context.accountId and a mirror node service");
}

export const toJson = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x), 2);

export type HexStr = Hex;
