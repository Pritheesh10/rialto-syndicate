import { readFileSync } from "node:fs";
import { CREDIT_TERM_SECONDS } from "../src/personas/credit-features.js";
import { TrainedPersona } from "../src/personas/trained.js";

const [path, start] = process.argv.slice(2);
const loanStart = start ? Date.parse(start) / 1000 : Math.floor(Date.now() / 1000);
if (!path || !Number.isFinite(loanStart)) {
  console.error("Usage: npm run forecast:credit -- <prospectus.txt> [loan start as ISO date]");
  process.exit(1);
}

const forecast = await new TrainedPersona().assess(readFileSync(path, "utf8"), {
  requestId: 0n,
  principal: 10_000_000_000n,
  amount: 4_000_000_000n,
  termSeconds: CREDIT_TERM_SECONDS,
  loanEndsAt: loanStart + CREDIT_TERM_SECONDS,
});
if (!forecast) {
  console.error("The synthetic model needs a stated maturity date and recognizable bond seniority.");
  process.exit(1);
}
console.log(JSON.stringify(forecast, (_, value) => typeof value === "bigint" ? value.toString() : value, 2));
