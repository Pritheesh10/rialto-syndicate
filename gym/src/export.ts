import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mean, summarize, type RunResult, type RunSummary } from "./metrics.js";

/** Write one run as JSON (everything) and CSV (one row per loan). */
export function exportRun(dir: string, r: RunResult): RunSummary {
  mkdirSync(dir, { recursive: true });
  const base = `${r.label}-seed${r.seed}-${r.arm}`;
  writeFileSync(join(dir, `${base}.json`), JSON.stringify(r, null, 2));
  const head = ["bond", "batch", "archetype", "hiddenPdBps", "fairRateBps", "reserveRateBps", "funded", "fundedAmount", "rateBps", "defaulted", "lenders", "lenderPnl", "forfeited", "settledBy"];
  const rows = r.loans.map((l) =>
    [
      l.bond, l.batch, l.archetype, l.hiddenPdBps, l.fairRateBps, l.reserveRateBps, l.funded, l.fundedAmount, l.rateBps, l.defaulted,
      l.positions.map((p) => `${p.persona}:${p.principal}`).join(" "),
      l.positions.reduce((s, p) => s + BigInt(p.pnl), 0n).toString(),
      l.forfeited, l.settledBy,
    ].join(","),
  );
  writeFileSync(join(dir, `${base}.csv`), [head.join(","), ...rows].join("\n") + "\n");
  if (r.epochs.length > 0) {
    const names = Object.keys(r.epochs[0]!.allocation);
    const eh = ["epoch", "time", "nav", "sharePrice", ...names.map((n) => `alloc_${n}`), ...names.map((n) => `skill_${n}`)];
    const er = r.epochs.map((e) => [e.epoch, e.time, e.nav, e.sharePrice.toFixed(6), ...names.map((n) => e.allocation[n]), ...names.map((n) => e.skill[n])].join(","));
    writeFileSync(join(dir, `${base}-epochs.csv`), [eh.join(","), ...er].join("\n") + "\n");
  }
  return summarize(r);
}

const usd = (s: string) => (Number(BigInt(s)) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 0 });

/** The cross-run table: summary.json, summary.csv and RESULTS.md. */
export function exportSummary(dir: string, all: RunSummary[], meta: { commitments: Record<string, string>; startedAt: string; seconds: number }): void {
  writeFileSync(join(dir, "summary.json"), JSON.stringify({ ...meta, runs: all }, null, 2));
  const head = ["label", "arm", "seed", "loansOffered", "loansFunded", "defaultsFunded", "lenderPnl", "mispricingBps", "absMispricingBps", "relMispricingPct", "forfeitCount", "forfeitedDeposits", "depositorPnl", "shares", "finalAllocationPct"];
  const rows = all.map((s) =>
    [
      s.label, s.arm, s.seed, s.loansOffered, s.loansFunded, s.defaultsFunded, s.lenderPnl, s.mispricingBps, s.absMispricingBps, s.relMispricingPct, s.forfeitCount, s.forfeitedDeposits,
      s.depositorPnl ?? "",
      s.personas.map((p) => `${p.persona}:${p.sharePct}%`).join(" "),
      Object.entries(s.finalAllocationPct).map(([k, v]) => `${k}:${v}%`).join(" "),
    ].join(","),
  );
  writeFileSync(join(dir, "summary.csv"), [head.join(","), ...rows].join("\n") + "\n");

  const md: string[] = [];
  md.push("# Credit Gym results", "");
  md.push(`Generated ${meta.startedAt} by \`npm run gym\` (${meta.seconds}s). Local anvil, rule-based personas (no API keys), MockHSS firing every schedule.`, "");
  md.push("Predictions were written before this run: see [PREDICTIONS.md](../PREDICTIONS.md).", "");
  md.push("Seed commitments (keccak256 of the seed, fixed before the run):", "");
  for (const [k, v] of Object.entries(meta.commitments)) md.push(`- seed ${k}: \`${v}\``);
  md.push("");
  md.push("| run | arm | seed | funded | defaults | lender P&L (USDC) | mispricing (bps, signed) | abs mispricing | vs fair | forfeits | share of principal | final vault allocation |");
  md.push("|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const s of all) {
    md.push(
      `| ${s.label} | ${s.arm} | ${s.seed} | ${s.loansFunded}/${s.loansOffered} | ${s.defaultsFunded} | ${usd(s.lenderPnl)} | ${s.mispricingBps} | ${s.absMispricingBps} | ${s.relMispricingPct > 0 ? "+" : ""}${s.relMispricingPct}% | ${s.forfeitCount} | ${s.personas.map((p) => `${p.persona} ${p.sharePct}%`).join(", ")} | ${Object.entries(s.finalAllocationPct).map(([k, v]) => `${k} ${v}%`).join(", ")} |`,
    );
  }
  md.push("");
  md.push("## Means over the main seeds", "");
  md.push("| arm | lender P&L (USDC) | mispricing (bps) | abs mispricing (bps) | copycat share | careful share |");
  md.push("|---|---|---|---|---|---|");
  for (const arm of ["rialto-v1", "syndicate"] as const) {
    const xs = all.filter((s) => s.arm === arm && s.label === "main");
    if (xs.length === 0) continue;
    const share = (p: string) => mean(xs.map((s) => s.personas.find((x) => x.persona === p)?.sharePct ?? 0)).toFixed(1);
    md.push(
      `| ${arm} | ${usd(String(Math.round(mean(xs.map((s) => Number(BigInt(s.lenderPnl)))))))} | ${mean(xs.map((s) => s.mispricingBps)).toFixed(0)} | ${mean(xs.map((s) => s.absMispricingBps)).toFixed(0)} | ${share("copycat")}% | ${share("careful")}% |`,
    );
  }
  md.push("");
  writeFileSync(join(dir, "RESULTS.md"), md.join("\n"));
}
