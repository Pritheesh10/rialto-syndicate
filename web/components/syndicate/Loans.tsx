"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useState } from "react";
import { ARCHETYPES, bpsPct, loanView, personaOf, replay, signedUsd, usd } from "@/lib/syndicate/replay";
import { Arrow } from "./icons";
import { Counter, EASE, Glass, Reveal } from "./motion";
import PageHead from "./PageHead";

const COLORS: Record<string, string> = { careful: "#41c398", skimmer: "#e7c992", naive: "#d4864f", copycat: "#ef7b70" };
const KINDS = ["all", ...Object.keys(ARCHETYPES)] as const;

export default function Loans() {
  const [kind, setKind] = useState<string>("all");
  const loans = useMemo(() => replay.loans.map((l) => loanView(l)), []);
  const shown = kind === "all" ? loans : loans.filter((l) => l.archetype === kind);
  const funded = loans.filter((l) => l.funded);
  const defaults = funded.filter((l) => l.defaulted).length;
  const syn = replay.summary.runs.find((r) => r.arm === "syndicate" && r.label === "main" && r.seed === replay.source.seed);

  return (
    <>
      <PageHead
        eyebrow={`Credit Gym replay · seed ${replay.source.seed} · ${replay.config.batches} batches of ${replay.config.perBatch}`}
        title={
          <>
            Thirty loans, <em>sealed</em>
            <br />
            and cleared at one rate
          </>
        }
        lede="Every loan below was bid with sealed commits, cleared at one uniform rate with no member above 40%, and settled by repayment or by a claim the network fired on schedule."
      />

      <div className="kpis">
        <Reveal delay={0.05}>
          <Glass className="kpi">
            <div className="eyebrow">Funded</div>
            <div className="v">
              <Counter value={funded.length} format={(v) => Math.round(v).toString()} />
              <span className="faint" style={{ fontSize: 22 }}> / {loans.length}</span>
            </div>
            <div className="d">Skip-and-refill left no loan unfunded</div>
          </Glass>
        </Reveal>
        <Reveal delay={0.12}>
          <Glass className="kpi">
            <div className="eyebrow">Defaults</div>
            <div className="v">
              <Counter value={defaults} format={(v) => Math.round(v).toString()} />
            </div>
            <div className="d">Fixed in advance by the committed seed</div>
          </Glass>
        </Reveal>
        <Reveal delay={0.19}>
          <Glass className="kpi">
            <div className="eyebrow">Rate vs fair</div>
            <div className="v">
              <Counter value={syn?.relMispricingPct ?? 0} format={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`} />
            </div>
            <div className="d">Principal-weighted; v1 sold the same risk {Math.abs(replay.summary.runs.find((r) => r.arm === "rialto-v1" && r.seed === replay.source.seed)?.relMispricingPct ?? 0)}% too cheap</div>
          </Glass>
        </Reveal>
        <Reveal delay={0.26}>
          <Glass className="kpi">
            <div className="eyebrow">Lender P&amp;L</div>
            <div className="v">
              <Counter value={funded.reduce((s, l) => s + l.lenderPnl, 0)} format={(v) => signedUsd(v, 0)} />
            </div>
            <div className="d">Defaulted collateral valued at {replay.config.recoveryBps / 100}% recovery</div>
          </Glass>
        </Reveal>
      </div>

      <Reveal delay={0.3}>
        <div className="filters" role="tablist" aria-label="Filter by archetype" style={{ marginBottom: 16 }}>
          {KINDS.map((k) => (
            <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>
              {kind === k ? <motion.span layoutId="filter-slug" className="slug" transition={{ type: "spring", stiffness: 420, damping: 34 }} /> : null}
              {k === "all" ? "All" : ARCHETYPES[k]?.label}
            </button>
          ))}
        </div>
      </Reveal>

      <Reveal delay={0.36}>
        <div className="lhead loanrow">
          <span>Loan</span>
          <span>Archetype</span>
          <span className="hide-s">Rate inside the reserve · fair ▏</span>
          <span>Rate</span>
          <span className="hide-s">Members</span>
          <span>Outcome</span>
          <span />
        </div>
        <motion.div className="rows" layout>
          <AnimatePresence mode="popLayout" initial={false}>
            {shown.map((l, i) => (
              <motion.div
                key={l.id}
                layout
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.45, delay: Math.min(i, 12) * 0.025, ease: EASE }}
              >
                <Link href={`/syndicate/loans/${l.id}`} className="lrow loanrow">
                  <span className="idnum">#{String(l.id).padStart(2, "0")}</span>
                  <span className="arch">
                    <span>
                      {ARCHETYPES[l.archetype]?.label}
                      <small>{ARCHETYPES[l.archetype]?.note}</small>
                    </span>
                  </span>
                  <span className="hide-s">
                    <span className="rbar" title={`clearing ${bpsPct(l.rateBps)} · fair ${bpsPct(l.fairRateBps)} · reserve ${bpsPct(l.reserveRateBps)}`}>
                      <motion.span
                        className="f"
                        style={{ background: "linear-gradient(90deg, rgba(231,201,146,0.25), #e7c992)", display: "block" }}
                        initial={{ width: 0 }}
                        whileInView={{ width: `${Math.min(1, l.rateBps / l.reserveRateBps) * 100}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 1, ease: EASE }}
                      />
                      <span className="m" style={{ left: `${(l.fairRateBps / l.reserveRateBps) * 100}%` }} />
                    </span>
                  </span>
                  <span className="mono">{bpsPct(l.rateBps)}</span>
                  <span className="members hide-s">
                    {l.positions.map((p) => (
                      <span key={p.persona} style={{ background: COLORS[p.persona] }} title={`${personaOf(p.persona).label} · ${usd(p.principal, 0)}`}>
                        {personaOf(p.persona).label[0]}
                      </span>
                    ))}
                  </span>
                  <span>{l.defaulted ? <span className="chip rose">Defaulted · claimed</span> : <span className="chip emerald">Repaid</span>}</span>
                  <span className="arrow">
                    <Arrow />
                  </span>
                </Link>
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      </Reveal>
    </>
  );
}
