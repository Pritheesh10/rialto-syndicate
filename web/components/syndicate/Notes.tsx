"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { MIRROR } from "@/lib/chain";
import { liveOffers, type NoteOffer } from "@/lib/syndicate/notes";
import { SYNDICATE } from "@/lib/syndicate/reads";
import { ARCHETYPES, bpsPct, loanById, personaOf, replay, usd } from "@/lib/syndicate/replay";
import { Info, Lock } from "./icons";
import { EASE, Glass, Reveal, Tilt } from "./motion";
import PageHead from "./PageHead";

const COLORS: Record<string, string> = { careful: "#41c398", skimmer: "#e7c992", naive: "#d4864f", copycat: "#ef7b70" };
const CHOICES = [2, 7, 18, 25];

export default function Notes() {
  const [loanId, setLoanId] = useState(CHOICES[0]!);
  const loan = loanById(loanId);
  return (
    <>
      <PageHead
        eyebrow="NoteRegistry · HTS NFTs · scheduled DvP"
        title={
          <>
            Positions become
            <br />
            <em>notes</em> you can sell
          </>
        }
        lede="Each funded position can be minted as an HTS NFT in its bond's note collection. The registry holds the collection's KYC key and grants it only to accounts the bond's own control list allows. A sale settles both legs at once, through a scheduled transaction both sides sign."
      />

      <Reveal delay={0.05}>
        <Glass style={{ marginBottom: 18 }}>
          <div className="note-line" style={{ fontSize: 13 }}>
            <Info />
            <span>
              <b style={{ color: "var(--ink)" }}>Preview.</b> Notes need the HTS precompile, so the Credit Gym (local anvil) ran with notes off. The cards below are the real positions of
              replay loans drawn as the notes they would mint. On Hedera testnet, notes have been minted, delivered and sold by scheduled DvP: see{" "}
              <a href="/syndicate/live" style={{ color: "var(--emerald, #5fd3a5)" }}>Live testnet</a>, where each note&apos;s current holder is read from the chain.
            </span>
          </div>
        </Glass>
      </Reveal>

      <Reveal delay={0.12}>
        <div className="filters" style={{ marginBottom: 18 }}>
          {CHOICES.map((id) => {
            const l = loanById(id);
            return (
              <button key={id} className={id === loanId ? "on" : ""} onClick={() => setLoanId(id)}>
                {id === loanId ? <motion.span layoutId="note-slug" className="slug" transition={{ type: "spring", stiffness: 420, damping: 34 }} /> : null}
                Loan #{id} · {ARCHETYPES[l?.archetype ?? ""]?.label}
              </button>
            );
          })}
        </div>
      </Reveal>

      <div className="notes-grid" style={{ marginBottom: 18 }}>
        <AnimatePresence mode="popLayout">
          {loan?.positions.map((p, i) => (
            <motion.div
              key={`${loanId}-${p.persona}`}
              initial={{ opacity: 0, y: 30, rotateX: -25 }}
              animate={{ opacity: 1, y: 0, rotateX: 0 }}
              exit={{ opacity: 0, y: -20, scale: 0.96 }}
              transition={{ duration: 0.7, delay: i * 0.08, ease: EASE }}
            >
              <Tilt className="note">
                <span className="guilloche" />
                <span className="sheen" />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", position: "relative" }}>
                  <div>
                    <div className="eyebrow">Rialto Syndicate note</div>
                    <div className="serial" style={{ marginTop: 4 }}>
                      RSN-{String(loan.bond).padStart(2, "0")} · serial {i + 1}
                    </div>
                  </div>
                  <span className="chip emerald">
                    <Lock /> KYC
                  </span>
                </div>
                <div style={{ position: "relative" }}>
                  <div className="amt">{usd(p.principal, 0)}</div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                    at {bpsPct(loan.rateBps)} for {replay.config.termDays} days · repays {usd(p.repay, 0)}
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, position: "relative" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <i className="p-dot" style={{ background: COLORS[p.persona], boxShadow: `0 0 10px ${COLORS[p.persona]}` }} />
                    funded by {personaOf(p.persona).label}
                  </span>
                  <span className={loan.defaulted ? "down" : "up"}>{loan.defaulted ? "defaulted" : "repaid"}</span>
                </div>
              </Tilt>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <div className="grid2">
        <Reveal delay={0.15}>
          <Glass>
            <div className="card-head">
              <div>
                <h3>Atomic delivery versus payment</h3>
                <div className="sub">Neither leg can settle without the other</div>
              </div>
              <span className="chip gold">ScheduleCreate · ScheduleSign</span>
            </div>
            <div className="flow3">
              <div className="n">
                <b>Seller</b>
                <small>creates a scheduled transfer: note to buyer, USDC to seller; signs it</small>
              </div>
              <span className="arr" />
              <div className="n">
                <b>Schedule</b>
                <small>waits on the network for the missing signature</small>
              </div>
              <span className="arr" />
              <div className="n">
                <b>Buyer</b>
                <small>ScheduleSign: both legs execute in one transaction, or none does</small>
              </div>
            </div>
            <div className="divider" />
            <div className="note-line">
              <Info />
              <span>Whoever holds the note on the repayment date is paid; the registry routes the position&apos;s cash to the current holder.</span>
            </div>
          </Glass>
        </Reveal>
        <Reveal delay={0.25}>
          <OfferBoard />
        </Reveal>
      </div>
    </>
  );
}

function OfferBoard() {
  const topic = SYNDICATE.noteBoardTopic || "0.0.11763246";
  const [state, setState] = useState<{ kind: "off" } | { kind: "loading" } | { kind: "error"; msg: string } | { kind: "ok"; offers: (NoteOffer & { postedAt: string })[] }>(
    topic ? { kind: "loading" } : { kind: "off" },
  );
  useEffect(() => {
    if (!/^\d+\.\d+\.\d+$/.test(topic)) return;
    let live = true;
    fetch(`${MIRROR}/topics/${topic}/messages?limit=50&order=desc`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`mirror node ${r.status}`))))
      .then((j: { messages?: { message: string; consensus_timestamp: string }[] }) => {
        if (live) setState({ kind: "ok", offers: liveOffers(j.messages ?? [], Math.floor(Date.now() / 1000)) });
      })
      .catch((e: Error) => live && setState({ kind: "error", msg: e.message }));
    return () => {
      live = false;
    };
  }, [topic]);

  return (
    <Glass style={{ height: "100%" }}>
      <div className="card-head">
        <div>
          <h3>Note board</h3>
          <div className="sub">Offers posted to HCS topic {topic}, validated, shown until they expire (a settled offer stays listed; Live testnet shows who holds the note)</div>
        </div>
        <span className={`chip ${state.kind === "ok" ? "emerald" : "ghost"}`}>{topic ? `topic ${topic}` : "not configured"}</span>
      </div>
      {state.kind === "off" ? (
        <div className="empty">
          Set <span className="mono">NEXT_PUBLIC_NOTE_BOARD_TOPIC_ID</span> after the testnet deployment to see live offers here (DEPLOYMENTS.md).
        </div>
      ) : state.kind === "loading" ? (
        <div className="empty">Reading the topic from the mirror node…</div>
      ) : state.kind === "error" ? (
        <div className="empty">Could not read the topic: {state.msg}</div>
      ) : state.offers.length === 0 ? (
        <div className="empty">No open offers on the board.</div>
      ) : (
        <div className="rows">
          {state.offers.map((o) => (
            <div key={`${o.noteToken}-${o.serial}-${o.postedAt}`} className="lrow" style={{ gridTemplateColumns: "1fr auto" }}>
              <span>
                <b className="mono">
                  {o.noteToken} #{o.serial}
                </b>
                <div className="muted" style={{ fontSize: 12 }}>
                  loan {o.loanId} · position {o.positionIdx} · from {o.seller}
                  {o.buyer ? ` to ${o.buyer}` : ""}
                </div>
              </span>
              <span className="mono">{o.price} units</span>
            </div>
          ))}
        </div>
      )}
    </Glass>
  );
}
