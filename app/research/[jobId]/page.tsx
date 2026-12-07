import type { Metadata } from "next";
import { ResearchProgress } from "@/components/research/research-progress";

export const metadata: Metadata = { title: "研究过程" };

export default async function ResearchPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  return <ResearchProgress key={jobId} jobId={jobId} />;
}
