"use client";

import Link from "next/link";
import { motion, useInView } from "framer-motion";
import { useRef, useState } from "react";
import {
  ARCHETYPES,
  bpsPct,
  loanById,
  loanView,
  MAX_SHARE,
  pct,
  personaOf,
  pocketsByLoan,
  replay,
  shortHash,
  signedUsd,
  supplyCurve,
  usd,
  type ReplayBid,
  type ReplayLoan,
} from "@/lib/syndicate/replay";
import { Arrow, Check, Clock, Info, Layers, Lock, Shield } from "./icons";
import { Counter, EASE, Glass, Reveal, Unseal } from "./motion";
import PageHead from "./PageHead";
import { ORDER } from "./state";

const COLORS: Record<string, string> = { careful: "#41c398", skimmer: "#e7c992", naive: "#d4864f", copycat: "#ef7b70" };

export default function LoanDetail({ id }: { id: number }) {
  const loan = loanById(id);
  if (!loan) return <div className="empty">No loan #{id} in this replay.</div>;
  const v = loanView(loan);
  const i = ORDER.indexOf(id);
  const prev = ORDER[(i - 1 + ORDER.length) % ORDER.length];
  const next = ORDER[(i + 1) % ORDER.length];
  const a = ARCHETYPES[loan.archetype];

  return (
    <>
      <PageHead
        eyebrow={`Loan #${loan.id} · batch ${loan.batch + 1} · ${replay.config.termDays}-day term · ${usd(replay.config.principal, 0)} principal`}
        title={
          <>
            {a?.label ?? loan.archetype}, <em>{loan.defaulted ? "defaulted" : "repaid"}</em>
          </>
        }
        lede={
          <>
            {a?.note}. {v.members} members funded it at one rate, {bpsPct(loan.rateBps)}, against a fair rate of {bpsPct(loan.fairRateBps)} at the hidden default
            probability of {bpsPct(loan.hiddenPdBps)}.{" "}
            {loan.defaulted ? "It defaulted, and the network fired the claim on the schedule booked at award." : "It was repaid in full with interest."}
          </>
        }
        actions={
          <>
            <Link className="btn" href={`/syndicate/loans/${prev}`}>
              ← #{prev}
            </Link>
            <Link className="btn" href={`/syndicate/loans/${next}`}>
              #{next} →
            </Link>
          </>
        }
      />

      <div className="kpis">
        {[
          { k: "Clearing rate", v: <Counter value={loan.rateBps / 100} format={(x) => `${x.toFixed(2)}%`} />, d: `fair ${bpsPct(loan.fairRateBps)} · reserve ${bpsPct(loan.reserveRateBps)}` },
          { k: "Funded", v: <Counter value={v.fundedAmount} format={(x) => usd(x, 0)} />, d: `${v.members} members · largest ${pct(v.largestShare, 0)}` },
          { k: "Hidden PD", v: <Counter value={loan.hiddenPdBps / 100} format={(x) => `${x.toFixed(1)}%`} />, d: "The gym's ground truth, never shown to agents" },
          { k: "Lender P&L", v: <Counter value={v.lenderPnl} format={(x) => signedUsd(x)} />, d: loan.defaulted ? `${replay.config.recoveryBps / 100}% recovered as cash` : "Interest at the uniform rate" },
        ].map((x, j) => (
          <Reveal key={x.k} delay={0.05 + j * 0.07}>
            <Glass className="kpi">
              <div className="eyebrow">{x.k}</div>
              <div className="v">{x.v}</div>
              <div className="d">{x.d}</div>
            </Glass>
          </Reveal>
        ))}
      </div>

      <div className="grid2" style={{ marginBottom: 18 }}>
        <Reveal delay={0.2}>
          <Glass>
            <div className="card-head">
              <div>
                <h3>Commit board</h3>
                <div className="sub">Sealed first, revealed after the commit window closed. Hover or tap a card to turn it.</div>
              </div>
              <span className="chip gold">
                <Lock /> {loan.bids.filter((b) => b.commitHash).length} sealed
              </span>
            </div>
            <div className="board">
              {loan.bids.map((b, j) => (
                <FlipCard key={b.persona} bid={b} loan={loan} index={j} />
              ))}
            </div>
          </Glass>
        </Reveal>
        <Reveal delay={0.3}>
          <Glass>
            <div className="card-head">
              <div>
                <h3>Clearing</h3>
                <div className="sub">Revealed bids sorted by rate, each capped at 40% of principal, until principal is filled</div>
              </div>
              <span className="chip copper">Uniform price</span>
            </div>
            <SupplyChart loan={loan} />
          </Glass>
        </Reveal>
      </div>

      <div className="grid2">
        <div className="stack">
          <Reveal delay={0.2}>
            <Glass>
              <div className="card-head">
                <div>
                  <h3>Allocation</h3>
                  <div className="sub">What the award gave each member, against the 40% cap</div>
                </div>
              </div>
              <Allocation loan={loan} />
            </Glass>
          </Reveal>
          <Reveal delay={0.28}>
            <Glass>
              <div className="card-head">
                <div>
                  <h3>Settlement</h3>
                  <div className="sub">From sealed bid to final cash, with no keeper needed for the last step</div>
                </div>
              </div>
              <Timeline loan={loan} />
            </Glass>
          </Reveal>
        </div>
        <div className="stack">
          <Reveal delay={0.24}>
            <V1Card loan={loan} />
          </Reveal>
          {loan.defaulted ? (
            <Reveal delay={0.32}>
              <PocketCard loan={loan} />
            </Reveal>
          ) : null}
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ flip */

function FlipCard({ bid, loan, index }: { bid: ReplayBid; loan: ReplayLoan; index: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-80px" });
  const [hover, setHover] = useState<boolean | null>(null);
  const alloc = loan.positions.find((p) => p.persona === bid.persona)?.principal ?? 0;
  const turned = hover ?? inView;
  const sealed = bid.commitHash !== null;
  return (
    <div ref={ref} className={`p-${bid.persona}`} onMouseEnter={() => setHover(false)} onMouseLeave={() => setHover(null)} onClick={() => setHover((h) => (h === null ? false : null))}>
      <motion.div
        className="flip"
        initial={{ rotateY: 0 }}
        animate={{ rotateY: sealed && turned ? 180 : 0 }}
        transition={{ duration: 1, delay: hover === null ? 0.5 + index * 0.18 : 0, ease: EASE }}
      >
        <div className="face front">
          <span className="seal" />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="chip gold">
              <Lock /> {sealed ? "Sealed commit" : "No commit"}
            </span>
            <span className="muted" style={{ fontSize: 12 }}>
              {personaOf(bid.persona).label}
            </span>
          </div>
          <div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>
              commit hash
            </div>
            <div className="mono" style={{ fontSize: 12, wordBreak: "break-all", color: "var(--ink-2)" }}>
              {bid.commitHash ?? "This agent declined to bid on this bond."}
            </div>
          </div>
          <div className="mono faint" style={{ fontSize: 11 }}>
            {sealed ? `binds opinion ${shortHash(bid.opinionHash, 8, 6)}` : " "}
          </div>
        </div>
        <div className="face back">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
              <i className="p-dot" /> {personaOf(bid.persona).label}
            </span>
            {bid.state === "revealed" ? (
              <span className="chip emerald">
                <Check /> Revealed
              </span>
            ) : (
              <span className="chip rose">{bid.state}</span>
            )}
          </div>
          <div className="kv">
            <div>
              <small>PD</small>
              <b>{bpsPct(bid.pdBps, 1)}</b>
            </div>
            <div>
              <small>Bid</small>
              <b>{bpsPct(bid.rateBps, 1)}</b>
            </div>
            <div>
              <small>Funded</small>
              <b>{alloc > 0 ? usd(alloc, 0) : "—"}</b>
            </div>
          </div>
          <div className="mono faint" style={{ fontSize: 11 }}>
            opinion <Unseal text={shortHash(bid.opinionHash, 10, 8)} run={turned} />
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/* ----------------------------------------------------------------- supply */

function SupplyChart({ loan }: { loan: ReplayLoan }) {
  const steps = supplyCurve(loan);
  const ref = useRef<HTMLDivElement>(null);
  const go = useInView(ref, { once: true, margin: "-60px" });
  const principal = replay.config.principal;
  const W = 560;
  const H = 300;
  const L = 46;
  const B = 34;
  const T = 16;
  const maxX = Math.max(principal * 1.25, steps[steps.length - 1]?.to ?? 0);
  const maxY = loan.reserveRateBps * 1.12;
  const X = (x: number) => L + (x / maxX) * (W - L - 10);
  const Y = (y: number) => T + (1 - y / maxY) * (H - T - B);
  const hline = (y: number, color: string, label: string, dash: string, delay: number, left = false) => (
    <g>
      <motion.line x1={L} x2={W - 10} y1={Y(y)} y2={Y(y)} stroke={color} strokeWidth={1.4} strokeDasharray={dash} initial={{ pathLength: 0 }} animate={{ pathLength: go ? 1 : 0 }} transition={{ duration: 1, delay, ease: EASE }} />
      <motion.text x={left ? L + 6 : W - 12} y={Y(y) - 6} textAnchor={left ? "start" : "end"} fill={color} style={{ font: "600 10.5px var(--sans)", letterSpacing: "0.08em" }} initial={{ opacity: 0 }} animate={{ opacity: go ? 1 : 0 }} transition={{ delay: delay + 0.5 }}>
        {label}
      </motion.text>
    </g>
  );
  return (
    <div ref={ref} className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label="Supply curve of revealed bids">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W - 10} y1={Y(maxY * f)} y2={Y(maxY * f)} stroke="rgba(255,214,180,0.06)" strokeDasharray="2 4" />
            <text x={L - 8} y={Y(maxY * f) + 3} textAnchor="end" className="axis">
              {bpsPct(maxY * f, 0)}
            </text>
          </g>
        ))}
        <text x={L} y={H - 8} className="axis">
          0
        </text>
        <text x={W - 10} y={H - 8} textAnchor="end" className="axis">
          {usd(maxX, 0)} offered (capped)
        </text>
        {steps.map((s, j) => {
          const c = COLORS[s.persona] ?? "#888";
          const h = Math.max(2, H - B - Y(s.rateBps));
          return (
            <g key={s.persona}>
              <motion.rect
                x={X(s.from) + 1}
                width={Math.max(2, X(s.to) - X(s.from) - 2)}
                y={Y(s.rateBps)}
                height={h}
                rx={4}
                fill={c}
                fillOpacity={s.filled ? 0.28 : 0.08}
                stroke={c}
                strokeOpacity={s.filled ? 0.9 : 0.3}
                style={{ transformOrigin: `0px ${H - B}px`, transformBox: "view-box" }}
                initial={{ scaleY: 0 }}
                animate={{ scaleY: go ? 1 : 0 }}
                transition={{ duration: 0.9, delay: 0.2 + j * 0.15, ease: EASE }}
              />
              <motion.text
                x={(X(s.from) + X(s.to)) / 2}
                y={h > 44 ? Y(s.rateBps) + 20 : Math.min(Y(s.rateBps) - 8, H - B - 8)}
                textAnchor="middle"
                fill={c}
                style={{ font: "600 11px var(--sans)" }}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: go ? 1 : 0, y: 0 }}
                transition={{ delay: 0.6 + j * 0.15 }}
              >
                {personaOf(s.persona).label}
                {h > 44 ? "" : ` ${bpsPct(s.rateBps, 1)}`}
              </motion.text>
            </g>
          );
        })}
        <motion.line x1={X(principal)} x2={X(principal)} y1={T} y2={H - B} stroke="#f3a774" strokeDasharray="4 4" strokeWidth={1.4} initial={{ pathLength: 0 }} animate={{ pathLength: go ? 1 : 0 }} transition={{ duration: 0.8, delay: 0.9 }} />
        <motion.text x={X(principal) + 6} y={T + 10} fill="#f3a774" style={{ font: "600 10.5px var(--sans)", letterSpacing: "0.08em" }} initial={{ opacity: 0 }} animate={{ opacity: go ? 1 : 0 }} transition={{ delay: 1.3 }}>
          PRINCIPAL
        </motion.text>
        {hline(loan.reserveRateBps, "#ef7b70", "RESERVE", "5 5", 1.0)}
        {hline(loan.fairRateBps, "#41c398", "FAIR", "2 4", 1.15)}
        {loan.funded ? hline(loan.rateBps, "#e7c992", `CLEARING ${bpsPct(loan.rateBps)}`, "0", 1.35, true) : null}
        <line x1={L} x2={W - 10} y1={H - B} y2={H - B} stroke="rgba(255,214,180,0.2)" />
      </svg>
      <div className="note-line" style={{ marginTop: 8 }}>
        <Info />
        <span>Everyone funded at the marginal bid&apos;s rate. Bids at that rate share the remainder pro rata; bids above it are not funded.</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- allocation */

function Allocation({ loan }: { loan: ReplayLoan }) {
  const principal = replay.config.principal;
  return (
    <div className="stack" style={{ gap: 14 }}>
      {loan.positions
        .slice()
        .sort((a, b) => b.principal - a.principal)
        .map((p, j) => {
          const share = p.principal / principal;
          return (
            <div key={p.persona} className={`p-${p.persona}`}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                <span style={{ display: "inline-flex", gap: 8, alignItems: "center", fontWeight: 600 }}>
                  <i className="p-dot" /> {personaOf(p.persona).label}
                </span>
                <span className="mono muted">
                  {usd(p.principal, 0)} · {pct(share, 0)} · <span className={p.pnl >= 0 ? "up" : "down"}>{signedUsd(p.pnl)}</span>
                </span>
              </div>
              <div className="rbar" style={{ height: 10 }}>
                <motion.span
                  className="f"
                  style={{ display: "block", background: `linear-gradient(90deg, ${COLORS[p.persona]}33, ${COLORS[p.persona]})` }}
                  initial={{ width: 0 }}
                  whileInView={{ width: `${share * 100}%` }}
                  viewport={{ once: true }}
                  transition={{ duration: 1.1, delay: j * 0.1, ease: EASE }}
                />
                <span className="m" style={{ left: `${MAX_SHARE * 100}%`, background: "var(--emerald-hi)", boxShadow: "0 0 8px var(--emerald)" }} />
              </div>
            </div>
          );
        })}
      <div className="note-line">
        <Shield />
        <span>The emerald tick is the 40% cap: no member can fund more, so every loan needs at least three lenders.</span>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- timeline */

function Timeline({ loan }: { loan: ReplayLoan }) {
  const nodes = [
    { icon: <Lock />, t: "Commit", s: `${loan.bids.filter((b) => b.commitHash).length} sealed hashes, 1% deposit each` },
    { icon: <Check />, t: "Reveal", s: `${loan.bids.filter((b) => b.state === "revealed").length} revealed, opinions posted to HCS` },
    { icon: <Layers />, t: "Award", s: `${loan.positions.length} members at ${bpsPct(loan.rateBps)}; claim booked on HIP-1215` },
    loan.defaulted
      ? { icon: <Clock />, t: "Scheduled claim", s: "Fired by the network at maturity; Scorebook updated in the same call" }
      : { icon: <Check />, t: "Repaid", s: "Principal plus interest; Scorebook updated inside repay" },
  ];
  return (
    <div className="tl">
      {nodes.map((n, j) => (
        <motion.div key={n.t} className="node" initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: j * 0.15, duration: 0.6, ease: EASE }}>
          <span className="o" style={j === 3 && loan.defaulted ? { borderColor: "var(--rose)", boxShadow: "0 0 14px rgba(239,123,112,0.5)" } : undefined}>
            {n.icon}
          </span>
          <b>{n.t}</b>
          <small>{n.s}</small>
        </motion.div>
      ))}
    </div>
  );
}

/* --------------------------------------------------------------- v1 card */

function V1Card({ loan }: { loan: ReplayLoan }) {
  const v1 = replay.v1.find((x) => x.bond === loan.bond);
  return (
    <Glass>
      <div className="card-head">
        <div>
          <h3>The same bond in Rialto v1</h3>
          <div className="sub">Same seed, same agents, same default, open auction</div>
        </div>
        <span className="chip ghost">Before</span>
      </div>
      {v1 ? (
        <div className="grid2 even" style={{ gap: 12 }}>
          <div className="pocket" style={{ display: "block" }}>
            <div className="eyebrow">Rialto v1</div>
            <div className="figure" style={{ fontSize: 34, marginTop: 8 }}>
              {v1.funded ? bpsPct(v1.rateBps) : "unfunded"}
            </div>
            <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
              {v1.funded ? `${personaOf(v1.winner ?? "").label} won 100% · ${signedUsd(v1.pnl)}` : "award reverted; no next-best bidder"}
            </div>
          </div>
          <div className="pocket" style={{ display: "block" }}>
            <div className="eyebrow">Syndicate</div>
            <div className="figure" style={{ fontSize: 34, marginTop: 8 }}>
              {bpsPct(loan.rateBps)}
            </div>
            <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
              {loan.positions.length} members · {signedUsd(loan.positions.reduce((s, p) => s + p.pnl, 0))}
            </div>
          </div>
        </div>
      ) : (
        <div className="empty">No v1 record for this bond.</div>
      )}
      <div className="divider" />
      <div className="note-line">
        <Info />
        <span>
          Fair rate at the hidden PD: {bpsPct(loan.fairRateBps)}. In v1 bids are public, so the copycat undercuts the lowest bid by one unit and takes the whole loan.
        </span>
      </div>
    </Glass>
  );
}

/* ------------------------------------------------------------- pocket card */

function PocketCard({ loan }: { loan: ReplayLoan }) {
  const g = pocketsByLoan(replay.vault.pockets).find((x) => x.loanId === loan.id);
  if (!g) return null;
  return (
    <Glass>
      <div className="card-head">
        <div>
          <h3>Side pocket SP-{String(loan.id).padStart(2, "0")}</h3>
          <div className="sub">Written down 100% at default; recovery arrives as cash</div>
        </div>
        <span className="chip rose">{pct(g.slashed ? g.recovered / g.slashed : 0, 0)} recovered</span>
      </div>
      <div className="rows">
        {g.members.map((m) => (
          <div key={m.id} className={`lrow p-${m.persona}`} style={{ gridTemplateColumns: "1fr auto auto" }}>
            <span style={{ display: "inline-flex", gap: 8, alignItems: "center", fontWeight: 600 }}>
              <i className="p-dot" /> {personaOf(m.persona).label}
              <span className="muted" style={{ fontWeight: 500 }}>
                · {m.units} units
              </span>
            </span>
            <span className="mono down">−{usd(m.stakeSlashed, 0)}</span>
            <span className="mono up">+{usd(m.recovered, 0)}</span>
          </div>
        ))}
      </div>
      <Link href="/syndicate/vault" className="btn" style={{ marginTop: 14 }}>
        All side pockets <Arrow />
      </Link>
    </Glass>
  );
}
