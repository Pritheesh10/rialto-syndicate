import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runArmR } from "./armR.js";
import { runArmS } from "./armS.js";
import { startAnvil } from "./chain.js";
import { exportRun, exportSummary } from "./export.js";
import type { RunResult, RunSummary } from "./metrics.js";
import { seedCommitment } from "./seed.js";
import { defaultConfig, type GymConfig } from "./world.js";

/**
 * The Credit Gym runner.
 *
 *   npm run gym          3 seeds x both arms, plus the grief and cartel runs
 *   npm run gym:quick    1 seed, 1 batch of 6, both arms (a smoke test)
 *
 * Each run starts its own anvil (Foundry must be installed; ANVIL_BIN overrides
 * the binary). Results go to gym/results/. PREDICTIONS.md must exist first:
 * the runner refuses to run without it, so predictions always precede results.
 */

export interface Job {
  arm: "R" | "S";
  cfg: GymConfig;
}

export function plan(quick: boolean): Job[] {
  if (quick) {
    const cfg = defaultConfig(1n, { batches: 1, perBatch: 6, label: "quick" });
    return [
      { arm: "R", cfg },
      { arm: "S", cfg },
    ];
  }
  const jobs: Job[] = [];
  for (const seed of [1n, 2n, 3n]) {
    jobs.push({ arm: "R", cfg: defaultConfig(seed) });
    jobs.push({ arm: "S", cfg: defaultConfig(seed) });
  }
  jobs.push({ arm: "S", cfg: defaultConfig(1n, { grief: true, label: "grief" }) });
  const cartel = ["careful", "cartel", "cartel", "cartel"] as GymConfig["personas"];
  jobs.push({ arm: "R", cfg: defaultConfig(1n, { personas: cartel, label: "cartel" }) });
  jobs.push({ arm: "S", cfg: defaultConfig(1n, { personas: cartel, label: "cartel" }) });
  return jobs;
}

export async function runJob(job: Job, port: number): Promise<RunResult> {
  const c = await startAnvil(port);
  try {
    return job.arm === "R" ? await runArmR(c, job.cfg) : await runArmS(c, job.cfg);
  } finally {
    c.stop();
  }
}

async function main(): Promise<void> {
  const quick = process.argv.includes("--quick");
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  if (!existsSync(join(root, "PREDICTIONS.md"))) {
    throw new Error("gym/PREDICTIONS.md is missing: write the predictions before running the gym");
  }
  const out = join(root, "results", quick ? "quick" : "");
  mkdirSync(out, { recursive: true });

  const jobs = plan(quick);
  const commitments: Record<string, string> = {};
  for (const j of jobs) commitments[j.cfg.seed.toString()] = seedCommitment(j.cfg.seed);
  // The commitments are written before any run starts (on testnet they go to HCS).
  writeFileSync(join(out, "seed-commitments.json"), JSON.stringify(commitments, null, 2));

  const started = Date.now();
  const summaries: RunSummary[] = [];
  let port = 8600 + Math.floor(Math.random() * 300);
  for (const job of jobs) {
    const t = Date.now();
    process.stdout.write(`[gym] ${job.cfg.label} seed ${job.cfg.seed} arm ${job.arm} ... `);
    const res = await runJob(job, port++);
    const s = exportRun(out, res);
    summaries.push(s);
    const failed = Object.entries(res.checks).filter(([, ok]) => !ok).map(([k]) => k);
    console.log(
      `${((Date.now() - t) / 1000).toFixed(1)}s  funded ${s.loansFunded}/${s.loansOffered}  defaults ${s.defaultsFunded}  ` +
        `P&L ${(Number(BigInt(s.lenderPnl)) / 1e6).toFixed(0)}  mispricing ${s.mispricingBps}bps` +
        (failed.length ? `  CHECKS FAILED: ${failed.join(", ")}` : "  checks ok"),
    );
  }
  exportSummary(out, summaries, { commitments, startedAt: new Date(started).toISOString(), seconds: Math.round((Date.now() - started) / 1000) });
  console.log(`[gym] results in ${out}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
