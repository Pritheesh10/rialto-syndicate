import type { Abi, Address } from "viem";

/**
 * The two read calls this layer needs, so pages pass a viem PublicClient and
 * tests pass a fake. Nothing here writes.
 */
export interface Reads {
  readContract(args: { address: Address; abi: Abi; functionName: string; args?: readonly unknown[] }): Promise<unknown>;
  multicall(args: {
    allowFailure: false;
    contracts: readonly { address: Address; abi: Abi; functionName: string; args?: readonly unknown[] }[];
  }): Promise<unknown[]>;
}

/** Syndicate addresses: NEXT_PUBLIC_ variables override the Hedera testnet deployment in DEPLOYMENTS.md. */
export const SYNDICATE = {
  market: (process.env.NEXT_PUBLIC_SYNDICATE_MARKET_ADDRESS || "0xdf79E615c6da8753b52EA9B20EEd7764547a83f9") as Address | "",
  scorebook: (process.env.NEXT_PUBLIC_SCOREBOOK_ADDRESS || "0xEC0AF0bCff764bbe1769da1fC87319fc860BC6E6") as Address | "",
  vault: (process.env.NEXT_PUBLIC_VAULT_ADDRESS || "0xc4d95999aD095d92c4dCb589081cBD7BcE1aE582") as Address | "",
  notes: (process.env.NEXT_PUBLIC_NOTE_REGISTRY_ADDRESS || "0x0194d4D29B5DB400B4529F92BA95AFdCfF48b3c4") as Address | "",
  opinionTopic: process.env.NEXT_PUBLIC_OPINION_TOPIC_ID || "0.0.11739900",
  noteBoardTopic: process.env.NEXT_PUBLIC_NOTE_BOARD_TOPIC_ID ?? "",
} as const;

export function isConfigured(a: string): a is Address {
  return /^0x[0-9a-fA-F]{40}$/.test(a);
}
