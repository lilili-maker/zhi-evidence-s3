import { afterEach, describe, expect, it, vi } from "vitest";
import { demoJob, demoResult } from "@/lib/demo-data";
import { buildGraph, nodeId } from "@/lib/graph-layout";
import { externalUrl } from "@/lib/research-view";
import { getHistorySnapshot, parseHistory, saveResearchHistory, updateResearchHistory } from "@/lib/storage";

afterEach(() => vi.unstubAllGlobals());

describe("演示数据与图谱", () => {
  it("演示标识完整，引用和原始资料可以追溯", () => {
    expect(demoJob.status).toBe("completed");
    expect(demoResult.mode).toBe("mock");
    expect(demoResult.counterSearches).toEqual([]);
    expect(demoResult.sources.every((source) => source.isMock && externalUrl(source.url))).toBe(true);
    const ids = new Set(demoResult.evidence.map((item) => item.id));
    expect(demoResult.report.sections.flatMap((section) => section.evidenceIds).every((id) => ids.has(id))).toBe(true);
    expect(demoResult.report.sections.find((section) => section.kind === "contradiction")?.evidenceIds).toHaveLength(2);
    expect(externalUrl("javascript:alert(1)")).toBeUndefined();
  });

  it("由结果生成四种节点和三种关系标签，忽略缺失端点", () => {
    const { nodes, edges } = buildGraph({ ...demoResult, relations: [
      ...demoResult.relations,
      { claimId: "missing", evidenceId: demoResult.evidence[0].id, stance: "context", reason: "" },
    ] });
    expect(new Set(nodes.map((node) => node.data.kind))).toEqual(new Set(["question", "claim", "evidence", "source"]));
    expect(new Set(edges.map((edge) => edge.label).filter(Boolean))).toEqual(new Set(["支持", "反对", "补充"]));
    expect(edges.every((edge) => nodes.some((node) => node.id === edge.source) && nodes.some((node) => node.id === edge.target))).toBe(true);
    expect(edges.some((edge) => edge.source === nodeId("evidence", demoResult.evidence[0].id))).toBe(true);
  });
});

describe("本地研究历史", () => {
  it("只存四个字段，并按任务 ID 更新状态", () => {
    let saved = "[]";
    vi.stubGlobal("window", {
      localStorage: { getItem: () => saved, setItem: (_key: string, value: string) => { saved = value; } },
      dispatchEvent: vi.fn(),
    });
    const job = { jobId: "job-a", question: "问题", createdAt: "2024-11-01T04:00:00Z", status: "queued" as const, result: demoResult };
    saveResearchHistory(job);
    updateResearchHistory(job.jobId, "completed");
    expect(JSON.parse(getHistorySnapshot())).toEqual([{
      jobId: job.jobId, question: job.question, createdAt: job.createdAt, status: "completed",
    }]);
  });

  it("忽略损坏的本地记录", () => {
    expect(parseHistory("{")).toEqual([]);
    expect(parseHistory('[{"status":"invalid"}]')).toEqual([]);
  });
});
