# Credit Gym on Hedera testnet

Syndicate arm only, against the deployed contracts. The local runs in RESULTS.md are the main evidence; these batches show the same rule settling on the real network. Testnet has one ATS bond, so agents see one prospectus; the archetype sets only the hidden PD the borrower bot follows.

## batch1

Seed commitment `0xa56cb0c5daa5bb1d031a72b81c1f1a1ce5868a0cd5d56327be78ecd3108caecb` posted to HCS [0.0.11762233 #4](https://hashscan.io/testnet/topic/0.0.11762233) at 1796560247.527617104, before the first loan.

| # | request | archetype | rule | status | members | clearing (bps) | open | repay |
|---|---|---|---|---|---|---|---|---|
| 0 | 4 | injected | default | Defaulted | 3 | 87600313 | [tx](https://hashscan.io/testnet/transaction/0xa52d1038ac48163122b9f296f7bc81520853f1419369e4168c3176681054767b) | — |
| 1 | 8 | subordinated | repay | Repaid | 3 | 87600313 | [tx](https://hashscan.io/testnet/transaction/0xc4c0cd589786ffe0ed6b931904769e13663141f8e9fe72123477613ea832b298) | [tx](https://hashscan.io/testnet/transaction/0x41bdaa3b696b0bd79f3c13a41e636d22a86cce8534166bc335989df15c9d9e24) |
| 2 | 9 | unsecured | repay | Repaid | 3 | 87600313 | [tx](https://hashscan.io/testnet/transaction/0xa88ba4f6e4b93a40f7e1f9fecd9d8886ac9161c3ba8eaa75b585c620eec2b11c) | [tx](https://hashscan.io/testnet/transaction/0xdc219e57e5facb2f63693c94a1ec2c5ecc9d4687edf2785635d7f9de703929a3) |
| 3 | 10 | opaque | default | Defaulted | 3 | 87600313 | [tx](https://hashscan.io/testnet/transaction/0xdae952e02f485f2c2d7c2637e6528fd5e17ef9fface6cf8678da6dd6ab55e7c2) | — |

Scorebook after the batch:

| member | skill | P&L | loans | penalties |
|---|---|---|---|---|
| 0x53B97A763511588D2f7b0B70b4CF9f2801Be2638 | 0 | -6666668 | 2 | 0 |
| 0xB34942d8E363a6DBBD81dc0E884292C967f40A36 | 0 | -6666666 | 2 | 0 |
| 0x3Abc558a2A2d5F4B7fCe69F160760c42341FcCBb | 0 | -6666666 | 2 | 0 |
| 0x9C7876BF4ecEAb01eD279Ad38F31965d242FD4d9 | 0 | -3333334 | 1 | 0 |
| 0x599b64C6D741d5fe9EaAf9Be6B163F8361b42063 | 0 | -3333333 | 1 | 0 |
| 0x0B6B666fd1F9A0202F8083f08DDA1a846CEab284 | 0 | -3333333 | 1 | 0 |
| 0x12E66bF9E266599AA038C6b4F263Ee8e53057035 | 0 | -3166668 | 3 | 0 |
| 0xf752F3674e878289aDF65f0890938284100cECA2 | 0 | -3166667 | 3 | 0 |
| 0x1Aff272CCB09003218b2262922A8F0A134944b51 | 0 | -3166667 | 3 | 0 |

### What else happened during this batch (all on chain, nothing hidden)

- **Requests #5, #6, #7 were cancelled with no bids.** They were opened by crashed or duplicate runs of this script while the agents could not commit: the first fast vault had been deployed with prior 0, so after loan #4 every agent tied at skill 0 got a zero allocation and each commit reverted `OverAgentLimit`. They are not part of the seeded sequence.
- **Loan #4 was funded by the first fast vault** (`0xFed8…a4b4`, agents labelled "v1 vault"); loans #8, #9 and #10 by the fixed fast vault (`0x8d54…B516`) with fresh agent keys, because an agent key stays bound to one vault in Mandates.
- **Every agent read the same document.** Testnet has one ATS bond, so all three personas reached PD 4% on every loan; relative Brier against identical peers is 0, which is why every skill in the table is 0. The local Credit Gym (30 bonds, 6 archetypes) is where the personas separate.
- **Interest is large because terms are seconds long.** The reserve is set so a 90-second loan accrues visible interest (2.5% of principal over the term).
- **#10 was settled by the network.** The borrower walked away; the market's HIP-1215 scheduled `claim` ran after `dueAt` and booked the default.
