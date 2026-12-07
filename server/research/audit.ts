import { setTimeout as delay } from "node:timers/promises";
import { createHash, randomUUID } from "node:crypto";
import { ResearchFailure, safeError } from "../utils/errors";
import type { ResearchProviders } from "../providers/contracts";
import { normalizeSource } from "./retrieval";

import { attemptContext, searchContext, jobContext } from "../utils/request-context";

// Per-channel queue shared by jobs in the single-process deployment.
const tails = new Map<string, Promise<void>>();
const readyAt = new Map<string, number>();
async function scheduled<T>(channel: string, signal: AbortSignal, run: () => Promise<T>) {
  const previous = tails.get(channel) ?? Promise.resolve();
  const current = previous.then(async () => {
    signal.throwIfAborted();
    const wait = (readyAt.get(channel) ?? 0) - Date.now();
    if (wait > 10_000) throw new ResearchFailure("RATE_LIMITED", "搜索渠道仍在退避。");
    if (wait > 0) await delay(wait, undefined, { signal });
    signal.throwIfAborted();
    readyAt.set(channel, Date.now() + 1500);
    try { return await run(); }
    catch (error) {
      if (error instanceof ResearchFailure && error.code === "RATE_LIMITED") {
        readyAt.set(channel, Math.max(readyAt.get(channel)!, Date.now() + (error.retryAfterMs || 5000)));
      }
      throw error;
    }
  });
  tails.set(channel, current.then(() => {}, () => {}));
  return current;
}

export function auditProviders(providers: ResearchProviders): ResearchProviders {
  if (providers.mode !== "live") return providers;
  const model = providers.model;
  return {
    ...providers,
    model: {
      analyze(task, input) {
        return traced("deepseek", task, undefined, () => model.analyze(task, input), () => ({ resultCount: 1, sourceIds: [] }));
      },
    },
    search: providers.search.map((provider) => ({
      platform: provider.platform,
      search(query: string) {
        const phase = searchContext.getStore()?.round === 2 ? "counter_search" : "initial_search";
        return traced(provider.platform, phase, query, () => provider.search(query), (hits) => ({
          resultCount: hits.length,
          sourceIds: [...new Set(hits.flatMap(hit => {
            const source = normalizeSource(hit, provider.platform, new Date().toISOString());
            return source ? [source.id] : [];
          }))],
        }));
      },
    })) as ResearchProviders["search"],
  };
}

async function traced<T>(provider: string, phase: string, query: string | undefined, call: () => Promise<T>,
  describe: (value: T) => { resultCount: number; sourceIds: string[] }): Promise<T> {
  const ctx = jobContext.getStore();
  if (!ctx) return call();
  for (let retryCount = 0; ; retryCount++) {
    const lookup = searchContext.getStore();
    const request = { sent: false };
    const base = {
      jobId: ctx.jobId, callId: randomUUID(), phase, provider, retryCount,
      searchRound: searchContext.getStore()?.round ?? null, claimId: searchContext.getStore()?.claimId ?? null,
      queryHash: query && createHash("sha256").update(query).digest("hex"), startedAt: new Date().toISOString(),
    };
    try {
      ctx.signal.throwIfAborted();
      if (query && ctx.limitedChannels?.has(provider)) throw new ResearchFailure("RATE_LIMITED", "本任务已暂停受限渠道。");
      const perform = () => attemptContext.run(request, call);
      const value = query ? await scheduled(provider, ctx.signal, perform) : await perform();
      if (lookup) { lookup.sent = request.sent; lookup.callId = base.callId; }
      if (request.sent) console.info(JSON.stringify({ ...base, ...describe(value), finishedAt: new Date().toISOString(), status: "success", errorCode: null }));
      return value;
    } catch (error) {
      if (lookup) lookup.sent = lookup.sent || request.sent;
      console.info(JSON.stringify({ ...base, finishedAt: new Date().toISOString(), status: request.sent ? "failed" : "not_sent",
        resultCount: 0, sourceIds: [], errorCode: safeError(error).code }));
      if (!query || retryCount || !request.sent || !(error instanceof ResearchFailure && error.retryable)) {
        if (query && error instanceof ResearchFailure && error.code === "RATE_LIMITED") {
          (ctx.limitedChannels ??= new Set()).add(provider);
        }
        throw error;
      }
    }
  }
}
