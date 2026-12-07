export type ResearchMode = "mock" | "live";
export type Platform = "zhihu" | "web";
export type { ResearchStage } from "../../types/research";

export interface ResearchPlan {
  coreQuestion: string;
  queries: string[];
  subjects: string[];
  subQuestions: string[];
}

export interface Source {
  id: string;
  title: string;
  url: string;
  platform: Platform;
  summary: string;
  author?: string;
  sourceDate?: string;
  sourceDateKind?: "edited" | "published_or_edited";
  fetchedAt: string;
}

export interface Evidence {
  id: string;
  sourceId: string;
  excerpt: string;
  excerptType: "search_snippet" | "retrieved_text";
}

export type ClaimKind = "supporting" | "opposing" | "conditional" | "uncertain";
export interface Claim {
  id: string;
  text: string;
  kind: ClaimKind;
}

export type Stance = "supports" | "contradicts" | "context";
export interface Relation {
  claimId: string;
  evidenceId: string;
  stance: Stance;
  rationale: string;
}

export interface SearchRecord {
  round: "initial" | "counter";
  query: string;
  platform: Platform;
  claimId?: string;
  status: "ok" | "unavailable" | "rate_limited" | "not_sent";
  sourceIds: string[];
  newSourceIds: string[]; // First discovery in this job.
  roundNewSourceIds: string[]; // Relative to the snapshot taken before this round.
  callId?: string;
}

export type Difference = "direct_conflict" | "conditions" | "population" | "time" | "method" | "evidence_quality";
export interface Contradiction {
  claimId: string;
  kind: Difference;
  explanation: string;
  evidenceIds: string[];
}

export interface Gap {
  kind: "single_source" | "counter_missing" | "counter_incomplete" | "insufficient_support"
    | "source_age" | "possible_dependency" | "unanswered" | "source_quality";
  claimId?: string;
  description: string;
  evidenceIds: string[];
}

export interface ResearchResult {
  mode: ResearchMode;
  plan: ResearchPlan;
  sources: Source[];
  evidence: Evidence[];
  claims: Claim[];
  relations: Relation[];
  searches: SearchRecord[];
  contradictions: Contradiction[];
  gaps: Gap[];
  report: {
    title: string;
    sections: { heading: string; text: string; evidenceIds: string[] }[];
  };
}

export interface ResearchError {
  code: "INVALID_QUESTION" | "JOB_NOT_FOUND" | "RATE_LIMITED" | "PROVIDER_UNAVAILABLE" | "INTERNAL_ERROR";
  message: string;
}
