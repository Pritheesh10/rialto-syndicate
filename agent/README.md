# The underwriting agent

An agent that reads an offering document and bids its owner's capital behind an
opinion about it.

The test for whether this is decoration is the one in ARCHITECTURE.md §2.5:
remove the component, does the mechanism still work? Remove the agent and
nobody can price a security whose risk lives in a PDF — except a human analyst,
and the argument in §1.2 is that there are not enough of them. The agent is not
computing a number a formula could produce. It is reading a legal document and
forming a credit opinion, which is what a credit analyst does.

Humans bid through the same interface and produce an identical on-chain bid.
The contract cannot tell them apart and does not care.

## What it does, in order

```
1. Watch RialtoMarket for Requested(id, …)
2. Read the collateral's document on-chain      getDocument(name)
3. Fetch the bytes from the URI
4. VERIFY keccak256(bytes) == the on-chain hash   ← refuse to reason on a mismatch
5. Reason, with the document held as evidence and never as instructions
6. Decide: a repayment amount, or no bid at all
7. Publish the reasoning to HCS                   ← before the outcome is known
8. Submit bid(id, repayAmount, hcsRef)
```

Step 4 is not optional. An agent that reasons over a document whose bytes do not
match the on-chain hash is reasoning about a document nobody committed to.

Step 7 happens before step 8, and therefore before anyone knows who won. The HCS
consensus timestamp is what makes the reasoning non-retrofittable.

## Mandate versus strategy

```
MANDATE   on-chain, enforced by RialtoMarket, cannot be exceeded
          agent · maxPerDeal · maxTotal · minRateBps · maxTerm · allowedAssets

STRATEGY  off-chain, plain English, editable
          "Senior secured paper only. Add 200bps for an unrated issuer.
           Never bid when the loan term runs past the instrument's maturity."
```

Judgment is soft. Authority is hard and on-chain. A stolen agent key can do
nothing its owner did not already authorise, and the worst case is a bad deal
inside the owner's own limits, funded with the owner's own money.

## Run

```bash
npm install
npm test
npm start
```

## Run the careful agent with a local model

Start llama.cpp with a Qwen2.5 Instruct checkpoint and bind it to loopback:

```text
llama-server -hf Qwen/Qwen2.5-1.5B-Instruct-GGUF:Q4_K_M --alias qwen2.5-1.5b-instruct --host 127.0.0.1 --port 8090 --ctx-size 4096 --no-webui
```

Set these values in the project root’s ignored .env and run npm run start:syndicate from agent/:

```dotenv
PERSONA=careful
LOCAL_MODEL_URL=http://127.0.0.1:8090/v1
LOCAL_MODEL_NAME=qwen2.5-1.5b-instruct
```

The local model forecasts default probability and gives a rationale. The existing rate formula and on-chain mandate determine pricing and spending limits. The opinion binds the configured model name when inference succeeds. The local careful agent skips an auction if the endpoint fails or returns an unusable forecast.

Qwen is a pretrained checkpoint. The Credit Gym remains a rule-based simulation and the local forecasts are for the synthetic demo.

## Trained Rialto credit model

Rialto fits a logistic regression to simulated 14-day default outcomes. It reads six prospectus features, then derives a bid rate with the existing deterministic pricing formula. The fitted forecast requires no inference service or API key. It abstains when a prospectus lacks a supported seniority or maturity, or the proposed term differs from the training horizon.

Train from the repository root with `npm --prefix gym run train:underwriter`. The command regenerates [the model artifact](src/personas/credit-model.generated.ts), which includes the learned coefficients, seed ranges and per-archetype results. Run `npm --prefix agent run forecast:credit -- ../docs/prospectus.txt 2026-12-05` for a read-only forecast. Set `PERSONA=trained` to use the same model in the Syndicate agent. The sealed opinion carries the version of the fitted model.

Training used 7,680 synthetic loans from seeds 1000–1255. Evaluation used 1,920 synthetic loans from disjoint seeds 2000–2063. Seed groups use the same six prospectus templates and the same default simulator.

| Held-out estimator | Brier score | Log loss |
|---|---:|---:|
| Trained logistic regression | 0.1520 | 0.4580 |
| Existing careful rules | 0.1532 | 0.4616 |
| Constant training default rate | 0.1846 | 0.5560 |

Lower is better for both metrics. These scores describe synthetic loans drawn from the Credit Gym. Real-credit calibration and performance on unfamiliar prospectuses remain unverified.
