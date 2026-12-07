import type { ClaimKind, Gap, ResearchResult } from "./internal";
import type { ModelProvider } from "../providers/contracts";
import { ids, modelProse, object, strings } from "../utils/validation";

export function findCoverageGaps(result: ResearchResult): Gap[] {
  const gaps: Gap[] = [];
  const evidenceById = new Map(result.evidence.map((item) => [item.id, item]));
  for (const claim of result.claims) {
    const related = result.relations.filter(({ claimId }) => claimId === claim.id);
    const supporting = related.filter(({ stance }) => stance === "supports");
    const supportingSources = new Set(supporting.map(({ evidenceId }) => evidenceById.get(evidenceId)?.sourceId));
    if (supportingSources.size < 2) {
      gaps.push({
        claimId: claim.id,
        kind: supportingSources.size ? "single_source" : "insufficient_support",
        description: supportingSources.size ? claim.text + "：只有一个来源支持。" : claim.text + "：暂无可确认支持的来源。",
        evidenceIds: supporting.map(({ evidenceId }) => evidenceId),
      });
    }
    const counter = result.searches.filter((search) => search.round === "counter" && search.claimId === claim.id);
    const newSourceIds = new Set(counter.flatMap(({ roundNewSourceIds }) => roundNewSourceIds));
    const hasNewCounter = related.some(({ stance, evidenceId }) =>
      stance === "contradicts" && newSourceIds.has(evidenceById.get(evidenceId)?.sourceId ?? ""));
    if (!hasNewCounter) {
      const incomplete = !counter.length || counter.some(({ status }) => status !== "ok");
      gaps.push({
        claimId: claim.id,
        kind: incomplete ? "counter_incomplete" : "counter_missing",
        description: claim.text + (incomplete ? "：反向检索覆盖不完整，未能确认新反证。" : "：第二轮未检索到可确认的新反证。"),
        evidenceIds: [],
      });
    }
  }
  const cutoff = new Date();
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 5);
  const oldSources = new Set(result.sources.filter(({ sourceDate }) =>
    sourceDate && Date.parse(sourceDate) < +cutoff).map(({ id }) => id));
  if (oldSources.size) {
    gaps.push({
      kind: "source_age",
      description: "部分来源标注时间距今超过五年，需要核查是否出现更新材料。",
      evidenceIds: result.evidence.filter(({ sourceId }) => oldSources.has(sourceId)).map(({ id }) => id),
    });
  }
  if (!result.claims.length) {
    gaps.push({ kind: "unanswered", description: "目前材料不足以形成可追溯的主张。", evidenceIds: [] });
  }
  return gaps;
}

const groups: { heading: string; kind: ClaimKind }[] = [
  { heading: "支持观点", kind: "supporting" },
  { heading: "反对观点", kind: "opposing" },
  { heading: "条件性观点", kind: "conditional" },
  { heading: "不确定观点", kind: "uncertain" },
];

function distinct(items: string[]) {
  return [...new Set(items)];
}

export async function buildReport(
  question: string, result: ResearchResult, model: ModelProvider,
): Promise<ResearchResult["report"]> {
  const { plan, claims, evidence, relations, mode } = result;
  const substantiveIds = new Set(relations.filter(({ stance }) => stance !== "context").map(({ evidenceId }) => evidenceId));
  const analysis = substantiveIds.size ? object(await model.analyze("summary", {
    plan, claims, evidence: evidence.filter(({ id }) => substantiveIds.has(id)), relations,
    gaps: result.gaps, contradictions: result.contradictions,
  })) : {};
  const cited = ids(analysis.evidenceIds, substantiveIds);
  const summary = cited.length ? modelProse(analysis.summary, 1800) : "";
  const conclusion = cited.length ? modelProse(analysis.conclusion, 1800) : "";
  const recommendations = strings(analysis.recommendations, 5).map((item) => modelProse(item)).filter(Boolean);
  const incomplete = result.searches.some(({ status }) => status !== "ok");
  const uniqueNew = new Set(result.searches.filter(({ round }) => round === "counter").flatMap(({ newSourceIds }) => newSourceIds));
  const limits = [
    mode === "mock" ? "当前使用固定模拟样例；链接为占位，结果不可用作事实依据。" : "",
    incomplete ? "部分搜索渠道或查询不可用，检索覆盖不完整。" : "",
    claims.length ? "第二轮检索获得 " + uniqueNew.size + " 个第一轮未收录的来源。"
      : "初始材料未支持可追溯的观点，因此没有针对观点执行第二轮检索。",
    "证据来自搜索摘要，未获取或核验完整原文。未检索到反证不代表反证不存在。",
  ].filter(Boolean).join("\n");
  const grouped = groups.map(({ heading, kind }) => {
    const selected = claims.filter((claim) => claim.kind === kind);
    const claimIds = new Set(selected.map(({ id }) => id));
    return {
      heading, text: selected.map((claim) => claim.text).join("\n") || "目前未从检索材料中提取到此类观点。",
      evidenceIds: distinct(relations.filter(({ claimId }) => claimIds.has(claimId)).map(({ evidenceId }) => evidenceId)),
    };
  });
  const listSection = (heading: string, items: { text: string; evidenceIds: string[] }[], fallback: string) => ({
    heading, text: items.map((item) => item.text).join("\n") || fallback,
    evidenceIds: distinct(items.flatMap(({ evidenceIds }) => evidenceIds)),
  });
  return {
    title: (mode === "mock" ? "【模拟】" : "") + plan.coreQuestion,
    sections: [
      {
        heading: "核心问题",
        text: "用户问题：" + question + "\n研究问题：" + plan.coreQuestion + "\n子问题：" + plan.subQuestions.join("；"),
        evidenceIds: [],
      },
      { heading: "执行摘要", text: summary || "目前证据不足，无法给出有来源支持的综合判断。", evidenceIds: summary ? cited : [] },
      { heading: "核心结论", text: conclusion || "目前证据不足。", evidenceIds: conclusion ? cited : [] },
      ...grouped,
      {
        heading: "关键证据", text: substantiveIds.size ? "查看支持或反对主张的搜索摘要及其来源。" : "目前没有可确认支持或反对的证据。",
        evidenceIds: [...substantiveIds],
      },
      listSection("矛盾分析", result.contradictions.map((item) => ({ text: item.explanation, evidenceIds: item.evidenceIds })),
        "目前未识别到可追溯的冲突或条件差异。"),
      listSection("证据缺口", result.gaps.map((item) => ({ text: item.description, evidenceIds: item.evidenceIds })),
        "当前检索未识别到明显缺口，仍需核对原始来源。"),
      { heading: "研究局限", text: limits, evidenceIds: [] },
      {
        heading: "后续研究建议", text: recommendations.join("\n") || "补充独立来源，核对原文并说明适用的人群、时间和条件。",
        evidenceIds: [],
      },
    ],
  };
}
