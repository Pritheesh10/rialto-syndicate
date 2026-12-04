"use client";

import { motion } from "framer-motion";
import type { RingValues } from "./RingScene";
import { HALF } from "./geometry";

/**
 * The same three rings in SVG: shown while the WebGL scene loads, and instead
 * of it where WebGL is unavailable. Proportions match the 3D camera so the swap
 * is not a jump.
 */
const C = 200;
// World radius r => SVG units, with the same framing as the WebGL camera.
const px = (r: number) => (r / HALF) * C;
const RINGS = [
  { r: px(2.55), id: "copper", a: "#f3a774", b: "#7a3f1f" },
  { r: px(2.05), id: "gold", a: "#f8e6bd", b: "#8a6a38" },
  { r: px(1.55), id: "emerald", a: "#8ce8c6", b: "#155c47" },
] as const;

export default function SvgRings({ values }: { values: RingValues }) {
  const v = [values.copper, values.gold, values.emerald];
  const capA = -Math.PI / 2 + values.cap * Math.PI * 2;
  return (
    <svg viewBox="0 0 400 400" width="100%" height="100%" aria-hidden>
      <defs>
        {RINGS.map((g) => (
          <linearGradient key={g.id} id={`sv-${g.id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={g.a} />
            <stop offset="1" stopColor={g.b} />
          </linearGradient>
        ))}
      </defs>
      {Array.from({ length: 120 }, (_, i) => {
        const a = (i / 120) * Math.PI * 2;
        const major = i % 10 === 0;
        const r0 = px(3.02);
        const r1 = px(3.02 + (major ? 0.2 : 0.09));
        return (
          <line key={i} x1={C + Math.cos(a) * r0} y1={C + Math.sin(a) * r0} x2={C + Math.cos(a) * r1} y2={C + Math.sin(a) * r1} stroke="#d9b98a" strokeOpacity={major ? 0.7 : 0.35} strokeWidth={major ? 1.4 : 0.8} />
        );
      })}
      {RINGS.map((g, i) => {
        const len = 2 * Math.PI * g.r;
        return (
          <g key={g.id} transform={`rotate(-90 ${C} ${C})`}>
            <circle cx={C} cy={C} r={g.r} fill="none" stroke="#2a1c16" strokeWidth={px(0.27)} />
            <motion.circle
              cx={C}
              cy={C}
              r={g.r}
              fill="none"
              stroke={`url(#sv-${g.id})`}
              strokeWidth={px(0.26)}
              strokeLinecap="round"
              strokeDasharray={len}
              initial={{ strokeDashoffset: len }}
              animate={{ strokeDashoffset: len * (1 - Math.min(v[i] ?? 0, 0.999)) }}
              transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
            />
          </g>
        );
      })}
      <line
        x1={C + Math.cos(capA) * px(1.32)}
        y1={C + Math.sin(capA) * px(1.32)}
        x2={C + Math.cos(capA) * px(2.95)}
        y2={C + Math.sin(capA) * px(2.95)}
        stroke="#8ef5cf"
        strokeWidth={1.5}
      />
    </svg>
  );
}
