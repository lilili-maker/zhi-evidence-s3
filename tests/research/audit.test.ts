import { describe, expect, it, vi } from "vitest";
import { auditProviders } from "../../server/research/audit";
import { getResearchProviders } from "../../server/providers";
import { ZhihuSearchProvider } from "../../server/providers/zhihu-search";
import { jobContext, searchContext } from "../../server/utils/request-context";
import { fetchJson } from "../../server/utils/errors";
import { toPublicResult } from "../../server/research/public-result";
import { runResearch } from "../../server/research/research-pipeline";

describe("provider audit and provenance", () => {
  it("ties each outbound attempt to the counter claim and redacts response text", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ Code: 0, Data: { Items: [{
        Title: "fixture", Url: "https://example.invalid/result", ContentText: "private excerpt",
      }] } }));
    const providers = getResearchProviders({ RESEARCH_MODE: "mock" });
    providers.mode = "live";
    providers.search[0] = new ZhihuSearchProvider("fixture-credential", fetcher);
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await jobContext.run({ jobId: "test-job", signal: AbortSignal.timeout(5000) }, () =>
        searchContext.run({ round: 2, claimId: "c_5" }, () => auditProviders(providers).search[0].search("private query")));
      expect(fetcher).toHaveBeenCalledTimes(2);
      const lines = log.mock.calls.map(([value]) => JSON.parse(value));
      expect(lines).toMatchObject([
        { jobId: "test-job", searchRound: 2, claimId: "c_5", phase: "counter_search", status: "failed", retryCount: 0 },
        { jobId: "test-job", searchRound: 2, claimId: "c_5", phase: "counter_search", status: "success", retryCount: 1, resultCount: 1 },
      ]);
      expect(lines[0].callId).not.toBe(lines[1].callId);
      expect(lines[1].sourceIds).toHaveLength(1);
      expect(JSON.stringify(lines)).not.toMatch(/private excerpt|private query|fixture-credential/);
    } finally { log.mockRestore(); }
  });

  it("audits a missing credential as unsent", async () => {
    const providers = getResearchProviders({ RESEARCH_MODE: "mock" });
    providers.mode = "live";
    providers.search[1] = new ZhihuSearchProvider(undefined);
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await expect(jobContext.run({ jobId: "no-key", signal: AbortSignal.timeout(5000) }, () =>
        auditProviders(providers).search[1].search("private"))).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
      expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({ status: "not_sent", resultCount: 0 });
    } finally { log.mockRestore(); }
  });

  it("publishes successful empty searches and explains failed or unsent searches", async () => {
    const data = await runResearch("fixture", getResearchProviders({ RESEARCH_MODE: "mock" }));
    const rows = data.searches.filter(r => r.round === "counter");
    const extra = (status: typeof rows[number]["status"]) => ({ ...rows[0], status, sourceIds: [], roundNewSourceIds: [], newSourceIds: [] });
    data.searches.push(extra("not_sent"), extra("rate_limited"), extra("ok"));
    const result = toPublicResult("fixture", data);
    expect(result.counterSearches).toHaveLength(rows.length + 1);
    expect(result.counterSearches.at(-1)?.evidenceIds).toEqual([]);
    expect(result.report.limitations.join(" ")).toMatch(/请求未发出/);
    expect(result.report.limitations.join(" ")).toMatch(/限流/);
  });

  it("bounds an unresponsive provider with an abort signal", async () => {
    const slow: typeof fetch = async (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("timeout")), { once: true });
    });
    await expect(fetchJson(slow, new URL("https://example.invalid/"), {}, "test", 10))
      .rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
  });

  it("rejects an invented quotation or orphaned report reference", async () => {
    const question = "test";
    const result = await runResearch(question, getResearchProviders({ RESEARCH_MODE: "mock" }));
    const corrupted = structuredClone(result);
    corrupted.evidence[0].excerpt += " invented";
    expect(() => toPublicResult(question, corrupted)).toThrow(/校验/);
    result.report.sections[0].evidenceIds.push("unknown");
    expect(() => toPublicResult(question, result)).toThrow(/校验/);
  });
});
