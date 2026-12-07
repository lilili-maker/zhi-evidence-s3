"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft, Clock3, FileText, FlaskConical, Network } from "lucide-react";
import { ResearchFooter } from "@/components/layout/research-footer";
import { ResearchReportView } from "@/components/report/research-report";
import { ErrorState, LoadingState } from "@/components/ui/load-state";
import { demoJobId } from "@/lib/demo-data";
import { jobNotFoundDetail } from "@/lib/research-api";
import { formatDate, jobHref, statusLabels } from "@/lib/research-view";
import { useResearchJob } from "@/lib/use-research-job";

const KnowledgeGraph = dynamic(() => import("@/components/graph/knowledge-graph").then((module) => module.KnowledgeGraph), {
  ssr: false,
  loading: () => <div className="state-card" role="status">正在加载图谱…</div>,
});

export function StudyResult({ jobId, view }: { jobId: string; view: "report" | "graph" }) {
  const { job, error, errorCode, loading, retry } = useResearchJob(jobId);
  const missing = errorCode === "JOB_NOT_FOUND";
  const result = job?.status === "completed" ? job.result : undefined;
  const graph = view === "graph";
  const title = graph ? "知识图谱" : "研究报告";
  return (
    <>
      <main id="main-content" className="site-width interior">
        <Link className="back-link" href="/"><ArrowLeft size={17} />研究工作台</Link>
        <header className="interior-heading" data-enter>
          <p className="interior-kicker">{graph ? <Network size={17} /> : <FileText size={17} />}{title}</p>
          <h1>{result?.report.title ?? title}</h1>
          {result && (
            <>
              <p className="study-question">{result.question}</p>
              <div className="study-meta">
                <span><Clock3 size={16} /><time dateTime={result.generatedAt}>{formatDate(result.generatedAt, true)}</time></span>
                <span className="mode-tag">{result.mode === "mock" ? <FlaskConical size={14} /> : <span />}{result.mode === "mock" ? "演示模式" : "实时研究"}</span>
              </div>
            </>
          )}
        </header>
        {loading && <LoadingState />}
        {error && <ErrorState title="无法读取研究结果" message={missing ? jobNotFoundDetail(error) : error} retry={retry} homeLabel={missing ? "重新发起研究" : undefined} />}
        {job?.status === "failed" && <ErrorState title="研究任务失败" message={job.error?.message ?? "研究未能完成，请重新发起。"} />}
        {job && (job.status === "queued" || job.status === "running") && (
          <section className="state-card">
            <h2>{statusLabels[job.status]}</h2><p>任务完成后可查看{title}。</p>
            <Link className="button button-primary" href={jobHref("research", jobId)}>查看研究进度</Link>
          </section>
        )}
        {result && (
          <>
            <nav className="result-nav" aria-label="研究结果">
              <Link aria-current={!graph ? "page" : undefined} href={jobHref("report", jobId)}><FileText size={17} />研究报告</Link>
              <Link aria-current={graph ? "page" : undefined} href={jobHref("graph", jobId)}><Network size={17} />知识图谱</Link>
            </nav>
            {result.mode === "mock" && <p className="demo-notice"><FlaskConical size={18} />{jobId === demoJobId
              ? "演示数据。示例采用预先整理的公开论文与中文译述，未执行实时检索。"
              : "演示数据。来源和结论仅用于展示研究流程。"}</p>}
            {graph ? <KnowledgeGraph result={result} /> : <ResearchReportView result={result} example={jobId === demoJobId} />}
          </>
        )}
      </main>
      <ResearchFooter />
    </>
  );
}
