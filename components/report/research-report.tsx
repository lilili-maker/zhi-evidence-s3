import { AlertCircle, BookOpen, CircleHelp, Lightbulb, Scale } from "lucide-react";
import { CounterSearches } from "@/components/report/counter-searches";
import { EvidenceCard } from "@/components/report/evidence-card";
import { EvidenceCitations } from "@/components/report/evidence-citations";
import { claimLabels, confidenceLabels } from "@/lib/research-view";
import type { Claim, EvidenceRelation, ResearchResult } from "@/types/research";

const categories = ["supporting", "opposing", "conditional", "uncertain"] as const;

function ClaimGroup({ category, claims, byClaim, evidenceNumbers }: {
  category: Claim["category"]; claims: Claim[]; byClaim: Map<string, EvidenceRelation[]>; evidenceNumbers: Map<string, number>;
}) {
  return (
    <section className={`claim-card tone-${category}`}>
      <h3>{claimLabels[category]}</h3>
      {claims.length === 0 && <p className="subtle">目前没有归入该类的观点。</p>}
      {claims.map((claim) => (
        <div className="claim-item" key={claim.id}>
          <p>{claim.text}</p>
          <div className="claim-side"><span className="small-tag">可信度 {confidenceLabels[claim.confidence]}</span>
            <EvidenceCitations ids={(byClaim.get(claim.id) ?? []).map((relation) => relation.evidenceId)} numbers={evidenceNumbers} />
          </div>
        </div>
      ))}
    </section>
  );
}

export function ResearchReportView({ result, example }: { result: ResearchResult; example: boolean }) {
  const { claims, sources, evidence, relations, report } = result;
  const sourceMap = new Map(sources.map((item) => [item.id, item]));
  const claimMap = new Map(claims.map((item) => [item.id, item]));
  const evidenceNumbers = new Map(evidence.map((item, index) => [item.id, index + 1]));
  const byClaim = new Map<string, EvidenceRelation[]>();
  const byEvidence = new Map<string, EvidenceRelation[]>();
  for (const relation of relations) {
    if (!byClaim.has(relation.claimId)) byClaim.set(relation.claimId, []);
    if (!byEvidence.has(relation.evidenceId)) byEvidence.set(relation.evidenceId, []);
    byClaim.get(relation.claimId)?.push(relation);
    byEvidence.get(relation.evidenceId)?.push(relation);
  }
  const toc = [["conclusion", "核心结论"], ["views", "观点对照"], ["counter-search", "主动反证检索"], ["evidence", "证据卡片"], ["analysis", "综合证据分析"], ["contradictions", "矛盾与分歧分析"], ["gaps", "证据缺口"], ["next", "后续研究建议"]];
  const analysisGroups = [
    { id: "analysis", title: "综合证据分析", kind: "analysis", empty: "暂无综合证据分析。" },
    { id: "contradictions", title: "矛盾与分歧分析", kind: "contradiction", empty: "暂无足够证据进行矛盾分析。" },
  ] as const;
  return (
    <div className="report-layout">
      <aside className="report-index">
        <nav aria-label="报告目录"><span>报告目录</span>{toc.map(([id, label]) => <a href={`#${id}`} key={id}>{label}</a>)}</nav>
        <p><BookOpen size={16} />{sources.length} 项来源 · {evidence.length} 条证据</p>
      </aside>
      <div className="report-content">
        <section className="conclusion-card" id="conclusion">
          <span className="conclusion-icon"><Lightbulb size={23} /></span>
          <h2>核心结论</h2>
          <p className="conclusion-lead">{report.executiveSummary}</p>
          <EvidenceCitations ids={report.executiveSummaryEvidenceIds ?? []} numbers={evidenceNumbers} label="摘要引用" />
          <p>{report.conclusion}</p>
          <EvidenceCitations ids={report.conclusionEvidenceIds ?? []} numbers={evidenceNumbers} label="结论引用" />
          {!report.executiveSummaryEvidenceIds?.length && !report.conclusionEvidenceIds?.length && <p className="subtle">核心结论尚未标注直接引用。</p>}
        </section>
        <section className="report-section" id="views">
          <h2>观点对照</h2>
          <div className="claim-grid">{categories.map((category) => (
            <ClaimGroup key={category} category={category} claims={claims.filter((claim) => claim.category === category)} byClaim={byClaim} evidenceNumbers={evidenceNumbers} />
          ))}</div>
        </section>
        <CounterSearches records={result.counterSearches} claims={claimMap} byClaim={byClaim} evidenceNumbers={evidenceNumbers} mock={result.mode === "mock"} />
        <section className="report-section" id="evidence">
          <h2>证据卡片</h2>
          {evidence.length === 0 && <p className="subtle">这份报告暂未收录证据。</p>}
          <div className="evidence-list">{evidence.map((item, index) => (
            <EvidenceCard key={item.id} item={item} source={sourceMap.get(item.sourceId)} relations={byEvidence.get(item.id) ?? []} claims={claimMap} number={index + 1} example={example} />
          ))}</div>
        </section>
        {analysisGroups.map(({ id, title, kind, empty }) => {
          const sections = report.sections.filter((section) => section.kind === kind);
          return (
            <section className="report-section" id={id} key={id} aria-labelledby={`${id}-title`}>
              <h2 id={`${id}-title`}><Scale size={22} />{title}</h2>
              <div className="report-panel">
                {sections.length === 0 && <p className="subtle">{empty}</p>}
                {sections.map((section, index) => (
                  <article key={index}>
                    <h3>{section.heading}</h3><p>{section.text}</p>
                    <EvidenceCitations ids={section.evidenceIds} numbers={evidenceNumbers} />
                  </article>
                ))}
              </div>
            </section>
          );
        })}
        <section className="report-section" id="gaps">
          <h2><AlertCircle size={22} />证据缺口</h2>
          <div className="report-panel">
            <ul className="plain-list">{report.evidenceGaps.map((item, index) => <li key={index}>{item}</li>)}</ul>
            {report.evidenceGaps.length === 0 && <p className="subtle">报告未列出具体证据缺口。</p>}
            {report.limitations.length > 0 && <article><h3>研究局限</h3><ul className="plain-list">{report.limitations.map((item, index) => <li key={index}>{item}</li>)}</ul></article>}
          </div>
        </section>
        <section className="report-section" id="next">
          <h2><CircleHelp size={22} />后续研究建议</h2>
          <div className="report-panel">
            {report.followUpQuestions.length === 0 && <p className="subtle">报告未列出后续问题。</p>}
            <ol className="plain-list ordered">{report.followUpQuestions.map((item, index) => <li key={index}>{item}</li>)}</ol>
          </div>
        </section>
      </div>
    </div>
  );
}
