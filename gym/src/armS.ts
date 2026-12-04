import { erc20Abi, zeroAddress, zeroHash, type Address, type Hex } from "viem";
import { commitHash, opinionHash, type SyndicateOpinion } from "../../agent/src/syndicate/opinion.js";
import type { MarketView } from "../../agent/src/personas/types.js";
import { interest } from "../../agent/src/syndicate/pricing.js";
import { CState, SStatus, scorebookAbi, syndicateMandatesAbi, syndicateMarketAbi, syndicateVaultAbi } from "./abi.js";
import { artifact, deploy, etchScheduleService, fireDue, now, read, send, trySend, warp, warpTo, type Chain } from "./chain.js";
import { positionPnl, type BidRecord, type EpochRecord, type LoanRecord, type PocketRecord, type RunResult, type ScoreRecord } from "./metrics.js";
import { configRecord } from "./record.js";
import { saltFor, seedCommitment } from "./seed.js";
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
  type Bond,
  type GymConfig,
  type GymView,
} from "./world.js";

/**
 * Arm S: Rialto Syndicate. One vault holds the depositors' cash; the four
 * personas are its underwriting agents, each with a first-loss stake. Bids are
 * sealed (commit, then reveal), clear at one uniform rate, and no agent may
 * take more than 40% of a loan. Every loan is scored when it settles, and the
 * vault re-sizes each agent's limit from its score every epoch, on a schedule
 * it books itself (HIP-1215; MockHSS plays the network here).
 */

interface SRequest {
  borrower: Address;
  term: bigint;
  status: number;
  commits: number;
  members: number;
  collateral: Address;
  commitDeadline: bigint;
  docFromChain: boolean;
  cash: Address;
  revealDeadline: bigint;
  dueAt: bigint;
  reserveRateBps: number;
  clearingRateBps: number;
  minFillBps: number;
  collateralAmount: bigint;
  principal: bigint;
  funded: bigint;
  repayTotal: bigint;
  docName: Hex;
  docHash: Hex;
}

interface Commitment {
  member: Address;
  funder: Address;
  payer: Address;
  state: number;
  rateBps: number;
  pdBps: number;
  hash: Hex;
  opinionHash: Hex;
  amount: bigint;
  deposit: bigint;
  filled: bigint;
  repayAmount: bigint;
}

interface Pocket {
  loanId: bigint;
  positionIdx: bigint;
  agent: Address;
  collateral: Address;
  units: bigint;
  holderLoss: bigint;
  stakeSlashed: bigint;
  snapshotId: bigint;
  recovered: bigint;
  holderRecovered: bigint;
  stakeRestored: bigint;
  holderPool: bigint;
}

interface Stats {
  skill: bigint;
  pnl: bigint;
  loans: bigint;
  penalties: bigint;
  brierSum: bigint;
  weightSum: bigint;
}

interface Sealed {
  member: Address;
  persona: string;
  amount: bigint;
  rateBps: number;
  pdBps: number;
  opinionHash: Hex;
  salt: Hex;
  /** Griefers: never reveal, or reveal and then pull their cash. */
  grief?: "silent" | "revoke";
}

export async function runArmS(c: Chain, cfg: GymConfig): Promise<RunResult> {
  const w = await setupWorld(c, cfg);
  const r = w.roles;
  await etchScheduleService(c, r.keeper);
  const term = BigInt(cfg.termSeconds);

  // ── deployment, mirroring script/syndicate/DeploySyndicate.s.sol (notes off: no HTS on anvil) ──
  const mandates = await deploy(c, r.deployer, "Mandates");
  const escrow = await deploy(c, r.deployer, "CommitEscrow");
  const scorebook = await deploy(c, r.deployer, "Scorebook", [cfg.pairCap]);
  const market = await deploy(c, r.deployer, "SyndicateMarket", [mandates, escrow]);
  await send(c, r.deployer, escrow, artifact("CommitEscrow").abi, "bind", [market]);
  await send(c, r.deployer, scorebook, scorebookAbi, "bind", [market]);
  await send(c, r.deployer, market, syndicateMarketAbi, "bind", [scorebook, zeroAddress]);
  const vault = await deploy(c, r.deployer, "SyndicateVault", [
    w.cash, market, scorebook, "Gym Syndicate Vault", "gSYND", BigInt(cfg.epochSeconds), cfg.prior, cfg.probationBps,
  ]);
  const shares = await read<Address>(c, vault, syndicateVaultAbi, "shares");

  // ── capital: depositors, agents with first-loss stakes, the liquidator ──
  await mintCash(c, w, r.depositor, cfg.vaultDeposit);
  await approve(c, w.cash, r.depositor, vault, MAX);
  await send(c, r.depositor, vault, syndicateVaultAbi, "deposit", [cfg.vaultDeposit, r.depositor]);

  const personas = cfg.personas.map(makePersona);
  const labels = personaLabels(cfg.personas);
  const keyOf = new Map<string, string>(); // agent key -> persona
  for (let i = 0; i < personas.length; i++) {
    const k = r.lenders[i]!;
    keyOf.set(k.toLowerCase(), labels[i]!);
    await mintCash(c, w, k, cfg.stake + 5_000n * 1_000_000n); // stake + commit deposits
    await approve(c, w.cash, k, vault, MAX);
    await approve(c, w.cash, k, escrow, MAX);
    await send(c, k, vault, syndicateVaultAbi, "registerAgent", [k, cfg.stake]);
  }
  for (const b of w.bonds) await send(c, r.deployer, vault, syndicateVaultAbi, "allowAsset", [b.token, true]);

  if (cfg.grief) {
    const mAbi = artifact("Mandates").abi;
    for (let g = 0; g < r.griefers.length; g++) {
      const gr = r.griefers[g]!;
      keyOf.set(gr.toLowerCase(), `griefer-${g + 1}`);
      await mintCash(c, w, gr, 100_000n * 1_000_000n);
      await approve(c, w.cash, gr, escrow, MAX);
      await approve(c, w.cash, gr, market, MAX);
      await send(c, gr, mandates, mAbi, "setMandate", [zeroAddress, cfg.principal, 1_000_000n * 1_000_000n, 0, BigInt(60 * 86_400)]);
      for (const b of w.bonds) await send(c, gr, mandates, mAbi, "allowAsset", [b.token, true]);
    }
  }
  await mintCash(c, w, r.liquidator, 1_000_000n * 1_000_000n);
  await approve(c, w.cash, r.liquidator, vault, MAX);

  // ── the epoch clock: the first rebalance by hand, every later one booked by the vault itself ──
  await send(c, r.keeper, vault, syndicateVaultAbi, "rebalance");
  const epochs: EpochRecord[] = [];
  const snapshot = async () => {
    const e = Number(await read<bigint>(c, vault, syndicateVaultAbi, "epoch"));
    if (epochs.some((x) => x.epoch === e)) return;
    const nav = await read<bigint>(c, vault, syndicateVaultAbi, "nav");
    const supply = await read<bigint>(c, shares, erc20Abi, "totalSupply");
    const allocation: Record<string, string> = {};
    const skill: Record<string, string> = {};
    for (let i = 0; i < personas.length; i++) {
      const k = r.lenders[i]!;
      const a = await read<readonly [Address, bigint, bigint, bigint, bigint, bigint, boolean]>(c, vault, syndicateVaultAbi, "agents", [k]);
      allocation[labels[i]!] = a[3].toString();
      skill[labels[i]!] = (await read<bigint>(c, scorebook, scorebookAbi, "skillOf", [k])).toString();
    }
    epochs.push({ epoch: e, time: await now(c), nav: nav.toString(), sharePrice: supply === 0n ? 0 : Number(nav) / Number(supply), allocation, skill });
  };
  const tick = async () => {
    await fireDue(c, r.keeper);
    await snapshot();
  };
  await snapshot();

  const loans: LoanRecord[] = [];
  const history: MarketView["history"] = [];
  let pocketsSeen = 0;

  for (let batch = 0; batch < cfg.batches; batch++) {
    await tick();
    const bonds = w.bonds.slice(batch * cfg.perBatch, (batch + 1) * cfg.perBatch);
    const t0 = await now(c);
    const ids: bigint[] = [];
    for (const b of bonds) {
      await publishProspectus(c, w, b, t0);
      await approve(c, b.token, b.borrower, market, cfg.collateralUnits);
      const id = await read<bigint>(c, market, syndicateMarketAbi, "requests");
      await send(c, b.borrower, market, syndicateMarketAbi, "open", [
        {
          collateral: b.token,
          collateralAmount: cfg.collateralUnits,
          cash: w.cash,
          principal: cfg.principal,
          term,
          commitWindow: BigInt(cfg.commitWindow),
          revealWindow: BigInt(cfg.revealWindow),
          reserveRateBps: b.reserveRateBps,
          minFillBps: cfg.minFillBps,
          docName: DOC_NAME,
          fallbackDocHash: zeroHash,
        },
      ]);
      ids.push(id);
    }

    // ── commit ──
    const sealedBy: Sealed[][] = [];
    const bidsBy: BidRecord[][] = [];
    const maxShare = (cfg.principal * 4_000n) / 10_000n;
    for (let k = 0; k < bonds.length; k++) {
      const b = bonds[k]!;
      const id = ids[k]!;
      const req = await read<SRequest>(c, market, syndicateMarketAbi, "get", [id]);
      const doc = fetchAndVerify(b, req.docHash);
      const sealed: Sealed[] = [];
      const bids: BidRecord[] = [];
      for (let i = 0; i < personas.length; i++) {
        const p = personas[i]!;
        const key = r.lenders[i]!;
        const view: GymView = { history: [...history], reserveRateBps: b.reserveRateBps };
        const a = await p.assess(
          doc,
          { requestId: id, principal: cfg.principal, termSeconds: cfg.termSeconds, loanEndsAt: Number(req.revealDeadline) + cfg.termSeconds, amount: maxShare },
          view,
        );
        if (!a) continue;
        if (a.rateBps > b.reserveRateBps) {
          bids.push({ persona: labels[i]!, rateBps: a.rateBps, pdBps: a.pdBps, amount: "0", state: "declined" });
          continue;
        }
        const amount = await headroom(c, mandates, market, key, maxShare);
        if (amount < cfg.principal / 100n) {
          bids.push({ persona: labels[i]!, rateBps: a.rateBps, pdBps: a.pdBps, amount: "0", state: "rejected:no-allocation" });
          continue;
        }
        const s = await seal(c, cfg, market, id, key, labels[i]!, amount, a.rateBps, a.pdBps, b, a.rationale, a.flags);
        if (s.ok) {
          sealed.push(s.sealed);
          bids.push({ persona: labels[i]!, rateBps: a.rateBps, pdBps: a.pdBps, amount: amount.toString(), state: "placed" });
        } else {
          bids.push({ persona: labels[i]!, rateBps: a.rateBps, pdBps: a.pdBps, amount: amount.toString(), state: `rejected:${s.reason}` });
        }
      }
      if (cfg.grief && batch === Math.min(1, cfg.batches - 1)) {
        for (let g = 0; g < r.griefers.length; g++) {
          const gr = r.griefers[g]!;
          const s = await seal(c, cfg, market, id, gr, `griefer-${g + 1}`, maxShare, 100, 100, b, "grief", []);
          if (s.ok) sealed.push({ ...s.sealed, grief: g === 0 ? "silent" : "revoke" });
        }
      }
      sealedBy.push(sealed);
      bidsBy.push(bids);
    }

    // ── reveal ──
    // Requests opened in successive blocks: wait for the last commit deadline, award after the last reveal deadline.
    let commitEnd = 0;
    let revealEnd = 0;
    for (const id of ids) {
      const q = await read<SRequest>(c, market, syndicateMarketAbi, "get", [id]);
      commitEnd = Math.max(commitEnd, Number(q.commitDeadline));
      revealEnd = Math.max(revealEnd, Number(q.revealDeadline));
    }
    await warpTo(c, commitEnd);
    for (let k = 0; k < bonds.length; k++) {
      for (const s of sealedBy[k]!) {
        if (s.grief === "silent") continue;
        await send(c, s.member, market, syndicateMarketAbi, "reveal", [ids[k]!, s.rateBps, s.pdBps, s.opinionHash, s.salt]);
      }
    }
    // Revoking griefers pull their cash approval after revealing a cheap bid: award must skip them and refill.
    if (sealedBy.some((ss) => ss.some((s) => s.grief === "revoke"))) {
      for (let g = 1; g < r.griefers.length; g++) await approve(c, w.cash, r.griefers[g]!, market, 0n);
    }

    // ── award ──
    await warpTo(c, revealEnd);
    for (const id of ids) await send(c, r.keeper, market, syndicateMarketAbi, "award", [id]);

    const batchHistory: MarketView["history"] = [];
    for (let k = 0; k < bonds.length; k++) {
      const cs = await read<readonly Commitment[]>(c, market, syndicateMarketAbi, "commitmentsOf", [ids[k]!]);
      for (const x of cs) if (x.state === CState.Revealed) batchHistory.push({ rateBps: x.rateBps, pdBps: x.pdBps });
    }

    // ── mid-term: the vault's own schedule fires a rebalance ──
    await warp(c, cfg.epochSeconds);
    await tick();

    // ── maturity: honest borrowers repay a day early; the network claims the rest ──
    let dueAt = 0;
    for (const id of ids) {
      const q = await read<SRequest>(c, market, syndicateMarketAbi, "get", [id]);
      if (q.status === SStatus.Funded) dueAt = Math.max(dueAt, Number(q.dueAt));
    }
    const settledBy: LoanRecord["settledBy"][] = bonds.map(() => "none");
    if (dueAt > 0) {
      await warpTo(c, dueAt - 86_400);
      for (let k = 0; k < bonds.length; k++) {
        const b = bonds[k]!;
        const q = await read<SRequest>(c, market, syndicateMarketAbi, "get", [ids[k]!]);
        if (q.status !== SStatus.Funded || b.defaults) continue;
        await mintCash(c, w, b.borrower, q.repayTotal - q.funded);
        await approve(c, w.cash, b.borrower, market, q.repayTotal);
        await send(c, b.borrower, market, syndicateMarketAbi, "repay", [ids[k]!]);
        settledBy[k] = "repay";
      }
      await warpTo(c, dueAt + 120);
      await tick();
    }

    for (let k = 0; k < bonds.length; k++) {
      const id = ids[k]!;
      let q = await read<SRequest>(c, market, syndicateMarketAbi, "get", [id]);
      if (q.status === SStatus.Funded) {
        await send(c, r.keeper, market, syndicateMarketAbi, "claim", [id]);
        q = await read<SRequest>(c, market, syndicateMarketAbi, "get", [id]);
        settledBy[k] = "manual-claim";
      } else if (q.status === SStatus.Defaulted) {
        settledBy[k] = "scheduled-claim";
      }
      // The hook normally books this; sync is permissionless and idempotent, so make sure.
      await send(c, r.keeper, vault, syndicateVaultAbi, "sync", [id]);
    }

    // ── recoveries: the liquidator sells defaulted units off chain and pays cash into each pocket ──
    const pockets = Number(await read<bigint>(c, vault, syndicateVaultAbi, "pocketCount"));
    for (let p = pocketsSeen; p < pockets; p++) {
      const pk = await read<Pocket>(c, vault, syndicateVaultAbi, "pocket", [BigInt(p)]);
      const value = ((pk.holderLoss + pk.stakeSlashed) * BigInt(cfg.recoveryBps)) / 10_000n;
      if (value > 0n) await send(c, r.liquidator, vault, syndicateVaultAbi, "recover", [BigInt(p), value]);
      const due = await read<bigint>(c, vault, syndicateVaultAbi, "claimable", [BigInt(p), r.depositor]);
      if (due > 0n) await send(c, r.depositor, vault, syndicateVaultAbi, "claimPocket", [BigInt(p)]);
    }
    pocketsSeen = pockets;

    for (let k = 0; k < bonds.length; k++) {
      loans.push(await loanRecord(c, market, cfg, bonds[k]!, batch, ids[k]!, bidsBy[k]!, settledBy[k]!, keyOf));
    }
    history.push(...batchHistory);
  }

  // Close the last epoch so the final allocations reflect every score.
  const next = Number(await read<bigint>(c, vault, syndicateVaultAbi, "nextEpoch"));
  await warpTo(c, next);
  await tick();

  // ── scores and the vault's books ──
  const scores: ScoreRecord[] = [];
  const members = [...r.lenders.slice(0, personas.length), ...(cfg.grief ? r.griefers : [])];
  for (const m of members) {
    const s = await read<Stats>(c, scorebook, scorebookAbi, "statsOf", [m]);
    scores.push({
      persona: keyOf.get(m.toLowerCase()) ?? m,
      skill: s.skill.toString(),
      pnl: s.pnl.toString(),
      loans: Number(s.loans),
      penalties: Number(s.penalties),
      meanBrierBps2: s.weightSum === 0n ? 0 : Number(s.brierSum) / Number(s.loans || 1n),
    });
  }

  const pocketRecords: PocketRecord[] = [];
  const pocketTotal = Number(await read<bigint>(c, vault, syndicateVaultAbi, "pocketCount"));
  for (let p = 0; p < pocketTotal; p++) {
    const pk = await read<Pocket>(c, vault, syndicateVaultAbi, "pocket", [BigInt(p)]);
    const loan = loans.find((l) => l.requestId === pk.loanId.toString());
    pocketRecords.push({
      id: p,
      loanId: pk.loanId.toString(),
      bond: loan?.bond ?? -1,
      persona: keyOf.get(pk.agent.toLowerCase()) ?? pk.agent,
      units: pk.units.toString(),
      holderLoss: pk.holderLoss.toString(),
      stakeSlashed: pk.stakeSlashed.toString(),
      recovered: pk.recovered.toString(),
      holderRecovered: pk.holderRecovered.toString(),
      stakeRestored: pk.stakeRestored.toString(),
    });
  }

  const finalNav = await read<bigint>(c, vault, syndicateVaultAbi, "nav");
  const supply = await read<bigint>(c, shares, erc20Abi, "totalSupply");
  const depositorShares = await read<bigint>(c, shares, erc20Abi, "balanceOf", [r.depositor]);
  const depositorValue = supply === 0n ? 0n : (finalNav * depositorShares) / supply;
  const depositorCash = await read<bigint>(c, w.cash, erc20Abi, "balanceOf", [r.depositor]); // pocket claims paid out
  const totalStakes = await read<bigint>(c, vault, syndicateVaultAbi, "totalStakes");
  const totalFees = await read<bigint>(c, vault, syndicateVaultAbi, "totalFees");
  const startStakes = cfg.stake * BigInt(personas.length);

  const funded = loans.filter((l) => l.funded);
  const checks: Record<string, boolean> = {
    defaultsFollowSeed: funded.every((l) => l.defaulted === w.bonds[l.bond]!.defaults),
    everyLoanSettled: funded.every((l) => l.settledBy !== "none"),
    // The cap is 40% of the requested principal (a partial fill can leave a member above 40% of what funded).
    noMemberAbove40Pct: funded.every((l) => l.positions.every((p) => BigInt(p.principal) * 10_000n <= cfg.principal * 4_000n)),
    uniformRate: funded.every((l) => l.positions.every((p) => BigInt(p.repay) === BigInt(p.principal) + interest(BigInt(p.principal), l.rateBps, term))),
    vaultHasNoOpenLoans: Number(await read<bigint>(c, vault, syndicateVaultAbi, "openLoanCount")) === 0,
    rebalancedBySchedule: epochs.length >= 2 * cfg.batches,
  };

  return {
    arm: "syndicate",
    label: cfg.label,
    seed: cfg.seed.toString(),
    seedCommitment: seedCommitment(cfg.seed),
    config: configRecord(cfg),
    loans,
    epochs,
    scores,
    vault: {
      deposit: cfg.vaultDeposit.toString(),
      finalNav: finalNav.toString(),
      pockets: pocketRecords,
      pocketClaims: depositorCash.toString(),
      depositorPnl: (depositorValue + depositorCash - cfg.vaultDeposit).toString(),
      stakesLost: (startStakes - totalStakes).toString(),
      feesEarned: totalFees.toString(),
    },
    checks,
  };
}

/** How much more this agent key may commit: its vault allocation less what it already has live or reserved. */
async function headroom(c: Chain, mandates: Address, market: Address, key: Address, cap: bigint): Promise<bigint> {
  const lim = await read<{ maxTotal: bigint; owner: Address; active: boolean }>(c, mandates, syndicateMandatesAbi, "agentLimitOf", [key]);
  if (!lim.active) return 0n;
  const live = await read<bigint>(c, market, syndicateMarketAbi, "agentLive", [key]);
  const reserved = await read<bigint>(c, market, syndicateMarketAbi, "agentReserved", [key]);
  const free = lim.maxTotal > live + reserved ? lim.maxTotal - live - reserved : 0n;
  return free < cap ? free : cap;
}

async function seal(
  c: Chain,
  cfg: GymConfig,
  market: Address,
  id: bigint,
  member: Address,
  persona: string,
  amount: bigint,
  rateBps: number,
  pdBps: number,
  b: Bond,
  rationale: string,
  flags: string[],
): Promise<{ ok: true; sealed: Sealed } | { ok: false; reason: string }> {
  const op: SyndicateOpinion = {
    kind: "rialto-syndicate/opinion@1",
    market,
    requestId: id.toString(),
    member,
    docHash: b.docHash ?? zeroHash,
    amount: amount.toString(),
    rateBps,
    pdBps,
    rationale,
    flags,
    memoHash: zeroHash,
    persona,
  };
  const oh = opinionHash(op);
  const salt = saltFor(cfg.seed, member, id);
  const hash = commitHash({ market, id, member, amount, rateBps, pdBps, opinionHash: oh, salt });
  const res = await trySend(c, member, market, syndicateMarketAbi, "commit", [id, hash, amount]);
  if (!res.ok) return { ok: false, reason: res.reason };
  return { ok: true, sealed: { member, persona, amount, rateBps, pdBps, opinionHash: oh, salt } };
}

async function loanRecord(
  c: Chain,
  market: Address,
  cfg: GymConfig,
  b: Bond,
  batch: number,
  id: bigint,
  bids: BidRecord[],
  settledBy: LoanRecord["settledBy"],
  keyOf: Map<string, string>,
): Promise<LoanRecord> {
  const q = await read<SRequest>(c, market, syndicateMarketAbi, "get", [id]);
  const cs = await read<readonly Commitment[]>(c, market, syndicateMarketAbi, "commitmentsOf", [id]);
  const funded = q.status === SStatus.Repaid || q.status === SStatus.Defaulted;
  const defaulted = q.status === SStatus.Defaulted;
  const stateName = (s: number) => (s === CState.Revealed ? "revealed" : s === CState.NonReveal ? "non-reveal" : s === CState.Failed ? "failed" : "committed");

  // Replace "placed" with what the chain says happened, and add the griefers' bids.
  const out: BidRecord[] = bids.filter((x) => x.state !== "placed");
  let forfeited = 0n;
  for (const x of cs) {
    const persona = keyOf.get(x.member.toLowerCase()) ?? x.member;
    const mine = bids.find((y) => y.persona === persona);
    out.push({
      persona,
      rateBps: x.state === CState.Revealed || x.state === CState.Failed ? x.rateBps : (mine?.rateBps ?? 0),
      pdBps: x.state === CState.Revealed || x.state === CState.Failed ? x.pdBps : (mine?.pdBps ?? 0),
      amount: x.amount.toString(),
      state: stateName(x.state),
      commitHash: x.hash,
      opinionHash: x.opinionHash,
    });
    if (x.state === CState.NonReveal || x.state === CState.Failed) forfeited += x.deposit;
  }

  return {
    bond: b.index,
    batch,
    archetype: b.archetype.key,
    hiddenPdBps: b.archetype.hiddenPdBps,
    fairRateBps: b.fairRateBps,
    reserveRateBps: b.reserveRateBps,
    requestId: id.toString(),
    funded,
    fundedAmount: funded ? q.funded.toString() : "0",
    rateBps: funded ? q.clearingRateBps : 0,
    defaulted,
    positions: funded
      ? cs
          .filter((x) => x.filled > 0n)
          .map((x) => ({
            persona: keyOf.get(x.member.toLowerCase()) ?? x.member,
            principal: x.filled.toString(),
            repay: x.repayAmount.toString(),
            pnl: positionPnl(x.filled, x.repayAmount, defaulted, cfg.recoveryBps).toString(),
          }))
      : [],
    bids: out,
    forfeited: forfeited.toString(),
    settledBy,
  };
}
