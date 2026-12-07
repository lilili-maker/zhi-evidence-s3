import assert from "node:assert/strict";
import { reportCitationIds } from "../acceptance/contract.mjs";

const arms = ["baseline", "zhievidence", "budget_control"];

function count(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function texts(value) {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.trim());
}

function distinct(items, key) {
  return new Set(items.map(key)).size;
}

function calculateRun(run) {
  assert(typeof run.caseId === "string" && run.caseId && count(run.repeat) && run.repeat > 0 && arms.includes(run.arm), "需指定有效的案例、重复编号及组别");
  assert(typeof run.model === "string" && run.model && typeof run.initialSnapshotId === "string" && run.initialSnapshotId, "需记录模型和初始检索快照");
  assert(count(run.initialQueries) && count(run.extraQueries) && count(run.modelCalls) && count(run.elapsedMs), "查询数、调用数和耗时须为非负整数");
  assert(count(run.extraQueryBudget) && count(run.extraCandidateBudget) && count(run.extraCandidates), "需记录额外查询和候选预算及实际候选数");
  if (run.arm === "baseline") {
    for (const field of ["extraQueries", "extraCandidates", "extraQueryBudget", "extraCandidateBudget"]) {
      assert.equal(run[field], 0, `Baseline 的 ${field} 必须为 0`);
    }
  }
  assert(["completed", "failed"].includes(run.status), "实验状态须为 completed 或 failed");
  assert(run.cost === null || (Number.isFinite(run.cost?.amount) && run.cost.amount >= 0
    && /^[A-Z]{3}$/.test(run.cost.currency) && ["billed", "estimated"].includes(run.cost.basis)), "费用必须含金额、币种和计价依据，未知时填 null");
  const metrics = { status: run.status, initialQueries: run.initialQueries, extraQueries: run.extraQueries,
    extraQueryBudget: run.extraQueryBudget, extraCandidates: run.extraCandidates, extraCandidateBudget: run.extraCandidateBudget,
    budgetExceeded: run.extraQueries > run.extraQueryBudget || run.extraCandidates > run.extraCandidateBudget,
    modelCalls: run.modelCalls, elapsedMs: run.elapsedMs, cost: run.cost };
  if (run.status === "failed") return metrics;

  assert(texts(run.initialEvidenceKeys) && texts(run.keyClaimIds) && new Set(run.keyClaimIds).size === run.keyClaimIds.length, "需提供初始证据键和唯一的关键观点键");
  assert(run.result?.mode === "live" && Array.isArray(run.result.evidence) && Array.isArray(run.result.sources)
    && run.result.sources.every(({ isMock }) => isMock === false), "已完成实验需要无演示来源的 Live 结果");
  const evidenceIds = new Set(run.result.evidence.map(({ id }) => id));
  assert(evidenceIds.size === run.result.evidence.length, "证据 ID 有重复");
  const sourceIds = new Set(run.result.sources.map(({ id }) => id));
  const linkableEvidence = new Set(run.result.evidence.filter(({ sourceId }) => sourceIds.has(sourceId)).map(({ id }) => id));
  const review = run.review;
  assert(Array.isArray(review?.validEvidence) && texts(review.disagreementIds), "需填写人工复核证据和分歧记录");
  assert(["unchanged", "qualified", "reversed", "more_uncertain", "other"].includes(review.conclusionRevision), "需记录人工判定的结论修正");
  assert(run.verifiedCounterEvidenceIds === null || (texts(run.verifiedCounterEvidenceIds)
    && run.verifiedCounterEvidenceIds.every((id) => evidenceIds.has(id))), "日志核查证据必须来自该结果，未核查填 null");

  const keyClaims = new Set(run.keyClaimIds);
  for (const entry of review.validEvidence) {
    assert(evidenceIds.has(entry.evidenceId) && texts([entry.evidenceKey, entry.sourceGroup]), "人工复核证据需对应结果且具有证据键和来源组");
    assert(["supporting", "opposing", "conditional", "other"].includes(entry.judgment), "人工证据立场无效");
    assert(texts(entry.keyClaimIds) && entry.keyClaimIds.every((id) => keyClaims.has(id)), "人工覆盖标注超出预注册关键观点");
  }
  const initialEvidence = new Set(run.initialEvidenceKeys);
  const novel = review.validEvidence.filter((item) => !initialEvidence.has(item.evidenceKey));
  const opposing = novel.filter((item) => item.judgment === "opposing");
  const conditional = novel.filter((item) => item.judgment === "conditional");
  const verifiedIds = new Set(run.verifiedCounterEvidenceIds ?? []);
  const citationIds = reportCitationIds(run.result.report);
  const validCitations = citationIds.filter((id) => linkableEvidence.has(id)).length;
  const covered = new Set(review.validEvidence.flatMap((item) => item.keyClaimIds)).size;
  return {
    ...metrics,
    validEvidence: distinct(review.validEvidence, (item) => item.evidenceKey),
    independentSources: distinct(review.validEvidence, (item) => item.sourceGroup),
    newOpposingEvidence: distinct(opposing, (item) => item.evidenceKey),
    newConditionalEvidence: distinct(conditional, (item) => item.evidenceKey),
    logVerifiedNewOpposingEvidence: run.verifiedCounterEvidenceIds === null ? null
      : distinct(opposing.filter((item) => verifiedIds.has(item.evidenceId)), (item) => item.evidenceKey),
    logVerifiedNewConditionalEvidence: run.verifiedCounterEvidenceIds === null ? null
      : distinct(conditional.filter((item) => verifiedIds.has(item.evidenceId)), (item) => item.evidenceKey),
    disagreements: new Set(review.disagreementIds).size,
    coveredKeyClaims: covered,
    keyClaims: keyClaims.size,
    keyClaimCoverage: keyClaims.size ? covered / keyClaims.size : null,
    validCitations,
    totalCitations: citationIds.length,
    citationIntegrity: citationIds.length ? validCitations / citationIds.length : null,
    conclusionRevision: review.conclusionRevision,
  };
}

const pairMetrics = [
  "validEvidence", "independentSources", "newOpposingEvidence", "newConditionalEvidence",
  "disagreements", "keyClaimCoverage", "elapsedMs", "extraQueries", "modelCalls",
  "citationIntegrity",
];

function sameSet(first, second) {
  const keys = new Set(first);
  return keys.size === new Set(second).size && second.every((value) => keys.has(value));
}

function compare(treatment, control, budgetMatched) {
  if (!treatment || !control) return { status: "missing_arm" };
  const left = treatment.input;
  const right = control.input;
  if (left.status !== "completed" || right.status !== "completed") return { status: "incomplete_run" };
  if (treatment.metrics.budgetExceeded || control.metrics.budgetExceeded) return { status: "budget_exceeded" };
  if (left.initialSnapshotId !== right.initialSnapshotId || left.model !== right.model
    || left.initialQueries !== right.initialQueries || !sameSet(left.initialEvidenceKeys, right.initialEvidenceKeys)
    || !sameSet(left.keyClaimIds, right.keyClaimIds)) return { status: "different_starting_conditions" };
  if (budgetMatched && (left.extraQueryBudget !== right.extraQueryBudget || left.extraCandidateBudget !== right.extraCandidateBudget
    || left.extraQueries !== right.extraQueries)) return { status: "different_extra_search_budgets" };
  const delta = {};
  for (const key of pairMetrics) {
    const a = treatment.metrics[key];
    const b = control.metrics[key];
    delta[key] = a === null || b === null ? null : a - b;
  }
  const a = treatment.metrics.cost;
  const b = control.metrics.cost;
  delta.cost = a && b && a.currency === b.currency && a.basis === b.basis
    ? { amount: a.amount - b.amount, currency: a.currency, basis: a.basis } : null;
  return { status: "comparable", delta };
}

function describeDeltas(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const validSamples = sorted.length;
  const middle = Math.floor(validSamples / 2);
  const median = validSamples % 2 ? sorted[middle]
    : validSamples ? (sorted[middle - 1] + sorted[middle]) / 2 : null;
  const positive = sorted.filter((value) => value > 0).length;
  const negative = sorted.filter((value) => value < 0).length;
  return { validSamples, positive, negative, unchanged: validSamples - positive - negative, median,
    min: sorted[0] ?? null, max: sorted.at(-1) ?? null };
}

function summarizeComparison(comparisons) {
  const counts = new Map();
  const deltas = [];
  const costs = new Map();
  for (const { status, delta } of comparisons) {
    counts.set(status, (counts.get(status) ?? 0) + 1);
    if (status !== "comparable") continue;
    deltas.push(delta);
    if (delta.cost) {
      const { currency, basis, amount } = delta.cost;
      const key = `${currency}/${basis}`;
      if (!costs.has(key)) costs.set(key, { currency, basis, amounts: [] });
      costs.get(key).amounts.push(amount);
    }
  }
  const totalPairs = comparisons.length;
  const validPairs = deltas.length;
  const failedPairs = counts.get("incomplete_run") ?? 0;
  const missingPairs = counts.get("missing_arm") ?? 0;
  const metrics = Object.fromEntries(pairMetrics.map((metric) => {
    const values = deltas.map((delta) => delta[metric]).filter(Number.isFinite);
    return [metric, { ...describeDeltas(values), missingSamples: validPairs - values.length }];
  }));
  return {
    totalPairs, validPairs, failedPairs, missingPairs, excludedPairs: totalPairs - validPairs - failedPairs - missingPairs,
    pairStatusCounts: Object.fromEntries(counts),
    metrics,
    cost: {
      missingSamples: deltas.filter((delta) => delta.cost === null).length,
      groups: [...costs.values()].map(({ currency, basis, amounts }) => ({ currency, basis, ...describeDeltas(amounts) })),
    },
  };
}

export function summarizeEvaluation(runs) {
  assert(Array.isArray(runs) && runs.length > 0, "输入应为非空实验 JSON 数组");
  const groups = new Map();
  for (const run of runs) {
    const metrics = calculateRun(run);
    const key = JSON.stringify([run.caseId, run.repeat]);
    if (!groups.has(key)) groups.set(key, { caseId: run.caseId, repeat: run.repeat, arms: new Map() });
    const pair = groups.get(key).arms;
    assert(!pair.has(run.arm), "同一案例和重复编号出现重复组别");
    pair.set(run.arm, { input: run, metrics });
  }
  const pairs = [...groups.values()].map(({ caseId, repeat, arms: pair }) => {
    const treatment = pair.get("zhievidence");
    return {
      caseId, repeat,
      runs: Object.fromEntries([...pair].map(([arm, { metrics }]) => [arm, metrics])),
      versusBaseline: compare(treatment, pair.get("baseline"), false),
      versusBudgetControl: compare(treatment, pair.get("budget_control"), true),
    };
  });
  return {
    runCount: runs.length,
    pairs,
    aggregate: {
      versusBaseline: summarizeComparison(pairs.map((pair) => pair.versusBaseline)),
      versusBudgetControl: summarizeComparison(pairs.map((pair) => pair.versusBudgetControl)),
    },
  };
}
