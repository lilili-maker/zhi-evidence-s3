"use client";

import dynamic from "next/dynamic";
import { demoResult } from "@/lib/demo-data";
import "@xyflow/react/dist/style.css";

const KnowledgeGraph = dynamic(
  () => import("@/components/graph/knowledge-graph").then((module) => module.KnowledgeGraph),
  { ssr: false, loading: () => <div className="stage-pending" role="status">正在展开示例图谱…</div> },
);

export function HomeGraph() {
  return <KnowledgeGraph result={demoResult} presentation="stage" />;
}
