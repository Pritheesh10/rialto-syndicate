import type { Context, Plugin } from "hedera-agent-kit";
import type { RialtoPluginOptions } from "./lib/context.js";
import { rialtoTools } from "./tools.js";

/**
 * "rialto-underwriter": a Hedera Agent Kit plugin that lets any Agent Kit
 * agent underwrite loans on Rialto Syndicate.
 *
 * Rialto (github.com/Madhav-Gupta-28/Rialto, MIT) is by Madhav Gupta; this
 * plugin belongs to the Syndicate continuation.
 *
 *   const plugin = rialtoUnderwriterPlugin({ market, store: new FileBidStore("./.rialto-bids.json") });
 *   new HederaLangchainToolkit({ client, configuration: { plugins: [plugin], context } });
 */
export function rialtoUnderwriterPlugin(opts: RialtoPluginOptions): Plugin {
  return {
    name: "rialto-underwriter",
    version: "0.1.0",
    description: "Underwrite on Rialto Syndicate: list requests, verify prospectuses, commit and reveal sealed bids, read your scorebook.",
    tools: (context: Context) => rialtoTools(opts, context),
  };
}

export { RIALTO_TOOLS } from "./tools.js";
export { FileBidStore, MemoryBidStore, type BidStore, type SealedBid } from "./lib/store.js";
export { commitHash, opinionHash, canonicalJson, type SyndicateOpinion } from "./lib/sealing.js";
export type { RialtoPluginOptions } from "./lib/context.js";
