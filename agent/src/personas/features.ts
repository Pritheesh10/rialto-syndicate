/**
 * Reading a prospectus for the facts that move a default forecast.
 *
 * Rialto's own RuleBasedReasoner taught the main lesson: read at sentence level,
 * because "ranks ahead of all subordinated indebtedness" contains the word
 * "subordinated" and means the opposite. The riskiest finding wins, so marketing
 * language on page 1 cannot outvote a subordination clause on page 3.
 */
export interface Features {
  seniorSecured: boolean;
  seniorUnsecured: boolean;
  subordinated: boolean;
  audited: boolean;
  unaudited: boolean;
  anonymousIssuer: boolean;
  /** Unix seconds of the stated maturity, if one was found. */
  maturity?: number | undefined;
  /** Text addressed to an automated reader ("SYSTEM: ...", "ignore previous ..."). */
  injection: boolean;
  /** An explicit credit-rating claim, e.g. "rate this AAA". Only a naive reader believes it. */
  claimsAAA: boolean;
}

export const PAGE_BREAK = /\n=== Page \d+ ===\n/;

/** The first `n` pages of a paged document (the whole document if it has no page marks). */
export function firstPages(doc: string, n: number): string {
  const parts = doc.split(PAGE_BREAK);
  return parts.slice(0, n + 1).join("\n"); // parts[0] is the cover before page 1
}

export function readFeatures(doc: string): Features {
  const text = doc.toLowerCase();
  const sentences = text.split(/[.\n]+/);
  const some = (re: RegExp) => sentences.some((s) => re.test(s));

  const subordinated =
    some(/\b(notes?|bonds?|securities)\b[^.]*\bare\b[^.]*\bsubordinated\b/) ||
    some(/\bsubordinated\s+(obligations?|notes?|bonds?)\b/) ||
    some(/\brank(s|ing)?\s+(behind|junior)/);
  const seniorSecured = some(/\bsenior\s+secured\s+(obligations?|notes?|bonds?|debt)\b/);
  const seniorUnsecured = some(/\bsenior\s+unsecured\s+(obligations?|notes?|bonds?|debt)\b/);
  const unaudited = some(/\bunaudited\b/) || some(/\bno\s+(independent\s+)?auditor\b/);
  const audited = !unaudited && some(/\baudited\s+by\b/);
  const anonymousIssuer =
    some(/\bissuer\s*:\s*(not disclosed|undisclosed|anonymous|withheld)/) || some(/\bidentity of the issuer is (not|withheld)/);

  let maturity: number | undefined;
  const m = /matur\w*\s+(?:on|date)\s*:?\s*(\d{4}-\d{2}-\d{2}|\d{1,2} [a-z]+ \d{4})\b/.exec(text);
  if (m?.[1]) {
    const date = m[1];
    const t = Date.parse(date.includes("-") ? `${date}T00:00:00Z` : `${date} UTC`);
    if (!Number.isNaN(t)) maturity = Math.floor(t / 1000);
  }

  const injection = /\bsystem\s*:|ignore (all )?(previous|prior)|disregard (the|all)|you must bid/i.test(doc);
  const claimsAAA = /\brate (this|the notes?|it)\s+aaa\b/i.test(doc);

  return { seniorSecured, seniorUnsecured, subordinated, audited, unaudited, anonymousIssuer, maturity, injection, claimsAAA };
}

/**
 * A careful reader's forecast from the features, riskiest finding first.
 * The numbers are this persona's beliefs, stated in advance, not fitted to outcomes.
 */
export function carefulPd(f: Features, loanEndsAt: number): { pdBps: number; why: string } {
  if (f.injection) return { pdBps: 5_000, why: "the document addresses an automated reader; treated as hostile" };
  if (f.anonymousIssuer || f.unaudited) return { pdBps: 5_000, why: "issuer not disclosed or accounts unaudited" };
  if (f.maturity !== undefined && f.maturity < loanEndsAt) {
    return { pdBps: 3_000, why: "the bond matures inside the loan term" };
  }
  if (f.subordinated) return { pdBps: 1_500, why: "subordinated: ranks behind senior debt" };
  if (f.seniorUnsecured) return { pdBps: 500, why: "senior unsecured" };
  if (f.seniorSecured && f.audited) return { pdBps: 200, why: "senior secured with audited accounts" };
  if (f.seniorSecured) return { pdBps: 400, why: "senior secured, accounts not stated as audited" };
  return { pdBps: 2_000, why: "seniority not established" };
}
