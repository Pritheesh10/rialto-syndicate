"use client";

import { animate, motion, useInView, useMotionValue, useReducedMotion, useTransform, type HTMLMotionProps } from "framer-motion";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type PointerEvent } from "react";

/* ------------------------------------------------------------ intro state */

/**
 * Whether the opening sequence has finished. Panels wait for it, so they
 * materialise as the rings land instead of sitting behind the curtain.
 */
export type IntroPhase = "pending" | "playing" | "gone";
export const IntroContext = createContext<{ done: boolean; landed: boolean; phase: IntroPhase; replay: () => void }>({
  done: true,
  landed: true,
  phase: "gone",
  replay: () => {},
});
export const useIntro = () => useContext(IntroContext);

export const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * A panel that assembles itself: it rises out of a blur and a clip that opens
 * from its centre line, a little later the further it sits from the gauge.
 */
export function Reveal({
  children,
  delay = 0,
  className,
  as = "div",
  y = 26,
  ...rest
}: { children: ReactNode; delay?: number; className?: string; as?: "div" | "section" | "article"; y?: number } & Omit<HTMLMotionProps<"div">, "children">) {
  const { done } = useIntro();
  const reduce = useReducedMotion();
  const M = as === "section" ? motion.section : as === "article" ? motion.article : motion.div;
  return (
    <M
      className={className}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y, filter: "blur(14px)", clipPath: "inset(18% 0% 18% 0% round 22px)" }}
      animate={
        done
          ? reduce
            ? // useReducedMotion() is null on the server, so the first render may have used the
              // blurred, clipped start; clear those too or reduced-motion users see a blur.
              { opacity: 1, y: 0, filter: "none", clipPath: "none" }
            : {
                opacity: 1,
                y: 0,
                filter: "blur(0px)",
                clipPath: "inset(0% 0% 0% 0% round 22px)",
                // A filter or clip left on an ancestor makes it a backdrop root, and the glass
                // inside would stop blurring the page behind it. Clear both once settled.
                transitionEnd: { filter: "none", clipPath: "none" },
              }
          : undefined
      }
      transition={{ duration: 1.1, delay: done ? delay : 0, ease: EASE }}
      {...(rest as object)}
    >
      {children}
    </M>
  );
}

/** Glass card whose rim catches a light that follows the pointer. */
export function Glass({ children, className = "", style, ...rest }: { children: ReactNode; className?: string; style?: React.CSSProperties } & React.HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  return (
    <div ref={ref} className={`glass ${className}`} style={style} onPointerMove={onMove} {...rest}>
      {children}
    </div>
  );
}

/**
 * A number that counts to its value and, when the value changes, rolls from
 * the old one. Digits stay tabular so the width never jumps.
 */
export function Counter({
  value,
  format,
  duration = 1.4,
  className,
  start = true,
}: {
  value: number;
  format: (n: number) => string;
  duration?: number;
  className?: string;
  start?: boolean;
}) {
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!start || !inView) return;
    if (reduce) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration, ease: EASE });
    return () => c.stop();
  }, [value, start, inView, duration, mv, reduce]);
  return (
    <motion.span ref={ref} className={`num ${className ?? ""}`}>
      {text}
    </motion.span>
  );
}

/**
 * Hex that settles: each character cycles through random hex for a moment and
 * then locks to its real value, left to right. Used where a sealed commit is
 * opened, which is the one place on these pages a hash "becomes" something.
 */
export function Unseal({ text, className, run = true, speed = 22 }: { text: string; className?: string; run?: boolean; speed?: number }) {
  const [shown, setShown] = useState(text);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!run || reduce) {
      setShown(text);
      return;
    }
    const hex = "0123456789abcdef";
    let frame = 0;
    const total = text.length + 8;
    const id = setInterval(() => {
      frame += 1;
      const settled = Math.max(0, frame - 8);
      setShown(
        text
          .split("")
          .map((ch, i) => (i < settled || ch === "x" || ch === "…" ? ch : hex[Math.floor(Math.random() * 16)]))
          .join(""),
      );
      if (frame >= total) {
        clearInterval(id);
        setShown(text);
      }
    }, speed);
    return () => clearInterval(id);
  }, [text, run, reduce, speed]);
  return <span className={className}>{shown}</span>;
}

/** Three-dimensional pointer tilt, for the note cards. */
export function Tilt({ children, className, max = 12 }: { children: ReactNode; className?: string; max?: number }) {
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (reduce) return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    animate(rx, (0.5 - py) * max, { duration: 0.4, ease: EASE });
    animate(ry, (px - 0.5) * max, { duration: 0.4, ease: EASE });
    el.style.setProperty("--sx", `${px * 100}%`);
    el.style.setProperty("--sy", `${py * 100}%`);
    el.style.setProperty("--ang", `${px * 180}deg`);
  };
  const reset = () => {
    animate(rx, 0, { duration: 0.8, ease: EASE });
    animate(ry, 0, { duration: 0.8, ease: EASE });
  };
  return (
    <motion.div ref={ref} className={className} style={{ rotateX: rx, rotateY: ry, transformPerspective: 1000 }} onPointerMove={onMove} onPointerLeave={reset}>
      {children}
    </motion.div>
  );
}
