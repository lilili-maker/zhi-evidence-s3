import type { Claim, EvidenceRelation, JobStatus, ResearchStage } from "@/types/research";

export const stages: Record<ResearchStage, { title: string; detail: string }> = {
  decomposing_question: { title: "问题拆解", detail: "拆解研究问题，明确需要核实的事实与主张。" },
  searching_zhihu: { title: "知乎搜索", detail: "检索知乎讨论，收集不同角度的看法和出处。" },
  searching_web: { title: "全网搜索", detail: "检索公开资料，补充可交叉核对的来源。" },
  extracting_claims: { title: "观点提取", detail: "整理支持、反对和有条件成立的观点。" },
  counter_search: { title: "反向证据检索", detail: "围绕关键主张寻找反例、分歧和遗漏。" },
  analyzing_evidence: { title: "证据分析", detail: "核对观点与来源之间的支持、反对和补充关系。" },
  writing_report: { title: "报告生成", detail: "整理结论、可追溯引用和证据缺口。" },
};

export const statusLabels: Record<JobStatus, string> = {
  queued: "排队中", running: "研究中", completed: "已完成", failed: "研究失败",
};
export const claimLabels: Record<Claim["category"], string> = {
  supporting: "支持观点", opposing: "反对观点", conditional: "条件性观点", uncertain: "待验证观点",
};
export const confidenceLabels: Record<Claim["confidence"], string> = { low: "低", medium: "中", high: "高" };
export const stanceLabels: Record<EvidenceRelation["stance"], string> = {
  supports: "支持", contradicts: "反对", context: "补充",
};

export function jobHref(section: "research" | "report" | "graph", jobId: string) {
  return `/${section}/${encodeURIComponent(jobId)}`;
}

export function formatDate(value: string, withTime = false) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "日期未知";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Shanghai",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : {}),
  }).format(date);
}

export function externalUrl(value: string) {
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
  } catch {
    // An incomplete source can still be shown without a clickable URL.
  }
  return undefined;
}
