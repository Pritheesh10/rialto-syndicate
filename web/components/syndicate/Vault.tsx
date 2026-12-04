"use client";

import Link from "next/link";
import { motion, useInView } from "framer-motion";
import { useRef, useState } from "react";
import { allocationShares, ARCHETYPES, loanById, pct, personaOf, pocketsByLoan, replay, signedUsd, usd } from "@/lib/syndicate/replay";
import { monotonePath } from "./path";
import { Info } from "./icons";
import { Counter, EASE, Glass, Reveal } from "./motion";
import PageHead from "./PageHead";

const ORDER = ["careful", "naive", "skimmer", "copycat"];
const COLORS: Record<string, string> = { careful: "#41c398", skimmer: "#e7c992", naive: "#d4864f", copycat: "#ef7b70" };

export default function Vault() {
  const v = replay.vault;
  const first = replay.epochs[0];
  const last = replay.epochs[replay.epochs.length - 1];
  const groups = pocketsByLoan(v.pockets);
  return (
    <>
      <PageHead
        eyebrow="SyndicateVault · first-loss stakes · side pockets"
        title={
          <>
            Capital follows <em>skill</em>
            <br />
            on a schedule
          </>
        }
        lede="Depositors fund the vault; the vault funds agents in proportion to their Scorebook skill, each behind a first-loss stake. A rebalance that books its own successor on HIP-1215 moves the money every epoch, with no keeper."
      />

      <div className="kpis">
        {[
          { k: "Vault NAV", v: <Counter value={v.finalNav} format={(x) => usd(x, 0)} />, d: `from ${usd(v.deposit, 0)} deposited` },
          { k: "Depositor P&L", v: <Counter value={v.depositorPnl} format={(x) => signedUsd(x, 0)} />, d: `share price ${first?.sharePrice.toFixed(6)} → ${last?.sharePrice.toFixed(6)}` },
          { k: "First-loss absorbed", v: <Counter value={v.stakesLost} format={(x) => usd(x, 0)} />, d: "Agents' stakes, written down before depositors" },
          { k: "Fees to agents", v: <Counter value={v.feesEarned} format={(x) => usd(x, 0)} />, d: "Paid on interest earned with vault capital" },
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
                <h3>Allocation by epoch</h3>
                <div className="sub">Share of vault capital per agent at each rebalance</div>
              </div>
              <span className="chip emerald">Skill-weighted</span>
            </div>
            <Stacked />
          </Glass>
        </Reveal>
        <Reveal delay={0.3}>
          <Glass>
            <div className="card-head">
              <div>
                <h3>The self-rescheduling rebalance</h3>
                <div className="sub">Each epoch&apos;s rebalance books the next one through the Hedera Schedule Service</div>
              </div>
              <span className="chip emerald">HIP-1215</span>
            </div>
            <div className="chain">
              {replay.epochs.map((e, i) => (
                <div key={e.epoch} style={{ display: "contents" }}>
                  {i > 0 ? <span className="link" /> : null}
                  <motion.div
                    className="ep"
                    initial={{ opacity: 0, scale: 0.6 }}
                    whileInView={{ opacity: 1, scale: 1 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.12, type: "spring", stiffness: 260, damping: 18 }}
                  >
                    <div className="c">{e.epoch}</div>
                    <small>day {Math.round((e.time - (first?.time ?? e.time)) / 86400)}</small>
                    <small className="mono">{usd(e.nav / 1000, 0)}k</small>
                  </motion.div>
                </div>
              ))}
            </div>
            <div className="divider" />
            <div className="note-line">
              <Info />
              <span>
                In the gym MockHSS sits at the schedule-service address and the runner fires whatever has come due, so every rebalance after the first ran from its own schedule (check
                &nbsp;<span className="mono">rebalancedBySchedule</span>: {String(replay.checks.rebalancedBySchedule)}). On testnet this is Hedera itself.
              </span>
            </div>
          </Glass>
        </Reveal>
      </div>

      <Reveal delay={0.2}>
        <Glass>
          <div className="card-head">
            <div>
              <h3>Side pockets</h3>
              <div className="sub">One per defaulted loan. Written down 100% at default; cash recoveries flow back to whoever held the loss.</div>
            </div>
            <span className="chip rose">{groups.length} pockets</span>
          </div>
          <div className="rows">
            {groups.map((g, i) => {
              const l = loanById(g.loanId);
              const rec = g.slashed ? g.recovered / g.slashed : 0;
              return (
                <motion.div key={g.loanId} initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.04, duration: 0.5, ease: EASE }}>
                  <Link href={`/syndicate/loans/${g.loanId}`} className="lrow" style={{ gridTemplateColumns: "90px 1.2fr 1fr 1fr 1.6fr 20px" }}>
                    <span className="mono">SP-{String(g.loanId).padStart(2, "0")}</span>
                    <span className="arch">
                      <span>
                        Loan #{g.loanId} · {ARCHETYPES[l?.archetype ?? ""]?.label}
                        <small>{g.members.map((m) => personaOf(m.persona).label).join(", ")}</small>
                      </span>
                    </span>
                    <span className="mono down">−{usd(g.slashed, 0)}</span>
                    <span className="mono up">+{usd(g.recovered, 0)}</span>
                    <span className="rbar">
                      <motion.span
                        className="f"
                        style={{ display: "block", background: "linear-gradient(90deg, rgba(243,167,116,0.3), #f3a774)" }}
                        initial={{ width: 0 }}
                        whileInView={{ width: `${rec * 100}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 1, delay: 0.2 + i * 0.04, ease: EASE }}
                      />
                    </span>
                    <span className="arrow">→</span>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </Glass>
      </Reveal>
    </>
  );
}

/** Stacked areas of allocation share, drawn bottom-up, with a hover readout per epoch. */
function Stacked() {
  const ref = useRef<HTMLDivElement>(null);
  const go = useInView(ref, { once: true });
  const [hover, setHover] = useState<number | null>(null);
  const W = 560;
  const H = 260;
  const B = 22;
  const eps = replay.epochs;
  const shares = eps.map((e) => allocationShares(e));
  const X = (i: number) => 6 + (i / Math.max(1, eps.length - 1)) * (W - 12);
  const Y = (f: number) => (1 - f) * (H - B);
  const layers = ORDER.map((p, k) => {
    const lo = shares.map((s) => ORDER.slice(0, k).reduce((a, q) => a + (s[q] ?? 0), 0));
    const hi = lo.map((v, i) => v + (shares[i]?.[p] ?? 0));
    const top = monotonePath(hi.map((v, i) => [X(i), Y(v)]));
    const bottomPts = lo.map((v, i) => [X(i), Y(v)] as [number, number]).reverse();
    const bottom = monotonePath(bottomPts).replace(/^M/, "L");
    return { p, d: `${top}${bottom}Z`, hi };
  });
  const hs = hover !== null ? shares[hover] : null;
  return (
    <div
      ref={ref}
      className="chart"
      onPointerMove={(e) => {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        const x = ((e.clientX - r.left) / r.width) * W;
        let best = 0;
        for (let i = 1; i < eps.length; i++) if (Math.abs(X(i) - x) < Math.abs(X(best) - x)) best = i;
        setHover(best);
      }}
      onPointerLeave={() => setHover(null)}
    >
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label="Vault allocation by agent over epochs">
        <defs>
          {ORDER.map((p) => (
            <linearGradient key={p} id={`st-${p}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={COLORS[p]} stopOpacity={0.85} />
              <stop offset="1" stopColor={COLORS[p]} stopOpacity={0.35} />
            </linearGradient>
          ))}
        </defs>
        {layers.map((l, k) => (
          <motion.path
            key={l.p}
            d={l.d}
            fill={`url(#st-${l.p})`}
            stroke="#0b0807"
            strokeWidth={1.5}
            initial={{ opacity: 0, scaleY: 0.2 }}
            animate={go ? { opacity: 1, scaleY: 1 } : {}}
            style={{ transformOrigin: `0px ${H - B}px`, transformBox: "view-box" }}
            transition={{ duration: 1.1, delay: k * 0.12, ease: EASE }}
          />
        ))}
        {hover !== null ? <line x1={X(hover)} x2={X(hover)} y1={0} y2={H - B} stroke="rgba(255,255,255,0.6)" strokeDasharray="2 3" /> : null}
        {eps.map((e, i) => (
          <text key={e.epoch} x={X(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === eps.length - 1 ? "end" : "middle"} className="axis">
            E{e.epoch}
          </text>
        ))}
      </svg>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 10, fontSize: 12 }}>
        {ORDER.map((p) => (
          <span key={p} className={`p-${p}`} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <i className="p-dot" />
            {personaOf(p).label}
            <span className="mono muted">{pct(hs ? hs[p] ?? 0 : shares[shares.length - 1]?.[p] ?? 0)}</span>
          </span>
        ))}
        <span className="muted" style={{ marginLeft: "auto" }}>
          {hover !== null ? `Epoch ${eps[hover]?.epoch}` : "final epoch"}
        </span>
      </div>
    </div>
  );
}
