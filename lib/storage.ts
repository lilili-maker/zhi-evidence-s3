import { jobStatuses } from "@/types/research";
import type { JobStatus } from "@/types/research";

export interface HistoryItem {
  jobId: string;
  question: string;
  createdAt: string;
  status: JobStatus;
}

const storageKey = "zhi-evidence:research-history";
const historyChanged = "zhi-evidence:history-changed";

export function getHistorySnapshot() {
  try {
    return window.localStorage.getItem(storageKey) ?? "[]";
  } catch {
    return "[]";
  }
}

export const getServerHistorySnapshot = () => "[]";

export function subscribeHistory(onChange: () => void) {
  window.addEventListener(historyChanged, onChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(historyChanged, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function parseHistory(snapshot: string): HistoryItem[] {
  try {
    const data: unknown = JSON.parse(snapshot);
    if (!Array.isArray(data)) return [];
    return data.flatMap((entry) => {
      if (typeof entry !== "object" || entry === null) return [];
      const item = entry as Record<string, unknown>;
      if (typeof item.jobId !== "string" || typeof item.question !== "string"
        || typeof item.createdAt !== "string" || !jobStatuses.some((status) => status === item.status)) return [];
      return [{ jobId: item.jobId, question: item.question, createdAt: item.createdAt, status: item.status as JobStatus }];
    });
  } catch {
    return [];
  }
}

export function saveResearchHistory({ jobId, question, createdAt, status }: HistoryItem) {
  const items = parseHistory(getHistorySnapshot()).filter((item) => item.jobId !== jobId);
  try {
    window.localStorage.setItem(storageKey, JSON.stringify([{ jobId, question, createdAt, status }, ...items]
      .sort((first, second) => second.createdAt.localeCompare(first.createdAt)).slice(0, 20)));
    window.dispatchEvent(new Event(historyChanged));
  } catch {
    // Research can continue when browser storage is unavailable.
  }
}

export function updateResearchHistory(jobId: string, status: JobStatus, question?: string, createdAt?: string) {
  const saved = parseHistory(getHistorySnapshot()).find((item) => item.jobId === jobId);
  if (saved && saved.status !== status) {
    saveResearchHistory({ ...saved, status });
  } else if (!saved && question && createdAt) {
    saveResearchHistory({ jobId, question, createdAt, status });
  }
}
