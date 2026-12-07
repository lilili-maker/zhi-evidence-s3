import { BookOpen, ExternalLink, FlaskConical, Globe } from "lucide-react";
import { externalUrl, formatDate, stanceLabels } from "@/lib/research-view";
import type { Claim, Evidence, EvidenceRelation, ResearchSource } from "@/types/research";

export function SourceLink({ source }: { source: ResearchSource }) {
  const url = externalUrl(source.url);
  return (
    <div className="source-meta">
      <span>{source.platform === "zhihu" ? <BookOpen size={14} /> : <Globe size={14} />}{source.platform === "zhihu" ? "知乎" : "公开互联网"}</span>
      {source.isMock && <span className="mock-source"><FlaskConical size={14} />演示来源</span>}
      {source.author && <span>{source.author}</span>}
      {source.publishedAt && <time dateTime={source.publishedAt}>{formatDate(source.publishedAt)}</time>}
      {url ? <a className="text-link source-link" href={url} target="_blank" rel="noopener noreferrer" aria-label={`打开原始资料：${source.title}（新窗口）`}>{source.title}<ExternalLink size={14} /></a> : <span>{source.title}</span>}
    </div>
  );
}

export function EvidenceCard({ item, source, relations, claims, number, example }: {
  item: Evidence; source?: ResearchSource; relations: EvidenceRelation[]; claims: Map<string, Claim>; number: number; example: boolean;
}) {
  return (
    <article className="evidence-card" id={`evidence-${item.id}`} tabIndex={-1}>
      <div className="evidence-title">
        <h3><span className="evidence-index">{number.toString().padStart(2, "0")}</span>{source?.title ?? "来源信息待补充"}</h3>
        <span className="small-tag">{example ? "中文译述" : item.excerptType === "search_snippet" ? "搜索摘要" : "资料摘录"}</span>
      </div>
      <p className="evidence-excerpt">{item.excerpt}</p>
      {relations.length > 0 && (
        <ul className="relation-list">
          {relations.map((relation, index) => (
            <li key={`${relation.claimId}-${relation.stance}-${index}`}>
              <span className={`tone-tag tone-${relation.stance}`}>{stanceLabels[relation.stance]}</span>
              <div><strong>{claims.get(relation.claimId)?.text ?? "关联观点待补充"}</strong><p>{relation.reason}</p></div>
            </li>
          ))}
        </ul>
      )}
      {source && <SourceLink source={source} />}
    </article>
  );
}
