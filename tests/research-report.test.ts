import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ResearchReportView } from "@/components/report/research-report";
import { demoResult } from "@/lib/demo-data";
import { simulatedCounterSearchResult } from "./fixtures/counter-search";
import type { ResearchResult } from "@/types/research";

function renderReport(result: ResearchResult) {
  return renderToStaticMarkup(createElement(ResearchReportView, { result, example: false }));
}

function reportSection(markup: string, id: string) {
  return markup.split(`id="${id}"`)[1]?.split("</section>")[0] ?? "";
}

describe("研究报告", () => {
  it("在目录中列出反证检索，展示模拟查询的观点、平台、数量与实际立场", () => {
    const markup = renderReport(simulatedCounterSearchResult);
    const counterSearch = reportSection(markup, "counter-search");
    expect(markup).toContain('href="#counter-search"');
    expect(counterSearch).toContain(simulatedCounterSearchResult.claims[1].text);
    expect(counterSearch).toContain(simulatedCounterSearchResult.counterSearches[0].query);
    expect(counterSearch).toContain("公开互联网");
    expect(counterSearch).toContain("3 条关联证据");
    expect(counterSearch).toContain("模拟搜索关键词");
    expect(counterSearch).toContain("搜索记录仅供模拟演示");
    expect(counterSearch).toMatch(/href="#evidence-e-code-generators"[^]*?tone-contradicts">反对/);
    expect(counterSearch).toMatch(/href="#evidence-e-self-paced"[^]*?tone-supports">支持/);
    expect(counterSearch).toMatch(/href="#evidence-e-step-guidance"[^]*?tone-context">补充/);
    expect(markup).toContain('id="evidence-e-code-generators" tabindex="-1"');
  });

  it("区分没有记录和没有可引用证据的反查记录", () => {
    expect(reportSection(renderReport(demoResult), "counter-search")).toContain("尚未记录反向检索");
    const section = reportSection(renderReport(simulatedCounterSearchResult), "counter-search");
    expect(section).toContain("知乎");
    expect(section).toContain("0 条关联证据");
    expect(section).toContain("没有可引用的匹配证据");
    expect(section).toContain("不是反面证据");
    expect(section).toContain("也不能据此判断原观点是否成立");
    expect(section).not.toContain("未找到匹配证据");
  });

  it("按类别展示分析及其引用，并给出矛盾分析的空状态", () => {
    const markup = renderReport(demoResult);
    const analysis = reportSection(markup, "analysis");
    const conflicts = reportSection(markup, "contradictions");
    expect(analysis).toContain("助手的引导方式会影响迁移表现");
    expect(analysis).toContain('href="#evidence-e-step-guidance"');
    expect(analysis).not.toContain("任务完成和独立掌握可能分离");
    expect(conflicts).toContain("任务完成和独立掌握可能分离");
    expect(conflicts).toContain('href="#evidence-e-code-generators"');
    expect(conflicts).not.toContain("助手的引导方式会影响迁移表现");
    const report = { ...demoResult.report, sections: demoResult.report.sections.filter(({ kind }) => kind === "analysis") };
    expect(reportSection(renderReport({ ...demoResult, report }), "contradictions")).toContain("暂无足够证据进行矛盾分析");
  });

  it("核心结论只导航到明确提供的证据，兼容旧报告", () => {
    const withCitations = reportSection(renderReport(demoResult), "conclusion");
    expect(withCitations).toContain('aria-label="摘要引用"');
    expect(withCitations).toContain('aria-label="结论引用"');
    expect(withCitations).toContain('href="#evidence-e-step-guidance"');
    expect(withCitations).not.toContain('href="#evidence-e-self-paced"');
    const report = { ...demoResult.report, executiveSummaryEvidenceIds: undefined, conclusionEvidenceIds: undefined };
    const old = reportSection(renderReport({ ...demoResult, report }), "conclusion");
    expect(old).toContain("核心结论尚未标注直接引用");
    expect(old).not.toContain('href="#evidence-');
  });
});
