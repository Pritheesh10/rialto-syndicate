import type { GymConfig } from "./world.js";

/** The run's configuration as plain JSON (bigints as decimal strings). */
export function configRecord(cfg: GymConfig): Record<string, string | number | boolean | string[]> {
  const out: Record<string, string | number | boolean | string[]> = {};
  for (const [k, v] of Object.entries(cfg)) {
    out[k] = typeof v === "bigint" ? v.toString() : (v as string | number | boolean | string[]);
  }
  return out;
}
