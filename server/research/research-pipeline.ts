import type {
  Claim, ClaimKind, Contradiction, Difference, Evidence, Gap, Relation, ResearchPlan,
  ResearchResult, ResearchStage, SearchRecord, Source, Stance,
} from "./internal";
import type { ModelProvider, ResearchProviders } from "../providers/contracts";
import { ResearchFailure } from "../utils/errors";
import { ids, list, modelProse, object, strings, text } from "../utils/validation";
import { collectEvidence, requireSearch, retrieve } from "./retrieval";
import { buildReport, findCoverageGaps } from "./report";

type Progress = (stage: ResearchStage, percent: number) => void;
const claimKinds = new Set<ClaimKind>(["supporting", "opposing", "conditional", "uncertain"]);
const stances = new Set<Stance>(["supports", "contradicts", "context"]);
const differences = new Set<Difference>(["direct_conflict", "conditions", "population", "time", "method", "evidence_quality"]);
const modelGapKinds = new Set<Gap["kind"]>(["possible_dependency", "unanswered", "source_quality"]);
interface Candidate { claimId: string; evidenceId: string; initial: boolean; counter: boolean }

function describeEvidence(evidence: Evidence[], sources: Map<string, Source>) {
  return evidence.map((item) => {
    const source = sources.get(item.sourceId);
    return {
      ...item, excerpt: item.excerpt.slice(0, 700), title: source?.title, platform: source?.platform, author: source?.author,
      host: source && new URL(source.url).hostname, sourceDate: source?.sourceDate, sourceDateKind: source?.sourceDateKind,
    };
  });
}

async function planQuestion(question: string, model: ModelProvider): Promise<ResearchPlan> {
  const data = object(await model.analyze("plan", { question }));
  const coreQuestion = modelProse(data.coreQuestion, 1000);
  const queries = strings(data.queries, 2, 200);
  const subjects = strings(data.subjects, 5);
  const subQuestions = strings(data.subQuestions, 6).map((item) => modelProse(item)).filter(Boolean);
  if (!coreQuestion || queries.length < 2 || !subjects.length || !subQuestions.length) {
    throw new ResearchFailure("PROVIDER_UNAVAILABLE", "模型返回的检索计划缺少必要字段。");
  }
  return { coreQuestion, queries, subjects, subQuestions };
}

async function extractClaims(plan: ResearchPlan, evidence: Evidence[], sources: Map<string, Source>, model: ModelProvider) {
  const claims: Claim[] = [];
  const candidates = new Map<string, Candidate>();
  if (!evidence.length) return { claims, candidates };
  const data = object(await model.analyze("claims", { plan, evidence: describeEvidence(evidence, sources) }));
  if (!Array.isArray(data.claims)) {
    throw new ResearchFailure("PROVIDER_UNAVAILABLE", "模型返回的观点列表格式无效。");
  }
  const available = new Set(evidence.map(({ id }) => id));
  for (const value of data.claims.slice(0, 12)) {
    const raw = object(value);
    const description = modelProse(raw.text);
    const kind = text(raw.kind) as ClaimKind;
    const evidenceIds = ids(raw.evidenceIds, available);
    if (!description || !claimKinds.has(kind) || !evidenceIds.length || claims.some((claim) => claim.text === description)) continue;
    const claim = { id: "c_" + (claims.length + 1), text: description, kind };
    claims.push(claim);
    for (const evidenceId of evidenceIds) {
      const candidate = { claimId: claim.id, evidenceId, initial: true, counter: false };
      candidates.set(claim.id + ":" + evidenceId, candidate);
    }
    if (claims.length === 5) break;
  }
  return { claims, candidates };
}

async function planCounterQueries(plan: ResearchPlan, claims: Claim[], model: ModelProvider) {
  if (!claims.length) return [];
  const data = object(await model.analyze("counterQueries", { plan, claims }));
  const proposals = list(data.queries).slice(0, 18).map(object);
  const used = new Set(plan.queries.map((query) => query.toLowerCase()));
  return claims.map(({ id: claimId, text: claim }) => {
    const proposal = proposals.find((item) => item.claimId === claimId && text(item.query));
    const proposedQuery = text(proposal?.query, 175);
    const fallback = "反向检索 " + claim.slice(0, 155) + " 反例 失败条件";
    const query = !proposedQuery || used.has(proposedQuery.toLowerCase()) ? fallback : proposedQuery;
    used.add(query.toLowerCase());
    return { query, claimId };
  });
}

function linkCounterCandidates(
  evidence: Evidence[], searches: SearchRecord[], candidates: Map<string, Candidate>,
) {
  const bySource = new Map(evidence.map((item) => [item.sourceId, item]));
  for (const search of searches) {
    const claimId = search.claimId;
    if (!claimId) continue;
    for (const id of search.sourceIds) {
      const item = bySource.get(id);
      if (!item) continue;
      const key = claimId + ":" + item.id;
      const existing = candidates.get(key);
      if (existing) existing.counter = true;
      else candidates.set(key, { claimId, evidenceId: item.id, initial: false, counter: true });
    }
  }
}

async function assessRelations(
  plan: ResearchPlan, claims: Claim[], evidence: Evidence[], candidates: Map<string, Candidate>,
  sources: Map<string, Source>, model: ModelProvider,
): Promise<Relation[]> {
  if (!candidates.size) return [];
  const data = object(await model.analyze("relations", {
    plan, claims, candidates: [...candidates.values()],
    evidence: describeEvidence(evidence, sources),
  }));
  if (!Array.isArray(data.relations)) {
    throw new ResearchFailure("PROVIDER_UNAVAILABLE", "模型返回的证据关系列表格式无效。");
  }
  const relations = new Map<string, Relation>();
  for (const raw of data.relations.slice(0, 200).map(object)) {
    const claimId = text(raw.claimId);
    const evidenceId = text(raw.evidenceId);
    const stance = text(raw.stance) as Stance;
    const rationale = modelProse(raw.rationale, 1000);
    const key = claimId + ":" + evidenceId;
    if (!candidates.has(key) || relations.has(key) || !stances.has(stance) || !rationale) continue;
    relations.set(key, { claimId, evidenceId, stance, rationale });
  }
  for (const [key, candidate] of candidates) {
    if (relations.has(key) || !candidate.initial) continue;
    relations.set(key, {
      claimId: candidate.claimId, evidenceId: candidate.evidenceId, stance: "context",
      rationale: "检索得到相关摘要，尚无足够依据判断支持或反对。",
    });
  }
  return [...relations.values()];
}

async function diagnose(result: ResearchResult, sources: Map<string, Source>, model: ModelProvider) {
  const contradictions: Contradiction[] = [];
  const gaps: Gap[] = [];
  if (!result.evidence.length || !result.claims.length) return { contradictions, gaps };
  const data = object(await model.analyze("analysis", {
    plan: result.plan, claims: result.claims, evidence: describeEvidence(result.evidence, sources), relations: result.relations,
  }));
  const allIds = new Set(result.evidence.map(({ id }) => id));
  const evidenceSources = new Map(result.evidence.map(({ id, sourceId }) => [id, sourceId]));
  const claimIds = new Set(result.claims.map(({ id }) => id));
  const links = new Map(result.claims.map(({ id }) => [
    id, result.relations.filter((relation) => relation.claimId === id),
  ]));
  for (const item of list(data.contradictions).slice(0, 12).map(object)) {
    const claimId = text(item.claimId);
    const kind = text(item.kind) as Difference;
    const explanation = modelProse(item.explanation, 1000);
    const related = links.get(claimId);
    if (!related || !differences.has(kind) || !explanation) continue;
    const evidenceIds = ids(item.evidenceIds, new Set(related.map(({ evidenceId }) => evidenceId)));
    if (new Set(evidenceIds.map((id) => evidenceSources.get(id))).size < 2) continue;
    const sides = new Set(related.filter(({ evidenceId }) => evidenceIds.includes(evidenceId)).map(({ stance }) => stance));
    if (kind === "direct_conflict" && !(sides.has("supports") && sides.has("contradicts"))) continue;
    contradictions.push({ claimId, kind, explanation, evidenceIds });
  }
  for (const item of list(data.gaps).slice(0, 12).map(object)) {
    const claimId = text(item.claimId) || undefined;
    const kind = text(item.kind) as Gap["kind"];
    const description = modelProse(item.description, 1000);
    if (!modelGapKinds.has(kind) || !description || (claimId && !claimIds.has(claimId))) continue;
    const allowed = claimId ? new Set(links.get(claimId)?.map(({ evidenceId }) => evidenceId)) : allIds;
    const evidenceIds = ids(item.evidenceIds, allowed);
    if (kind !== "unanswered" && !evidenceIds.length) continue;
    gaps.push({ claimId, kind, description, evidenceIds });
  }
  return { contradictions, gaps };
}

export async function runResearch(
  question: string, providers: ResearchProviders, progress: Progress = () => {},
): Promise<ResearchResult> {
  progress("decomposing_question", 5);
  const plan = await planQuestion(question, providers.model);
  const sources = new Map<string, Source>();
  progress("searching_zhihu", 15);
  const initial = await retrieve("initial", plan.queries.map((query) => ({ query })), providers.search, sources);
  requireSearch(initial);
  progress("extracting_claims", 35);
  const { claims, candidates } = await extractClaims(plan, collectEvidence(sources.values()), sources, providers.model);
  progress("counter_search", 50);
  const counterTasks = await planCounterQueries(plan, claims, providers.model);
  const counter = await retrieve("counter", counterTasks, providers.search, sources);
  const evidence = collectEvidence(sources.values());
  linkCounterCandidates(evidence, counter, candidates);
  progress("analyzing_evidence", 65);
  const relations = await assessRelations(plan, claims, evidence, candidates, sources, providers.model);
  const result: ResearchResult = {
    mode: providers.mode, plan, sources: [...sources.values()], evidence, claims, relations,
    searches: [...initial, ...counter], contradictions: [], gaps: [], report: { title: "", sections: [] },
  };
  progress("analyzing_evidence", 76);
  const analysis = await diagnose(result, sources, providers.model);
  result.contradictions = analysis.contradictions;
  progress("analyzing_evidence", 86);
  result.gaps = [...findCoverageGaps(result), ...analysis.gaps];
  progress("writing_report", 95);
  result.report = await buildReport(question, result, providers.model);
  return result;
}
