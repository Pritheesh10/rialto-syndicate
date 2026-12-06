"use client";

import { motion, useReducedMotion } from "framer-motion";

/** Every navigation inside the Syndicate fades the new page up out of a soft blur. */
export default function Template({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14, filter: "blur(8px)" }}
      animate={reduce ? { opacity: 1, y: 0, filter: "none", transform: "none" } : { opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none", transform: "none" } }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
