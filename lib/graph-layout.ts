import { MarkerType } from "@xyflow/react";
import type { Edge, Node } from "@xyflow/react";
import { claimLabels, stanceLabels } from "@/lib/research-view";
import type { Claim, Evidence, EvidenceRelation, ResearchResult, ResearchSource } from "@/types/research";

type GraphItem =
  | { kind: "question"; text: string }
  | { kind: "claim"; item: Claim }
  | { kind: "evidence"; item: Evidence }
  | { kind: "source"; item: ResearchSource };

export type ResearchNode = Node<GraphItem & { title: string; text: string }, "research">;
export const questionNodeId = "question";
export const nodeId = (kind: "claim" | "evidence" | "source", id: string) => `${kind}:${id}`;

export const stanceColors: Record<EvidenceRelation["stance"], string> = {
  supports: "#245caa", contradicts: "#9b4054", context: "#626f82",
};
const branchColor = "#a8b4c4";

export function buildGraph(result: ResearchResult): { nodes: ResearchNode[]; edges: Edge[] } {
  const createNode = (id: string, data: ResearchNode["data"], index: number, total: number, row: number): ResearchNode => ({
    id,
    type: "research",
    position: { x: (index - (total - 1) / 2) * 254, y: row * 157 },
    data,
    ariaLabel: `${data.title}，${data.text}`,
  });
  const nodes = [
    createNode(questionNodeId, { kind: "question", title: "核心问题", text: result.question }, 0, 1, 0),
    ...result.claims.map((item, index) => createNode(nodeId("claim", item.id), {
      kind: "claim", item, title: claimLabels[item.category], text: item.text,
    }, index, result.claims.length, 1)),
    ...result.evidence.map((item, index) => createNode(nodeId("evidence", item.id), {
      kind: "evidence", item, title: `证据 ${index + 1}`, text: item.excerpt,
    }, index, result.evidence.length, 2)),
    ...result.sources.map((item, index) => createNode(nodeId("source", item.id), {
      kind: "source", item, title: item.platform === "zhihu" ? "知乎来源" : "公开互联网来源", text: item.title,
    }, index, result.sources.length, 3)),
  ];
  const nodeIds = new Set(nodes.map(({ id }) => id));
  const edges: Edge[] = [
    ...result.claims.map((claim): Edge => ({
      id: `question-${claim.id}`,
      source: questionNodeId,
      target: nodeId("claim", claim.id),
      style: { stroke: branchColor, strokeWidth: 1 },
    })),
    ...result.relations.map((relation, index): Edge => ({
      id: `relation-${index}`,
      source: nodeId("claim", relation.claimId),
      target: nodeId("evidence", relation.evidenceId),
      label: stanceLabels[relation.stance],
      style: { stroke: stanceColors[relation.stance], strokeWidth: 1.25, strokeDasharray: relation.stance === "context" ? "4 4" : undefined },
      labelStyle: { fill: stanceColors[relation.stance], fontWeight: 500, fontSize: 11 },
      labelBgStyle: { fill: "#f8f9fb" },
      labelBgPadding: [4, 2],
      labelBgBorderRadius: 2,
      markerEnd: { type: MarkerType.ArrowClosed, color: stanceColors[relation.stance], width: 14, height: 14 },
    })),
    ...result.evidence.map((item): Edge => ({
      id: `source-${item.id}`,
      source: nodeId("evidence", item.id),
      target: nodeId("source", item.sourceId),
      style: { stroke: branchColor, strokeWidth: 1, strokeDasharray: "3 4" },
    })),
  ].filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target));
  return { nodes, edges };
}
