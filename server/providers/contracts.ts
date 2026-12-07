import type { Platform, ResearchMode, Source } from "../research/internal";

export type SearchHit = Omit<Source, "id" | "platform" | "fetchedAt">;
export interface SearchProvider {
  platform: Platform;
  search(query: string): Promise<SearchHit[]>;
}

export type ModelTask = "plan" | "claims" | "counterQueries" | "relations" | "analysis" | "summary";
export interface ModelProvider {
  analyze(task: ModelTask, input: unknown): Promise<unknown>;
}

export interface ResearchProviders {
  mode: ResearchMode;
  search: [SearchProvider, SearchProvider];
  model: ModelProvider;
}
