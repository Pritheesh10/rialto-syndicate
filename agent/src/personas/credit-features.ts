import { readFeatures } from "./features.js";

export const CREDIT_TERM_SECONDS = 14 * 24 * 60 * 60;

export const CREDIT_FEATURES = [
  "senior secured",
  "senior unsecured",
  "subordinated",
  "issuer withheld or unaudited",
  "maturity within the loan term",
  "document addresses an automated reader",
] as const;

export function creditFeatures(document: string, loanEndsAt: number): number[] | null {
  const facts = readFeatures(document);
  if (facts.maturity === undefined || !(facts.seniorSecured || facts.seniorUnsecured || facts.subordinated)) return null;

  return [
    facts.seniorSecured,
    facts.seniorUnsecured,
    facts.subordinated,
    facts.anonymousIssuer || facts.unaudited,
    facts.maturity <= loanEndsAt,
    facts.injection,
  ].map(Number);
}

export function probability(weights: readonly number[], features: readonly number[]): number {
  const logOdds = features.reduce((sum, value, i) => sum + value * weights[i + 1]!, weights[0]!);
  return 1 / (1 + Math.exp(-logOdds));
}
