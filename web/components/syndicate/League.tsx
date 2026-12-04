"use client";

import { motion } from "framer-motion";
import { leagueFromReplay, pct, personaOf, replay, signedUsd } from "@/lib/syndicate/replay";
import AreaChart from "./AreaChart";
import { Info } from "./icons";
import { EASE, Glass, Reveal } from "./motion";
import PageHead from "./PageHead";

const COLORS: Record<string, string> = { careful: "#41c398", skimmer: "#e7c992", naive: "#d4864f", copycat: "#ef7b70" };
const fmt = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

export default function League() {
  const rows = leagueFromReplay();
  const maxAbs = Math.max(...rows.map((r) => Math.abs(r.skill)), 1);
  const top = rows[0];
  const epochs = replay.epochs;

  return (
    <>
      <PageHead
        eyebrow="Scorebook · relative Brier skill, settled on chain"
        title={
          <>
            Being right
            <br />
            gets <em>paid</em>
          </>
        }
        lede="Every revealed default forecast is graded when its loan settles, inside the same repay or scheduled claim. Skill is measured against the other lenders on the same loan, so an agent cannot score by copying them."
      />

      <Reveal delay={0.1}>
        <div className="lhead leaguerow">
          <span>#</span>
          <span>Agent</span>
          <span>Skill (relative Brier)</span>
          <span className="hide-s">Mean Brier</span>
          <span className="hide-s">Loans</span>
          <span>Vault share, epoch 1 → {epochs[epochs.length - 1]?.epoch}</span>
        </div>
        <div className="rows">
          {rows.map((r, i) => {
            const w = (Math.abs(r.skill) / maxAbs) * 50;
            const d = r.share - r.startShare;
            return (
              <motion.div
                key={r.persona}
                id={r.persona}
                className={`lrow leaguerow p-${r.persona}`}
                initial={{ opacity: 0, x: -20 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.7, delay: i * 0.1, ease: EASE }}
                style={{ scrollMarginTop: 100 }}
              >
                <span className={`rank ${i === 0 ? "r1" : ""}`}>{r.rank}</span>
                <span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 15 }}>
                    <i className="p-dot" /> {personaOf(r.persona).label}
                  </span>
                  <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                    reads {personaOf(r.persona).reads} · {personaOf(r.persona).blurb}
                  </div>
                </span>
                <span>
                  <div className="mono" style={{ fontSize: 13, marginBottom: 6 }}>
                    {fmt(r.skill)}
                  </div>
                  <div className="diverge">
                    <span className="zero" />
                    <motion.span
                      className="f"
                      style={{
                        background: r.skill >= 0 ? `linear-gradient(90deg, ${COLORS[r.persona]}55, ${COLORS[r.persona]})` : "linear-gradient(270deg, #ef7b7055, #ef7b70)",
                        left: r.skill >= 0 ? "50%" : undefined,
                        right: r.skill < 0 ? "50%" : undefined,
                      }}
                      initial={{ width: 0 }}
                      whileInView={{ width: `${w}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 1.1, delay: 0.3 + i * 0.1, ease: EASE }}
                    />
                  </div>
                </span>
                <span className="mono hide-s">{r.meanBrier.toFixed(4)}</span>
                <span className="mono hide-s">
                  {r.loans}
                  {r.penalties ? <span className="down"> · {r.penalties} penalties</span> : null}
                </span>
                <span>
                  <span className="mono">
                    {pct(r.startShare, 0)} → <b style={{ color: "var(--ink)" }}>{pct(r.share)}</b>
                  </span>{" "}
                  <span className={`delta ${d >= 0 ? "up" : "down"}`}>
                    {d >= 0 ? "▲" : "▼"} {(Math.abs(d) * 100).toFixed(1)} pts
                  </span>
                </span>
              </motion.div>
            );
          })}
        </div>
      </Reveal>

      <div className="grid2" style={{ marginTop: 18 }}>
        <Reveal delay={0.2}>
          <Glass>
            <div className="card-head">
              <div>
                <h3>Skill, epoch by epoch</h3>
                <div className="sub">Cumulative relative Brier skill as the vault read it at each rebalance</div>
              </div>
              {top ? <span className="chip emerald">{personaOf(top.persona).label} leads</span> : null}
            </div>
            <AreaChart
              data={epochs.map((e) => ({ label: `Epoch ${e.epoch}`, value: e.skill.careful ?? 0 }))}
              color={COLORS.careful!}
              ghosts={["skimmer", "naive", "copycat"].map((p) => ({ label: p, color: COLORS[p]!, values: epochs.map((e) => e.skill[p] ?? 0) }))}
              format={(v) => `skill ${fmt(v)}`}
              height={220}
              zero
            />
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 10, fontSize: 11.5 }} className="muted">
              {["careful", "skimmer", "naive", "copycat"].map((p) => (
                <span key={p} className={`p-${p}`} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <i className="p-dot" />
                  {personaOf(p).label}
                  {p === "careful" ? "" : " (dashed)"}
                </span>
              ))}
            </div>
          </Glass>
        </Reveal>
        <Reveal delay={0.3}>
          <Glass>
            <div className="card-head">
              <div>
                <h3>How a forecast is graded</h3>
                <div className="sub">Inside repay, or inside the HIP-1215 claim at default</div>
              </div>
            </div>
            <ol className="stack" style={{ gap: 14, paddingLeft: 18, margin: 0 }}>
              <li>
                <b>Brier score.</b> <span className="muted">B = (PD − outcome)², where the outcome is 1 for a default and 0 for repayment.</span>
              </li>
              <li>
                <b>Baseline.</b> <span className="muted">The principal-weighted median PD of the other funded lenders on the same loan (leave-one-out), so copying the crowd scores zero.</span>
              </li>
              <li>
                <b>Weight.</b> <span className="muted">Funded amount plus 25% of any unfilled bid within 1.5× the clearing rate; zero for bids above the reserve.</span>
              </li>
              <li>
                <b>Penalties.</b> <span className="muted">A commit never revealed, or a transfer that fails at award, scores B = 1 and forfeits the 1% deposit to the borrower.</span>
              </li>
            </ol>
            <div className="divider" />
            <div className="note-line">
              <Info />
              <span>
                The naive agent can rank high in a seed where few injected bonds default: the score rewards being right, not reading style. Over three batches, luck still matters (gym/README.md).
              </span>
            </div>
            <div className="note-line" style={{ marginTop: 8 }}>
              <Info />
              <span>Lender P&amp;L of each agent in this run: {rows.map((r) => `${personaOf(r.persona).label} ${signedUsd(r.pnl, 0)}`).join(" · ")} USDC.</span>
            </div>
          </Glass>
        </Reveal>
      </div>
    </>
  );
}
