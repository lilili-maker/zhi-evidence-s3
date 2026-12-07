import { describe, expect, it, vi } from "vitest";
import { getResearchProviders } from "../../server/providers";
import { runResearch } from "../../server/research/research-pipeline";
import { ResearchFailure } from "../../server/utils/errors";
import type { ResearchProviders } from "../../server/providers/contracts";

const question = "AI 编程助手影响学习吗？";
const mock = () => getResearchProviders({ RESEARCH_MODE: "mock" });

describe("research pipeline", () => {
  it("calls both search providers in the initial round", async () => {
    const providers = mock();
    const calls = providers.search.map((provider) => vi.spyOn(provider, "search"));
    const result = await runResearch(question, providers);
    for (const search of calls) {
      expect(search.mock.calls.slice(0, 2)).toEqual(result.plan.queries.map((query) => [query]));
    }
    expect(result.searches.filter(({ round }) => round === "initial")).toHaveLength(4);
  });

  it("then calls both providers again with claim-specific queries", async () => {
    const providers = mock();
    const calls = providers.search.map((provider) => vi.spyOn(provider, "search"));
    const result = await runResearch(question, providers);
    const counter = result.searches.filter(row => row.round === "counter");
    expect(counter.filter(row => row.roundNewSourceIds.length)).toHaveLength(4);
    const discoveries = counter.flatMap(row => row.newSourceIds);
    expect(discoveries.length).toBe(new Set(discoveries).size);
    expect(new Set(discoveries)).toEqual(new Set(counter.flatMap(row => row.roundNewSourceIds)));
    for (const search of calls) {
      expect(search).toHaveBeenCalledTimes(4);
      expect(search.mock.calls.slice(2).every(([query]) => !result.plan.queries.includes(query))).toBe(true);
    }
  });

  it("connects a new opposing source to the original claim", async () => {
    const result = await runResearch(question, mock());
    const primary = result.claims[0];
    const search = result.searches.find(({ round, platform, claimId }) =>
      round === "counter" && platform === "web" && claimId === primary.id);
    const evidence = result.evidence.find(({ sourceId }) => search?.newSourceIds.includes(sourceId));
    expect(evidence?.excerpt).toContain("用时更长");
    expect(result.relations).toContainEqual(expect.objectContaining({
      claimId: primary.id, evidenceId: evidence?.id, stance: "contradicts",
    }));
  });

  it("deduplicates tracked URLs, preserving one original traceable URL", async () => {
    const result = await runResearch(question, mock());
    expect(result.sources).toHaveLength(4);
    const timed = result.sources.filter(({ url }) => url.includes("timed-practice"));
    expect(timed).toHaveLength(1);
    expect(timed[0].url).toContain("utm_source=mock");
    expect(new Set(result.evidence.map(({ sourceId }) => sourceId)).size).toBe(4);
  });

  it("rejects unknown evidence IDs from relations, diagnosis and report synthesis", async () => {
    const providers = mock();
    const stock = providers.model;
    providers.model = {
      async analyze(task, input) {
        const response = await stock.analyze(task, input) as Record<string, unknown>;
        if (task === "relations") {
          return { relations: [
            ...response.relations as unknown[],
            { claimId: "c_1", evidenceId: "fake-evidence", stance: "contradicts", rationale: "fake" },
          ] };
        }
        if (task === "analysis") {
          return { ...response, gaps: [{ kind: "source_quality", description: "fake", evidenceIds: ["fake-evidence"] }] };
        }
        if (task === "summary") {
          return { ...response, conclusion: "Unsupported conclusion", evidenceIds: ["fake-evidence"] };
        }
        return response;
      },
    };
    const result = await runResearch(question, providers);
    const evidenceIds = new Set(result.evidence.map(({ id }) => id));
    const claims = new Set(result.claims.map(({ id }) => id));
    const sources = new Set(result.sources.map(({ id }) => id));
    expect(result.relations.length).toBeGreaterThan(0);
    for (const relation of result.relations) {
      expect(evidenceIds.has(relation.evidenceId)).toBe(true);
      expect(claims.has(relation.claimId)).toBe(true);
    }
    for (const item of result.evidence) {
      expect(sources.has(item.sourceId)).toBe(true);
      expect(item.excerptType).toBe("search_snippet");
    }
    for (const item of [...result.report.sections, ...result.gaps, ...result.contradictions]) {
      expect(item.evidenceIds.every((id) => evidenceIds.has(id))).toBe(true);
    }
    expect(result.report.sections.find(({ heading }) => heading === "核心结论")).toMatchObject({
      text: "目前证据不足。", evidenceIds: [],
    });
  });

  it("renders synthesized conclusions without model-generated hyperlinks", async () => {
    const providers = mock();
    const stock = providers.model;
    providers.model = {
      async analyze(task, input) {
        const response = await stock.analyze(task, input) as Record<string, unknown>;
        if (task === "summary") {
          return { ...response, conclusion: "See [the material](https://invented.invalid/a) and https://not-cited.invalid/b for details." };
        }
        return response;
      },
    };
    const result = await runResearch(question, providers);
    const conclusion = result.report.sections.find(({ heading }) => heading === "核心结论");
    expect(conclusion?.text).toContain("the material");
    expect(conclusion?.text).not.toContain(".invalid");
    expect(conclusion?.evidenceIds.length).toBeGreaterThan(0);
  });

  it("marks the absence of a new counter-source", async () => {
    const providers = mock();
    for (const channel of providers.search) {
      const search = channel.search.bind(channel);
      vi.spyOn(channel, "search").mockImplementation((query) => query.startsWith("反向检索") ? Promise.resolve([]) : search(query));
    }
    const result = await runResearch(question, providers);
    expect(result.gaps.filter(({ kind }) => kind === "counter_missing")).toHaveLength(result.claims.length);
  });

  it("reports incomplete coverage with one channel unavailable", async () => {
    const providers = mock();
    vi.spyOn(providers.search[1], "search").mockRejectedValue(new ResearchFailure("PROVIDER_UNAVAILABLE", "offline"));
    const result = await runResearch(question, providers);
    expect(result.searches.filter(({ platform }) => platform === "web").every(({ status }) => status === "unavailable")).toBe(true);
    expect(result.gaps.some(({ kind }) => kind === "counter_incomplete")).toBe(true);
    expect(result.report.sections.find(({ heading }) => heading === "研究局限")?.text).toContain("检索覆盖不完整");
  });

  it("can finish without any Grok configuration", async () => {
    const providers = getResearchProviders({ RESEARCH_MODE: "mock" });
    const result = await runResearch(question, providers);
    expect(result.report.title).toContain("模拟");
    expect(result.report.sections.some(({ evidenceIds }) => evidenceIds.length > 0)).toBe(true);
  });

  it("has an insufficient-evidence outcome if both channels return no results", async () => {
    const providers: ResearchProviders = mock();
    for (const provider of providers.search) vi.spyOn(provider, "search").mockResolvedValue([]);
    const result = await runResearch(question, providers);
    expect(result.claims).toEqual([]);
    expect(result.searches.some(({ round }) => round === "counter")).toBe(false);
    expect(result.report.sections.find(({ heading }) => heading === "核心结论")?.text).toBe("目前证据不足。");
  });
});
