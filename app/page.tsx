import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { HomeGraph } from "@/components/graph/home-graph";
import { ResearchFooter } from "@/components/layout/research-footer";
import { RecentResearch } from "@/components/research/recent-research";
import { ResearchComposer } from "@/components/research/research-composer";
import { demoJobId, demoResult } from "@/lib/demo-data";
import { jobHref } from "@/lib/research-view";

const summarySources = (demoResult.report.executiveSummaryEvidenceIds ?? []).flatMap((id) => {
  const evidence = demoResult.evidence.find((item) => item.id === id);
  const source = demoResult.sources.find((item) => item.id === evidence?.sourceId);
  return source ? [{ id, title: source.title }] : [];
});
const reportHref = jobHref("report", demoJobId);

export default function HomePage() {
  return (
    <>
      <main id="main-content">
        <section className="home-hero">
          <div className="site-width wrap hero-copy">
            <div className="hero-intro">
              <h1><span data-enter>每条结论，</span><span data-enter>都有出处。</span></h1>
              <p className="hero-description" data-enter>用公开资料查证你关心的问题。</p>
            </div>
            <ResearchComposer />
            <a className="hero-example text-link" href="#atlas">浏览示例图谱<ChevronDown aria-hidden="true" size={16} /></a>
          </div>
        </section>
        <section className="atlas home-showcase" id="atlas" aria-labelledby="atlas-title">
          <div className="site-width wrap">
            <div className="home-section-heading">
              <div className="home-section-intro">
                <h2 id="atlas-title">证据图谱</h2>
                <p>{demoResult.question}</p>
              </div>
              <Link className="text-link" href={jobHref("graph", demoJobId)}>打开示例图谱<ChevronRight aria-hidden="true" size={16} /></Link>
            </div>
            <div className="home-section-preview">
              <HomeGraph />
            </div>
          </div>
        </section>
        <section className="reading home-showcase" id="reading" aria-labelledby="reading-title">
          <div className="site-width wrap">
            <div className="home-section-heading">
              <div className="home-section-intro">
                <h2 id="reading-title">示例报告</h2>
                <p>{demoResult.report.title}</p>
              </div>
              <Link className="text-link" href={reportHref}>打开示例报告<ChevronRight aria-hidden="true" size={16} /></Link>
            </div>
            <div className="reading-product home-section-preview">
              <p className="reading-summary">{demoResult.report.executiveSummary}</p>
              {summarySources.length > 0 && (
                <ul className="reading-sources" aria-label="摘要引用">
                  {summarySources.map(({ id, title }) => (
                    <li key={id}>
                      <Link className="text-link" href={`${reportHref}#evidence-${encodeURIComponent(id)}`}>
                        {title}<ChevronRight aria-hidden="true" size={16} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
        <RecentResearch />
      </main>
      <ResearchFooter />
    </>
  );
}
