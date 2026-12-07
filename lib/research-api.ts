import { jobStatuses, reportSectionKinds, researchPlatforms, researchStages } from "@/types/research";
import type { ApiError, CreateResearchJobRequest, CreateResearchJobResponse, ResearchJob, ResearchResult } from "@/types/research";

const jobsPath = "/api/research/jobs";
const timeoutMs = 12_000;
const retryDelays = [400, 800];
export const researchQuestionLimit = 1000;

export function clampResearchQuestion(value: string) {
  const trimmed = value.trim();
  if (trimmed.length <= researchQuestionLimit) return value;
  let end = researchQuestionLimit;
  const boundary = trimmed.charCodeAt(end - 1);
  if (boundary >= 0xd800 && boundary <= 0xdbff) end -= 1;
  return trimmed.slice(0, end);
}

export function jobNotFoundDetail(message: string) {
  return `${message} 最近研究只保留在这台浏览器里的入口。服务重启或任务过期后，原来的任务会失效，可以回到研究工作台重新发起。`;
}

export class ResearchApiError extends Error implements ApiError {
  constructor(public readonly code: string, message: string, public readonly status?: number) {
    super(message);
    this.name = "ResearchApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasStrings(record: Record<string, unknown>, ...keys: string[]) {
  return keys.every((key) => typeof record[key] === "string");
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isRecordList(value: unknown, check: (record: Record<string, unknown>) => boolean) {
  return Array.isArray(value) && value.every((item) => isRecord(item) && check(item));
}

function isError(value: unknown): value is ApiError {
  return isRecord(value) && hasStrings(value, "code", "message");
}

function isResult(value: unknown): value is ResearchResult {
  if (!isRecord(value) || !hasStrings(value, "question", "generatedAt")
    || (value.mode !== "mock" && value.mode !== "live") || !isRecord(value.report)) return false;

  const { report } = value;
  return hasStrings(report, "title", "executiveSummary", "conclusion")
    && (report.executiveSummaryEvidenceIds === undefined || isStringList(report.executiveSummaryEvidenceIds))
    && (report.conclusionEvidenceIds === undefined || isStringList(report.conclusionEvidenceIds))
    && isStringList(report.limitations) && isStringList(report.evidenceGaps)
    && isStringList(report.followUpQuestions)
    && isRecordList(report.sections, (item) => hasStrings(item, "heading", "text")
      && reportSectionKinds.some((kind) => item.kind === kind) && isStringList(item.evidenceIds))
    && isRecordList(value.sources, (item) => hasStrings(item, "id", "title", "url", "retrievedAt", "excerpt")
      && researchPlatforms.some((platform) => item.platform === platform) && typeof item.isMock === "boolean"
      && (item.author === undefined || typeof item.author === "string")
      && (item.publishedAt === undefined || typeof item.publishedAt === "string"))
    && isRecordList(value.counterSearches, (item) => hasStrings(item, "claimId", "query")
      && researchPlatforms.some((platform) => item.platform === platform) && isStringList(item.evidenceIds))
    && isRecordList(value.evidence, (item) => hasStrings(item, "id", "sourceId", "excerpt")
      && (item.excerptType === "search_snippet" || item.excerptType === "retrieved_text"))
    && isRecordList(value.claims, (item) => hasStrings(item, "id", "text")
      && ["supporting", "opposing", "conditional", "uncertain"].some((category) => item.category === category)
      && ["low", "medium", "high"].some((confidence) => item.confidence === confidence))
    && isRecordList(value.relations, (item) => hasStrings(item, "claimId", "evidenceId", "reason")
      && ["supports", "contradicts", "context"].some((stance) => item.stance === stance));
}

function invalidResponse() {
  return new ResearchApiError("INVALID_RESPONSE", "研究服务返回的数据不完整，请稍后重试。");
}

function validateReferences(result: ResearchResult) {
  const { claims, sources, evidence, relations, counterSearches, report } = result;
  const claimIds = new Set(claims.map(({ id }) => id));
  const sourceIds = new Set(sources.map(({ id }) => id));
  const evidenceIds = new Set(evidence.map(({ id }) => id));
  const missingEvidence = (ids: string[]) => ids.some((id) => !evidenceIds.has(id));

  const checks: [boolean, string][] = [
    [sourceIds.size !== sources.length, "来源 ID 重复"],
    [evidenceIds.size !== evidence.length, "证据 ID 重复"],
    [claimIds.size !== claims.length, "观点 ID 重复"],
    [evidence.some(({ sourceId }) => !sourceIds.has(sourceId)), "证据引用了不存在的来源"],
    [relations.some(({ claimId }) => !claimIds.has(claimId)), "证据关系引用了不存在的观点"],
    [relations.some(({ evidenceId }) => !evidenceIds.has(evidenceId)), "证据关系引用了不存在的证据"],
    [report.sections.some((section) => missingEvidence(section.evidenceIds)), "报告章节引用了不存在的证据"],
    [missingEvidence(report.executiveSummaryEvidenceIds ?? []), "摘要引用了不存在的证据"],
    [missingEvidence(report.conclusionEvidenceIds ?? []), "结论引用了不存在的证据"],
    [counterSearches.some(({ claimId }) => !claimIds.has(claimId)), "反向检索引用了不存在的观点"],
    [counterSearches.some((search) => missingEvidence(search.evidenceIds)), "反向检索引用了不存在的证据"],
    [result.mode === "live" && sources.some(({ isMock }) => isMock), "实时研究包含演示来源"],
  ];
  const issue = checks.find(([invalid]) => invalid);
  if (issue) throw new ResearchApiError("INVALID_RESULT_DATA", `研究结果数据错误：${issue[1]}。`);
}

function httpError(status: number, data: unknown, creating: boolean) {
  if (isRecord(data) && isError(data.error)) {
    return new ResearchApiError(data.error.code, data.error.message, status);
  }

  const errors: Record<number, ApiError> = {
    400: { code: "INVALID_QUESTION", message: "请检查研究问题后重试。" },
    404: creating || !isRecord(data)
      ? { code: "SERVICE_UNAVAILABLE", message: "研究接口暂未接通。你可以先查看示例报告。" }
      : { code: "JOB_NOT_FOUND", message: "找不到这项研究。" },
    429: { code: "RATE_LIMITED", message: "请求过于频繁，请稍后重试。" },
    503: { code: "SERVICE_UNAVAILABLE", message: "研究服务暂时不可用。这与请求过于频繁不同，也不是一项已经失败的研究任务。" },
  };
  const error = errors[status] ?? { code: "SERVICE_ERROR", message: "研究服务暂时无法响应，请稍后重试。" };
  return new ResearchApiError(error.code, error.message, status);
}

async function request(path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<unknown> {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const cancel = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(() => controller.abort(new DOMException("超时", "TimeoutError")), timeoutMs);

  try {
    const response = await fetch(path, { ...init, cache: "no-store", signal: controller.signal });
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      controller.signal.throwIfAborted();
    }
    if (!response.ok) throw httpError(response.status, body, init.method === "POST");
    if (body === undefined) throw invalidResponse();
    return body;
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (controller.signal.aborted) {
      throw new ResearchApiError("REQUEST_TIMEOUT", "等待研究服务响应超时，请重试。");
    }
    if (error instanceof ResearchApiError) throw error;
    throw new ResearchApiError("NETWORK_ERROR", "无法连接研究服务，请检查网络后重试。");
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
}

async function waitForRetry(delay: number, signal?: AbortSignal) {
  signal?.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delay);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function requestJob(path: string, signal?: AbortSignal) {
  for (const delay of retryDelays) {
    try {
      return await request(path, {}, signal);
    } catch (error) {
      if (signal?.aborted || !(error instanceof ResearchApiError)
        || (error.code !== "NETWORK_ERROR" && error.code !== "REQUEST_TIMEOUT"
          && ![408, 502, 503, 504].includes(error.status ?? 0))) throw error;
      await waitForRetry(delay, signal);
    }
  }
  return request(path, {}, signal);
}

export async function createResearchJob(question: string): Promise<CreateResearchJobResponse> {
  const trimmed = question.trim();
  if (!trimmed) throw new ResearchApiError("INVALID_QUESTION", "请输入研究问题。", 400);
  if (trimmed.length > researchQuestionLimit) {
    throw new ResearchApiError("INVALID_QUESTION", "研究问题最长 1000 个字符。", 400);
  }
  const body: CreateResearchJobRequest = { question: trimmed };
  const data = await request(jobsPath, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!isRecord(data) || typeof data.jobId !== "string" || !data.jobId || data.status !== "queued") {
    throw invalidResponse();
  }
  return { jobId: data.jobId, status: data.status };
}

export async function getResearchJob(jobId: string, signal?: AbortSignal): Promise<ResearchJob> {
  const data = await requestJob(`${jobsPath}/${encodeURIComponent(jobId)}`, signal);
  if (!isRecord(data) || !hasStrings(data, "jobId", "createdAt", "updatedAt") || data.jobId !== jobId
    || !jobStatuses.some((status) => data.status === status)
    || (data.stage !== undefined && !researchStages.some((stage) => data.stage === stage))
    || (data.progress !== undefined && (typeof data.progress !== "number" || !Number.isFinite(data.progress) || data.progress < 0 || data.progress > 100))
    || (data.status === "completed" ? !isResult(data.result) : data.result !== undefined)
    || (data.status === "failed" ? !isError(data.error) : data.error !== undefined)) {
    throw invalidResponse();
  }
  const job = data as unknown as ResearchJob;
  if (job.status === "completed") validateReferences(job.result);
  return job;
}
