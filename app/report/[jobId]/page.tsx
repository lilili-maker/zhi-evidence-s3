import type { Metadata } from "next";
import { StudyResult } from "@/components/research/study-result";

export const metadata: Metadata = { title: "研究报告" };

export default async function ReportPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  return <StudyResult key={jobId} jobId={jobId} view="report" />;
}
