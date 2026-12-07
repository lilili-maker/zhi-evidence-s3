import { describe, expect, it } from "vitest";
import { demoResult } from "@/lib/demo-data";
import { summarizeEvaluation } from "../../scripts/evaluation/metrics.mjs";

const syntheticRun = {
  caseId: "synthetic-test",
  repeat: 1,
  model: "synthetic-model",
  initialSnapshotId: "fixed-fixture",
  initialQueries: 2,
  extraQueries: 0,
  extraCandidates: 0,
  extraQueryBudget: 0,
  extraCandidateBudget: 0,
  modelCalls: 1,
  elapsedMs: 100,
  cost: null,
  status: "completed",
  keyClaimIds: ["p1", "p2"],
  initialEvidenceKeys: ["initial"],
  result: { ...demoResult, mode: "live", sources: demoResult.sources.map((source) => ({ ...source, isMock: false })) },
  review: {
    validEvidence: [{ evidenceId: "e-code-generators", evidenceKey: "initial", sourceGroup: "s1", keyClaimIds: ["p1"], judgment: "supporting" }],
    disagreementIds: [],
    conclusionRevision: "unchanged",
  },
  verifiedCounterEvidenceIds: null as string[] | null,
};

const baseline = { ...syntheticRun, arm: "baseline" };
const treatment = {
  ...syntheticRun,
  arm: "zhievidence",
  extraQueries: 1,
  extraCandidates: 2,
  extraQueryBudget: 1,
  extraCandidateBudget: 3,
  elapsedMs: 200,
  verifiedCounterEvidenceIds: ["e-self-paced"],
  review: {
    validEvidence: [
      ...syntheticRun.review.validEvidence,
      { evidenceId: "e-self-paced", evidenceKey: "new-opposing", sourceGroup: "s1", keyClaimIds: ["p2"], judgment: "opposing" },
      { evidenceId: "e-step-guidance", evidenceKey: "new-conditional", sourceGroup: "s2", keyClaimIds: ["p2"], judgment: "conditional" },
    ],
    disagreementIds: ["d1"],
    conclusionRevision: "qualified",
  },
};

describe("评估统计工具（合成数据）", () => {
  it("按人工键去重、计算覆盖与配对差值，并分开已核对的反向证据", () => {
    const { pairs } = summarizeEvaluation([baseline, treatment]);
    expect(pairs[0]).toMatchObject({
      runs: { zhievidence: {
        validEvidence: 3, independentSources: 2, newOpposingEvidence: 1, newConditionalEvidence: 1,
        logVerifiedNewOpposingEvidence: 1, logVerifiedNewConditionalEvidence: 0, keyClaimCoverage: 1,
      } },
      versusBaseline: { status: "comparable", delta: { validEvidence: 2, independentSources: 1, elapsedMs: 100, cost: null } },
      versusBudgetControl: { status: "missing_arm" },
    });
  });

  it("保留失败组并标出快照与额外预算不可比", () => {
    const [failed] = summarizeEvaluation([{ ...baseline, status: "failed" }, treatment]).pairs;
    expect(failed.versusBaseline.status).toBe("incomplete_run");
    const control = { ...treatment, arm: "budget_control", extraQueryBudget: 2 };
    const [mismatch] = summarizeEvaluation([{ ...baseline, initialSnapshotId: "other" }, treatment, control]).pairs;
    expect(mismatch.versusBaseline.status).toBe("different_starting_conditions");
    expect(mismatch.versusBudgetControl.status).toBe("different_extra_search_budgets");
    const [overBudget] = summarizeEvaluation([baseline, { ...treatment, extraCandidates: 4 }]).pairs;
    expect(overBudget.versusBaseline.status).toBe("budget_exceeded");
  });

  it.each(["extraQueries", "extraCandidates", "extraQueryBudget", "extraCandidateBudget"])(
    "Baseline 拒绝非零的 %s",
    (field) => expect(() => summarizeEvaluation([{ ...baseline, [field]: 1, status: "failed" }]))
      .toThrow(`Baseline 的 ${field} 必须为 0`),
  );

  it("按对照分别统计方向、中位数、范围及失败与缺失样本", () => {
    const cost = (amount: number, currency: string, basis: string) => ({ amount, currency, basis });
    const withoutCitations = {
      ...treatment.result,
      report: {
        ...treatment.result.report,
        executiveSummaryEvidenceIds: [],
        conclusionEvidenceIds: [],
        sections: treatment.result.report.sections.map((section) => ({ ...section, evidenceIds: [] })),
      },
    };
    const { aggregate, pairs } = summarizeEvaluation([
      { ...baseline, cost: cost(1, "CNY", "billed") },
      { ...treatment, cost: cost(3, "CNY", "billed") },
      { ...treatment, arm: "budget_control", elapsedMs: 250 },
      { ...baseline, repeat: 2, cost: cost(3, "USD", "estimated") },
      { ...treatment, repeat: 2, elapsedMs: 40, cost: cost(2, "USD", "estimated") },
      { ...baseline, repeat: 3, cost: cost(2, "CNY", "estimated") },
      { ...treatment, repeat: 3, elapsedMs: 100, cost: cost(2, "CNY", "billed"), result: withoutCitations },
      { ...baseline, repeat: 4 },
      { ...treatment, repeat: 4, elapsedMs: 260 },
      { ...baseline, repeat: 5, status: "failed" },
      { ...treatment, repeat: 5 },
      { ...baseline, repeat: 6 },
      { ...baseline, repeat: 7, initialSnapshotId: "unmatched" },
      { ...treatment, repeat: 7 },
    ]);
    expect(pairs[0].versusBaseline).toMatchObject({ delta: { elapsedMs: 100 } });
    expect(aggregate.versusBaseline).toMatchObject({
      totalPairs: 7, validPairs: 4, failedPairs: 1, missingPairs: 1, excludedPairs: 1,
      pairStatusCounts: { different_starting_conditions: 1 },
      metrics: {
        elapsedMs: { validSamples: 4, missingSamples: 0, positive: 2, negative: 1, unchanged: 1, median: 50, min: -60, max: 160 },
        citationIntegrity: { validSamples: 3, missingSamples: 1, unchanged: 3 },
      },
      cost: { missingSamples: 2, groups: [
        { currency: "CNY", basis: "billed", validSamples: 1, positive: 1, median: 2 },
        { currency: "USD", basis: "estimated", validSamples: 1, negative: 1, median: -1 },
      ] },
    });
    expect(aggregate.versusBudgetControl).toMatchObject({
      totalPairs: 7, validPairs: 1, failedPairs: 0, missingPairs: 6,
      metrics: { elapsedMs: { validSamples: 1, negative: 1, median: -50, min: -50, max: -50 } },
    });
  });

  it("无有效配对时不把中位数和范围写成 0", () => {
    const { aggregate } = summarizeEvaluation([baseline]);
    expect(aggregate.versusBaseline).toMatchObject({
      validPairs: 0, missingPairs: 1, metrics: {
        elapsedMs: { validSamples: 0, positive: 0, negative: 0, unchanged: 0, median: null, min: null, max: null },
      },
    });
  });
});
