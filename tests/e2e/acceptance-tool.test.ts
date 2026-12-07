import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { demoJob, demoResult } from "@/lib/demo-data";
import { missingJobPage, reportAndGraph } from "../../scripts/acceptance/browser.mjs";
import { verifySearchCalls } from "../../scripts/acceptance/call-log.mjs";
import { validateJob, validateLiveResult } from "../../scripts/acceptance/contract.mjs";
import { assessDemoQuality } from "../../scripts/acceptance/quality.mjs";
import { collectResearch, siteOrigin } from "../../scripts/acceptance/research.mjs";
import { runAcceptance } from "../../scripts/acceptance/run.mjs";
import type { ResearchResult } from "@/types/research";

const simulatedLivePayload: ResearchResult = {
  ...demoResult,
  mode: "live",
  sources: demoResult.sources.map((source) => ({ ...source, isMock: false })),
  counterSearches: [
    { claimId: "dependence", platform: "web", query: "合成验收样本", evidenceIds: ["e-code-generators"] },
    { claimId: "guidance", platform: "zhihu", query: "合成空结果样本", evidenceIds: [] },
  ],
};

vi.mock("../../scripts/acceptance/browser.mjs", () => ({
  openBrowser: async () => ({
    newPage: async () => ({ getByRole: () => ({ waitFor: async () => {} }) }),
    close: async () => {},
  }),
  failedJobFixture: vi.fn(),
  missingJobPage: vi.fn(),
  reportAndGraph: vi.fn(),
  visit: vi.fn(),
}));

vi.mock("../../scripts/acceptance/sources.mjs", () => ({
  checkSourceLinks: async () => ({ status: "passed", checks: [] }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("验收工具（合成数据）", () => {
  it("检查合法 URL、引用、Live 标记及有结果和无结果的反向查询", () => {
    expect(validateLiveResult(simulatedLivePayload, demoResult.question)).toMatchObject({
      counterSearches: 2, emptyCounterSearches: 1, directConclusionCitations: 1,
    });
    expect(() => validateLiveResult({ ...simulatedLivePayload, sources: demoResult.sources }, demoResult.question)).toThrow("Mock 来源");
    expect(() => validateLiveResult({ ...simulatedLivePayload, sources: [{ ...simulatedLivePayload.sources[0], url: "file:///tmp/report" }] }, demoResult.question)).toThrow("HTTP(S)");
    expect(() => validateLiveResult({ ...simulatedLivePayload, evidence: [{ ...demoResult.evidence[0], sourceId: "missing" }] }, demoResult.question)).toThrow("证据来源");
    expect(() => validateLiveResult({ ...simulatedLivePayload, relations: [{ ...demoResult.relations[0], claimId: "missing" }] }, demoResult.question)).toThrow("证据关系的观点");
    expect(() => validateLiveResult({ ...simulatedLivePayload, report: { ...demoResult.report, conclusionEvidenceIds: ["missing"] } }, demoResult.question)).toThrow("报告引用");
    expect(() => validateLiveResult({ ...simulatedLivePayload, counterSearches: [{ ...simulatedLivePayload.counterSearches[0], evidenceIds: ["missing"] }] }, demoResult.question)).toThrow("反向检索的证据");
  });

  it("区分证据 ID 已存在与证据在图谱中关联到反查的原观点", () => {
    const result = {
      ...simulatedLivePayload,
      relations: demoResult.relations.filter(({ claimId, evidenceId }) =>
        claimId !== "dependence" || evidenceId !== "e-code-generators"),
    };
    const counts = validateLiveResult(result, demoResult.question);
    expect(counts.unmappedCounterEvidence).toBe(1);
    expect(assessDemoQuality(counts).status).toBe("failed");
  });

  it("拒绝 running 回退到 queued，允许快任务跨过一个观测点", () => {
    const active = { jobId: demoJob.jobId, createdAt: demoJob.createdAt, updatedAt: demoJob.updatedAt, status: "queued" };
    expect(() => validateJob(active, demoJob.jobId, "running")).toThrow("非法转为");
    expect(validateJob(demoJob, demoJob.jobId, "queued")).toBe(true);
  });

  it.each(["omitted", "empty", "linked"])("分别判断结论引用 %s 的 API 合规性与演示质量", (scenario) => {
    const report = { ...simulatedLivePayload.report };
    if (scenario === "omitted") delete report.conclusionEvidenceIds;
    if (scenario === "empty") report.conclusionEvidenceIds = [];
    const counts = validateLiveResult({ ...simulatedLivePayload, report }, demoResult.question);
    const status = scenario === "linked" ? "passed" : "failed";
    expect(assessDemoQuality(counts)).toMatchObject({
      status,
      checks: [
        { name: "主动反证检索记录", status: "passed" },
        { name: "直接结论引用", status, minimum: 1 },
        { status: "passed", observed: 0, maximum: 0 },
      ],
    });
  });

  it("无反证记录的合法空数组仍未达到演示门槛", () => {
    const counts = validateLiveResult({ ...simulatedLivePayload, counterSearches: [] }, demoResult.question);
    expect(assessDemoQuality(counts)).toMatchObject({
      status: "failed", checks: [{ status: "failed", observed: 0 }, { status: "passed" }, { status: "passed" }],
    });
  });

  it("比赛门槛未通过时仍完成 API 和页面检查", async () => {
    const job = {
      ...demoJob, jobId: "quality-fixture",
      result: { ...simulatedLivePayload, report: { ...simulatedLivePayload.report, conclusionEvidenceIds: [] } },
    };
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ jobId: job.jobId, status: "queued" }, { status: 202 }))
      .mockResolvedValueOnce(Response.json(job))
      .mockResolvedValueOnce(Response.json({ error: { code: "INVALID_QUESTION", message: "请输入问题" } }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ error: { code: "JOB_NOT_FOUND", message: "找不到任务" } }, { status: 404 }));
    vi.stubGlobal("fetch", fetch);

    const report = await runAcceptance({
      live: true, smoke: false, url: "https://acceptance.example/", question: job.result.question,
    });
    expect(report).toMatchObject({
      status: "failed", apiContract: { status: "passed" }, demoQuality: { status: "failed" },
    });
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(reportAndGraph).toHaveBeenCalledOnce();
    expect(missingJobPage).toHaveBeenCalledOnce();
  });

  it("从 202 轮询到完成，记录观测耗时并避免重复提交", async () => {
    const origin = siteOrigin("https://acceptance.example/");
    const job = { ...demoJob, jobId: "acceptance-fixture", result: simulatedLivePayload };
    const { result: _result, ...meta } = job;
    expect(_result).toBeDefined();
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ jobId: job.jobId, status: "queued" }, { status: 202 }))
      .mockResolvedValueOnce(Response.json({ ...meta, status: "running", stage: "counter_search", progress: 65 }))
      .mockResolvedValueOnce(Response.json(job));
    vi.stubGlobal("fetch", fetch);
    const observed: { status: string; elapsedMs: number }[] = [];
    await expect(collectResearch(origin, demoResult.question, {
      timeoutMs: 1_000,
      pollMs: 1,
      onObservation: (event: { status: string; elapsedMs: number }) => observed.push(event),
    })).resolves.toEqual(job);
    expect(observed.map(({ status }) => status)).toEqual(["queued", "running", "completed"]);
    expect(observed[2].elapsedMs).toBeGreaterThanOrEqual(observed[0].elapsedMs);
    expect(fetch.mock.calls.filter(([, init]) => init.method === "POST")).toHaveLength(1);
  });

  it("复验已有任务时只读取该任务，缺少真实日志时不算通过", async () => {
    const job = { ...demoJob, jobId: "resume-fixture", result: simulatedLivePayload };
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json(job))
      .mockResolvedValueOnce(Response.json({ error: { code: "INVALID_QUESTION", message: "请输入问题" } }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ error: { code: "JOB_NOT_FOUND", message: "找不到任务" } }, { status: 404 }));
    vi.stubGlobal("fetch", fetch);
    const report = await runAcceptance({
      live: true, smoke: false, url: "https://acceptance.example/", question: job.result.question, "job-id": job.jobId,
    });
    expect(report).toMatchObject({ jobId: job.jobId, status: "incomplete", apiContract: { status: "passed" },
      demoQuality: { status: "passed" }, searchLog: { status: "not_verified" } });
    expect(report).not.toHaveProperty("observedResearchMs");
    expect(fetch.mock.calls.filter(([, init]) => init.method === "POST").map(([, init]) => init.body)).toEqual(['{"question":""}']);
  });

  it("真实提供方不可用时保留 HTTP 错误码，且不标记契约已验证", async () => {
    const unavailable = vi.fn().mockResolvedValue(Response.json({
      error: { code: "PROVIDER_UNAVAILABLE", message: "服务端未配置" },
    }, { status: 503 }));
    vi.stubGlobal("fetch", unavailable);
    const report = await runAcceptance({ live: true, smoke: false, url: "https://acceptance.example/", question: "测试问题" });
    expect(report).toMatchObject({ status: "failed", apiContract: { status: "not_verified" } });
    expect(report.checks.at(-1)).toMatchObject({ message: expect.stringContaining("HTTP 503 PROVIDER_UNAVAILABLE") });
    expect(unavailable).toHaveBeenCalledOnce();
  });

  it("用单独的调用记录区分已请求、结果数量、提取和关联", () => {
    const job = { ...demoJob, jobId: "log-fixture", result: simulatedLivePayload };
    const hash = (query: string) => createHash("sha256").update(query).digest("hex");
    const call = { jobId: job.jobId, startedAt: job.createdAt, finishedAt: job.updatedAt,
      status: "success", resultCount: 0, retryCount: 0, errorCode: null, sourceIds: [] };
    const initial = { ...call, callId: "initial", phase: "initial_search", provider: "web", searchRound: 1,
      claimId: null, queryHash: hash("first-round-query") };
    const first = { ...call, callId: "first-counter", phase: "counter_search", searchRound: 2, provider: "web",
      claimId: "dependence", queryHash: hash(job.result.counterSearches[0].query), resultCount: 3, sourceIds: ["code-generators"] };
    const second = { ...call, callId: "second-counter", phase: "counter_search", searchRound: 2, provider: "zhihu",
      claimId: "guidance", queryHash: hash(job.result.counterSearches[1].query), resultCount: 2 };
    const failedAttempt = { ...first, callId: "first-failed", status: "failed", errorCode: "RATE_LIMITED",
      resultCount: 0, sourceIds: [] };
    expect(verifySearchCalls([initial, failedAttempt, { ...first, retryCount: 1 }, second], job)).toMatchObject({ status: "passed", checks: [
      { requestSent: true, resultCount: 3, extractedEvidenceCount: 1, newSourceEvidenceCount: 1, linkedEvidenceCount: 1 },
      { requestSent: true, resultCount: 2, extractedEvidenceCount: 0, newSourceEvidenceCount: 0, linkedEvidenceCount: 0 },
    ] });
    const hiddenFailure = { ...call, callId: "hidden-failure", phase: "counter_search", searchRound: 2, provider: "zhihu",
      claimId: "retention", queryHash: hash("未公开失败"), status: "failed", errorCode: "PROVIDER_UNAVAILABLE", resultCount: 0, sourceIds: [] };
    const zeroMatch = { ...call, callId: "zero-match", phase: "counter_search", searchRound: 2, provider: "web",
      claimId: "retention", queryHash: hash("成功零匹配") };
    const withZero = { ...job, result: { ...job.result, counterSearches: [...job.result.counterSearches,
      { claimId: "retention", platform: "web", query: "成功零匹配", evidenceIds: [] }] } };
    const retained = [initial, failedAttempt, { ...first, retryCount: 1 }, second, hiddenFailure, zeroMatch];
    expect(verifySearchCalls(retained, withZero)).toMatchObject({ status: "passed", checks: [
      { requestSent: true, status: "success", resultCount: 3 },
      { requestSent: true, status: "success", resultCount: 2 },
      { requestSent: true, status: "success", resultCount: 0, extractedEvidenceCount: 0, citedCounterEvidenceCount: 0 },
    ] });
    const disguised = { ...withZero, result: { ...withZero.result, counterSearches: [...withZero.result.counterSearches,
      { claimId: "retention", platform: "zhihu", query: "未公开失败", evidenceIds: [] }] } };
    expect(() => verifySearchCalls(retained, disguised)).toThrow("公开反查对应的终态调用未成功");
    expect(() => verifySearchCalls(retained, job)).toThrow("未列入报告的成功反查");
    expect(() => verifySearchCalls([...retained, { ...hiddenFailure, callId: "broken-hidden", retryCount: 2 }], withZero)).toThrow("重试记录不完整");
    expect(() => verifySearchCalls([...retained, { ...hiddenFailure, callId: "leaky-hidden", authorization: "synthetic-value" }], withZero)).toThrow("含未约定字段");
    expect(verifySearchCalls([initial, first], job)).toMatchObject({ status: "not_verified" });
    expect(() => verifySearchCalls([initial, { ...first, retryCount: 1 }, second], job)).toThrow("重试记录不完整");
    expect(() => verifySearchCalls([initial, first, { ...second, searchRound: 1 }], job)).toThrow("字段无效");
    expect(() => verifySearchCalls([initial, { ...first, sourceIds: [] }, second], job)).toThrow("证据来源未出现在对应的返回结果");
    expect(() => verifySearchCalls([initial, first, { ...second, authorization: "synthetic-value" }], job)).toThrow("含未约定字段");
  });
});
