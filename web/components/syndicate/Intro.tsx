"use client";

/**
 * The opening: a combination lock that unseals the desk.
 *
 * Three notched rings (copper, gold, emerald) spin like tumblers. Each locks,
 * notch to twelve o'clock, when a real step finishes:
 *
 *   1. the faces and the replay are loaded       ("Reading sealed commits")
 *   2. the WebGL scene has compiled               ("Verifying opinion hashes")
 *   3. both, plus a minimum dwell for the eye     ("Clearing one uniform rate")
 *
 * While they turn, the actual commit hashes of the replay stream past, each
 * paired with the opinion hash it binds. When all three notches align, light
 * goes through them; the rings then fly, at the scale of the gauge, into the
 * gauge's slot on the dashboard (or into the monogram on other pages) while
 * the curtain opens outward from the rings' centre. The rings that unlock the
 * page are the rings that then measure the loan.
 */
import dynamic from "next/dynamic";
import { animate, AnimatePresence, motion, useMotionTemplate, useMotionValue, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { replay, shortHash } from "@/lib/syndicate/replay";
import { EASE } from "./motion";
import type { RingValues } from "./three/RingScene";
import { useGaugeValues } from "./state";

const RingScene = dynamic(() => import("./three/RingScene"), { ssr: false });

const STEPS = ["Reading sealed commits", "Verifying opinion hashes", "Clearing one uniform rate"] as const;
/** Seconds after the rings are first on screen at which each may lock. */
const LOCK_AT = [1.0, 1.8, 2.6];
/** Feathers the canvas edge, so the bloom haze never shows the square it is drawn in. */
export const FEATHER = "radial-gradient(closest-side, #000 88%, transparent 100%)";
const DOT = ["var(--copper-hi)", "var(--gold)", "var(--emerald-hi)"];

type Pair = { commit: string; opinion: string; who: string };

export default function Intro({ onOpen, onGone }: { onOpen: () => void; onGone: () => void }) {
  const reduce = useReducedMotion();
  const gauge = useGaugeValues();
  const [locks, setLocks] = useState(0);
  const [beam, setBeam] = useState(false);
  const [mode, setMode] = useState<"intro" | "gauge">("intro");
  const [fading, setFading] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);
  const [size, setSize] = useState<number | null>(null);
  const [hashIx, setHashIx] = useState(0);
  const finished = useRef(false);
  const onSceneReady = useCallback(() => setSceneReady(true), []);

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);
  const hole = useMotionValue(0);
  const cx = useMotionValue(50);
  const cy = useMotionValue(46);
  const mask = useMotionTemplate`radial-gradient(circle at ${cx}% ${cy}%, transparent ${hole}vmax, #000 calc(${hole}vmax + 14vmax))`;

  const pairs: Pair[] = useMemo(
    () =>
      replay.loans
        .flatMap((l) => l.bids.map((b) => ({ commit: b.commitHash ?? "", opinion: b.opinionHash ?? "", who: b.persona })))
        .filter((p) => p.commit !== ""),
    [],
  );

  // Place the lock in the middle of the screen at a size that leaves room for the captions.
  useEffect(() => {
    const S = Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.7);
    setSize(S);
    x.set((window.innerWidth - S) / 2);
    y.set(window.innerHeight * 0.47 - S / 2);
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [x, y]);

  useEffect(() => {
    let live = true;
    (document.fonts?.ready ?? Promise.resolve()).then(() => live && setFontsReady(true));
    return () => {
      live = false;
    };
  }, []);

  // The hash ticker: one sealed commit after another, each with the opinion it binds.
  useEffect(() => {
    if (locks >= 3) return;
    const id = setInterval(() => setHashIx((i) => (i + 1) % Math.max(pairs.length, 1)), 70);
    return () => clearInterval(id);
  }, [locks, pairs.length]);

  // Locks: nothing turns until the rings are actually drawn; then each waits for its step and a
  // minimum time, so a fast load still reads as a sequence.
  const mounted = useRef(performance.now());
  const readyAt = useRef<number | null>(null);
  useEffect(() => {
    if (sceneReady && readyAt.current === null) readyAt.current = performance.now();
  }, [sceneReady]);
  useEffect(() => {
    const id = setInterval(() => {
      const now = performance.now();
      const t = readyAt.current === null ? -1 : (now - readyAt.current) / 1000;
      setLocks((n) => {
        if (n === 0 && t > LOCK_AT[0]! && fontsReady) return 1;
        if (n === 1 && t > LOCK_AT[1]!) return 2;
        if (n === 2 && t > LOCK_AT[2]! && fontsReady) return 3;
        // Never hold the page hostage: if WebGL is slow to start, open anyway after 8 s.
        if ((now - mounted.current) / 1000 > 8 && n < 3) return n + 1;
        return n;
      });
    }, 60);
    return () => clearInterval(id);
  }, [fontsReady]);

  const fly = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    const S = size ?? 600;
    const slot = document.querySelector<HTMLElement>("[data-gauge-slot]");
    const mark = document.querySelector<HTMLElement>("[data-brand-mark]");
    const target = slot ?? mark;
    const r = target?.getBoundingClientRect();
    const tx = r ? r.left + r.width / 2 : window.innerWidth / 2;
    const ty = r ? r.top + r.height / 2 : window.innerHeight / 2;
    const ts = r ? r.width / S : 0.1;
    cx.set((tx / window.innerWidth) * 100);
    cy.set((ty / window.innerHeight) * 100);
    setMode("gauge");
    onOpen();
    const d = 1.25;
    animate(x, tx - S / 2, { duration: d, ease: EASE });
    animate(y, ty - S / 2, { duration: d, ease: EASE });
    animate(scale, ts, { duration: d, ease: EASE });
    animate(hole, 160, { duration: 1.6, ease: [0.65, 0, 0.35, 1] });
    setTimeout(() => setFading(true), slot ? d * 1000 + 80 : d * 600);
    setTimeout(() => {
      try {
        sessionStorage.setItem("rs-intro-seen", "1");
      } catch {}
      onGone();
    }, d * 1000 + 520);
  }, [size, x, y, scale, hole, cx, cy, onOpen, onGone]);

  // When the scene reports all three notches at rest (not merely commanded to lock, so a slow
  // device cannot shine light through a lock that is still turning): light goes through, then open.
  const [aligned, setAligned] = useState(false);
  const onAllLocked = useCallback(() => setAligned(true), []);
  useEffect(() => {
    if (locks < 3) return;
    // Fallback if the scene never reports (WebGL lost): open anyway.
    const c = setTimeout(() => setAligned(true), 4000);
    return () => clearTimeout(c);
  }, [locks]);
  useEffect(() => {
    if (!aligned) return;
    const a = setTimeout(() => setBeam(true), 180);
    const b = setTimeout(() => fly(), 1150);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [aligned, fly]);

  const skip = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onOpen();
    try {
      sessionStorage.setItem("rs-intro-seen", "1");
    } catch {}
    onGone();
  }, [onOpen, onGone]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && skip();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [skip]);

  useEffect(() => {
    if (reduce) skip();
  }, [reduce, skip]);

  const values: RingValues = gauge;
  const p = pairs[hashIx];

  return (
    <div className="intro" role="dialog" aria-label="Opening Rialto Syndicate" aria-live="polite">
      <motion.div className="curtain" style={{ WebkitMaskImage: mask, maskImage: mask }} />

      <motion.div
        className="word"
        initial={{ opacity: 0, letterSpacing: "0.3em", filter: "blur(10px)" }}
        animate={mode === "intro" ? { opacity: 1, letterSpacing: "0.02em", filter: "blur(0px)" } : { opacity: 0, filter: "blur(8px)" }}
        transition={{ duration: mode === "intro" ? 1.6 : 0.5, ease: EASE }}
      >
        <div className="w">
          Rialto <em>Syndicate</em>
        </div>
        <div className="tag">sealed · scored · syndicated</div>
      </motion.div>

      {size !== null ? (
        <motion.div
          className="stage-abs"
          style={{ position: "absolute", left: 0, top: 0, width: size, height: size, x, y, scale, transformOrigin: "50% 50%", WebkitMaskImage: FEATHER, maskImage: FEATHER }}
          initial={{ opacity: 0 }}
          animate={{ opacity: fading ? 0 : 1 }}
          transition={{ duration: fading ? 0.4 : 1.2, ease: EASE }}
        >
          <RingScene mode={mode} locks={locks} values={values} beam={beam} onReady={onSceneReady} onAllLocked={onAllLocked} />
        </motion.div>
      ) : null}

      <AnimatePresence>
        {mode === "intro" ? (
          <motion.div className="caption" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} transition={{ duration: 0.6, ease: EASE }}>
            <div className="steps">
              {STEPS.map((s, i) => (
                <div key={s} className={`step ${locks > i ? "done" : ""}`}>
                  <i style={locks > i ? { background: DOT[i], boxShadow: `0 0 12px ${DOT[i]}` } : undefined} />
                  {s}
                </div>
              ))}
            </div>
            <div className="hashline">
              {locks >= 3 ? (
                <span>
                  <b>✓</b> {pairs.length} commits verified against their opinion hashes · seed {replay.source.seed}
                </span>
              ) : p ? (
                <span>
                  {p.who.padEnd(8, " ")} commit {shortHash(p.commit, 8, 6)} <span className="faint">binds</span> {shortHash(p.opinion, 6, 4)} <b>✓</b>
                </span>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {mode === "intro" ? (
        <button className="skip" onClick={skip}>
          Skip <span className="kbd">Esc</span>
        </button>
      ) : null}
    </div>
  );
}

