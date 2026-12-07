export const jobStatuses = ["queued", "running", "completed", "failed"] as const;
export type JobStatus = (typeof jobStatuses)[number];

export const researchStages = [
  "decomposing_question", "searching_zhihu", "searching_web", "extracting_claims",
  "counter_search", "analyzing_evidence", "writing_report",
] as const;
export type ResearchStage = (typeof researchStages)[number];

export const researchPlatforms = ["zhihu", "web"] as const;
export type ResearchPlatform = (typeof researchPlatforms)[number];

export interface ResearchSource {
  id: string;
  title: string;
  url: string;
  platform: ResearchPlatform;
  retrievedAt: string;
  author?: string;
  publishedAt?: string;
  excerpt: string;
  isMock: boolean;
}

export interface Evidence {
  id: string;
  sourceId: string;
  excerpt: string;
  excerptType: "search_snippet" | "retrieved_text";
}

export interface Claim {
  id: string;
  text: string;
  category: "supporting" | "opposing" | "conditional" | "uncertain";
  confidence: "low" | "medium" | "high";
}

export interface EvidenceRelation {
  claimId: string;
  evidenceId: string;
  stance: "supports" | "contradicts" | "context";
  reason: string;
}

export interface CounterSearchRecord {
  claimId: string;
  platform: ResearchPlatform;
  query: string;
  evidenceIds: string[];
}

export const reportSectionKinds = ["analysis", "contradiction"] as const;

export interface ResearchReportSection {
  kind: (typeof reportSectionKinds)[number];
  heading: string;
  text: string;
  evidenceIds: string[];
}

export interface ResearchReport {
  title: string;
  executiveSummary: string;
  executiveSummaryEvidenceIds?: string[];
  conclusion: string;
  conclusionEvidenceIds?: string[];
  sections: ResearchReportSection[];
  limitations: string[];
  evidenceGaps: string[];
  followUpQuestions: string[];
}

export interface ResearchResult {
  question: string;
  generatedAt: string;
  mode: "mock" | "live";
  sources: ResearchSource[];
  evidence: Evidence[];
  claims: Claim[];
  relations: EvidenceRelation[];
  counterSearches: CounterSearchRecord[];
  report: ResearchReport;
}

export interface ApiError {
  code: string;
  message: string;
}

export interface ApiErrorResponse {
  error: ApiError;
}

export interface CreateResearchJobRequest {
  question: string;
}

export interface CreateResearchJobResponse {
  jobId: string;
  status: "queued";
}

interface ResearchJobBase {
  jobId: string;
  createdAt: string;
  updatedAt: string;
  stage?: ResearchStage;
  progress?: number;
}

export type ResearchJob = ResearchJobBase & (
  | { status: "queued" | "running"; result?: never; error?: never }
  | { status: "completed"; result: ResearchResult; error?: never }
  | { status: "failed"; result?: never; error: ApiError }
);
