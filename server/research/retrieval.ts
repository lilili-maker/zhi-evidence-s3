import { searchContext } from "../utils/request-context";
import { createHash } from "node:crypto";
import type { Evidence, Platform, SearchRecord, Source } from "./internal";
import type { SearchHit, SearchProvider } from "../providers/contracts";
import { ResearchFailure, safeError } from "../utils/errors";

export function normalizeSource(hit: SearchHit, platform: Platform, fetchedAt: string): Source | null {
  if (!hit.title.trim()) return null;
  let canonical: URL;
  try {
    canonical = new URL(hit.url);
  } catch {
    return null;
  }
  if (!["https:", "http:"].includes(canonical.protocol) || canonical.username || canonical.password) return null;
  const original = canonical.href;
  canonical.hash = "";
  const trackingParams = [...canonical.searchParams.keys()].filter((key) => /^utm_|^(gclid|fbclid|msclkid)$/i.test(key));
  for (const key of trackingParams) canonical.searchParams.delete(key);
  canonical.searchParams.sort();
  const host = canonical.hostname;
  const id = "s_" + createHash("sha256").update(canonical.href).digest("hex").slice(0, 24);
  return {
    ...hit, id, url: original, fetchedAt,
    platform: host === "zhihu.com" || host.endsWith(".zhihu.com") ? "zhihu" : platform,
  };
}

interface QueryTask { query: string; claimId?: string }

export async function retrieve(
  round: SearchRecord["round"],
  tasks: QueryTask[],
  providers: SearchProvider[],
  sources: Map<string, Source>,
): Promise<SearchRecord[]> {
  const existing = new Set(sources.keys());
  const records: SearchRecord[] = [];
  // Each query goes to both channels concurrently. Sequence queries to cap upstream fan-out.
  for (const task of tasks) {
    const batch = await Promise.all(providers.map(async (provider) => {
      const context = { round: round === "counter" ? 2 as const : 1 as const, claimId: task.claimId, sent: undefined as boolean | undefined, callId: undefined as string | undefined };
      const record = { round, platform: provider.platform, ...task };
      try {
        const hits = await searchContext.run(context, () => provider.search(task.query));
        const fetchedAt = new Date().toISOString();
        const normalized = hits.map((hit) => normalizeSource(hit, provider.platform, fetchedAt));
        return { record: { ...record, callId: context.callId }, status: "ok" as const, hits: normalized.filter((hit) => hit !== null) };
      } catch (error) {
        const status = context.sent === false ? "not_sent" as const : safeError(error).code === "RATE_LIMITED" ? "rate_limited" as const : "unavailable" as const;
        return { record, status, hits: [] };
      }
    }));
    for (const { record, status, hits } of batch) {
      const sourceIds = [...new Set(hits.map((source) => source.id))];
      const newSourceIds = sourceIds.filter(id => !sources.has(id));
      for (const source of hits) {
        const known = sources.get(source.id);
        if (!known || (!known.summary && source.summary)) sources.set(source.id, source);
      }
      records.push({ ...record, status, sourceIds, newSourceIds, roundNewSourceIds: sourceIds.filter((id) => !existing.has(id)) });
    }
  }
  return records;
}

export function requireSearch(records: SearchRecord[]) {
  if (records.some((record) => record.status === "ok")) return;
  if (records.some((record) => record.status === "rate_limited")) {
    throw new ResearchFailure("RATE_LIMITED", "搜索请求达到上限，且没有其他可用渠道。");
  }
  throw new ResearchFailure("PROVIDER_UNAVAILABLE", "知乎站内搜索和全网搜索均不可用。请检查 Access Secret 和网络连接。");
}

export function collectEvidence(sources: Iterable<Source>): Evidence[] {
  return [...sources].filter((source) => source.summary).map(({ id, summary }) => ({
    id: id.replace(/^s_/, "e_"), sourceId: id, excerpt: summary, excerptType: "search_snippet",
  }));
}
