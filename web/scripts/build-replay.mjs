#!/usr/bin/env node
/**
 * Compacts one Credit Gym run into the replay the Syndicate pages show when no
 * testnet addresses are configured.
 *
 *   node scripts/build-replay.mjs            (seed 1, from ../gym/results)
 *   node scripts/build-replay.mjs 2          (another seed)
 *
 * Every figure comes from the gym's own JSON, which the gym read back from the
 * chain. Nothing is invented here: amounts are converted from 6-decimal units
 * to USDC and fields the pages do not use are dropped.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const results = join(here, "..", "..", "gym", "results");
const seed = process.argv[2] ?? "1";
const out = join(here, "..", "lib", "syndicate", "replay", "data.json");

const read = (f) => JSON.parse(readFileSync(join(results, f), "utf8"));
const usdc = (s) => Number(BigInt(s)) / 1e6;

const S = read(`main-seed${seed}-syndicate.json`);
const R = read(`main-seed${seed}-rialto-v1.json`);
const summary = read("summary.json");

const loans = S.loans.map((l) => ({
  id: Number(l.requestId),
  bond: l.bond,
  batch: l.batch,
  archetype: l.archetype,
  hiddenPdBps: l.hiddenPdBps,
  fairRateBps: l.fairRateBps,
  reserveRateBps: l.reserveRateBps,
  rateBps: l.rateBps,
  funded: l.funded,
  fundedAmount: usdc(l.fundedAmount),
  defaulted: l.defaulted,
  settledBy: l.settledBy,
  forfeited: usdc(l.forfeited),
  positions: l.positions.map((p) => ({ persona: p.persona, principal: usdc(p.principal), repay: usdc(p.repay), pnl: usdc(p.pnl) })),
  bids: l.bids.map((b) => ({
    persona: b.persona,
    rateBps: b.rateBps,
    pdBps: b.pdBps,
    amount: usdc(b.amount),
    state: b.state,
    commitHash: b.commitHash ?? null,
    opinionHash: b.opinionHash ?? null,
  })),
}));

const v1 = R.loans.map((l) => ({
  bond: l.bond,
  archetype: l.archetype,
  funded: l.funded,
  rateBps: l.rateBps,
  fairRateBps: l.fairRateBps,
  defaulted: l.defaulted,
  winner: l.positions[0]?.persona ?? null,
  pnl: l.positions.reduce((s, p) => s + usdc(p.pnl), 0),
}));

const epochs = S.epochs.map((e) => ({
  epoch: e.epoch,
  time: e.time,
  nav: usdc(e.nav),
  sharePrice: e.sharePrice,
  allocation: Object.fromEntries(Object.entries(e.allocation).map(([k, v]) => [k, usdc(v)])),
  skill: Object.fromEntries(Object.entries(e.skill).map(([k, v]) => [k, usdc(v)])),
}));

const scores = S.scores.map((s) => ({
  persona: s.persona,
  skill: usdc(s.skill),
  pnl: usdc(s.pnl),
  loans: s.loans,
  penalties: s.penalties,
  meanBrier: s.meanBrierBps2 / 1e8,
}));

const v = S.vault;
const vault = {
  deposit: usdc(v.deposit),
  finalNav: usdc(v.finalNav),
  depositorPnl: usdc(v.depositorPnl),
  stakesLost: usdc(v.stakesLost),
  feesEarned: usdc(v.feesEarned),
  pocketClaims: usdc(v.pocketClaims),
  pockets: v.pockets.map((p) => ({
    id: p.id,
    loanId: Number(p.loanId),
    bond: p.bond,
    persona: p.persona,
    units: Number(p.units),
    holderLoss: usdc(p.holderLoss),
    stakeSlashed: usdc(p.stakeSlashed),
    recovered: usdc(p.recovered),
    holderRecovered: usdc(p.holderRecovered),
    stakeRestored: usdc(p.stakeRestored),
  })),
};

const c = S.config;
const data = {
  source: { kind: "credit-gym", seed, commitment: S.seedCommitment, label: S.label, generated: summary.startedAt },
  config: {
    principal: usdc(c.principal),
    termDays: Number(c.termSeconds) / 86400,
    minFillBps: c.minFillBps,
    recoveryBps: c.recoveryBps,
    vaultDeposit: usdc(c.vaultDeposit),
    stake: usdc(c.stake),
    epochDays: Number(c.epochSeconds) / 86400,
    personas: c.personas,
    batches: c.batches,
    perBatch: c.perBatch,
  },
  checks: S.checks,
  loans,
  v1,
  epochs,
  scores,
  vault,
  summary: { commitments: summary.commitments, seconds: summary.seconds, runs: summary.runs },
};

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(data));
console.log(`replay: seed ${seed}, ${loans.length} loans, ${epochs.length} epochs, ${vault.pockets.length} pockets -> ${out}`);
