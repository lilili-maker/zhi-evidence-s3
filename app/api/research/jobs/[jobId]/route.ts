import { getResearchJob } from "../../../../../server/research/job-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  return getResearchJob((await params).jobId);
}
