import { describe, expect, it, vi } from "vitest";
import { LocalReasoner } from "../src/local-reasoner.js";

describe("local underwriting model", () => {
  it("requests a bounded structured forecast on the loopback server", async () => {
    const forecast = JSON.stringify({ pdBps: 425, rationale: "Revenue concentration", flags: [] });
    const fetchModel = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: forecast } }],
    })));
    const reasoner = new LocalReasoner("http://127.0.0.1:8090/v1/", "qwen-demo", 1_000, fetchModel);
    await expect(reasoner.think("System rules", "Forecast the risk", "Bond evidence")).resolves.toBe(forecast);
    const [url, options] = fetchModel.mock.calls[0]!;
    expect(String(url)).toBe("http://127.0.0.1:8090/v1/chat/completions");
    expect(options).toMatchObject({ redirect: "error" });
    expect(JSON.parse(String(options?.body))).toMatchObject({
      model: "qwen-demo",
      response_format: { type: "json_schema" },
      messages: [
        { role: "system", content: "System rules" },
        { role: "user", content: "Forecast the risk\n\nBond evidence" },
      ],
    });
  });

  it("rejects a non-local endpoint", () => {
    expect(() => new LocalReasoner("https://example.com/v1", "qwen-demo")).toThrow(/loopback/);
  });
});
