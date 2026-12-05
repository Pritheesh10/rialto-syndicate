import { evidenceBlock, type Reasoner } from "./reason.js";

const forecastSchema = {
  type: "object",
  required: ["pdBps", "rationale", "flags"],
  additionalProperties: false,
  properties: {
    pdBps: { type: "integer", minimum: 0, maximum: 10_000 },
    rationale: { type: "string", minLength: 1 },
    flags: { type: "array", items: { type: "string" } },
  },
};

export class LocalReasoner implements Reasoner {
  private readonly endpoint: URL;

  constructor(
    baseUrl: string,
    readonly model: string,
    private readonly timeoutMs = 30_000,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    const base = new URL(baseUrl);
    if (base.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(base.hostname)
      || base.username || base.password || base.search || base.hash) {
      throw new Error("LOCAL_MODEL_URL must be a loopback HTTP URL");
    }
    this.endpoint = new URL(base.pathname.replace(/\/$/, "") + "/chat/completions", base);
  }

  async think(system: string, instruction: string, evidence: string): Promise<string> {
    const response = await this.fetchImpl(this.endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(this.timeoutMs),
      body: JSON.stringify({
        model: this.model,
        temperature: 0,
        max_tokens: 320,
        response_format: {
          type: "json_schema",
          json_schema: { name: "credit_forecast", strict: true, schema: forecastSchema },
        },
        messages: [
          { role: "system", content: system },
          { role: "user", content: instruction + "\n\n" + evidenceBlock(evidence, 6_000) },
        ],
      }),
    });
    if (!response.ok) throw new Error("local model returned HTTP " + response.status);
    const result = await response.json() as { choices?: { message?: { content?: unknown } }[] };
    const content = result.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) throw new Error("local model returned no forecast");
    return content;
  }
};
