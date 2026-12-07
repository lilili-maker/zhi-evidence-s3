import { afterEach, describe, expect, it, vi } from "vitest";
import { demoJob, demoResult } from "@/lib/demo-data";
import { clampResearchQuestion, createResearchJob, getResearchJob, jobNotFoundDetail } from "@/lib/research-api";
import type { ResearchJob, ResearchResult } from "@/types/research";
import { simulatedCounterSearchResult } from "./fixtures/counter-search";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("研究 API", () => {
  it("提交清理过的问题并返回排队任务", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ jobId: "live-1", status: "queued" }, { status: 202 }));
    vi.stubGlobal("fetch", fetch);
    await expect(createResearchJob("  如何学习？  ")).resolves.toEqual({ jobId: "live-1", status: "queued" });
    expect(fetch).toHaveBeenCalledWith("/api/research/jobs", expect.objectContaining({
      method: "POST", body: JSON.stringify({ question: "如何学习？" }),
    }));
  });

  it("空问题在发送前被拦截", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(createResearchJob("   ")).rejects.toMatchObject({ code: "INVALID_QUESTION" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("拒绝超过 1000 个 UTF-16 code unit 的问题，首尾空白不计入", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ jobId: "live-1", status: "queued" }, { status: 202 }));
    vi.stubGlobal("fetch", fetch);
    const exact = "a".repeat(1000);
    await expect(createResearchJob(`  ${exact}  `)).resolves.toEqual({ jobId: "live-1", status: "queued" });
    expect(JSON.parse(String(fetch.mock.calls[0][1].body)).question).toBe(exact);
    fetch.mockClear();
    await expect(createResearchJob(`${exact}b`)).rejects.toMatchObject({ code: "INVALID_QUESTION", status: 400 });
    await expect(createResearchJob(`${"a".repeat(999)}😀`)).rejects.toMatchObject({ code: "INVALID_QUESTION" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("收口超限粘贴，并避免切断 UTF-16 代理对", () => {
    const exact = `${"a".repeat(998)}😀`;
    expect(exact).toHaveLength(1000);
    expect(clampResearchQuestion(`\n${exact}\n`)).toBe(`\n${exact}\n`);
    expect(clampResearchQuestion(`  ${"a".repeat(1001)}  `)).toBe("a".repeat(1000));
    const split = clampResearchQuestion(`${"a".repeat(999)}😀`);
    expect(split).toBe("a".repeat(999));
    expect([...split].every((unit) => unit !== "\uD83D" && unit !== "\uDE00")).toBe(true);
  });

  it("为失效任务补充浏览器入口说明", () => {
    expect(jobNotFoundDetail("任务不存在或已过期。")).toContain("这台浏览器");
    expect(jobNotFoundDetail("任务不存在或已过期。")).toContain("重新发起");
  });

  it("验证并接受完整报告，安全编码任务 ID", async () => {
    const job = { ...demoJob, jobId: "study/1" };
    const fetch = vi.fn().mockResolvedValue(Response.json(job));
    vi.stubGlobal("fetch", fetch);
    await expect(getResearchJob(job.jobId)).resolves.toEqual(job);
    expect(fetch).toHaveBeenCalledWith("/api/research/jobs/study%2F1", expect.anything());
  });

  it("保留后端返回的阶段和进度", async () => {
    const job = { jobId: "x", status: "running", stage: "counter_search", progress: 62,
      createdAt: "2024-01-01T00:00:00Z", updatedAt: "2024-01-01T00:00:01Z" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(job)));
    await expect(getResearchJob("x")).resolves.toEqual(job);
  });

  it("交给界面处理终止状态和失败信息", async () => {
    const { result: _result, ...base } = demoJob;
    expect(_result).toBeDefined();
    const job = { ...base, status: "failed", error: { code: "UPSTREAM", message: "检索服务暂不可用" } };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(job)));
    await expect(getResearchJob(job.jobId)).resolves.toEqual(job);
  });

  it.each([
    [400, "INVALID_QUESTION"], [404, "SERVICE_UNAVAILABLE"], [429, "RATE_LIMITED"], [500, "SERVICE_ERROR"],
  ])("识别 HTTP %s 以及非 JSON 错误页", async (status, code) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<p>error</p>", { status })));
    await expect(createResearchJob("研究问题")).rejects.toMatchObject({ status, code });
  });

  it("读取服务端的 JSON 错误", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: { code: "JOB_NOT_FOUND", message: "任务不存在" } }, { status: 404 })));
    await expect(getResearchJob("missing")).rejects.toMatchObject({ code: "JOB_NOT_FOUND", message: "任务不存在" });
  });

  it("没有 JSON 的任务 404 表示接口未接通，而不是任务过期", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<p>missing</p>", { status: 404 })));
    await expect(getResearchJob("missing")).rejects.toMatchObject({
      status: 404, code: "SERVICE_UNAVAILABLE", message: "研究接口暂未接通。你可以先查看示例报告。",
    });
  });

  it("转述供应方不可用，没有正文的 503 不标成限流或任务失败", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      error: { code: "PROVIDER_UNAVAILABLE", message: "Live 模式需要 DEEPSEEK_API_KEY。" },
    }, { status: 503 })));
    await expect(createResearchJob("研究问题")).rejects.toMatchObject({
      status: 503, code: "PROVIDER_UNAVAILABLE", message: "Live 模式需要 DEEPSEEK_API_KEY。",
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
    await expect(createResearchJob("研究问题")).rejects.toMatchObject({
      status: 503, code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("不是一项已经失败的研究任务"),
    });
  });

  it("拒绝无法渲染的已完成结果", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...demoJob, result: { report: {} } })));
    await expect(getResearchJob(demoJob.jobId)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("保留反向检索记录和矛盾分析章节的引用", async () => {
    const job = { ...demoJob, result: simulatedCounterSearchResult } satisfies ResearchJob;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(job)));
    await expect(getResearchJob(job.jobId)).resolves.toMatchObject({
      result: {
        counterSearches: job.result.counterSearches,
        report: { sections: job.result.report.sections },
      },
    });
  });

  it.each([
    ["缺少反向检索数组", { ...demoResult, counterSearches: undefined }],
    ["矛盾章节分类无效", { ...demoResult, report: {
      ...demoResult.report, sections: [{ ...demoResult.report.sections[0], kind: "other" }],
    } }],
    ["可选引用字段类型无效", { ...demoResult, report: { ...demoResult.report, conclusionEvidenceIds: "e-step-guidance" } }],
  ])("拒绝不符合共享契约的结果：%s", async (_description, result) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...demoJob, result })));
    await expect(getResearchJob(demoJob.jobId)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("允许旧报告省略摘要和结论的直接引用", async () => {
    const report = { ...demoResult.report };
    delete report.executiveSummaryEvidenceIds;
    delete report.conclusionEvidenceIds;
    const job = { ...demoJob, result: { ...demoResult, report } };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(job)));
    await expect(getResearchJob(job.jobId)).resolves.toEqual(job);
  });

  it.each<[string, Partial<ResearchResult>]>([
    ["来源 ID 重复", { sources: [...demoResult.sources, demoResult.sources[0]] }],
    ["证据 ID 重复", { evidence: [...demoResult.evidence, demoResult.evidence[0]] }],
    ["观点 ID 重复", { claims: [...demoResult.claims, demoResult.claims[0]] }],
    ["证据引用了不存在的来源", { evidence: [{ ...demoResult.evidence[0], sourceId: "missing" }] }],
    ["证据关系引用了不存在的观点", { relations: [{ ...demoResult.relations[0], claimId: "missing" }] }],
    ["证据关系引用了不存在的证据", { relations: [{ ...demoResult.relations[0], evidenceId: "missing" }] }],
    ["报告章节引用了不存在的证据", { report: { ...demoResult.report, sections: [
      { ...demoResult.report.sections[0], evidenceIds: ["missing"] },
    ] } }],
    ["摘要引用了不存在的证据", { report: { ...demoResult.report, executiveSummaryEvidenceIds: ["missing"] } }],
    ["结论引用了不存在的证据", { report: { ...demoResult.report, conclusionEvidenceIds: ["missing"] } }],
    ["反向检索引用了不存在的观点", { counterSearches: [{ ...simulatedCounterSearchResult.counterSearches[0], claimId: "missing" }] }],
    ["反向检索引用了不存在的证据", { counterSearches: [{ ...simulatedCounterSearchResult.counterSearches[0], evidenceIds: ["missing"] }] }],
    ["实时研究包含演示来源", { mode: "live" }],
  ])("拒绝结果完整性错误：%s", async (message, patch) => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ ...demoJob, result: { ...demoResult, ...patch } }));
    vi.stubGlobal("fetch", fetch);
    await expect(getResearchJob(demoJob.jobId)).rejects.toMatchObject({
      code: "INVALID_RESULT_DATA",
      message: `研究结果数据错误：${message}。`,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("拒绝运行中任务携带已完成结果", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...demoJob, status: "running" })));
    await expect(getResearchJob(demoJob.jobId)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("短暂网络错误和 503 后按间隔恢复 GET", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json(demoJob));
    vi.stubGlobal("fetch", fetch);
    const job = getResearchJob(demoJob.jobId);
    await vi.advanceTimersByTimeAsync(399);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(800);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await expect(job).resolves.toEqual(demoJob);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("持续网络错误最多尝试三次，POST 不自动重发", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockRejectedValue(new TypeError("offline"));
    vi.stubGlobal("fetch", fetch);
    const exhausted = expect(getResearchJob("x")).rejects.toMatchObject({ code: "NETWORK_ERROR" });
    await vi.advanceTimersByTimeAsync(1_200);
    await exhausted;
    expect(fetch).toHaveBeenCalledTimes(3);
    fetch.mockClear();
    await expect(createResearchJob("测试")).rejects.toMatchObject({ code: "NETWORK_ERROR" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("取消等待中的重试时不再发出请求", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockRejectedValue(new TypeError("offline"));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    const interrupted = expect(getResearchJob("x", controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(100);
    controller.abort();
    await interrupted;
    await vi.runAllTimersAsync();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("超时会取消请求，调用方取消可独立识别", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn((_path: string, init: RequestInit) => new Promise((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    })));
    const timedOut = expect(getResearchJob("x")).rejects.toMatchObject({ code: "REQUEST_TIMEOUT" });
    await vi.advanceTimersByTimeAsync(37_200);
    await timedOut;

    const controller = new AbortController();
    const interrupted = expect(getResearchJob("x", controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await interrupted;
  });
});
