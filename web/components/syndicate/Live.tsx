"use client";

import { useEffect, useState } from "react";
import { createPublicClient, http, type Address } from "viem";
import { hederaTestnet, MIRROR } from "@/lib/chain";
import {
  SYNDICATE,
  isConfigured,
  noteRegistryAbi,
  readCommitments,
  readLeague,
  readRecentRequests,
  readVault,
  commitRows,
  type CommitRow,
  type LeagueRow,
  type SRequest,
  type VaultView,
} from "@/lib/syndicate";
import { Glass, Reveal } from "./motion";
import PageHead from "./PageHead";

/**
 * The one page that reads Hedera testnet instead of the Credit Gym replay.
 * Every number here is read from the deployed contracts (DEPLOYMENTS.md) or the
 * public mirror node at page load and every 20 seconds; nothing is stored or
 * invented client-side. Every row links to the HashScan page that proves it.
 */

const SCAN = "https://hashscan.io/testnet";
const STATUS = ["Open", "Funded", "Repaid", "Defaulted", "Cancelled"] as const;
const STATUS_CHIP = ["gold", "copper", "emerald", "rose", ""] as const;
const BONDS = (process.env.NEXT_PUBLIC_BOND_ADDRESSES ?? "0x2B9131E72C78921Eaf22b567Fd1B5d2bc66406dd")
  .split(",")
  .map((s) => s.trim())
  .filter(isConfigured);
const FAST_VAULT = process.env.NEXT_PUBLIC_FAST_VAULT_ADDRESS || "0x8d548854627170079DBAbf454dc821dd59CDB516";
/** First fast vault: deployed with prior 0 and booked its rebalance at exactly nextEpoch, so the
 *  network's call reverted TooEarly. Kept on the page as the record of that fault; see DEPLOYMENTS.md. */
const FAST_VAULT_V1 = process.env.NEXT_PUBLIC_FAST_VAULT_V1_ADDRESS || "0xFed8aEE6152F198664bd2fF91baCc549867ba4b4";
/** Notes stack (6 Dec): same market bytecode, the fixed NoteRegistry, agents lending from their own keys. */
const NOTES_MARKET = (process.env.NEXT_PUBLIC_NOTES_MARKET_ADDRESS || "0x96268Ff47D9E82B7F27e973f34a94AECA88512a8") as Address;
const NOTES_REGISTRY = (process.env.NEXT_PUBLIC_NOTES_REGISTRY_ADDRESS || "0x87AFE1987708dEA743B3866E358D5dD1ceC12EA8") as Address;
const NOTE_BOARD = process.env.NEXT_PUBLIC_NOTE_BOARD_TOPIC_ID || "0.0.11763246";
const SEED_TOPIC = process.env.NEXT_PUBLIC_GYM_SEED_TOPIC_ID || "0.0.11762233";

/** Public agent addresses and the persona each one runs, e.g. "careful:0x…,skimmer:0x…". */
const LABELS: Record<string, string> = Object.fromEntries(
  (process.env.NEXT_PUBLIC_AGENT_LABELS || "careful:0x1Aff272CCB09003218b2262922A8F0A134944b51,skimmer:0xf752F3674e878289aDF65f0890938284100cECA2,naive:0x12E66bF9E266599AA038C6b4F263Ee8e53057035,careful (v1 vault):0x9C7876BF4ecEAb01eD279Ad38F31965d242FD4d9,skimmer (v1 vault):0x599b64C6D741d5fe9EaAf9Be6B163F8361b42063,naive (v1 vault):0x0B6B666fd1F9A0202F8083f08DDA1a846CEab284,agent A (5 Dec):0x53B97A763511588D2f7b0B70b4CF9f2801Be2638,agent B (5 Dec):0xB34942d8E363a6DBBD81dc0E884292C967f40A36,agent C (5 Dec):0x3Abc558a2A2d5F4B7fCe69F160760c42341FcCBb")
    .split(",")
    .map((p) => p.split(":"))
    .filter((p) => p.length === 2 && isConfigured(p[1]!.trim()))
    .map(([name, addr]) => [addr!.trim().toLowerCase(), name!.trim()]),
);

const usd = (v: bigint) => (Number(v) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const who = (a: string) => LABELS[a.toLowerCase()] ?? short(a);
const pctBps = (bps: number) => `${(bps / 100).toFixed(2)}%`;
const secs = (s: bigint) => (s >= 86_400n ? `${Number(s) / 86_400} d` : s >= 3_600n ? `${Number(s) / 3_600} h` : `${s} s`);

/** Interest over the loan's own term, as a share of principal: readable for 90-second test loans and 14-day loans alike. */
function termInterest(r: SRequest): string {
  if (r.funded === 0n || r.repayTotal === 0n) return "—";
  const bps = Number(((r.repayTotal - r.funded) * 1_000_000n) / r.funded) / 100;
  return `${bps.toFixed(2)}% over ${secs(r.term)}`;
}
const ago = (ts?: string) => (ts ? new Date(Number(ts.split(".")[0]) * 1000).toLocaleString() : "—");

type Loan = { id: bigint; request: SRequest; commits: CommitRow[] };
type Topic = { id: string; label: string; messages: number; last?: string };
type Collection = { bond: Address; token: Address | null; registry: string };
type Snapshot = {
  loans: Loan[];
  league: LeagueRow[];
  vaults: { label: string; address: Address; view: VaultView | null; hbar: bigint }[];
  collections: Collection[];
  topics: Topic[];
  notePositions: NotePosition[];
  at: Date;
};

type NotePosition = {
  id: bigint;
  status: number;
  idx: number;
  lender: string;
  filled: bigint;
  token: Address | null;
  serial: bigint;
  holder: string;
};

async function topicInfo(id: string, label: string): Promise<Topic> {
  const r = await fetch(`${MIRROR}/topics/${id}/messages?order=desc&limit=1`);
  if (!r.ok) return { id, label, messages: 0 };
  const j = (await r.json()) as { messages?: { sequence_number: number; consensus_timestamp: string }[] };
  const m = j.messages?.[0];
  return { id, label, messages: m?.sequence_number ?? 0, last: m?.consensus_timestamp };
}

/** Hashio serves reads from the mirror node and now and then answers 5xx or a bare revert: retry each read. */
async function retry<T>(f: () => Promise<T>, tries = 4): Promise<T> {
  for (let k = 0; ; k++) {
    try {
      return await f();
    } catch (e) {
      if (k + 1 >= tries) throw e;
      await new Promise((r) => setTimeout(r, 1_500 * (k + 1)));
    }
  }
}

async function load(): Promise<Snapshot> {
  const c = createPublicClient({ chain: hederaTestnet, transport: http(undefined, { retryCount: 3 }) });
  const reads = {
    readContract: (a: Parameters<typeof c.readContract>[0]) => retry(() => c.readContract(a)),
    multicall: (a: Parameters<typeof c.multicall>[0]) => retry(() => c.multicall(a)),
  } as unknown as Parameters<typeof readLeague>[0];
  const { market, scorebook, vault, notes } = SYNDICATE;

  const recent = isConfigured(market) ? await readRecentRequests(reads, market, 25) : [];
  const loans = await Promise.all(
    recent.map(async ({ id, request }) => ({ id, request, commits: commitRows(await readCommitments(reads, market as Address, id)) })),
  );
  const league = isConfigured(scorebook) ? await readLeague(reads, scorebook) : [];

  const vaultList = [
    { label: "Fast-clock vault (3-minute epoch, for watching HIP-1215 recurse)", address: FAST_VAULT },
    { label: "Production vault (1-day epoch)", address: vault as string },
    { label: "Retired fast vault v1 (prior 0; its scheduled call reverted TooEarly)", address: FAST_VAULT_V1 },
  ].filter((v) => isConfigured(v.address)) as { label: string; address: Address }[];
  const vaults = await Promise.all(
    vaultList.map(async (v) => ({
      ...v,
      view: isConfigured(scorebook) ? await readVault(reads, v.address, scorebook).catch(() => null) : null,
      hbar: await c.getBalance({ address: v.address }).catch(() => 0n),
    })),
  );

  const collections: Collection[] = isConfigured(notes)
    ? await Promise.all(
        BONDS.map(async (bond) => {
          const t = (await retry(() => c.readContract({ address: notes, abi: noteRegistryAbi, functionName: "collectionOf", args: [bond] }))) as Address;
          return { bond: bond as Address, token: /^0x0{40}$/.test(t) ? null : t, registry: "first registry (no notes minted: 128-byte metadata bug)" };
        }),
      )
    : [];

  if (isConfigured(NOTES_REGISTRY)) {
    for (const bond of BONDS) {
      const t = (await retry(() =>
        c.readContract({ address: NOTES_REGISTRY, abi: noteRegistryAbi, functionName: "collectionOf", args: [bond as Address] }),
      )) as Address;
      collections.push({ bond: bond as Address, token: /^0x0{40}$/.test(t) ? null : t, registry: "notes stack" });
    }
  }

  const notePositions: NotePosition[] = [];
  if (isConfigured(NOTES_MARKET) && isConfigured(NOTES_REGISTRY)) {
    for (const { id, request } of await readRecentRequests(reads, NOTES_MARKET, 10)) {
      const cs = await readCommitments(reads, NOTES_MARKET, id);
      for (const [idx, cm] of cs.entries()) {
        if (cm.filled === 0n) continue;
        const [token, serial] = (await retry(() =>
          c.readContract({ address: NOTES_REGISTRY, abi: noteRegistryAbi, functionName: "noteOf", args: [id, BigInt(idx)] }),
        )) as [Address, bigint];
        const holder = (await retry(() =>
          c.readContract({ address: NOTES_REGISTRY, abi: noteRegistryAbi, functionName: "holderOf", args: [id, BigInt(idx)] }),
        )) as Address;
        notePositions.push({
          id, status: request.status, idx, lender: cm.member, filled: cm.filled,
          token: /^0x0{40}$/.test(token) ? null : token, serial: BigInt(serial), holder,
        });
      }
    }
  }

  const topicIds: [string, string][] = (
    [
      [SYNDICATE.opinionTopic, "Agent opinions (published at reveal)"],
      [SEED_TOPIC, "Credit Gym seed commitments"],
      [SYNDICATE.noteBoardTopic || NOTE_BOARD, "Note board (DvP offers)"],
    ] as [string, string][]
  ).filter(([id]) => !!id);
  const topics = await Promise.all(topicIds.map(([id, label]) => topicInfo(id, label)));
  return { loans, league, vaults, collections, topics, notePositions, at: new Date() };
}

const tokenId = (a: string) => `0.0.${BigInt(a).toString()}`;

export default function Live() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = () =>
      load()
        .then((s) => alive && (setSnap(s), setErr(null)))
        .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message.split("\n")[0]! : String(e)));
    tick();
    const t = setInterval(tick, 20_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const configured = isConfigured(SYNDICATE.market);

  return (
    <>
      <PageHead
        eyebrow="Hedera testnet · chain 296 · read live from the contracts"
        title={
          <>
            On the network,
            <br />
            <em>right now</em>
          </>
        }
        lede="Everything on this page is read straight from the deployed Syndicate contracts and the Hedera mirror node, refreshed every 20 seconds. Nothing is replayed or stored. Each address links to HashScan, where you can check it yourself."
      />

      {!configured ? (
        <Glass className="live-card">
          Set the <code>NEXT_PUBLIC_*</code> addresses from DEPLOYMENTS.md in <code>web/.env.local</code> to read the live contracts.
        </Glass>
      ) : null}
      {err ? (
        <Glass className="live-card" style={{ marginBottom: 16 }}>
          <span className="chip rose">Testnet RPC hiccup</span> The latest read failed ({err}); retrying in 5 s.
          {snap ? <> Showing the last good read, from {snap.at.toLocaleTimeString()}.</> : null}
        </Glass>
      ) : null}
      {configured && !snap && !err ? <p style={{ color: "var(--ink-2)" }}>Reading Hedera testnet…</p> : null}

      {snap ? (
        <div className="live-grid">
          <Reveal>
            <Glass className="live-card">
              <h2>Contracts and topics</h2>
              <p className="sub">Read at {snap.at.toLocaleTimeString()}.</p>
              <div className="live-chips">
                {(
                  [
                    ["SyndicateMarket", SYNDICATE.market],
                    ["Scorebook", SYNDICATE.scorebook],
                    ["NoteRegistry", SYNDICATE.notes],
                    ["Notes-stack market", NOTES_MARKET],
                    ["Notes-stack NoteRegistry", NOTES_REGISTRY],
                    ...snap.vaults.map((v) => [v.address === FAST_VAULT ? "Fast-clock vault" : v.address === FAST_VAULT_V1 ? "Fast vault v1 (retired)" : "Production vault", v.address] as const),
                  ] as const
                ).map(([n, a]) => (
                  <a key={n} className="chip copper" href={`${SCAN}/contract/${a}`} target="_blank" rel="noreferrer">
                    {n} {short(a)} ↗
                  </a>
                ))}
              </div>
              <table className="live-table" style={{ marginTop: 16 }}>
                <thead>
                  <tr>
                    <th>HCS topic</th>
                    <th>Purpose</th>
                    <th>Messages</th>
                    <th>Latest</th>
                  </tr>
                </thead>
                <tbody>
                  {snap.topics.map((t) => (
                    <tr key={t.id}>
                      <td className="num">
                        <a href={`${SCAN}/topic/${t.id}`} target="_blank" rel="noreferrer">
                          {t.id} ↗
                        </a>
                      </td>
                      <td>{t.label}</td>
                      <td className="num">{t.messages}</td>
                      <td>{ago(t.last)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Glass>
          </Reveal>

          <Reveal delay={0.05}>
            <Glass className="live-card">
              <h2>Loans ({snap.loans.length})</h2>
              <p className="sub">
                Newest first. Each lender&apos;s rate and default forecast stay sealed until reveal; the clearing rate is set at award. Test loans run for
                seconds, so interest is shown over the loan&apos;s own term.
              </p>
              {snap.loans.length === 0 ? <p>No requests yet.</p> : null}
              <table className="live-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Status</th>
                    <th>Funded / asked (dUSD)</th>
                    <th>Interest</th>
                    <th>Lenders: state · forecast · filled</th>
                  </tr>
                </thead>
                <tbody>
                  {snap.loans.map(({ id, request: r, commits }) => (
                    <tr key={String(id)}>
                      <td className="num">#{String(id)}</td>
                      <td>
                        <span className={`chip ${STATUS_CHIP[r.status] ?? ""}`}>{STATUS[r.status] ?? r.status}</span>
                      </td>
                      <td className="num">
                        {usd(r.funded)} / {usd(r.principal)}
                      </td>
                      <td className="num">{termInterest(r)}</td>
                      <td>
                        {commits.length === 0 ? <span style={{ color: "var(--muted)" }}>no bids</span> : null}
                        {commits.map((c) => (
                          <div key={c.idx} style={{ whiteSpace: "nowrap" }}>
                            <a href={`${SCAN}/account/${c.member}`} target="_blank" rel="noreferrer">
                              {who(c.member)}
                            </a>{" "}
                            · {c.state}
                            {c.pdBps !== undefined ? ` · PD ${pctBps(c.pdBps)}` : ""}
                            {c.filled > 0n ? ` · ${usd(c.filled)}` : ""}
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Glass>
          </Reveal>

          <Reveal delay={0.1}>
            <Glass className="live-card">
              <h2>Scorebook</h2>
              <p className="sub">
                Graded by the contract inside <code>repay</code> or the network&apos;s scheduled <code>claim</code>. Skill is relative Brier against the other funded
                lenders on the same loan, in dUSD of principal at risk.
              </p>
              {snap.league.length === 0 ? <p>No loans scored yet.</p> : null}
              <table className="live-table">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Agent</th>
                    <th>Skill</th>
                    <th>Loans scored</th>
                    <th>Mean Brier</th>
                    <th>Realised P&amp;L (dUSD)</th>
                  </tr>
                </thead>
                <tbody>
                  {snap.league.map((l) => (
                    <tr key={l.member}>
                      <td className="num">{l.rank}</td>
                      <td>
                        <a href={`${SCAN}/account/${l.member}`} target="_blank" rel="noreferrer">
                          {who(l.member)}
                        </a>
                      </td>
                      <td className="num">{usd(l.skill)}</td>
                      <td className="num">{l.loans}</td>
                      <td className="num">{l.meanBrier === null ? "—" : l.meanBrier.toFixed(4)}</td>
                      <td className="num">{usd(l.pnl)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Glass>
          </Reveal>

          {snap.vaults.map((v, i) => (
            <Reveal key={v.address} delay={0.15 + i * 0.03}>
              <Glass className="live-card">
                <h2>{v.label}</h2>
                <p className="sub">
                  <a href={`${SCAN}/contract/${v.address}`} target="_blank" rel="noreferrer" style={{ color: "var(--copper-hi)" }}>
                    {v.address} ↗
                  </a>
                </p>
                {v.view ? (
                  <>
                    <div className="live-kpis">
                      <div className="live-kpi">
                        <small>NAV (dUSD)</small>
                        <b>{usd(v.view.nav)}</b>
                      </div>
                      <div className="live-kpi">
                        <small>Lent out</small>
                        <b>{usd(v.view.outstanding)}</b>
                      </div>
                      <div className="live-kpi">
                        <small>First-loss stakes</small>
                        <b>{usd(v.view.totalStakes)}</b>
                      </div>
                      <div className="live-kpi">
                        <small>Epoch</small>
                        <b>{String(v.view.epoch)}</b>
                      </div>
                      <div className="live-kpi">
                        <small>Next rebalance</small>
                        <b style={{ fontSize: 14 }}>{new Date(Number(v.view.nextEpoch) * 1000).toLocaleTimeString()}</b>
                      </div>
                      <div className="live-kpi">
                        <small>HBAR for schedules</small>
                        <b>{(Number(v.hbar) / 1e18).toFixed(2)}</b>
                      </div>
                    </div>
                    {v.view.agents.length ? (
                      <table className="live-table">
                        <thead>
                          <tr>
                            <th>Agent</th>
                            <th>Stake</th>
                            <th>Allocation</th>
                            <th>Share</th>
                            <th>Skill</th>
                          </tr>
                        </thead>
                        <tbody>
                          {v.view.agents.map((a) => (
                            <tr key={a.key}>
                              <td>
                                <a href={`${SCAN}/account/${a.key}`} target="_blank" rel="noreferrer">
                                  {who(a.key)}
                                </a>
                              </td>
                              <td className="num">{usd(a.stake)}</td>
                              <td className="num">{usd(a.allocation)}</td>
                              <td className="num">{(a.share * 100).toFixed(1)}%</td>
                              <td className="num">{usd(a.skill)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <p style={{ color: "var(--ink-2)" }}>No agents registered with this vault.</p>
                    )}
                    {v.view.pockets.map((p) => (
                      <p key={p.id} className="live-note">
                        Side pocket {p.id}: loan #{String(p.loanId)}, loss {usd(p.holderLoss + p.stakeSlashed)} dUSD, recovered {p.recoveredPct}%.
                      </p>
                    ))}
                  </>
                ) : (
                  <p>Vault not readable right now.</p>
                )}
              </Glass>
            </Reveal>
          ))}

          <Reveal delay={0.25}>
            <Glass className="live-card">
              <h2>HTS loan notes</h2>
              <p className="sub">One NFT collection per bond. NoteRegistry holds the KYC and supply keys, so a note only reaches an account the bond itself accepts.</p>
              <table className="live-table">
                <thead>
                  <tr>
                    <th>Bond (ATS)</th>
                    <th>Note collection (HTS)</th>
                    <th>Registry</th>
                  </tr>
                </thead>
                <tbody>
                  {snap.collections.map((c) => (
                    <tr key={c.bond + c.registry}>
                      <td className="num">
                        <a href={`${SCAN}/contract/${c.bond}`} target="_blank" rel="noreferrer">
                          {short(c.bond)} ↗
                        </a>
                      </td>
                      <td className="num">
                        {c.token ? (
                          <a href={`${SCAN}/token/${tokenId(c.token)}`} target="_blank" rel="noreferrer">
                            {tokenId(c.token)} ↗
                          </a>
                        ) : (
                          "not created yet"
                        )}
                      </td>
                      <td>{c.registry}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h3 style={{ marginTop: 22 }}>Notes on the notes-stack market</h3>
              <p className="sub">
                One note per funded position. When the current holder is not the lender, the note was sold, and repayment or a default claim now pays the holder.
                Sales settle by ScheduleCreate (seller) and ScheduleSign (buyer), so both legs move together; offers are posted to the note board topic.
              </p>
              <table className="live-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Status</th>
                    <th>Position · lender</th>
                    <th>Filled (dUSD)</th>
                    <th>Note</th>
                    <th>Holder now</th>
                  </tr>
                </thead>
                <tbody>
                  {snap.notePositions.length === 0 ? (
                    <tr>
                      <td colSpan={6}>No funded positions yet.</td>
                    </tr>
                  ) : (
                    snap.notePositions.map((n) => {
                      const zero = /^0x0{40}$/.test(n.holder);
                      const sold = !zero && n.holder.toLowerCase() !== n.lender.toLowerCase();
                      return (
                        <tr key={`${n.id}-${n.idx}`}>
                          <td className="num">#{n.id.toString()}</td>
                          <td>
                            <span className={`chip ${STATUS_CHIP[n.status] ?? ""}`}>{STATUS[n.status] ?? n.status}</span>
                          </td>
                          <td>
                            {n.idx} · {who(n.lender)}
                          </td>
                          <td className="num">{usd(n.filled)}</td>
                          <td className="num">
                            {n.token && n.serial > 0n ? (
                              <a href={`${SCAN}/token/${tokenId(n.token)}/${n.serial}`} target="_blank" rel="noreferrer">
                                {tokenId(n.token)} #{n.serial.toString()} ↗
                              </a>
                            ) : (
                              "none"
                            )}
                          </td>
                          <td>
                            {zero ? (
                              n.serial > 0n ? (
                                <span title="Minted, but the lender's account was not associated at award, so the note stayed in the registry and the position pays the lender">
                                  kept in registry; pays the lender
                                </span>
                              ) : (
                                "no note; pays the lender"
                              )
                            ) : sold ? (
                              <span className="chip emerald">sold to {who(n.holder)}</span>
                            ) : (
                              who(n.holder)
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </Glass>
          </Reveal>
        </div>
      ) : null}
    </>
  );
}
