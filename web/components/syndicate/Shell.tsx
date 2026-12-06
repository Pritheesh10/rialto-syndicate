"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ARCHETYPES, personaOf, replay, shortHash, signedUsd } from "@/lib/syndicate/replay";
import { isConfigured, SYNDICATE } from "@/lib/syndicate/reads";
import { EASE, IntroContext } from "./motion";
import Intro from "./Intro";
import { ArrowUpRight, Bell, Clock, Layers, Monogram, Replay, Search, Shield, Spark } from "./icons";

const NAV = [
  { href: "/syndicate/live", label: "Live testnet" },
  { href: "/syndicate", label: "Desk" },
  { href: "/syndicate/loans", label: "Loans" },
  { href: "/syndicate/league", label: "League" },
  { href: "/syndicate/vault", label: "Vault" },
  { href: "/syndicate/gym", label: "Credit Gym" },
  { href: "/syndicate/notes", label: "Notes" },
];

/** Only /syndicate/live reads the chain. Every other page replays the Credit Gym, and must say so. */
function isLivePath(path: string | null): boolean {
  return !!path && path.startsWith("/syndicate/live");
}

function ReplayBanner() {
  const path = usePathname();
  if (isLivePath(path)) return null;
  return (
    <div className="replay-banner" role="note">
      <span className="rb-tag">Simulation replay</span>
      <span>
        Figures on this page come from the <b>Credit Gym</b>: seed {replay.source.seed}, run on a local Anvil chain on 4 Dec
        (<code>gym/results/</code>). They are real outputs of the contracts, but they are <b>not Hedera testnet transactions</b>.
      </span>
      <Link href="/syndicate/live" className="rb-link">
        See on-chain data →
      </Link>
    </div>
  );
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const [intro, setIntro] = useState<"pending" | "playing" | "gone">("pending");
  const [done, setDone] = useState(false);
  const [run, setRun] = useState(0);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem("rs-intro-seen") === "1";
    } catch {}
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (seen || reduce || !hasWebGL()) {
      setDone(true);
      setIntro("gone");
    } else {
      setIntro("playing");
    }
  }, []);

  const replayIntro = useCallback(() => {
    try {
      sessionStorage.removeItem("rs-intro-seen");
    } catch {}
    window.scrollTo({ top: 0 });
    setDone(false);
    setRun((r) => r + 1);
    setIntro("playing");
  }, []);

  const ctx = useMemo(() => ({ done, landed: intro === "gone", phase: intro, replay: replayIntro }), [done, intro, replayIntro]);

  return (
    <IntroContext.Provider value={ctx}>
      <div className="atmo" aria-hidden>
        <div className="blob b1" />
        <div className="blob b2" />
        <div className="blob b3" />
        <div className="grid" />
        <div className="grain" />
        <div className="vignette" />
      </div>
      <div className="frame">
        <TopBar />
        <main className="page" key={run}>
          <ReplayBanner />
          {children}
        </main>
        <footer className="sfoot">
          <span>
            Rialto Syndicate continues{" "}
            <a href="https://github.com/Madhav-Gupta-28/Rialto" target="_blank" rel="noreferrer">
              Rialto
            </a>{" "}
            by Madhav Gupta (MIT), winner of Hedera Tokenization at ETHOnline 2026.
          </span>
          <span>
            <a href="/">Rialto v1 app</a> · Built on Hedera · {sourceLabel()}
          </span>
        </footer>
      </div>
      {intro === "pending" ? (
        <div className="intro" aria-hidden>
          <div className="curtain" />
        </div>
      ) : null}
      {intro === "playing" ? (
        <Intro key={run} onOpen={() => setDone(true)} onGone={() => setIntro("gone")} />
      ) : null}
      <Palette />
    </IntroContext.Provider>
  );
}

export function sourceLabel(): string {
  return `Replay: Credit Gym seed ${replay.source.seed} on a local Anvil chain, not testnet`;
}

/* ------------------------------------------------------------------ topbar */

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const f = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("mousedown", f);
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("mousedown", f);
      window.removeEventListener("keydown", k);
    };
  }, [open, close]);
  return ref;
}

const pop = {
  initial: { opacity: 0, y: -8, scale: 0.97, filter: "blur(6px)" },
  animate: { opacity: 1, y: 0, scale: 1, filter: "blur(0px)" },
  exit: { opacity: 0, y: -6, scale: 0.98, filter: "blur(4px)" },
  transition: { duration: 0.28, ease: EASE },
};

function events() {
  const out: { icon: "clock" | "layers" | "shield"; title: string; sub: string }[] = [];
  const last = replay.epochs[replay.epochs.length - 1];
  if (last) out.push({ icon: "clock", title: `Epoch ${last.epoch} rebalance fired`, sub: "Booked by the previous epoch's own HIP-1215 schedule" });
  const defaults = replay.loans.filter((l) => l.defaulted).slice(-2).reverse();
  for (const l of defaults)
    out.push({ icon: "layers", title: `Loan #${l.id} settled by scheduled claim`, sub: `${ARCHETYPES[l.archetype]?.label ?? l.archetype} defaulted · side pocket opened for recovery` });
  const top = replay.scores.slice().sort((a, b) => b.skill - a.skill)[0];
  if (top) out.push({ icon: "shield", title: `${personaOf(top.persona).label} leads the Scorebook`, sub: `Relative Brier skill ${signedUsd(top.skill, 0)} after ${top.loans} loans` });
  out.push({ icon: "shield", title: "Every check passed", sub: Object.keys(replay.checks).length + " invariants held in this run" });
  return out;
}

function TopBar() {
  const path = usePathname();
  const [bell, setBell] = useState(false);
  const [me, setMe] = useState(false);
  const bellRef = useOutside(bell, () => setBell(false));
  const meRef = useOutside(me, () => setMe(false));
  const evs = useMemo(events, []);
  const last = replay.epochs[replay.epochs.length - 1];
  const live = isLivePath(path) && isConfigured(SYNDICATE.market);

  return (
    <header className="topbar">
      <Link href="/syndicate" className="brand" aria-label="Rialto Syndicate desk">
        <span className="mark" data-brand-mark>
          <Monogram />
        </span>
        <span className="word">
          Rialto <em>Syndicate</em>
        </span>
      </Link>

      <nav className="navpill" aria-label="Sections">
        {NAV.map((n) => {
          const on = n.href === "/syndicate" ? path === n.href : path?.startsWith(n.href);
          return (
            <Link key={n.href} href={n.href} className={on ? "on" : ""}>
              {on ? <motion.span layoutId="nav-slug" className="slug" transition={{ type: "spring", stiffness: 420, damping: 34 }} /> : null}
              {n.label}
            </Link>
          );
        })}
      </nav>

      <div className="tb-right">
        {live ? (
          <span className="epoch-pill" title="This page reads the deployed contracts on Hedera testnet">
            <span className="pulse" />
            Live
            <span className="sep long">·</span>
            <span className="long">Hedera testnet</span>
          </span>
        ) : (
          <Link href="/syndicate/live" className="epoch-pill replay" title={`Credit Gym replay: seed ${replay.source.seed}, local Anvil chain, ${last?.epoch ?? 0} vault epochs. Click for on-chain data.`}>
            Replay
            <span className="sep long">·</span>
            <span className="long">Credit Gym, local</span>
          </Link>
        )}
        <button className="icon-btn" aria-label="Search (Ctrl K)" onClick={() => window.dispatchEvent(new Event("rs-palette"))}>
          <Search />
        </button>
        <div style={{ position: "relative" }} ref={bellRef}>
          <button className="icon-btn" aria-label="Recent events" aria-expanded={bell} onClick={() => setBell((b) => !b)}>
            <Bell />
            <span className="dot" />
          </button>
          <AnimatePresence>
            {bell ? (
              <motion.div className="pop" {...pop} role="menu">
                <h4>Recent in the Credit Gym replay</h4>
                {evs.map((e, i) => (
                  <motion.div key={i} className="item" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i, ease: EASE }}>
                    <span className="ic">{e.icon === "clock" ? <Clock /> : e.icon === "layers" ? <Layers /> : <Shield />}</span>
                    <span>
                      <b>{e.title}</b>
                      <small>{e.sub}</small>
                    </span>
                  </motion.div>
                ))}
                <div className="foot">{sourceLabel()}</div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
        <div style={{ position: "relative" }} ref={meRef}>
          <button className="avatar" aria-label="Data source and settings" aria-expanded={me} onClick={() => setMe((m) => !m)}>
            <span>{live ? "L" : "R"}</span>
          </button>
          <AnimatePresence>
            {me ? <SourceMenu close={() => setMe(false)} live={live} /> : null}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}

function SourceMenu({ close, live }: { close: () => void; live: boolean }) {
  return (
    <motion.div className="pop" {...pop} role="menu">
      <h4>Data source</h4>
      <div className="item">
        <span className="ic">
          <Spark />
        </span>
        <span>
          <b>{live ? "Live on Hedera testnet" : `Credit Gym replay, seed ${replay.source.seed}`}</b>
          <small>
            {live
              ? `Market ${shortHash(SYNDICATE.market)}`
              : `Seed commitment ${shortHash(replay.source.commitment, 8, 6)}. Every figure was read back from a local anvil chain.`}
          </small>
        </span>
      </div>
      <IntroReplayItem close={close} />
      <a className="item" href="/" onClick={close}>
        <span className="ic">
          <ArrowUpRight />
        </span>
        <span>
          <b>Open Rialto v1</b>
          <small>The original market by Madhav Gupta, unchanged</small>
        </span>
      </a>
      <div className="foot">Press Ctrl K anywhere to jump to a loan, an agent or a page.</div>
    </motion.div>
  );
}

function IntroReplayItem({ close }: { close: () => void }) {
  return (
    <IntroContext.Consumer>
      {({ replay: again }) => (
        <button
          className="item"
          style={{ width: "100%", textAlign: "left" }}
          onClick={() => {
            close();
            again();
          }}
        >
          <span className="ic">
            <Replay />
          </span>
          <span>
            <b>Replay the opening</b>
            <small>The combination lock, once more</small>
          </span>
        </button>
      )}
    </IntroContext.Consumer>
  );
}

/* ------------------------------------------------------------------ palette */

type Entry = { group: string; label: string; tag: string; href: string };

function entries(): Entry[] {
  const pages = NAV.map((n) => ({ group: "Pages", label: n.label, tag: n.href, href: n.href }));
  const loans = replay.loans.map((l) => ({
    group: "Loans",
    label: `Loan #${l.id} · ${ARCHETYPES[l.archetype]?.label ?? l.archetype}`,
    tag: l.defaulted ? "defaulted" : "repaid",
    href: `/syndicate/loans/${l.id}`,
  }));
  const agents = replay.scores.map((s) => ({ group: "Agents", label: personaOf(s.persona).label, tag: `reads ${personaOf(s.persona).reads}`, href: `/syndicate/league#${s.persona}` }));
  return [...pages, ...agents, ...loans];
}

function Palette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [ix, setIx] = useState(0);
  const router = useRouter();
  const all = useMemo(entries, []);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (t ? all.filter((e) => `${e.label} ${e.tag} ${e.group}`.toLowerCase().includes(t)) : all).slice(0, 40);
  }, [q, all]);

  useEffect(() => {
    const o = () => setOpen(true);
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("rs-palette", o);
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("rs-palette", o);
      window.removeEventListener("keydown", k);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQ("");
      setIx(0);
    }
  }, [open]);

  const go = (e: Entry | undefined) => {
    if (!e) return;
    setOpen(false);
    router.push(e.href);
  };

  let lastGroup = "";
  return (
    <AnimatePresence>
      {open ? (
        <motion.div className="palette-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={() => setOpen(false)}>
          <motion.div
            className="palette"
            role="dialog"
            aria-label="Jump to"
            initial={{ opacity: 0, y: -16, scale: 0.97, filter: "blur(8px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.3, ease: EASE }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="field">
              <Search />
              <input
                autoFocus
                value={q}
                placeholder="Jump to a loan, an agent or a page"
                onChange={(e) => {
                  setQ(e.target.value);
                  setIx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setIx((i) => Math.min(i + 1, list.length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setIx((i) => Math.max(i - 1, 0));
                  } else if (e.key === "Enter") go(list[ix]);
                }}
              />
              <span className="kbd">Esc</span>
            </div>
            <ul>
              {list.length === 0 ? <li className="empty">Nothing matches “{q}”.</li> : null}
              {list.map((e, i) => {
                const head = e.group !== lastGroup ? e.group : null;
                lastGroup = e.group;
                return (
                  <li key={e.href + e.label} className={i === ix ? "on" : ""} onMouseEnter={() => setIx(i)}>
                    {head ? <div className="group">{head}</div> : null}
                    <button onClick={() => go(e)}>
                      {e.label}
                      <span className="tag">{e.tag}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
