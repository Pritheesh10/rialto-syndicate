/** Line icons drawn for these pages (1.6px strokes, round joins), so no icon font or package is needed. */
type P = { className?: string };
const base = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export const Search = (p: P) => (
  <svg viewBox="0 0 24 24" {...base} {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
);
export const Bell = (p: P) => (
  <svg viewBox="0 0 24 24" {...base} {...p}><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></svg>
);
export const Lock = ({ open = false, ...p }: P & { open?: boolean }) => (
  <svg viewBox="0 0 24 24" {...base} {...p}>
    <rect x="5" y="10.5" width="14" height="9.5" rx="2.4" />
    <path d={open ? "M8.5 10.5V7.8a3.5 3.5 0 0 1 6.8-1.2" : "M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7"} style={{ transition: "d .4s" }} />
    <circle cx="12" cy="15" r="1.1" fill="currentColor" stroke="none" />
  </svg>
);
export const Check = (p: P) => (
  <svg viewBox="0 0 24 24" {...base} strokeWidth={2.2} {...p}><path d="m5 12.5 4.2 4.2L19 7" /></svg>
);
export const Cross = (p: P) => (
  <svg viewBox="0 0 24 24" {...base} strokeWidth={2.2} {...p}><path d="m6 6 12 12M18 6 6 18" /></svg>
);
export const Play = (p: P) => (
  <svg viewBox="0 0 24 24" {...p}><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" fill="currentColor" /></svg>
);
export const Pause = (p: P) => (
  <svg viewBox="0 0 24 24" {...p}><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" /><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" /></svg>
);
export const Arrow = (p: P) => (
  <svg viewBox="0 0 24 24" {...base} {...p}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);
export const ArrowUpRight = (p: P) => (
  <svg viewBox="0 0 24 24" {...base} {...p}><path d="M7 17 17 7M8 7h9v9" /></svg>
);
export const Clock = (p: P) => (
  <svg viewBox="0 0 24 24" {...base} {...p}><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></svg>
);
export const Layers = (p: P) => (
  <svg viewBox="0 0 24 24" {...base} {...p}><path d="m12 4 8 4.5-8 4.5-8-4.5Z" /><path d="m4 13 8 4.5 8-4.5" /></svg>
);
export const Shield = (p: P) => (
  <svg viewBox="0 0 24 24" {...base} {...p}><path d="M12 3.5 19 6v5.5c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6Z" /><path d="m9 12 2.2 2.2L15.5 10" /></svg>
);
export const Info = (p: P) => (
  <svg viewBox="0 0 24 24" {...base} {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.6v.2" /></svg>
);
export const Spark = (p: P) => (
  <svg viewBox="0 0 24 24" {...base} {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></svg>
);
export const Replay = (p: P) => (
  <svg viewBox="0 0 24 24" {...base} {...p}><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4.5V9h4.5" /></svg>
);

/** The monogram: an R cut from a ring, the ring the gauge is made of. */
export const Monogram = (p: P) => (
  <svg viewBox="0 0 24 24" {...p}>
    <defs>
      <linearGradient id="mg" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#fff4e6" />
        <stop offset="1" stopColor="#3b1a08" />
      </linearGradient>
    </defs>
    <path d="M7 19V5h5.6a4.1 4.1 0 0 1 0 8.2H7m5.2 0L17.5 19" fill="none" stroke="url(#mg)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
