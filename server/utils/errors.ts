import { attemptContext, jobContext } from "./request-context";
import type { ResearchError } from "../research/internal";

export class ResearchFailure extends Error {
  constructor(readonly code: ResearchError["code"], message: string, readonly retryable = false, readonly retryAfterMs = 0) {
    super(message);
  }
}

export function safeError(error: unknown): ResearchError {
  if (error instanceof ResearchFailure) return { code: error.code, message: error.message };
  return { code: "INTERNAL_ERROR", message: "研究任务处理失败，请稍后再试。" };
}

export async function fetchJson(
  request: typeof fetch,
  url: URL,
  init: RequestInit,
  provider: string,
  timeoutMs: number,
): Promise<unknown> {
  try {
    const attempt = attemptContext.getStore();

    const signal = AbortSignal.timeout(timeoutMs);
    const jobSignal = jobContext.getStore()?.signal;
    jobSignal?.throwIfAborted();
    if (attempt) attempt.sent = true;
    const response = await request(url, {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: jobSignal ? AbortSignal.any([jobSignal, signal]) : signal,
    });
    if (response.status === 429) {
      const header = response.headers.get("Retry-After")?.trim();
      const delay = header && (/^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now());
      const retryAfter = typeof delay === "number" && Number.isFinite(delay) ? Math.max(0, delay) : 0;
      throw new ResearchFailure("RATE_LIMITED", provider + " 请求频率达到上限。", retryAfter > 0 && retryAfter <= 10_000, retryAfter);
    }
    if (!response.ok) {
      throw new ResearchFailure("PROVIDER_UNAVAILABLE", provider + " 请求失败（HTTP " + response.status + "）。", response.status >= 500);
    }
    return await response.json();
  } catch (error) {
    if (error instanceof ResearchFailure) throw error;
    throw new ResearchFailure("PROVIDER_UNAVAILABLE", provider + " 连接超时、网络异常或响应不是有效 JSON。", true);
  }
}
