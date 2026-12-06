"use client";

import Link from "next/link";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { useEffect, useMemo } from "react";
import {
  ARCHETYPES,
  bpsPct,
  capitalFlows,
  loanById,
  loanView,
  MAX_SHARE,
  pct,
  personaOf,
  pocketsByLoan,
  replay,
  shareSeries,
  shortHash,
  signedUsd,
  usd,
  type ReplayLoan,
} from "@/lib/syndicate/replay";
import AreaChart from "./AreaChart";
import Gauge from "./Gauge";
import { Arrow, ArrowUpRight, Info, Lock, Pause, Play } from "./icons";
import { Counter, EASE, Glass, Reveal, Unseal, useIntro } from "./motion";
import { ORDER, setLoan, setPlaying, step, useReplayState } from "./state";

const COLORS: Record<string, string> = { careful: "#41c398", skimmer: "#e7c992", naive: "#d4864f", copycat: "#ef7b70" };

export default function Desk() {
  const { loanId, playing } = useReplayState();
  const loan = loanById(loanId);
  const { landed } = useIntro();

  // The replay steps through the loans in settlement order.
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => step(1), 3400);
    return () => clearInterval(id);
  }, [playing]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === " " && t?.tagName !== "BUTTON") {
        e.preventDefault();
        setPlaying(!playing);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [playing]);

  return (
    <div className="dash">
      <div className="left">
        <Reveal delay={0.15}>
          <CapitalCurve />
        </Reveal>
        <Reveal delay={0.3}>
          <CapitalFlows loanId={loanId} />
        </Reveal>
      </div>

      <div className="center">
        <Gauge />
        <Reveal delay={0.45}>{loan ? <Swatches loan={loan} /> : null}</Reveal>
      </div>

      <div className="right">
        <Reveal delay={0.2}>{loan ? <Commits loan={loan} /> : null}</Reveal>
        <Reveal delay={0.35}>{loan ? <SidePocket loan={loan} /> : null}</Reveal>
      </div>

      <div className="dock">
        <Reveal delay={0.55} y={40}>
          <Dock loanId={loanId} playing={playing} landed={landed} />
        </Reveal>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- capital-flow curve */

function CapitalCurve() {
  const careful = shareSeries(replay.epochs, "careful");
  const first = careful[0]?.value ?? 0;
  const last = careful[careful.length - 1]?.value ?? 0;
  const ghosts = ["skimmer", "naive", "copycat"].map((p) => ({ label: p, color: COLORS[p]!, values: shareSeries(replay.epochs, p).map((x) => x.value) }));
  return (
    <Glass>
      <div className="card-head">
        <div>
          <h3>Capital-flow curve</h3>
          <div className="sub">Vault allocation by Scorebook skill, epoch by epoch</div>
        </div>
        <span className="chip emerald">Skill-weighted</span>
      </div>
      <div className="eyebrow">Careful agent · vault share</div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, margin: "8px 0 10px" }}>
        <span className="figure">
          <Counter value={last * 100} format={(v) => v.toFixed(1)} />
          <span style={{ fontSize: 24 }}>%</span>
        </span>
        <span className="delta up">▲ {((last - first) * 100).toFixed(1)} pts since epoch 1</span>
      </div>
      <AreaChart
        data={careful.map((p) => ({ label: `Epoch ${p.epoch}`, value: p.value }))}
        color={COLORS.careful!}
        ghosts={ghosts}
        format={(v) => pct(v)}
        height={140}
        domain={[0, 0.5]}
      />
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 10, fontSize: 11.5 }} className="muted">
        {["careful", "skimmer", "naive", "copycat"].map((p) => (
          <span key={p} className={`p-${p}`} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <i className="p-dot" />
            {personaOf(p).label}
          </span>
        ))}
      </div>
    </Glass>
  );
}

/* ----------------------------------------------------------- capital flows */

function CapitalFlows({ loanId }: { loanId: number }) {
  const flows = useMemo(() => capitalFlows(replay.loans), []);
  const at = flows.findIndex((f) => f.id === loanId);
  const nav = replay.vault.finalNav;
  const window4 = flows.slice(Math.max(0, at - 3), Math.max(at + 1, 4)).reverse();
  return (
    <Glass>
      <div className="card-head">
        <div>
          <h3>Capital flows</h3>
          <div className="sub">Lender P&amp;L loan by loan, running total</div>
        </div>
        <Link href="/syndicate/vault" className="chip ghost">
          Vault <ArrowUpRight />
        </Link>
      </div>
      <div className="eyebrow">Vault NAV after {replay.loans.length} loans</div>
      <div className="figure" style={{ margin: "8px 0 4px" }}>
        <Counter value={nav} format={(v) => usd(v)} />
      </div>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
        depositors <span className={replay.vault.depositorPnl >= 0 ? "up" : "down"}>{signedUsd(replay.vault.depositorPnl)}</span> on {usd(replay.vault.deposit, 0)} · first-loss stakes absorbed {usd(replay.vault.stakesLost, 0)}
      </div>
      <AreaChart
        data={flows.map((f) => ({ label: `#${f.id} ${ARCHETYPES[f.archetype]?.label ?? f.archetype}`, value: f.running }))}
        color={COLORS.naive!}
        format={(v) => `${signedUsd(v)} USDC`}
        height={110}
        zero
        axis={false}
        highlight={at >= 0 ? at : undefined}
        onPick={(i) => flows[i] && setLoan(flows[i]!.id)}
      />
      <ul className="flows">
        <AnimatePresence initial={false} mode="popLayout">
          {window4.map((f) => (
            <motion.li
              layout
              key={f.id}
              className={f.id === loanId ? "on" : ""}
              onClick={() => setLoan(f.id)}
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.35, ease: EASE }}
            >
              <span className="badge">#{f.id}</span>
              <span>
                <div className="t">{ARCHETYPES[f.archetype]?.label ?? f.archetype}</div>
                <div className="s">{f.defaulted ? "defaulted · scheduled claim" : "repaid with interest"}</div>
              </span>
              <span className={`amt ${f.pnl >= 0 ? "up" : "down"}`}>{signedUsd(f.pnl)}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Glass>
  );
}

/* ---------------------------------------------------------------- swatches */

function Swatches({ loan }: { loan: ReplayLoan }) {
  const v = loanView(loan);
  const items = [
    {
      orb: "copper",
      name: "Fill",
      meta: "Outer ring · funded of principal",
      val: `${usd(v.fundedAmount, 0)} of ${usd(replay.config.principal, 0)}`,
      pct: pct(v.fillPct, 0),
    },
    {
      orb: "gold",
      name: "Price",
      meta: "Middle ring · clearing ÷ reserve",
      val: `${bpsPct(v.rateBps)} of ${bpsPct(v.reserveRateBps)}`,
      pct: pct(v.rateOfReservePct, 0),
    },
    {
      orb: "emerald",
      name: "Concentration",
      meta: "Inner ring · largest member, capped at 40%",
      val: `${personaOf(v.largestPersona ?? "").label} · cap ${pct(MAX_SHARE, 0)}`,
      pct: pct(v.largestShare, 0),
    },
  ];
  return (
    <div className="swatches">
      {items.map((s, i) => (
        <Glass key={s.name} className="swatch">
          <motion.div className={`orb ${s.orb}`} animate={{ rotate: [0, 8, 0] }} transition={{ duration: 6 + i, repeat: Infinity, ease: "easeInOut" }} />
          <div>
            <div className="name">{s.name}</div>
            <div className="meta">{s.meta}</div>
            <AnimatePresence mode="wait">
              <motion.div key={s.val} className="val" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.3 }}>
                <span className={s.orb}>{s.pct}</span> <span className="muted" style={{ fontWeight: 500 }}>· {s.val}</span>
              </motion.div>
            </AnimatePresence>
          </div>
        </Glass>
      ))}
    </div>
  );
}

/* ----------------------------------------------------------------- commits */

function stateChip(state: string) {
  if (state === "revealed") return <span className="chip emerald">Verified</span>;
  if (state === "declined") return <span className="chip ghost">Declined</span>;
  if (state === "non-reveal" || state === "failed") return <span className="chip rose">Forfeited</span>;
  return <span className="chip ghost">{state}</span>;
}

function Commits({ loan }: { loan: ReplayLoan }) {
  const principal = replay.config.principal;
  const verified = loan.bids.filter((b) => b.state === "revealed").length;
  return (
    <Glass>
      <div className="card-head">
        <div>
          <h3>Sealed commits</h3>
          <div className="sub">
            Loan #{loan.id} · each hash binds rate, amount, salt and opinion
          </div>
        </div>
        <span className="chip emerald">
          {verified}/{loan.bids.length} verified
        </span>
      </div>
      <LayoutGroup>
        <div className="commits">
          <AnimatePresence mode="popLayout" initial={false}>
            {loan.bids.map((b, i) => {
              const alloc = loan.positions.find((p) => p.persona === b.persona)?.principal ?? 0;
              const share = alloc / principal;
              return (
                <motion.div
                  layout
                  key={`${loan.id}-${b.persona}`}
                  className={`commit p-${b.persona}`}
                  initial={{ opacity: 0, x: 24, filter: "blur(6px)" }}
                  animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, x: -24, filter: "blur(6px)" }}
                  transition={{ duration: 0.45, delay: i * 0.06, ease: EASE }}
                >
                  <span className="lock">
                    <Lock open={b.state === "revealed"} />
                  </span>
                  <div>
                    <div className="who">
                      <i className="p-dot" /> {personaOf(b.persona).label}{" "}
                      <span className="muted" style={{ fontWeight: 500 }}>
                        · {b.commitHash ? "sealed commit" : "abstained"}
                      </span>
                    </div>
                    <div className="hash">
                      {b.commitHash ? <Unseal text={shortHash(b.commitHash, 10, 8)} /> : "no commit placed"}
                    </div>
                  </div>
                  {stateChip(b.state)}
                  <div className="bar">
                    <motion.div
                      className="fill"
                      style={{ background: `linear-gradient(90deg, ${COLORS[b.persona] ?? "#888"}66, ${COLORS[b.persona] ?? "#888"})` }}
                      initial={{ width: 0 }}
                      animate={{ width: `${share * 100}%` }}
                      transition={{ duration: 0.9, delay: 0.2 + i * 0.06, ease: EASE }}
                    />
                    <span className="cap" style={{ left: `${MAX_SHARE * 100}%` }} title="40% cap" />
                  </div>
                  <div className="meta">
                    <span>
                      {b.state === "declined" ? "declined to bid" : `PD ${bpsPct(b.pdBps)} · bid ${bpsPct(b.rateBps)}`}
                    </span>
                    <span className="num">{alloc > 0 ? `${usd(alloc, 0)} · ${pct(share, 0)}` : "not funded"}</span>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </LayoutGroup>
      <Link href={`/syndicate/loans/${loan.id}`} className="btn" style={{ marginTop: 14, width: "100%", justifyContent: "center" }}>
        Open the commit board <Arrow />
      </Link>
    </Glass>
  );
}

/* ------------------------------------------------------------- side pocket */

function SidePocket({ loan }: { loan: ReplayLoan }) {
  const groups = useMemo(() => pocketsByLoan(replay.vault.pockets), []);
  const pos = ORDER.indexOf(loan.id);
  // This loan's pocket if it defaulted; otherwise the latest pocket opened before it.
  const g =
    groups.find((x) => x.loanId === loan.id) ??
    groups
      .filter((x) => ORDER.indexOf(x.loanId) <= pos)
      .sort((a, b) => ORDER.indexOf(b.loanId) - ORDER.indexOf(a.loanId))[0] ??
    groups[0];
  if (!g) return null;
  const own = g.loanId === loan.id;
  const l = loanById(g.loanId);
  const rec = g.slashed === 0 ? 0 : g.recovered / g.slashed;
  const C = 2 * Math.PI * 38;
  return (
    <Glass>
      <div className="card-head">
        <div>
          <h3>Side pocket SP-{String(g.loanId).padStart(2, "0")}</h3>
          <div className="sub">
            Recovery · {ARCHETYPES[l?.archetype ?? ""]?.label ?? l?.archetype} loan #{g.loanId}
            {own ? "" : " (latest pocket)"}
          </div>
        </div>
        <span className="chip rose">Defaulted</span>
      </div>
      <div className="pocket">
        <div>
          <div className="eyebrow">Recovered in cash</div>
          <div className="figure" style={{ marginTop: 8 }}>
            <Counter key={g.loanId} value={g.recovered} format={(v) => usd(v)} />
          </div>
        </div>
        <svg viewBox="0 0 96 96" width={96} height={96} aria-label={`${pct(rec, 0)} recovered`}>
          <circle cx={48} cy={48} r={38} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={8} />
          <motion.circle
            key={g.loanId}
            cx={48}
            cy={48}
            r={38}
            fill="none"
            stroke="url(#pk)"
            strokeWidth={8}
            strokeLinecap="round"
            strokeDasharray={C}
            initial={{ strokeDashoffset: C }}
            animate={{ strokeDashoffset: C * (1 - rec) }}
            transition={{ duration: 1.2, ease: EASE }}
            transform="rotate(-90 48 48)"
          />
          <defs>
            <linearGradient id="pk" x1="0" x2="1">
              <stop offset="0" stopColor="#f3a774" />
              <stop offset="1" stopColor="#e7c992" />
            </linearGradient>
          </defs>
          <text x={48} y={53} textAnchor="middle" fill="#f4ebe1" style={{ font: "500 15px var(--mono)" }}>
            {pct(rec, 0)}
          </text>
        </svg>
      </div>
      <div className="pocket">
        <div className="rows" style={{ gridColumn: "1 / -1" }}>
          <div>
            <small>Stakes written down</small>
            <b>{usd(g.slashed)}</b>
          </div>
          <div>
            <small>Restored to stakes</small>
            <b>{usd(g.restored)}</b>
          </div>
          <div>
            <small>Depositor loss</small>
            <b>{usd(g.holderLoss)}</b>
          </div>
          <div>
            <small>Members</small>
            <b>{g.members.length}</b>
          </div>
        </div>
      </div>
      <div className="note-line" style={{ marginTop: 14 }}>
        <Info />
        <span>Written down 100% at default; recovery arrives only as cash, into this pocket, for whoever held the loss.</span>
      </div>
    </Glass>
  );
}

/* -------------------------------------------------------------------- dock */

function Dock({ loanId, playing, landed }: { loanId: number; playing: boolean; landed: boolean }) {
  const loan = loanById(loanId);
  const batches = [0, 1, 2].map((b) => ORDER.filter((id) => loanById(id)?.batch === b));
  return (
    <Glass className="dock-bar">
      <button className="play" aria-label={playing ? "Pause replay" : "Play replay"} onClick={() => setPlaying(!playing)}>
        {playing ? <Pause /> : <Play />}
      </button>
      <div className="ticks">
        {batches.map((ids, b) => (
          <div className="batch" key={b}>
            <div className="bl">
              Batch {b + 1} · loans {ids[0]}–{ids[ids.length - 1]}
            </div>
            <div className="row">
              {ids.map((id, k) => {
                const l = loanById(id)!;
                const lvl = Math.min(1, l.rateBps / l.reserveRateBps);
                return (
                  <motion.button
                    key={id}
                    className={`tick ${id === loanId ? "on" : ""} ${l.defaulted ? "def" : ""}`}
                    onClick={() => setLoan(id)}
                    title={`Loan #${id} · ${ARCHETYPES[l.archetype]?.label} · ${l.defaulted ? "defaulted" : "repaid"}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={landed ? { opacity: 1, y: 0 } : {}}
                    transition={{ delay: 0.7 + b * 0.12 + k * 0.025, duration: 0.5, ease: EASE }}
                  >
                    <span
                      className="lvl"
                      style={{
                        height: `${8 + lvl * 16}px`,
                        background: l.defaulted
                          ? "linear-gradient(180deg, rgba(239,123,112,0.5), rgba(239,123,112,0.1))"
                          : "linear-gradient(180deg, rgba(243,167,116,0.5), rgba(243,167,116,0.08))",
                      }}
                    />
                    {id === loanId ? <motion.span layoutId="tick-ring" className="ring" transition={{ type: "spring", stiffness: 380, damping: 30 }} /> : null}
                    <span className="n">{id}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="dock-info">
        <AnimatePresence mode="wait">
          <motion.div key={loanId} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.3 }}>
            <b>
              Loan #{loanId} · {ARCHETYPES[loan?.archetype ?? ""]?.label}
            </b>
            {loan?.defaulted ? "defaulted · claim fired by schedule" : "repaid"} · ← → to step
          </motion.div>
        </AnimatePresence>
      </div>
    </Glass>
  );
}
