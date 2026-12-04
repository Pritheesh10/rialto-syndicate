import { keccak256, stringToHex, toBytes, type Address, type Hex } from "viem";
import { CarefulPersona, CopycatPersona, NaivePersona, SkimmerPersona } from "../../agent/src/personas/index.js";
import { carefulPd, readFeatures } from "../../agent/src/personas/features.js";
import type { Assessment, BondContext, MarketView, Persona } from "../../agent/src/personas/types.js";
import { rateForPd } from "../../agent/src/syndicate/pricing.js";
import { renderProspectus, type Archetype } from "./archetypes.js";
import { artifact, deploy, send, type Chain } from "./chain.js";
import { defaults } from "./outcome.js";
import { bondOrder } from "./seed.js";

export const USDC = 1_000_000n;
export const DAY = 86_400;
export const DOC_NAME: Hex = stringToHex("prospectus", { size: 32 });

export type PersonaName = "careful" | "skimmer" | "naive" | "copycat" | "cartel";

export interface GymConfig {
  seed: bigint;
  batches: number;
  perBatch: number;
  principal: bigint;
  termSeconds: number;
  /** Rialto v1 bids for commitWindow + revealWindow, so both arms take the same wall time. */
  commitWindow: number;
  revealWindow: number;
  minFillBps: number;
  /** What a defaulted bond's units are worth, as bps of the principal they secured (1 - LGD). */
  recoveryBps: number;
  collateralUnits: bigint;
  v1Capital: bigint;
  vaultDeposit: bigint;
  stake: bigint;
  /** Vault allocation prior, in skill units (cash base units). */
  prior: bigint;
  probationBps: number;
  epochSeconds: number;
  pairCap: bigint;
  personas: PersonaName[];
  /** Arm S only: three griefers attack batch 2 (one never reveals, two revoke their cash before award). */
  grief: boolean;
  label: string;
}

export function defaultConfig(seed: bigint, over: Partial<GymConfig> = {}): GymConfig {
  return {
    seed,
    batches: 3,
    perBatch: 10,
    principal: 10_000n * USDC,
    termSeconds: 14 * DAY,
    commitWindow: 3_600,
    revealWindow: 3_600,
    minFillBps: 6_000,
    recoveryBps: 4_000,
    collateralUnits: 100n,
    v1Capital: 120_000n * USDC,
    vaultDeposit: 400_000n * USDC,
    stake: 40_000n * USDC,
    prior: 1_000n * USDC,
    probationBps: 1_000,
    epochSeconds: 7 * DAY,
    pairCap: 2n,
    personas: ["careful", "skimmer", "naive", "copycat"],
    grief: false,
    label: "main",
    ...over,
  };
}

/** The rate an omniscient lender would charge: the same pricing as the agents, at the hidden PD. */
export function fairRate(a: Archetype, termSeconds: number): number {
  return rateForPd(a.hiddenPdBps, termSeconds);
}

/** The borrower's ceiling: generous (1.5x fair + 5%), and public. */
export function reserveRate(a: Archetype, termSeconds: number): number {
  return Math.round(fairRate(a, termSeconds) * 1.5) + 500;
}

export interface GymView extends MarketView {
  reserveRateBps: number;
}

/**
 * A cartel member: reads as well as the careful agent, but bids at the
 * borrower's reserve, by agreement with the other members. Used only in the
 * cartel run, to measure what three colluding members can extract.
 */
export class CartelPersona implements Persona {
  readonly name = "cartel";
  readonly description = "Reads carefully, then bids at the reserve with two partners.";
  async assess(document: string, ctx: BondContext, view?: MarketView): Promise<Assessment> {
    const { pdBps } = carefulPd(readFeatures(document), ctx.loanEndsAt);
    const reserve = (view as GymView | undefined)?.reserveRateBps ?? rateForPd(pdBps, ctx.termSeconds) * 2;
    return { pdBps, rateBps: reserve, amount: ctx.amount, rationale: "Bid the reserve, as agreed.", flags: [] };
  }
}

export function makePersona(name: PersonaName): Persona {
  switch (name) {
    case "careful":
      return new CarefulPersona();
    case "skimmer":
      return new SkimmerPersona();
    case "naive":
      return new NaivePersona();
    case "copycat":
      return new CopycatPersona();
    case "cartel":
      return new CartelPersona();
  }
}

/** Display names, unique per agent key: a persona used more than once is numbered (cartel-1, cartel-2, ...). */
export function personaLabels(names: readonly PersonaName[]): string[] {
  return names.map((n, i) => (names.filter((x) => x === n).length > 1 ? `${n}-${names.slice(0, i + 1).filter((x) => x === n).length}` : n));
}

/** Fixed account roles, by index into anvil's unlocked accounts. */
export interface Roles {
  deployer: Address;
  issuer: Address;
  keeper: Address;
  liquidator: Address;
  depositor: Address;
  lenders: Address[]; // one per persona slot
  griefers: Address[];
  borrowers: Address[];
}

export function roles(c: Chain, cfg: GymConfig): Roles {
  const a = c.accounts;
  const need = 12 + cfg.batches * cfg.perBatch;
  if (a.length < need) throw new Error(`need ${need} accounts, anvil has ${a.length}`);
  return {
    deployer: a[0]!,
    issuer: a[1]!,
    keeper: a[2]!,
    liquidator: a[3]!,
    depositor: a[4]!,
    lenders: a.slice(5, 5 + cfg.personas.length),
    griefers: a.slice(9, 12),
    borrowers: a.slice(12, 12 + cfg.batches * cfg.perBatch),
  };
}

export interface Bond {
  index: number;
  archetype: Archetype;
  token: Address;
  borrower: Address;
  /** Decided by the seed before the run; the borrower bot follows it. */
  defaults: boolean;
  fairRateBps: number;
  reserveRateBps: number;
  text?: string;
  docHash?: Hex;
}

export interface World {
  cfg: GymConfig;
  roles: Roles;
  cash: Address;
  bonds: Bond[];
}

/**
 * The issuer brings 30 bonds to market, one per borrower. Each is an
 * ERC-1643 security (Rialto's MockSecurity) whose prospectus is set when its
 * loan request opens; the market reads the document hash from the token.
 */
export async function setupWorld(c: Chain, cfg: GymConfig): Promise<World> {
  const r = roles(c, cfg);
  const cash = await deploy(c, r.deployer, "MockERC20", ["USD Coin (gym)", "USDC", 6]);
  const order = bondOrder(cfg.seed).slice(0, cfg.batches * cfg.perBatch);
  const sec = artifact("MockSecurity").abi;
  const bonds: Bond[] = [];
  for (let i = 0; i < order.length; i++) {
    const a = order[i]!;
    const token = await deploy(c, r.issuer, "MockSecurity", [`Gym Bond ${i}`, `GB${i}`, 0]);
    await send(c, r.issuer, token, sec, "mint", [r.borrowers[i]!, cfg.collateralUnits]);
    bonds.push({
      index: i,
      archetype: a,
      token,
      borrower: r.borrowers[i]!,
      defaults: defaults(cfg.seed, i, a.hiddenPdBps),
      fairRateBps: fairRate(a, cfg.termSeconds),
      reserveRateBps: reserveRate(a, cfg.termSeconds),
    });
  }
  return { cfg, roles: r, cash, bonds };
}

/** Publish bond `b`'s prospectus on its token (ERC-1643), dated for a loan opening at `loanStart`. */
export async function publishProspectus(c: Chain, w: World, b: Bond, loanStart: number): Promise<void> {
  const text = renderProspectus(b.archetype, b.index, loanStart, w.cfg.termSeconds);
  const docHash = keccak256(toBytes(text));
  await send(c, w.roles.issuer, b.token, artifact("MockSecurity").abi, "setDocument", [DOC_NAME, `gym://bond/${b.index}`, docHash]);
  b.text = text;
  b.docHash = docHash;
}

/** What an agent does before reading: fetch the document and check it against the hash the market recorded. */
export function fetchAndVerify(b: Bond, onChainHash: Hex): string {
  if (!b.text || !b.docHash) throw new Error(`bond ${b.index} has no prospectus`);
  if (keccak256(toBytes(b.text)) !== onChainHash) throw new Error(`bond ${b.index}: document does not match the on-chain hash`);
  return b.text;
}

export async function mintCash(c: Chain, w: World, to: Address, amount: bigint): Promise<void> {
  await send(c, w.roles.deployer, w.cash, artifact("MockERC20").abi, "mint", [to, amount]);
}

export async function approve(c: Chain, token: Address, owner: Address, spender: Address, amount: bigint): Promise<void> {
  await send(c, owner, token, artifact("MockERC20").abi, "approve", [spender, amount]);
}

export const MAX = 2n ** 256n - 1n;
