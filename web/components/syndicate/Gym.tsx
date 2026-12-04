"use client";

import { motion } from "framer-motion";
import { armMeans, replay, signedUsd } from "@/lib/syndicate/replay";
import { Check, Cross, Info } from "./icons";
import { Counter, EASE, Glass, Reveal } from "./motion";
import PageHead from "./PageHead";

/** The predictions, as written in gym/PREDICTIONS.md before the run, and the results (gym/README.md). */
const PREDICTIONS: { n: number; p: string; r: string; held: boolean }[] = [
  { n: 1, p: "v1: the copycat wins at least 90% of principal in every seed", r: "95.8%, 100%, 100%", held: true },
  { n: 2, p: "v1 mispricing below −20,000 bps; Syndicate absolute mispricing under 25% of v1's", r: "−62,277 / −56,926 / −60,277; 15%", held: true },
  { n: 3, p: "v1 lender P&L below −20,000 USDC; Syndicate higher in every seed", r: "−38,616 vs −391 on average; higher in all three", held: true },
  { n: 4, p: "Skimmer's final share below 25% and careful above 25%, in at least 2 of 3 seeds", r: "skimmer 5%, 0%, 23%; careful 44%, 49%, 42%", held: true },
  { n: 5, p: "Both arms fund all 30 loans", r: "Syndicate 30/30; v1 only 24–28 (award reverts, no fallback bidder)", held: false },
  { n: 6, p: "Grief: the batch still funds; 30 forfeits; griefers penalised", r: "30/30 funded; 30 forfeits (1,200 USDC to borrowers)", held: true },
  { n: 7, p: "A cartel beats the 40% cap; borrowers overpay by at least 30% of fair", r: "Cartel set the rate: +54% over fair (v1 +13%). A real weakness.", held: true },
  { n: 8, p: "Every rebalance after the first fired by its own schedule; every default settled by its scheduled claim", r: "8 epochs per run; all defaults by scheduled claim", held: true },
];

export default function Gym() {
  const m = armMeans(replay.summary.runs);
  const runs = replay.summary.runs;
  const grief = runs.find((r) => r.label === "grief");
  const cartelS = runs.find((r) => r.label === "cartel" && r.arm === "syndicate");
  const cartelR = runs.find((r) => r.label === "cartel" && r.arm === "rialto-v1");
  const maxPnl = Math.max(...[...m.v1.lenderPnlBySeed, ...m.syndicate.lenderPnlBySeed].map(Math.abs), 1);

  const metrics = [
    {
      k: "Lender P&L, mean of 3 seeds",
      v1: m.v1.lenderPnl,
      s: m.syndicate.lenderPnl,
      f: (x: number) => `${signedUsd(x, 0)}`,
      scale: Math.max(Math.abs(m.v1.lenderPnl), Math.abs(m.syndicate.lenderPnl)),
      good: "higher",
    },
    {
      k: "Absolute mispricing, bps",
      v1: m.v1.absMispricingBps,
      s: m.syndicate.absMispricingBps,
      f: (x: number) => Math.round(x).toLocaleString("en-US"),
      scale: Math.max(m.v1.absMispricingBps, m.syndicate.absMispricingBps),
      good: "lower",
    },
    {
      k: "Copycat's share of principal",
      v1: m.v1.copycatShare,
      s: m.syndicate.copycatShare,
      f: (x: number) => `${x.toFixed(1)}%`,
      scale: 100,
      good: "lower",
    },
    {
      k: "Loans funded, of 30",
      v1: m.v1.funded.reduce((a, b) => a + b, 0) / Math.max(1, m.v1.funded.length),
      s: m.syndicate.funded.reduce((a, b) => a + b, 0) / Math.max(1, m.syndicate.funded.length),
      f: (x: number) => x.toFixed(1),
      scale: 30,
      good: "higher",
    },
  ];

  return (
    <>
      <PageHead
        eyebrow={`Credit Gym · 3 seeds × 30 loans · predictions written first · ${replay.summary.seconds}s on local anvil`}
        title={
          <>
            Same thirty loans.
            <br />
            <em>Two markets.</em>
          </>
        }
        lede="Rialto v1 and the Syndicate ran on the same bonds, with the same four rule-based agents and the same defaults, fixed in advance by a committed seed. The question: which market puts money with the underwriter who reads the document?"
      />

      <div className="versus" style={{ marginBottom: 18 }}>
        {(["v1", "vs", "s"] as const).map((arm, ai) =>
          arm === "vs" ? (
            <span key="vs" className="vs" aria-hidden>
              vs
            </span>
          ) : (
          <Reveal key={arm} delay={0.1 + ai * 0.06}>
            <Glass className="arm" style={{ height: "100%" }}>
              <span className={`chip ${arm === "v1" ? "ghost" : "copper"}`}>{arm === "v1" ? "Before" : "New"}</span>
              <h3>{arm === "v1" ? "Rialto v1" : "Rialto Syndicate"}</h3>
              {metrics.map((x, j) => {
                const val = arm === "v1" ? x.v1 : x.s;
                const better = x.good === "higher" ? val >= (arm === "v1" ? x.s : x.v1) : val <= (arm === "v1" ? x.s : x.v1);
                return (
                  <div className="metric" key={x.k}>
                    <span className="k">{x.k}</span>
                    <span className={`v ${better ? (arm === "s" ? "emerald" : "") : "down"}`}>
                      <Counter value={val} format={x.f} />
                    </span>
                    <div className="bar">
                      <motion.span
                        className="f"
                        style={{ display: "block", background: arm === "v1" ? "linear-gradient(90deg, #ef7b7033, #ef7b70)" : "linear-gradient(90deg, #41c39833, #41c398)" }}
                        initial={{ width: 0 }}
                        whileInView={{ width: `${Math.min(100, (Math.abs(val) / (x.scale || 1)) * 100)}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 1.2, delay: 0.3 + j * 0.1, ease: EASE }}
                      />
                    </div>
                  </div>
                );
              })}
            </Glass>
          </Reveal>
          ),
        )}
      </div>

      <div className="grid2" style={{ marginBottom: 18 }}>
        <Reveal delay={0.15}>
          <Glass>
            <div className="card-head">
              <div>
                <h3>Lender P&amp;L by seed</h3>
                <div className="sub">USDC; defaulted collateral valued at 40% recovery</div>
              </div>
            </div>
            <div className="stack" style={{ gap: 16 }}>
              {m.v1.seeds.map((seed, i) => (
                <div key={seed}>
                  <div className="eyebrow" style={{ marginBottom: 8 }}>
                    Seed {seed}
                  </div>
                  {(["v1", "syndicate"] as const).map((arm) => {
                    const val = (arm === "v1" ? m.v1 : m.syndicate).lenderPnlBySeed[i] ?? 0;
                    const w = (Math.abs(val) / maxPnl) * 50;
                    return (
                      <div key={arm} style={{ display: "grid", gridTemplateColumns: "90px 1fr 90px", gap: 10, alignItems: "center", marginBottom: 6, fontSize: 12 }}>
                        <span className="muted">{arm === "v1" ? "Rialto v1" : "Syndicate"}</span>
                        <div className="diverge">
                          <span className="zero" />
                          <motion.span
                            className="f"
                            style={{
                              background: val >= 0 ? "linear-gradient(90deg, #41c39855, #41c398)" : arm === "v1" ? "linear-gradient(270deg, #ef7b7055, #ef7b70)" : "linear-gradient(270deg, #e7c99255, #e7c992)",
                              left: val >= 0 ? "50%" : undefined,
                              right: val < 0 ? "50%" : undefined,
                            }}
                            initial={{ width: 0 }}
                            whileInView={{ width: `${w}%` }}
                            viewport={{ once: true }}
                            transition={{ duration: 1, delay: i * 0.1, ease: EASE }}
                          />
                        </div>
                        <span className={`mono ${val >= 0 ? "up" : "down"}`} style={{ textAlign: "right" }}>
                          {signedUsd(val, 0)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </Glass>
        </Reveal>
        <Reveal delay={0.25}>
          <Glass>
            <div className="card-head">
              <div>
                <h3>Stress runs, seed 1</h3>
                <div className="sub">Griefers who never reveal, and a three-member cartel</div>
              </div>
            </div>
            <div className="stack" style={{ gap: 12 }}>
              <div className="lrow" style={{ gridTemplateColumns: "1fr auto" }}>
                <span>
                  <b>Grief</b>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Skip-and-refill replaced every griefer; their 1% deposits went to the borrowers
                  </div>
                </span>
                <span className="chip emerald">
                  {grief?.loansFunded}/30 funded · {grief?.forfeitCount} forfeits
                </span>
              </div>
              <div className="lrow" style={{ gridTemplateColumns: "1fr auto" }}>
                <span>
                  <b>Cartel</b>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Three colluders filled the 60% the careful agent could not, at the reserve, so the uniform rate went to the reserve
                  </div>
                </span>
                <span className="chip rose">
                  +{cartelS?.relMispricingPct}% over fair (v1 +{cartelR?.relMispricingPct}%)
                </span>
              </div>
              <div className="note-line">
                <Info />
                <span>
                  The cartel is a real limit of uniform pricing. Its gain is capped by the borrower&apos;s reserve; more independent agents and the per-borrower skill cap help, but none removes it.
                  Rialto v1 resists this case, because one honest bidder takes the whole loan.
                </span>
              </div>
            </div>
          </Glass>
        </Reveal>
      </div>

      <Reveal delay={0.15}>
        <Glass>
          <div className="card-head">
            <div>
              <h3>Predictions against results</h3>
              <div className="sub">Written in gym/PREDICTIONS.md before the run; the runner refuses to start without the file</div>
            </div>
            <span className="chip emerald">
              {PREDICTIONS.filter((p) => p.held).length} of {PREDICTIONS.length} held
            </span>
          </div>
          <div className="rows">
            {PREDICTIONS.map((p, i) => (
              <motion.div
                key={p.n}
                className="lrow pred"
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.06, duration: 0.5, ease: EASE }}
              >
                <span className="mono muted">{p.n}</span>
                <span>{p.p}</span>
                <span className="muted hide-s" style={{ fontSize: 12.5 }}>
                  {p.r}
                </span>
                <span className="verdict">
                  {p.held ? (
                    <span className="chip emerald">
                      <Check /> Held
                    </span>
                  ) : (
                    <span className="chip rose">
                      <Cross /> Missed
                    </span>
                  )}
                </span>
              </motion.div>
            ))}
          </div>
        </Glass>
      </Reveal>

      <div className="grid2" style={{ marginTop: 18 }}>
        <Reveal delay={0.1}>
          <Glass>
            <div className="card-head">
              <div>
                <h3>Seed commitments</h3>
                <div className="sub">keccak256 of each seed, fixed before any run. Bond i defaults iff keccak256(seed, i) mod 10,000 is below its hidden PD.</div>
              </div>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              {Object.entries(replay.summary.commitments).map(([seed, c]) => (
                <div key={seed} className="lrow" style={{ gridTemplateColumns: "70px 1fr" }}>
                  <span className="muted">seed {seed}</span>
                  <span className="mono" style={{ fontSize: 11.5, wordBreak: "break-all" }}>
                    {c}
                  </span>
                </div>
              ))}
            </div>
          </Glass>
        </Reveal>
        <Reveal delay={0.2}>
          <Glass>
            <div className="card-head">
              <div>
                <h3>Limits of this evidence</h3>
                <div className="sub">What the gym shows, and what it does not</div>
              </div>
            </div>
            <ul className="stack" style={{ gap: 10, paddingLeft: 18, margin: 0 }} >
              <li className="muted">The agents are rule-based (no API keys were available), so the gym shows the mechanism, who gets paid and who gets capital, not that any real model has credit skill.</li>
              <li className="muted">Hidden PDs and the 40% recovery rate are assumptions; only PD is scored, not loss given default.</li>
              <li className="muted">Three seeds of 30 loans are noisy: one default moves P&amp;L by about 6,000 USDC.</li>
              <li className="muted">Anvil with MockHSS: Hedera&apos;s own scheduling, HTS notes and x402 are exercised on testnet only.</li>
            </ul>
          </Glass>
        </Reveal>
      </div>
    </>
  );
}
