"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Circle, ClipboardList, FileText, Globe, ScanSearch, Search, ShieldCheck, Workflow } from "lucide-react";
import { ErrorState, LoadingState } from "@/components/ui/load-state";
import { jobNotFoundDetail } from "@/lib/research-api";
import { jobHref, stages, statusLabels } from "@/lib/research-view";
import { useResearchHistory, useResearchJob } from "@/lib/use-research-job";
import { researchStages } from "@/types/research";

const stageIcons = [Workflow, Search, Globe, ClipboardList, ScanSearch, ShieldCheck, FileText] as const;

export function ResearchProgress({ jobId }: { jobId: string }) {
  const router = useRouter();
  const { job, error, errorCode, loading, retry } = useResearchJob(jobId, true);
  const missing = errorCode === "JOB_NOT_FOUND";
  const history = useResearchHistory();
  const question = job?.result?.question ?? history.find((item) => item.jobId === jobId)?.question;
  const completed = job?.status === "completed";

  useEffect(() => {
    if (completed) router.replace(jobHref("report", jobId));
  }, [completed, jobId, router]);

  const currentStage = job?.stage ? researchStages.indexOf(job.stage) : -1;
  const progress = typeof job?.progress === "number" ? Math.round(Math.max(0, Math.min(100, job.progress))) : undefined;

  return (
    <main id="main-content" className="site-width interior">
      <Link className="back-link" href="/"><ArrowLeft size={17} />研究工作台</Link>
      <header className="interior-heading" data-enter>
        <p className="interior-kicker"><Workflow size={17} />任务进度</p>
        <h1>{question ?? "研究过程"}</h1>
      </header>
      {(loading || completed) && <LoadingState />}
      {error && <ErrorState title="无法读取研究任务" message={missing ? jobNotFoundDetail(error) : error} retry={retry} homeLabel={missing ? "重新发起研究" : undefined} />}
      {job?.status === "failed" && <ErrorState title="研究任务失败" message={job.error?.message ?? "研究未能完成，请重新发起。"} />}
      {job && (job.status === "queued" || job.status === "running") && (
        <section className="progress-card">
          <div className="progress-heading">
            <div>
              <span className="mode-tag"><span /> {statusLabels[job.status]}</span>
              <h2 aria-live="polite">{job.stage ? stages[job.stage].title : "等待研究服务回传阶段"}</h2>
            </div>
            {progress !== undefined && <strong className="progress-number">{progress}%</strong>}
          </div>
          {progress !== undefined
            ? <progress className="job-progress" max={100} value={progress} aria-label="研究进度" />
            : <p className="subtle">等待研究服务回传进度。</p>}
          <ol className="stage-list">
            {researchStages.map((stage, index) => {
              const Icon = stageIcons[index];
              const done = currentStage > index;
              const active = currentStage === index;
              return (
                <li key={stage} data-state={active ? "current" : done ? "done" : "waiting"} aria-current={active ? "step" : undefined}>
                  <span className="stage-icon"><Icon size={19} /></span>
                  <div><h3>{stages[stage].title}</h3><p>{stages[stage].detail}</p></div>
                  <span className="stage-status">{done ? <Check size={16} /> : <Circle size={12} />}{active ? "进行中" : done ? "已完成" : "待开始"}</span>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </main>
  );
}
