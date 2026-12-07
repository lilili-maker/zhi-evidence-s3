import type { ResearchError } from "./internal";
import { getResearchProviders } from "../providers";
import { ResearchFailure, safeError } from "../utils/errors";
import { object } from "../utils/validation";
import { getResearchJobs } from "./job-store";

const statusCodes: Record<ResearchError["code"], number> = {
  INVALID_QUESTION: 400,
  JOB_NOT_FOUND: 404,
  RATE_LIMITED: 429,
  PROVIDER_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};
const headers = { "Cache-Control": "no-store" };

function errorResponse({ code, message }: ResearchError) {
  return Response.json({ error: { code, message } }, { status: statusCodes[code], headers });
}

async function readQuestion(request: Request): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) {
        void reader.cancel().catch(() => {});
        return "";
      }
      body += decoder.decode(value, { stream: true });
    }
    const { question } = object(JSON.parse(body + decoder.decode()));
    return typeof question === "string" ? question.trim() : "";
  } catch {
    void reader.cancel().catch(() => {});
    return "";
  } finally {
    reader.releaseLock();
  }
}

export async function postResearchJob(request: Request): Promise<Response> {
  try {
    const question = await readQuestion(request);
    if (!question || question.length > 1000) {
      throw new ResearchFailure("INVALID_QUESTION", "请输入有效的研究问题（最多 1000 字符）。");
    }
    if (process.env.NODE_ENV === "production" && process.env.RESEARCH_SINGLE_PROCESS_CONFIRMED !== "1") {
      throw new ResearchFailure("PROVIDER_UNAVAILABLE", "任务存储需要部署方确认使用单实例常驻 Node.js 进程。");
    }
    const job = getResearchJobs().create(question, getResearchProviders());
    return Response.json(job, { status: 202, headers });
  } catch (error) {
    return errorResponse(safeError(error));
  }
}

export function getResearchJob(jobId: string): Response {
  const job = getResearchJobs().get(jobId);
  if (job) return Response.json(job, { headers });
  return errorResponse({ code: "JOB_NOT_FOUND", message: "任务不存在或已过期。" });
}
