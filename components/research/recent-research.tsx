"use client";

import Link from "next/link";
import { ArrowRight, Clock3, FileText } from "lucide-react";
import { formatDate, jobHref, statusLabels } from "@/lib/research-view";
import { useResearchHistory } from "@/lib/use-research-job";

export function RecentResearch() {
  const history = useResearchHistory();
  return (
    <section className="recent" aria-labelledby="recent-title">
      <div className="site-width wrap">
        <div className="section-heading">
          <div><h2 id="recent-title">最近研究</h2>{history.length > 0 && <p>研究记录保存在本浏览器，任务链接可能过期。</p>}</div>
        </div>
        <div className="recent-grid">
          {history.length === 0 && (
            <div className="recent-card subtle">
              <span className="recent-icon"><Clock3 size={20} aria-hidden="true" /></span>
              <span>暂无研究记录</span>
            </div>
          )}
          {history.map(({ jobId, question, createdAt, status }) => (
            <Link className="recent-card linked-card" href={jobHref(status === "completed" ? "report" : "research", jobId)} key={jobId}>
              <span className="recent-icon"><FileText size={20} /></span>
              <div><h3>{question}</h3><p>{formatDate(createdAt)} · {statusLabels[status]}</p></div>
              <ArrowRight size={17} className="card-arrow" />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
