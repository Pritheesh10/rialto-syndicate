"use client";

import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { ARCHETYPES, bpsPct, loanById, personaOf, pct } from "@/lib/syndicate/replay";
import { Counter, EASE, useIntro } from "./motion";
import { useGaugeValues, useReplayState } from "./state";
import SvgRings from "./three/SvgRings";
import { capLabelPosition } from "./three/geometry";

const FEATHER = "radial-gradient(closest-side, #000 88%, transparent 100%)";

const RingScene = dynamic(() => import("./three/RingScene"), {
  ssr: false,
  loading: () => <FallbackFromStore />,
});

function FallbackFromStore() {
  const v = useGaugeValues();
  return <SvgRings values={v} />;
}

export default function Gauge() {
  const { landed, done, phase } = useIntro();
  // Mounted while the intro plays, the gauge compiles once and then idles, already at the values
  // the intro rings will land on, so the hand-over is not a jump. Without an intro it fills from empty.
  const handover = useRef<boolean | null>(null);
  if (handover.current === null && phase !== "pending") handover.current = phase === "playing";
  const { loanId } = useReplayState();
  const values = useGaugeValues();
  const loan = loanById(loanId);
  const [webgl, setWebgl] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      const c = document.createElement("canvas");
      setWebgl(!!(c.getContext("webgl2") || c.getContext("webgl")));
    } catch {
      setWebgl(false);
    }
  }, []);

  const cap = capLabelPosition(values.cap);
  const largest = loan?.positions.reduce((a, p) => (p.principal > a.principal ? p : a), loan.positions[0]!);

  return (
    <div className="gauge-wrap">
      <div className="gauge-top">
        <motion.span className="chip copper" initial={{ opacity: 0, y: -6 }} animate={{ opacity: landed ? 1 : 0, y: landed ? 0 : -6 }} transition={{ duration: 0.7, delay: 0.2, ease: EASE }}>
          {loan ? `Loan #${loan.id} · ${ARCHETYPES[loan.archetype]?.label ?? loan.archetype}` : "No loan"}
        </motion.span>
        <motion.span className="chip ghost" initial={{ opacity: 0, y: -6 }} animate={{ opacity: landed ? 1 : 0, y: landed ? 0 : -6 }} transition={{ duration: 0.7, delay: 0.3, ease: EASE }}>
          {loan ? `${loan.positions.length} members · one uniform rate` : ""}
        </motion.span>
      </div>

      <div className="gauge-slot" data-gauge-slot>
        <div className="gauge-canvas" style={{ opacity: landed ? 1 : 0, transition: "opacity .35s", WebkitMaskImage: FEATHER, maskImage: FEATHER }}>
          {webgl === false ? (
            <SvgRings values={values} />
          ) : webgl && phase !== "pending" ? (
            <RingScene mode="gauge" values={values} active={done} startAtValue={handover.current === true} />
          ) : null}
        </div>
        <motion.div
          className="cap-tag"
          style={{ position: "absolute", left: `${cap.left * 100}%`, top: `${cap.top * 100}%`, x: "-50%", y: "-50%", zIndex: 2 }}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={landed ? { opacity: 1, scale: 1 } : {}}
          transition={{ duration: 0.6, delay: 0.9, ease: EASE }}
          title="No member may fund more than 40% of a loan, so every loan needs at least three"
        >
          {values.capLabel}
          {largest ? <span style={{ color: "var(--muted)", marginLeft: 6 }}>· {personaOf(largest.persona).label} {pct(values.emerald, 0)}</span> : null}
        </motion.div>
        <div className="gauge-overlay">
          <motion.div initial={{ opacity: 0, scale: 0.92, filter: "blur(10px)" }} animate={landed ? { opacity: 1, scale: 1, filter: "blur(0px)" } : {}} transition={{ duration: 0.9, delay: 0.15, ease: EASE }}>
            <div className="rate">
              <Counter value={(loan?.rateBps ?? 0) / 100} format={(v) => v.toFixed(2)} start={landed} />
              <span className="pc">%</span>
            </div>
            <div className="lbl">APR · Clearing rate</div>
            <AnimatePresence mode="wait">
              <motion.div
                key={loanId}
                className="loan"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.35, ease: EASE }}
              >
                {loan ? (
                  <>
                    fair <b>{bpsPct(loan.fairRateBps)}</b> · reserve <b>{bpsPct(loan.reserveRateBps)}</b>
                  </>
                ) : null}
              </motion.div>
            </AnimatePresence>
          </motion.div>
        </div>
      </div>

      <motion.div className="gauge-legend" initial={{ opacity: 0 }} animate={{ opacity: landed ? 1 : 0 }} transition={{ duration: 0.8, delay: 0.5 }}>
        <span>
          <i style={{ background: "var(--copper-hi)" }} />
          fill
        </span>
        <span>
          <i style={{ background: "var(--gold)" }} />
          rate ÷ reserve
        </span>
        <span>
          <i style={{ background: "var(--emerald-hi)" }} />
          largest member ÷ principal
        </span>
      </motion.div>
    </div>
  );
}
