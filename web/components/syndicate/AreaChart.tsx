"use client";

import { motion, useInView } from "framer-motion";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { EASE, useIntro } from "./motion";
import { monotonePath } from "./path";

export { monotonePath };

export type Pt = { label: string; value: number };

export default function AreaChart({
  data,
  color,
  height = 150,
  format,
  ghosts = [],
  highlight,
  onPick,
  zero = false,
  axis = true,
  domain,
}: {
  data: Pt[];
  color: string;
  height?: number;
  format: (v: number) => string;
  ghosts?: { values: number[]; color: string; label: string }[];
  highlight?: number;
  onPick?: (i: number) => void;
  zero?: boolean;
  axis?: boolean;
  domain?: [number, number];
}) {
  const id = useId().replace(/:/g, "");
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  const [hover, setHover] = useState<number | null>(null);
  const { done } = useIntro();
  const inView = useInView(wrap, { once: true, margin: "-30px" });
  const go = done && inView;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.max(120, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const padT = 14;
  const padB = axis ? 20 : 6;
  const all = [...data.map((d) => d.value), ...ghosts.flatMap((g) => g.values), ...(zero ? [0] : [])];
  const [lo, hi] = domain ?? [Math.min(...all), Math.max(...all)];
  const span = hi - lo || 1;
  const X = (i: number) => (data.length <= 1 ? w / 2 : 4 + (i / (data.length - 1)) * (w - 8));
  const Y = (v: number) => padT + (1 - (v - lo) / span) * (height - padT - padB);

  const xy = useMemo(() => data.map((d, i) => [X(i), Y(d.value)] as [number, number]), [data, w, lo, hi, height]); // eslint-disable-line react-hooks/exhaustive-deps
  const line = monotonePath(xy);
  const base = height - padB;
  const area = xy.length ? `${line}L${xy[xy.length - 1]![0]},${base}L${xy[0]![0]},${base}Z` : "";

  const pick = (clientX: number) => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r || data.length === 0) return null;
    const x = clientX - r.left;
    let best = 0;
    for (let i = 1; i < data.length; i++) if (Math.abs(X(i) - x) < Math.abs(X(best) - x)) best = i;
    return best;
  };

  const hv = hover ?? null;
  const hp = hv !== null ? xy[hv] : undefined;

  return (
    <div
      ref={wrap}
      className="chart"
      style={{ height }}
      onPointerMove={(e) => setHover(pick(e.clientX))}
      onPointerLeave={() => setHover(null)}
      onClick={(e) => {
        const i = pick(e.clientX);
        if (i !== null && onPick) onPick(i);
      }}
      role="img"
      aria-label={`${data.length} points from ${data[0] ? format(data[0].value) : ""} to ${data[data.length - 1] ? format(data[data.length - 1]!.value) : ""}`}
    >
      <svg viewBox={`0 0 ${w} ${height}`} height={height} preserveAspectRatio="none">
        <defs>
          <linearGradient id={`f${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.42" />
            <stop offset="0.65" stopColor={color} stopOpacity="0.08" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
          <filter id={`g${id}`} x="-20%" y="-50%" width="140%" height="200%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>

        {axis
          ? [0.25, 0.5, 0.75].map((f) => (
              <line key={f} x1={0} x2={w} y1={padT + f * (height - padT - padB)} y2={padT + f * (height - padT - padB)} stroke="rgba(255,214,180,0.06)" strokeDasharray="2 4" />
            ))
          : null}
        {zero && lo < 0 && hi > 0 ? <line x1={0} x2={w} y1={Y(0)} y2={Y(0)} stroke="rgba(255,214,180,0.22)" strokeDasharray="3 3" /> : null}

        {ghosts.map((g) => (
          <motion.path
            key={g.label}
            d={monotonePath(g.values.map((v, i) => [X(i), Y(v)]))}
            fill="none"
            stroke={g.color}
            strokeWidth={1.2}
            strokeOpacity={0.4}
            strokeDasharray="3 4"
            initial={{ opacity: 0 }}
            animate={{ opacity: go ? 1 : 0 }}
            transition={{ duration: 1, delay: 0.9 }}
          />
        ))}

        <motion.path d={area} fill={`url(#f${id})`} initial={{ opacity: 0 }} animate={{ opacity: go ? 1 : 0 }} transition={{ duration: 1.2, delay: 0.5, ease: EASE }} />
        <motion.path
          d={line}
          fill="none"
          stroke={color}
          strokeWidth={5}
          strokeOpacity={0.45}
          filter={`url(#g${id})`}
          initial={{ pathLength: 0 }}
          animate={{ pathLength: go ? 1 : 0 }}
          transition={{ duration: 1.6, ease: EASE }}
        />
        <motion.path
          d={line}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: go ? 1 : 0 }}
          transition={{ duration: 1.6, ease: EASE }}
        />

        {highlight !== undefined && xy[highlight] ? (
          <motion.g initial={false} animate={{ x: xy[highlight]![0], y: xy[highlight]![1] }} transition={{ type: "spring", stiffness: 160, damping: 22 }}>
            <circle r={9} fill={color} opacity={0.18} />
            <circle r={4} fill="#120c0a" stroke={color} strokeWidth={2} />
          </motion.g>
        ) : null}

        {hp ? (
          <g pointerEvents="none">
            <line x1={hp[0]} x2={hp[0]} y1={padT - 6} y2={base} stroke="rgba(255,236,220,0.35)" strokeDasharray="2 3" />
            <circle cx={hp[0]} cy={hp[1]} r={10} fill={color} opacity={0.2} />
            <circle cx={hp[0]} cy={hp[1]} r={4.5} fill={color} stroke="#fff" strokeWidth={1.5} />
          </g>
        ) : null}

        {axis && data.length > 1 ? (
          <>
            <text className="axis" x={2} y={height - 4}>
              {data[0]!.label}
            </text>
            <text className="axis" x={w - 2} y={height - 4} textAnchor="end">
              {data[data.length - 1]!.label}
            </text>
          </>
        ) : null}
      </svg>
      {hp && hv !== null ? (
        <div className="tip" style={{ left: Math.min(Math.max(hp[0], 60), w - 60), top: hp[1] }}>
          {format(data[hv]!.value)}
          <small>{data[hv]!.label}</small>
        </div>
      ) : null}
    </div>
  );
}
