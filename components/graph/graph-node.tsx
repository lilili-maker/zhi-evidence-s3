import { Handle, Position } from "@xyflow/react";
import type { NodeProps } from "@xyflow/react";
import { BookOpen, FileText, GitBranch, Globe } from "lucide-react";
import type { ResearchNode } from "@/lib/graph-layout";

const icons = { question: GitBranch, claim: BookOpen, evidence: FileText, source: Globe };

export function GraphNode({ data }: NodeProps<ResearchNode>) {
  const Icon = icons[data.kind];
  return (
    <article className={`flow-node flow-${data.kind} ${data.kind === "claim" ? `tone-${data.item.category}` : ""}`}>
      {data.kind !== "question" && <Handle type="target" position={Position.Top} isConnectable={false} />}
      <p><Icon size={15} />{data.title}{data.kind === "source" && data.item.isMock && " · 演示"}</p>
      <strong>{data.text}</strong>
      {data.kind !== "source" && <Handle type="source" position={Position.Bottom} isConnectable={false} />}
    </article>
  );
}
