export function assessDemoQuality(counts) {
  const checks = [
    { name: "主动反证检索记录", observed: counts.counterSearches },
    { name: "直接结论引用", observed: counts.directConclusionCitations },
  ].map((check) => ({ ...check, minimum: 1, status: check.observed > 0 ? "passed" : "failed" }));
  checks.push({
    name: "反查记录中缺少原观点关系的证据引用次数",
    observed: counts.unmappedCounterEvidence,
    maximum: 0,
    status: counts.unmappedCounterEvidence === 0 ? "passed" : "failed",
  });
  return { status: checks.every(({ status }) => status === "passed") ? "passed" : "failed", checks };
}
