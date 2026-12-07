import assert from "node:assert/strict";
import { jobStatuses, reportSectionKinds, researchPlatforms, researchStages } from "../../types/research.ts";

const activeStatuses = new Set(["queued", "running"]);
const transitions = {
  queued: jobStatuses,
  running: ["running", "completed", "failed"],
};

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function isUtc(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T.*(?:Z|\+00:00)$/.test(value) && !Number.isNaN(Date.parse(value));
}

function rows(value, name) {
  assert(Array.isArray(value), `${name} 必须是数组`);
  return value;
}

function indexRecords(value, name) {
  const index = new Map();
  for (const record of rows(value, name)) {
    assert(isRecord(record) && isText(record.id), `${name} 条目必须有 ID`);
    assert(!index.has(record.id), `${name} 存在重复 ID`);
    index.set(record.id, record);
  }
  return index;
}

function requireLink(value, index, name) {
  assert(typeof value === "string" && index.has(value), `${name} 引用了不存在的 ID`);
}

function requireLinks(ids, index, name) {
  rows(ids, name).forEach((id) => requireLink(id, index, name));
}

function sourceUrlIsValid(raw) {
  if (typeof raw !== "string") return false;
  try {
    const url = new URL(raw);
    return ["https:", "http:"].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function validateJob(job, jobId, previous) {
  assert(isRecord(job) && job.jobId === jobId, "任务响应中的 jobId 不一致");
  assert(jobStatuses.includes(job.status), "任务状态不在共享契约中");
  assert(transitions[previous]?.includes(job.status), `任务状态从 ${previous} 非法转为 ${job.status}`);
  assert(isUtc(job.createdAt) && isUtc(job.updatedAt), "任务时间必须为 UTC ISO 8601");
  assert(job.stage === undefined || researchStages.includes(job.stage), "任务阶段不在共享契约中");
  assert(job.progress === undefined || (Number.isFinite(job.progress) && job.progress >= 0 && job.progress <= 100), "任务进度超出 0–100");
  assert(job.status === "completed" ? isRecord(job.result) : job.result === undefined, "result 与任务状态不匹配");
  assert(job.status === "failed" ? isRecord(job.error) && isText(job.error.code) && isText(job.error.message) : job.error === undefined, "error 与任务状态不匹配");
  return !activeStatuses.has(job.status);
}

export function reportCitationIds(report) {
  const fields = ["executiveSummaryEvidenceIds", "conclusionEvidenceIds"];
  return [
    ...fields.flatMap((field) => report[field] === undefined ? [] : rows(report[field], field)),
    ...rows(report.sections, "report.sections").flatMap((section) => rows(section.evidenceIds, "章节引用")),
  ];
}

export function validateLiveResult(result, question) {
  assert(isRecord(result) && result.mode === "live", "Live 验收需要 mode=live");
  assert(result.question === question && isUtc(result.generatedAt), "结果问题或生成时间不符");
  const sources = indexRecords(result.sources, "来源");
  const evidence = indexRecords(result.evidence, "证据");
  const claims = indexRecords(result.claims, "观点");

  for (const source of sources.values()) {
    assert(sourceUrlIsValid(source.url), "来源 URL 必须是无凭据的 HTTP(S) 地址");
    assert(source.isMock === false, "Live 结果包含 Mock 来源或缺少其标记");
    assert(researchPlatforms.includes(source.platform) && isText(source.title)
      && typeof source.excerpt === "string" && isUtc(source.retrievedAt), "来源字段不完整");
    assert(source.author === undefined || typeof source.author === "string", "来源作者必须是字符串");
    assert(source.publishedAt === undefined || isUtc(source.publishedAt), "来源发布时间必须为 UTC ISO 8601");
  }
  for (const item of evidence.values()) {
    requireLink(item.sourceId, sources, "证据来源");
    assert(isText(item.excerpt) && ["search_snippet", "retrieved_text"].includes(item.excerptType), "证据摘录字段无效");
  }
  for (const claim of claims.values()) {
    assert(isText(claim.text) && ["supporting", "opposing", "conditional", "uncertain"].includes(claim.category)
      && ["low", "medium", "high"].includes(claim.confidence), "观点字段无效");
  }
  for (const relation of rows(result.relations, "证据关系")) {
    assert(isRecord(relation) && ["supports", "contradicts", "context"].includes(relation.stance) && typeof relation.reason === "string", "证据关系字段无效");
    requireLink(relation.claimId, claims, "证据关系的观点");
    requireLink(relation.evidenceId, evidence, "证据关系的证据");
  }

  const report = result.report;
  assert(isRecord(report) && [report.title, report.executiveSummary, report.conclusion].every(isText), "报告正文不完整");
  for (const section of rows(report.sections, "报告章节")) {
    assert(isRecord(section) && reportSectionKinds.includes(section.kind) && isText(section.heading) && isText(section.text), "报告章节字段无效");
  }
  for (const field of ["limitations", "evidenceGaps", "followUpQuestions"]) {
    assert(rows(report[field], field).every((item) => typeof item === "string"), `${field} 必须为字符串数组`);
  }
  const citations = reportCitationIds(report);
  requireLinks(citations, evidence, "报告引用");
  const directConclusionCitations = new Set(report.conclusionEvidenceIds ?? []).size;

  const searches = rows(result.counterSearches, "反向检索记录");
  const relationPairs = new Set(result.relations.map(({ claimId, evidenceId }) => JSON.stringify([claimId, evidenceId])));
  let unmappedCounterEvidence = 0;
  for (const entry of searches) {
    assert(isRecord(entry) && isText(entry.query) && researchPlatforms.includes(entry.platform), "反向检索查询字段无效");
    requireLink(entry.claimId, claims, "反向检索的观点");
    requireLinks(entry.evidenceIds, evidence, "反向检索的证据");
    for (const id of entry.evidenceIds) {
      if (!relationPairs.has(JSON.stringify([entry.claimId, id]))) unmappedCounterEvidence++;
    }
  }

  return { sources: sources.size, evidence: evidence.size, claims: claims.size, citations: citations.length,
    directConclusionCitations, unmappedCounterEvidence, counterSearches: searches.length, emptyCounterSearches: searches.filter(({ evidenceIds }) => evidenceIds.length === 0).length };
}
