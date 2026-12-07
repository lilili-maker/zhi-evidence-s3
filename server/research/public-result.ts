import type { ResearchResult } from "../../types/research";
import type { ResearchResult as Analysis } from "./internal";
import { jobContext } from "../utils/request-context";
import { ResearchFailure } from "../utils/errors";

function requireProvenance(valid: boolean) {
  if (!valid) throw new ResearchFailure("INTERNAL_ERROR", "研究结果的来源或引用校验失败。");
}

export function toPublicResult(question: string, analysis: Analysis): ResearchResult {
  const { evidence, claims, sources, searches, relations, mode } = analysis;
  const fetchedIds = new Set(searches.filter(row => row.status === "ok").flatMap(row => row.sourceIds));
  const bySource = new Map(sources.map(source => [source.id, source]));
  const byEvidence = new Map(evidence.map(item => [item.id, item]));
  const claimIds = new Set(claims.map(claim => claim.id));
  requireProvenance(bySource.size === sources.length && byEvidence.size === evidence.length && claimIds.size === claims.length);
  for (const source of sources) requireProvenance(fetchedIds.has(source.id) && /^https?:\/\//i.test(source.url));
  for (const item of evidence) requireProvenance(item.excerptType === "search_snippet" && item.excerpt.length > 0 &&
    bySource.get(item.sourceId)?.summary === item.excerpt);
  for (const link of relations) requireProvenance(claimIds.has(link.claimId) && byEvidence.has(link.evidenceId));
  for (const claim of claims) requireProvenance(relations.some(link => link.claimId === claim.id));
  for (const section of analysis.report.sections) requireProvenance(section.evidenceIds.every(id => byEvidence.has(id)));
  const section = (heading: string) => {
    const found = analysis.report.sections.find(section => section.heading === heading);
    if (!found) throw new ResearchFailure("INTERNAL_ERROR", "研究报告缺少必要章节。");
    return found;
  };
  const limitations = section("研究局限").text.split("\n");
  for (const row of searches.filter(row => row.status !== "ok")) {
    const reason = row.status === "not_sent" ? "请求未发出" : row.status === "rate_limited" ? "请求失败（限流）" : "请求失败（鉴权、网络或服务异常）";
    limitations.push([row.claimId ?? "第一轮", row.platform, reason].join(" / ") + "，覆盖不完整。");
  }
  const counterSearches = searches.filter(row => row.round === "counter" && row.status === "ok").map(row => {
    const claimId = row.claimId;
    if (!claimId || !claimIds.has(claimId)) throw new ResearchFailure("INTERNAL_ERROR", "反查观点无效。");
    const evidenceIds = relations.filter(link => link.claimId === claimId &&
      row.sourceIds.includes(byEvidence.get(link.evidenceId)!.sourceId)).map(link => link.evidenceId);
    if (row.callId && mode === "live") {
      console.info(JSON.stringify({ jobId: jobContext.getStore()?.jobId, event: "counter_evidence", callId: row.callId,
        claimId, platform: row.platform, firstDiscoveredSourceIds: row.newSourceIds, roundNewSourceIds: row.roundNewSourceIds,
        links: evidenceIds.map(evidenceId => ({ evidenceId, sourceId: byEvidence.get(evidenceId)!.sourceId })),
      }));
    }
    if (!evidenceIds.length) {
      const outcome = !row.sourceIds.length ? "检索完成但无有效来源" : "未获得新的相关证据";
      limitations.push(claimId + " / " + row.platform + "：" + outcome + "。");
    }
    return { claimId, platform: row.platform, query: row.query, evidenceIds };
  });
  const summary = section("执行摘要");
  const conclusion = section("核心结论");
  return {
    question, generatedAt: new Date().toISOString(), mode,
    sources: sources.map(({ id, title, url, platform, fetchedAt, author, summary }) => ({
      id, title, url, platform, retrievedAt: fetchedAt, author, excerpt: summary, isMock: mode === "mock",
    })),
    evidence, claims: claims.map(({ id, text, kind }) => ({
      id, text, category: kind, confidence: "low", // Only search snippets have been inspected.
    })),
    relations: relations.map(({ rationale, ...link }) => ({ ...link, reason: rationale })), counterSearches,
    report: {
      title: analysis.report.title, executiveSummary: summary.text, executiveSummaryEvidenceIds: summary.evidenceIds,
      conclusion: conclusion.text, conclusionEvidenceIds: conclusion.evidenceIds,
      sections: analysis.report.sections.filter(s => !["执行摘要", "核心结论", "研究局限", "后续研究建议", "证据缺口"].includes(s.heading))
        .map(s => ({ ...s, kind: s.heading === "矛盾分析" ? "contradiction" : "analysis" })),
      evidenceGaps: analysis.gaps.map(gap => gap.description), limitations,
      followUpQuestions: section("后续研究建议").text.split("\n"),
    },
  };
}
