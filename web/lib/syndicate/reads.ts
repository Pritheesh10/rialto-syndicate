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

/** Syndicate addresses, from NEXT_PUBLIC_ variables so a redeploy needs no code change (see DEPLOYMENTS.md). */
export const SYNDICATE = {
  market: (process.env.NEXT_PUBLIC_SYNDICATE_MARKET_ADDRESS ?? "") as Address | "",
  scorebook: (process.env.NEXT_PUBLIC_SCOREBOOK_ADDRESS ?? "") as Address | "",
  vault: (process.env.NEXT_PUBLIC_VAULT_ADDRESS ?? "") as Address | "",
  notes: (process.env.NEXT_PUBLIC_NOTE_REGISTRY_ADDRESS ?? "") as Address | "",
  opinionTopic: process.env.NEXT_PUBLIC_OPINION_TOPIC_ID ?? "",
  noteBoardTopic: process.env.NEXT_PUBLIC_NOTE_BOARD_TOPIC_ID ?? "",
} as const;

export function isConfigured(a: string): a is Address {
  return /^0x[0-9a-fA-F]{40}$/.test(a);
}
