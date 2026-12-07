import { postResearchJob } from "../../../../server/research/job-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return postResearchJob(request);
}
