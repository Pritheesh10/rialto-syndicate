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
 * Every number here comes from the deployed contracts (DEPLOYMENTS.md) or the
 * public mirror node, and every row links to the HashScan page that proves it.
 */

const SCAN = "https://hashscan.io/testnet";
const STATUS = ["Open", "Funded", "Repaid", "Defaulted", "Cancelled"] as const;
const BONDS = (process.env.NEXT_PUBLIC_BOND_ADDRESSES ?? "0x2B9131E72C78921Eaf22b567Fd1B5d2bc66406dd")
  .split(",")
  .map((s) => s.trim())
  .filter(isConfigured);

const usd = (v: bigint) => (Number(v) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 });
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;

type Loan = { id: bigint; request: SRequest; commits: CommitRow[] };
type Topic = { id: string; messages: number; last?: string };
type Snapshot = {
  loans: Loan[];
  league: LeagueRow[];
  vault: VaultView | null;
  collections: { bond: Address; token: Address | null }[];
  topics: Topic[];
  at: Date;
};

async function topicInfo(id: string): Promise<Topic> {
  if (!id) return { id, messages: 0 };
  const r = await fetch(`${MIRROR}/topics/${id}/messages?order=desc&limit=1`);
  if (!r.ok) return { id, messages: 0 };
  const j = (await r.json()) as { messages?: { sequence_number: number; consensus_timestamp: string }[] };
  const m = j.messages?.[0];
  return { id, messages: m?.sequence_number ?? 0, last: m?.consensus_timestamp };
}

async function load(): Promise<Snapshot> {
  const c = createPublicClient({ chain: hederaTestnet, transport: http() });
  const reads = c as unknown as Parameters<typeof readLeague>[0];
  const { market, scorebook, vault, notes } = SYNDICATE;

  const recent = isConfigured(market) ? await readRecentRequests(reads, market, 20) : [];
  const loans = await Promise.all(
    recent.map(async ({ id, request }) => ({ id, request, commits: commitRows(await readCommitments(reads, market as Address, id)) })),
  );
  const league = isConfigured(scorebook) ? await readLeague(reads, scorebook) : [];
  const v = isConfigured(vault) && isConfigured(scorebook) ? await readVault(reads, vault, scorebook).catch(() => null) : null;
  const collections = isConfigured(notes)
    ? await Promise.all(
        BONDS.map(async (bond) => {
          const t = (await c.readContract({ address: notes, abi: noteRegistryAbi, functionName: "collectionOf", args: [bond] })) as Address;
          return { bond: bond as Address, token: /^0x0{40}$/.test(t) ? null : t };
        }),
      )
    : [];
  const topicIds = [SYNDICATE.opinionTopic, SYNDICATE.noteBoardTopic, process.env.NEXT_PUBLIC_GYM_SEED_TOPIC_ID ?? ""].filter(Boolean);
  const topics = await Promise.all(topicIds.map(topicInfo));
  return { loans, league, vault: v, collections, topics, at: new Date() };
}

export default function Live() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = () =>
      load()
        .then((s) => alive && (setSnap(s), setErr(null)))
        .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)));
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
        eyebrow="Hedera testnet · chain 296 · read live, no replay"
        title={
          <>
            On the network,
            <br />
            <em>right now</em>
          </>
        }
        lede="Every other page replays the Credit Gym. This one reads the deployed Syndicate contracts and the mirror node directly, refreshing every 20 seconds. Each row links to HashScan."
      />

      {!configured ? (
        <Glass style={{ padding: 24 }}>
          Set the <code>NEXT_PUBLIC_*</code> addresses from DEPLOYMENTS.md in <code>web/.env.local</code> to read the live contracts.
        </Glass>
      ) : null}
      {err ? (
        <Glass style={{ padding: 16, marginBottom: 16 }}>
          <span className="chip rose">RPC error</span> {err}
        </Glass>
      ) : null}
      {configured && !snap && !err ? <p style={{ opacity: 0.7 }}>Reading Hedera testnet…</p> : null}

      {snap ? (
        <div style={{ display: "grid", gap: 20 }}>
          <Reveal>
            <Glass style={{ padding: 24 }}>
              <h2 style={{ marginTop: 0 }}>Contracts</h2>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {(
                  [
                    ["SyndicateMarket", SYNDICATE.market],
                    ["Scorebook", SYNDICATE.scorebook],
                    ["SyndicateVault", SYNDICATE.vault],
                    ["NoteRegistry", SYNDICATE.notes],
                  ] as const
                ).map(([n, a]) => (
                  <a key={n} className="chip copper" href={`${SCAN}/contract/${a}`} target="_blank" rel="noreferrer">
                    {n} {short(a)}
                  </a>
                ))}
                {snap.topics.map((t) => (
                  <a key={t.id} className="chip gold" href={`${SCAN}/topic/${t.id}`} target="_blank" rel="noreferrer">
                    HCS {t.id} · {t.messages} msgs
                  </a>
                ))}
              </div>
              <p style={{ opacity: 0.6, marginBottom: 0 }}>Read at {snap.at.toLocaleTimeString()}</p>
            </Glass>
          </Reveal>

          <Reveal delay={0.05}>
            <Glass style={{ padding: 24 }}>
              <h2 style={{ marginTop: 0 }}>Loans ({snap.loans.length})</h2>
              {snap.loans.length === 0 ? <p>No requests yet.</p> : null}
              {snap.loans.map(({ id, request: r, commits }) => (
                <div key={String(id)} style={{ borderTop: "1px solid rgba(255,255,255,0.08)", padding: "12px 0" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "baseline" }}>
                    <strong>#{String(id)}</strong>
                    <span className={`chip ${r.status === 2 ? "emerald" : r.status === 3 ? "rose" : "gold"}`}>{STATUS[r.status] ?? r.status}</span>
                    <span>
                      {usd(r.funded)} / {usd(r.principal)} funded
                    </span>
                    <span>reserve {pct(r.reserveRateBps)}</span>
                    {r.clearingRateBps ? <span>clearing {pct(r.clearingRateBps)}</span> : null}
                    <a href={`${SCAN}/account/${r.borrower}`} target="_blank" rel="noreferrer" style={{ opacity: 0.7 }}>
                      borrower {short(r.borrower)}
                    </a>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                    {commits.map((c) => (
                      <span key={c.idx} className={`chip ${c.state === "revealed" ? "emerald" : c.state === "sealed" ? "gold" : "rose"}`}>
                        {short(c.member)} · {c.state}
                        {c.rateBps !== undefined ? ` · ${pct(c.rateBps)} · PD ${pct(c.pdBps ?? 0)}` : ""}
                        {c.filled > 0n ? ` · filled ${usd(c.filled)}` : ""}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </Glass>
          </Reveal>

          <Reveal delay={0.1}>
            <Glass style={{ padding: 24 }}>
              <h2 style={{ marginTop: 0 }}>Scorebook league (on chain)</h2>
              {snap.league.length === 0 ? <p>No loans scored yet.</p> : null}
              {snap.league.map((l) => (
                <div key={l.member} style={{ display: "flex", flexWrap: "wrap", gap: 16, padding: "6px 0" }}>
                  <span>#{l.rank}</span>
                  <a href={`${SCAN}/account/${l.member}`} target="_blank" rel="noreferrer">
                    {short(l.member)}
                  </a>
                  <span>skill {usd(l.skill)}</span>
                  <span>loans {l.loans}</span>
                  <span>mean Brier {l.meanBrier === null ? "—" : l.meanBrier.toFixed(4)}</span>
                  <span>P&amp;L {usd(l.pnl)}</span>
                </div>
              ))}
            </Glass>
          </Reveal>

          <Reveal delay={0.15}>
            <Glass style={{ padding: 24 }}>
              <h2 style={{ marginTop: 0 }}>Vault</h2>
              {snap.vault ? (
                <>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                    <span>NAV {usd(snap.vault.nav)}</span>
                    <span>idle {usd(snap.vault.idle)}</span>
                    <span>outstanding {usd(snap.vault.outstanding)}</span>
                    <span>stakes {usd(snap.vault.totalStakes)}</span>
                    <span>epoch {String(snap.vault.epoch)}</span>
                    <span>next rebalance {new Date(Number(snap.vault.nextEpoch) * 1000).toLocaleString()}</span>
                  </div>
                  {snap.vault.agents.map((a) => (
                    <div key={a.key} style={{ display: "flex", flexWrap: "wrap", gap: 16, padding: "6px 0" }}>
                      <span>{short(a.key)}</span>
                      <span>stake {usd(a.stake)}</span>
                      <span>allocation {usd(a.allocation)}</span>
                      <span>share {(a.share * 100).toFixed(1)}%</span>
                      <span>skill {usd(a.skill)}</span>
                    </div>
                  ))}
                  {snap.vault.pockets.map((p) => (
                    <div key={p.id} style={{ padding: "6px 0" }}>
                      Side pocket {p.id}: loan #{String(p.loanId)}, loss {usd(p.holderLoss + p.stakeSlashed)}, recovered {p.recoveredPct}%
                    </div>
                  ))}
                </>
              ) : (
                <p>Vault not readable.</p>
              )}
            </Glass>
          </Reveal>

          <Reveal delay={0.2}>
            <Glass style={{ padding: 24 }}>
              <h2 style={{ marginTop: 0 }}>HTS note collections</h2>
              {snap.collections.map((c) => (
                <div key={c.bond} style={{ padding: "6px 0" }}>
                  Bond{" "}
                  <a href={`${SCAN}/contract/${c.bond}`} target="_blank" rel="noreferrer">
                    {short(c.bond)}
                  </a>{" "}
                  →{" "}
                  {c.token ? (
                    <a href={`${SCAN}/token/${c.token}`} target="_blank" rel="noreferrer">
                      note token {short(c.token)}
                    </a>
                  ) : (
                    "no collection yet"
                  )}
                </div>
              ))}
            </Glass>
          </Reveal>
        </div>
      ) : null}
    </>
  );
}
