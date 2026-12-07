import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { demoJobId } from "../../lib/demo-data.ts";
import { validateJob } from "./contract.mjs";

export function siteOrigin(raw) {
  const url = new URL(raw);
  assert(["http:", "https:"].includes(url.protocol) && !url.username && !url.password
    && url.pathname === "/" && !url.search && !url.hash, "--url 必须是无凭据的 HTTP(S) 站点根地址");
  return url.origin;
}

export const jobPath = (id) => `/api/research/jobs/${encodeURIComponent(id)}`;

export function requestApi(origin, path, init, signal) {
  const perRequest = AbortSignal.timeout(15_000);
  const deadline = signal ? AbortSignal.any([signal, perRequest]) : perRequest;
  return fetch(new URL(path, origin), { ...init, redirect: "error", signal: deadline });
}

export async function apiJson(response, expectedStatus, operation) {
  if (response.status !== expectedStatus) {
    const reply = await response.json().catch(() => undefined);
    const code = reply?.error?.code;
    const safeCode = typeof code === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(code) ? ` ${code}` : "";
    const message = `${operation} 预期 HTTP ${expectedStatus}，实际 HTTP ${response.status}${safeCode}`;
    if (expectedStatus === 202 && response.status === 503 && code === "PROVIDER_UNAVAILABLE") throw new Error(message);
    assert.equal(response.status, expectedStatus, message);
  }
  assert(response.headers.get("content-type")?.includes("application/json"), `${operation} 缺少 JSON Content-Type`);
  try {
    return await response.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    assert.fail(`${operation} 返回了无法解析的 JSON`);
  }
}

export function createRequest(question) {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  };
}

/**
 * @param {{ timeoutMs: number, pollMs: number, existingJobId?: string,
 *   onObservation: (event: { jobId: string, status: string, stage?: string, progress?: number, elapsedMs: number }) => void }} options
 */
export async function collectResearch(origin, question, options) {
  const { timeoutMs, pollMs, onObservation, existingJobId } = options;
  const clock = performance.now();
  const deadline = AbortSignal.timeout(timeoutMs);
  const observe = (job) => onObservation({
    jobId: job.jobId, status: job.status, stage: job.stage, progress: job.progress,
    elapsedMs: Math.round(performance.now() - clock),
  });
  let jobId = existingJobId;
  if (!jobId) {
    const created = await requestApi(origin, "/api/research/jobs", createRequest(question), deadline)
      .then((response) => apiJson(response, 202, "创建任务"));
    assert(created?.status === "queued" && typeof created.jobId === "string" && created.jobId.trim(), "创建响应缺少 jobId 或 queued 状态");
    jobId = created.jobId;
    observe(created);
  }
  assert.notEqual(jobId, demoJobId, "研究任务使用了保留的演示 ID");

  let previous = "queued";
  while (!deadline.aborted) {
    const job = await requestApi(origin, jobPath(jobId), {}, deadline)
      .then((response) => apiJson(response, 200, "读取任务"));
    const terminal = validateJob(job, jobId, previous);
    observe(job);
    if (job.status === "completed") return job;
    if (terminal) throw new Error("研究任务返回 failed，无法验证完整结果");
    previous = job.status;
    await delay(pollMs, undefined, { signal: deadline });
  }
  throw new Error("等待研究任务完成超时");
}
