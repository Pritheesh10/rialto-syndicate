import { keccak256, toBytes, zeroHash, type Address, type Hex } from "viem";
import { canonicalJson } from "../../agent/src/syndicate/opinion.js";
import { rateOfRepay, repayAt } from "../../agent/src/syndicate/pricing.js";
import type { MarketView } from "../../agent/src/personas/types.js";
import { rialtoMarketAbi } from "./abi.js";
import { artifact, deploy, etchScheduleService, fireDue, now, read, send, trySend, warpTo, type Chain } from "./chain.js";
import { positionPnl, type BidRecord, type LoanRecord, type RunResult } from "./metrics.js";
import { seedCommitment } from "./seed.js";
import {
  DOC_NAME,
  MAX,
  approve,
  fetchAndVerify,
  makePersona,
  personaLabels,
  mintCash,
  publishProspectus,
  setupWorld,
  type GymConfig,
  type GymView,
} from "./world.js";
import { configRecord } from "./record.js";

/**
 * Arm R: Rialto v1, unchanged. An open English auction on repayment: every
 * bid is public the moment it lands, the lowest repayment wins the whole
 * loan, and nothing is scored. Underwriters bid in a fixed order (careful,
 * skimmer, naive, copycat), so the copycat always sees the standing best bid.
 */

const V1Status = { Open: 0, Funded: 1, Repaid: 2, Defaulted: 3, Cancelled: 4 } as const;

interface V1Request {
  borrower: Address;
  term: bigint;
  status: number;
  collateral: Address;
  bidDeadline: bigint;
  docFromChain: boolean;
  cash: Address;
  dueAt: bigint;
  lender: Address;
  collateralAmount: bigint;
  principal: bigint;
  repayAmount: bigint;
  docName: Hex;
  docHash: Hex;
}

export async function runArmR(c: Chain, cfg: GymConfig): Promise<RunResult> {
  const w = await setupWorld(c, cfg);
  const r = w.roles;
  await etchScheduleService(c, r.keeper);

  const mandates = await deploy(c, r.deployer, "Mandates");
  const market = await deploy(c, r.deployer, "RialtoMarket", [mandates]);
  const mAbi = artifact("Mandates").abi;
  const term = BigInt(cfg.termSeconds);
  const personas = cfg.personas.map(makePersona);
  const labels = personaLabels(cfg.personas);
  const lenderOf = new Map<string, string>(); // underwriter address -> persona

  for (let i = 0; i < personas.length; i++) {
    const u = r.lenders[i]!;
    lenderOf.set(u.toLowerCase(), labels[i]!);
    await mintCash(c, w, u, cfg.v1Capital);
    await approve(c, w.cash, u, market, MAX);
    await send(c, u, mandates, mAbi, "setMandate", [
      "0x0000000000000000000000000000000000000000",
      cfg.principal,
      cfg.v1Capital,
      0,
      BigInt(60 * 86_400),
    ]);
    for (const b of w.bonds) await send(c, u, mandates, mAbi, "allowAsset", [b.token, true]);
  }

  const loans: LoanRecord[] = [];
  const history: MarketView["history"] = [];
  const auction = cfg.commitWindow + cfg.revealWindow;

  for (let batch = 0; batch < cfg.batches; batch++) {
    const bonds = w.bonds.slice(batch * cfg.perBatch, (batch + 1) * cfg.perBatch);
    const t0 = await now(c);
    const ids: bigint[] = [];
    for (const b of bonds) {
      await publishProspectus(c, w, b, t0);
      await approve(c, b.token, b.borrower, market, cfg.collateralUnits);
      const id = await read<bigint>(c, market, rialtoMarketAbi, "requests");
      await send(c, b.borrower, market, rialtoMarketAbi, "open", [
        b.token, cfg.collateralUnits, w.cash, cfg.principal, term, BigInt(auction), DOC_NAME, zeroHash,
      ]);
      ids.push(id);
    }

    const records: LoanRecord[] = [];
    const batchHistory: MarketView["history"] = [];
    for (let k = 0; k < bonds.length; k++) {
      const b = bonds[k]!;
      const id = ids[k]!;
      const req = await read<V1Request>(c, market, rialtoMarketAbi, "get", [id]);
      const doc = fetchAndVerify(b, req.docHash);
      let best: bigint | undefined;
      const bids: BidRecord[] = [];
      for (let i = 0; i < personas.length; i++) {
        const p = personas[i]!;
        const u = r.lenders[i]!;
        const view: GymView = { history: [...history], reserveRateBps: b.reserveRateBps, ...(best !== undefined ? { bestRepay: best } : {}) };
        const a = await p.assess(
          doc,
          { requestId: id, principal: cfg.principal, termSeconds: cfg.termSeconds, loanEndsAt: t0 + auction + cfg.termSeconds, amount: cfg.principal },
          view,
        );
        if (!a) continue;
        const repay = a.repayOverride ?? repayAt(cfg.principal, a.rateBps, term);
        const rateBps = a.repayOverride !== undefined ? rateOfRepay(cfg.principal, repay, term) : a.rateBps;
        if (best !== undefined && repay >= best) {
          bids.push({ persona: labels[i]!, rateBps, pdBps: a.pdBps, amount: cfg.principal.toString(), state: "not-better" });
          continue;
        }
        const ref = keccak256(toBytes(canonicalJson({ persona: labels[i]!, requestId: id.toString(), pdBps: a.pdBps, rateBps, rationale: a.rationale })));
        const res = await trySend(c, u, market, rialtoMarketAbi, "bid", [id, repay, ref]);
        if (res.ok) {
          best = repay;
          bids.push({ persona: labels[i]!, rateBps, pdBps: a.pdBps, amount: cfg.principal.toString(), state: "placed" });
          if (a.repayOverride === undefined) batchHistory.push({ rateBps, pdBps: a.pdBps });
        } else {
          bids.push({ persona: labels[i]!, rateBps, pdBps: a.pdBps, amount: cfg.principal.toString(), state: `rejected:${res.reason}` });
        }
      }
      records.push({
        bond: b.index,
        batch,
        archetype: b.archetype.key,
        hiddenPdBps: b.archetype.hiddenPdBps,
        fairRateBps: b.fairRateBps,
        reserveRateBps: b.reserveRateBps,
        requestId: id.toString(),
        funded: false,
        fundedAmount: "0",
        rateBps: 0,
        defaulted: false,
        positions: [],
        bids,
        forfeited: "0",
        settledBy: "none",
      });
    }
    history.push(...batchHistory);

    // Award everything that drew a bid.
    let bidEnd = 0;
    for (const id of ids) bidEnd = Math.max(bidEnd, Number((await read<V1Request>(c, market, rialtoMarketAbi, "get", [id])).bidDeadline));
    await warpTo(c, bidEnd);
    for (let k = 0; k < bonds.length; k++) {
      const rec = records[k]!;
      if (!rec.bids.some((x) => x.state === "placed")) continue;
      // v1 pulls the whole principal from the single winner. If that underwriter no longer
      // has the cash (its mandate does not track its balance), award reverts and the loan
      // cannot fund until someone cancels it after AWARD_WINDOW: there is no refill.
      const res = await trySend(c, r.keeper, market, rialtoMarketAbi, "award", [ids[k]!]);
      if (!res.ok) {
        const win = rec.bids.filter((x) => x.state === "placed").pop();
        if (win) win.state = `award-failed:${res.reason}`;
      }
    }

    // Borrowers who are going to repay do so the day before maturity.
    let dueAt = 0;
    for (let k = 0; k < bonds.length; k++) {
      const req = await read<V1Request>(c, market, rialtoMarketAbi, "get", [ids[k]!]);
      if (req.status === V1Status.Funded) dueAt = Math.max(dueAt, Number(req.dueAt));
    }
    if (dueAt > 0) {
      await warpTo(c, dueAt - 86_400);
      for (let k = 0; k < bonds.length; k++) {
        const b = bonds[k]!;
        const req = await read<V1Request>(c, market, rialtoMarketAbi, "get", [ids[k]!]);
        if (req.status !== V1Status.Funded || b.defaults) continue;
        await mintCash(c, w, b.borrower, req.repayAmount - req.principal);
        await approve(c, w.cash, b.borrower, market, req.repayAmount);
        await send(c, b.borrower, market, rialtoMarketAbi, "repay", [ids[k]!]);
        records[k]!.settledBy = "repay";
      }
      // Past maturity the network calls claim() on the rest (HIP-1215, MockHSS here).
      await warpTo(c, dueAt + 120);
      await fireDue(c, r.keeper);
    }

    for (let k = 0; k < bonds.length; k++) {
      const rec = records[k]!;
      let req = await read<V1Request>(c, market, rialtoMarketAbi, "get", [ids[k]!]);
      if (req.status === V1Status.Funded) {
        await send(c, r.keeper, market, rialtoMarketAbi, "claim", [ids[k]!]);
        req = await read<V1Request>(c, market, rialtoMarketAbi, "get", [ids[k]!]);
        rec.settledBy = "manual-claim";
      } else if (req.status === V1Status.Defaulted) {
        rec.settledBy = "scheduled-claim";
      }
      if (req.status === V1Status.Repaid || req.status === V1Status.Defaulted) {
        rec.funded = true;
        rec.fundedAmount = req.principal.toString();
        rec.rateBps = rateOfRepay(req.principal, req.repayAmount, term);
        rec.defaulted = req.status === V1Status.Defaulted;
        rec.positions = [
          {
            persona: lenderOf.get(req.lender.toLowerCase()) ?? req.lender,
            principal: req.principal.toString(),
            repay: req.repayAmount.toString(),
            pnl: positionPnl(req.principal, req.repayAmount, rec.defaulted, cfg.recoveryBps).toString(),
          },
        ];
      }
    }
    loans.push(...records);
  }

  const checks = {
    defaultsFollowSeed: loans.every((l) => !l.funded || l.defaulted === w.bonds[l.bond]!.defaults),
    everyLoanSettled: loans.every((l) => !l.funded || l.settledBy !== "none"),
  };

  return {
    arm: "rialto-v1",
    label: cfg.label,
    seed: cfg.seed.toString(),
    seedCommitment: seedCommitment(cfg.seed),
    config: configRecord(cfg),
    loans,
    epochs: [],
    scores: [],
    checks,
  };
}
