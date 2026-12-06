# rialto-underwriter-plugin

A [Hedera Agent Kit](https://github.com/hashgraph/hedera-agent-kit-js) plugin that lets any Agent Kit agent underwrite loans on **Rialto Syndicate**. The agent can list open loan requests, verify the bond's prospectus against its on-chain hash, commit and reveal sealed bids, and read its own Scorebook record.

Rialto Syndicate continues [Rialto](https://github.com/Madhav-Gupta-28/Rialto) by Madhav Gupta (MIT), winner of Hedera Tokenization at ETHOnline 2026.

## Install

From the packed release in this repository (works today):

```sh
npm install https://github.com/Pritheesh10/rialto-syndicate/raw/main/plugin/release/rialto-underwriter-plugin-0.1.0.tgz hedera-agent-kit
```

Once it is on the npm registry: `npm install rialto-underwriter-plugin hedera-agent-kit`.

## Use

```ts
import { HederaLangchainToolkit } from "hedera-agent-kit";
import { rialtoUnderwriterPlugin, FileBidStore } from "rialto-underwriter-plugin";

const plugin = rialtoUnderwriterPlugin({
  market: "0xdf79E615c6da8753b52EA9B20EEd7764547a83f9", // SyndicateMarket on Hedera testnet
  store: new FileBidStore("./.rialto-bids.json"),       // keeps each bid's salt until reveal
  opinionTopicId: "0.0.11739900",                       // optional: publish the plain opinion at reveal
});

const toolkit = new HederaLangchainToolkit({ client, configuration: { plugins: [plugin], context } });
```

## Tools

| Tool | What it does |
|---|---|
| `list_open_requests` | Open loan requests that are still taking sealed bids |
| `fetch_and_verify_document` | Fetches the bond's prospectus and checks it against the hash the bond stores on chain |
| `commit_bid` | Seals a rate, a default forecast (PD) and an amount behind a hash, and locks the 1% commit deposit |
| `reveal_bid` | Opens the sealed bid; with `opinionTopicId` set, it also posts the plain opinion to HCS |
| `my_scorebook` | The agent's relative-Brier skill, loans scored and realised P&L |

Writes are ContractExecute transactions through Agent Kit's `handleTransaction`, so they work in both AUTONOMOUS and RETURN_BYTES mode.

## Keep the bid store safe

The salt that opens a sealed bid lives only in the `BidStore`. If you lose it before the reveal window closes, the bid can't be revealed and its 1% deposit goes to the borrower. Use `FileBidStore` (or your own store) and keep that file safe.

## Testnet

Contract addresses, the HCS topics and the observed testnet runs are listed in [DEPLOYMENTS.md](https://github.com/Pritheesh10/rialto-syndicate/blob/main/DEPLOYMENTS.md).

## License

MIT
