import { describe, expect, it } from "vitest";
import { keccak256, toBytes } from "viem";
import { joinChunks, matchOpinions } from "../src/syndicate/verify.js";

const A = "0x00000000000000000000000000000000000000a1" as const;
const B = "0x00000000000000000000000000000000000000b2" as const;
const C = "0x00000000000000000000000000000000000000c3" as const;

describe("opinion verification", () => {
  const op = '{"kind":"rialto-syndicate/opinion@1","pdBps":1500}';
  const long = "x".repeat(1500);

  it("matches revealed commitments to the topic message that hashes to their opinionHash", () => {
    const msgs = joinChunks([
      { sequence_number: 5, consensus_timestamp: "100.1", message: Buffer.from(op).toString("base64") },
      { sequence_number: 6, consensus_timestamp: "100.2", message: Buffer.from(long.slice(0, 1024)).toString("base64"), chunk_info: { number: 1, initial_transaction_id: { account_id: "0.0.9", transaction_valid_start: "1" } } },
      { sequence_number: 7, consensus_timestamp: "100.3", message: Buffer.from(long.slice(1024)).toString("base64"), chunk_info: { number: 2, initial_transaction_id: { account_id: "0.0.9", transaction_valid_start: "1" } } },
    ]);
    expect(msgs).toHaveLength(2);
    const out = matchOpinions(
      [
        { member: A, state: 1, opinionHash: keccak256(toBytes(op)) },
        { member: B, state: 3, opinionHash: keccak256(toBytes(long)) },
        { member: C, state: 2, opinionHash: keccak256(toBytes("never shown")) },
      ],
      msgs,
    );
    expect(out.map((m) => m.state)).toEqual(["matched", "matched", "not-revealed"]);
    expect(out[0]!.sequence).toBe(5);
    expect(out[1]!.sequence).toBe(6);
  });

  it("reports an opinion edited after commit as missing", () => {
    const msgs = joinChunks([{ sequence_number: 1, consensus_timestamp: "1.0", message: Buffer.from(op.replace("1500", "150")).toString("base64") }]);
    const out = matchOpinions([{ member: A, state: 1, opinionHash: keccak256(toBytes(op)) }], msgs);
    expect(out[0]!.state).toBe("missing");
  });
});
