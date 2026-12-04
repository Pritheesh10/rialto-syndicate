"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { EASE, useIntro } from "./motion";

/** Page title block: the eyebrow, a serif headline whose italic half is lit in copper, and a lede. */
export default function PageHead({ eyebrow, title, lede, actions }: { eyebrow: string; title: ReactNode; lede?: ReactNode; actions?: ReactNode }) {
  const { done } = useIntro();
  const show = (d: number) => ({
    initial: { opacity: 0, y: 18, filter: "blur(10px)" },
    animate: done ? { opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } } : {},
    transition: { duration: 0.9, delay: d, ease: EASE },
  });
  return (
    <header className="phead">
      <div>
        <motion.div className="eyebrow" {...show(0)}>
          {eyebrow}
        </motion.div>
        <motion.h1 {...show(0.08)}>{title}</motion.h1>
        {lede ? <motion.p {...show(0.16)}>{lede}</motion.p> : null}
      </div>
      {actions ? (
        <motion.div className="actions" {...show(0.24)}>
          {actions}
        </motion.div>
      ) : null}
    </header>
  );
}
