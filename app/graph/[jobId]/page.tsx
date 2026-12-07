import type { Metadata } from "next";
import { StudyResult } from "@/components/research/study-result";
import "@xyflow/react/dist/style.css";

export const metadata: Metadata = { title: "知识图谱" };

export default async function GraphPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  return <StudyResult key={jobId} jobId={jobId} view="graph" />;
}
