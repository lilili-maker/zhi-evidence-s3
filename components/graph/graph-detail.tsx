import { BookOpen, FileText, Globe } from "lucide-react";
import { SourceLink } from "@/components/report/evidence-card";
import { nodeId, type ResearchNode } from "@/lib/graph-layout";
import { confidenceLabels, stanceLabels } from "@/lib/research-view";
import type { ResearchResult } from "@/types/research";

export function GraphDetail({ node, result, select, presentation }: {
  node: ResearchNode; result: ResearchResult; select: (id: string) => void; presentation: "stage" | "workspace";
}) {
  const { data } = node;
  return (
    <aside className="graph-detail" aria-label="节点详情" aria-live="polite">
      {presentation === "workspace" && <h2>节点详情</h2>}
      <p className="detail-type">{data.title}</p>
      <p className="detail-text" key={node.id} data-enter>{data.text}</p>
      {data.kind === "question" && presentation === "workspace" && (
        <p className="subtle">点击观点、证据或来源节点查看详情。</p>
      )}
      {data.kind === "claim" && (
        <>
          <span className="small-tag">可信度 {confidenceLabels[data.item.confidence]}</span>
          <h3>关联证据</h3>
          {result.relations.filter((relation) => relation.claimId === data.item.id).flatMap((relation, index) => {
            const evidence = result.evidence.find((item) => item.id === relation.evidenceId);
            const source = result.sources.find((item) => item.id === evidence?.sourceId);
            return evidence ? (
              <button className="detail-link" key={index} onClick={() => select(nodeId("evidence", evidence.id))}>
                <FileText size={17} /><span>{source?.title ?? "查看关联证据"}</span>
                <span className={`tone-tag tone-${relation.stance}`}>{stanceLabels[relation.stance]}</span>
              </button>
            ) : [];
          })}
          {!result.relations.some((relation) => relation.claimId === data.item.id && result.evidence.some((item) => item.id === relation.evidenceId)) && <p className="subtle">该观点暂无可显示的证据。</p>}
        </>
      )}
      {data.kind === "evidence" && (
        <>
          <h3><BookOpen size={17} />证据出处</h3>
          {result.sources.filter((source) => source.id === data.item.sourceId).map((source) => (
            <button className="detail-link" key={source.id} onClick={() => select(nodeId("source", source.id))}><Globe size={17} />{source.title}</button>
          ))}
          {result.sources.filter((source) => source.id === data.item.sourceId).map((source) => <SourceLink key={source.id} source={source} />)}
        </>
      )}
      {data.kind === "source" && (
        <><p>{data.item.excerpt}</p><SourceLink source={data.item} /></>
      )}
    </aside>
  );
}
