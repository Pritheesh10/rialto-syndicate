"use client";

/**
 * The replay cursor: which loan the desk is looking at, and whether the replay
 * is playing. A tiny external store, so the intro (which lives in the shell)
 * and the dashboard gauge agree on the values the rings land on.
 */
import { useMemo, useSyncExternalStore } from "react";
import { loanById, loanView, MAX_SHARE, pct, replay, type ReplayLoan } from "@/lib/syndicate/replay";
import type { RingValues } from "./three/RingScene";

/** Bond 2: a prime loan, three members, the cap binding. A representative first look. */
export const DEFAULT_LOAN = 2;

type S = { loanId: number; playing: boolean };
let state: S = { loanId: DEFAULT_LOAN, playing: false };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function subscribe(f: () => void) {
  subs.add(f);
  return () => subs.delete(f);
}

export function useReplayState(): S {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

export function setLoan(id: number) {
  if (state.loanId === id) return;
  state = { ...state, loanId: id };
  emit();
}

export function setPlaying(playing: boolean) {
  state = { ...state, playing };
  emit();
}

/** The order the replay steps through: settlement order, batch by batch. */
export const ORDER = replay.loans
  .slice()
  .sort((a, b) => a.batch - b.batch || a.id - b.id)
  .map((l) => l.id);

export function step(dir: 1 | -1) {
  const i = ORDER.indexOf(state.loanId);
  const next = ORDER[(i + dir + ORDER.length) % ORDER.length];
  if (next !== undefined) setLoan(next);
}

export type GaugeValues = RingValues & { capLabel: string };

export function gaugeValuesFor(l: ReplayLoan | undefined): GaugeValues {
  if (!l) return { copper: 0, gold: 0, emerald: 0, cap: MAX_SHARE, capLabel: "40% CAP" };
  const v = loanView(l);
  return {
    copper: v.fillPct,
    gold: Math.min(v.rateOfReservePct, 1),
    emerald: v.largestShare,
    cap: MAX_SHARE,
    capLabel: `${pct(MAX_SHARE, 0)} CAP`,
  };
}

export function useGaugeValues(): GaugeValues {
  const { loanId } = useReplayState();
  return useMemo(() => gaugeValuesFor(loanById(loanId)), [loanId]);
}
