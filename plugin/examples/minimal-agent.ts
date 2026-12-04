// A minimal Agent Kit agent with the rialto-underwriter plugin (about 20 lines).
// Env: HEDERA_ACCOUNT_ID, HEDERA_PRIVATE_KEY (ECDSA), SYNDICATE_MARKET_ADDRESS, AGENT_EVM_ADDRESS.
import { Client, PrivateKey } from "@hashgraph/sdk";
import { AgentMode, HederaLangchainToolkit } from "hedera-agent-kit";
import { FileBidStore, RIALTO_TOOLS, rialtoUnderwriterPlugin } from "../src/index.js";

const accountId = process.env.HEDERA_ACCOUNT_ID!;
const client = Client.forTestnet().setOperator(accountId, PrivateKey.fromStringECDSA(process.env.HEDERA_PRIVATE_KEY!));
const plugin = rialtoUnderwriterPlugin({
  market: process.env.SYNDICATE_MARKET_ADDRESS as `0x${string}`,
  member: process.env.AGENT_EVM_ADDRESS as `0x${string}`,
  store: new FileBidStore(".rialto-bids.json"),
});
const toolkit = new HederaLangchainToolkit({
  client,
  configuration: { plugins: [plugin], tools: Object.values(RIALTO_TOOLS), context: { mode: AgentMode.AUTONOMOUS, accountId } },
});
// toolkit.getTools() plugs into any LangChain agent; here we call one tool directly.
console.log(await toolkit.getHederaAgentKitAPI().run(RIALTO_TOOLS.LIST_OPEN_REQUESTS, { limit: 10 }));
