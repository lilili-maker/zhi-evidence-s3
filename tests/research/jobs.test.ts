import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../../app/api/research/jobs/[jobId]/route";
import { POST } from "../../app/api/research/jobs/route";
import { getResearchProviders } from "../../server/providers";
import { ResearchJobStore } from "../../server/research/job-store";
import type { ResearchJob } from "../../types/research";

const endpoint = "http://localhost/api/research/jobs";
const post = (body: string) => POST(new Request(endpoint, { method: "POST", body }));
const get = (jobId: string) => GET(new Request(endpoint + "/" + jobId), { params: Promise.resolve({ jobId }) });

afterEach(() => vi.unstubAllEnvs());

describe("research job routes", () => {
  it.each(['{"question":"  "}', '{"question":123}', '{'])("rejects invalid input %s with 400", async (body) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "INVALID_QUESTION" } });
  });

  it("accepts a question as queued and serves a complete mock result", async () => {
    vi.stubEnv("RESEARCH_MODE", "mock");
    const response = await post(JSON.stringify({ question: "  AI 编程助手影响学习吗？  " }));
    expect(response.status).toBe(202);
    const { jobId, status } = await response.json();
    expect(status).toBe("queued");
    expect(jobId).toMatch(/^[a-f0-9-]{36}$/);
    await vi.waitFor(async () => {
      const job = await get(jobId);
      expect(job.status).toBe(200);
      const body: ResearchJob = await job.json();
      expect(body).toMatchObject({ status: "completed", progress: 100, result: { mode: "mock" } });
      if (body.status === "completed") {
        expect(body.result.report.title).toContain("模拟");
        expect(body.result.report.sections[0].text).toContain("用户问题：AI 编程助手影响学习吗？");
        expect(body.result.counterSearches).toHaveLength(4);
      }
    });
  });

  it("requires explicit single-process confirmation in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RESEARCH_MODE", "mock");
    vi.stubEnv("RESEARCH_SINGLE_PROCESS_CONFIRMED", undefined);
    const body = JSON.stringify({ question: "Is the process configured?" });
    expect((await post(body)).status).toBe(503);
    vi.stubEnv("RESEARCH_SINGLE_PROCESS_CONFIRMED", "1");
    expect((await post(body)).status).toBe(202);
  });

  it("returns 404 for an unknown ID", async () => {
    const response = await get("unknown-job-id");
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "JOB_NOT_FOUND" } });
  });

  it("returns 503 for unconfigured live mode without serving mock results", async () => {
    vi.stubEnv("RESEARCH_MODE", "live");
    vi.stubEnv("DEEPSEEK_API_KEY", undefined);
    const response = await post(JSON.stringify({ question: "What do the available sources say?" }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "PROVIDER_UNAVAILABLE" } });
  });
});

describe("job store", () => {
  it("bounds active jobs, catches failures, removes expired jobs, and hides private error details", async () => {
    let now = Date.now();
    const runner = vi.fn(async () => { throw new Error("private diagnostic"); });
    const store = new ResearchJobStore(() => now, runner, 1);
    const mock = getResearchProviders({ RESEARCH_MODE: "mock" });
    const first = store.create("one", mock);
    for (let index = 0; index < 9; index++) store.create("another", mock);
    expect(() => store.create("too many", mock)).toThrow(expect.objectContaining({ code: "RATE_LIMITED" }));
    expect(store.get(first.jobId)).toMatchObject({ status: "queued" });
    await vi.waitFor(() => {
      expect(runner).toHaveBeenCalledTimes(10);
      expect(store.get(first.jobId)).toMatchObject({ status: "failed", error: { code: "INTERNAL_ERROR" } });
    });
    expect(JSON.stringify(store.get(first.jobId))).not.toContain("private diagnostic");
    now += 30 * 60_000 + 1;
    expect(store.get(first.jobId)).toBeUndefined();
  });

  it("limits simultaneous runners and starts the next job after completion", async () => {
    let releaseFirst!: () => void;
    const firstPending = new Promise<void>((resolve) => { releaseFirst = resolve; });
    const runner = vi.fn(async (question: string) => {
      if (question === "one") await firstPending;
      throw new Error("fixture");
    });
    const store = new ResearchJobStore(Date.now, runner, 1);
    const mock = getResearchProviders({ RESEARCH_MODE: "mock" });
    const first = store.create("one", mock);
    const next = store.create("two", mock);
    await vi.waitFor(() => expect(store.get(first.jobId)?.status).toBe("running"));
    expect(store.get(next.jobId)?.status).toBe("queued");
    releaseFirst();
    await vi.waitFor(() => expect(store.get(next.jobId)?.status).toBe("failed"));
  });
});
