"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { demoJob, demoJobId } from "@/lib/demo-data";
import { getResearchJob, ResearchApiError } from "@/lib/research-api";
import { getHistorySnapshot, getServerHistorySnapshot, parseHistory, subscribeHistory, updateResearchHistory } from "@/lib/storage";
import type { ResearchJob } from "@/types/research";

export function useResearchHistory() {
  return parseHistory(useSyncExternalStore(subscribeHistory, getHistorySnapshot, getServerHistorySnapshot));
}

export function useResearchJob(jobId: string, poll = false) {
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState<{
    jobId: string; attempt: number; job?: ResearchJob; error?: string; errorCode?: string;
  }>();

  useEffect(() => {
    if (jobId === demoJobId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function load() {
      const started = performance.now();
      try {
        const job = await getResearchJob(jobId, controller.signal);
        if (controller.signal.aborted) return;
        setSnapshot({ jobId, attempt, job });
        updateResearchHistory(jobId, job.status, job.result?.question, job.createdAt);
        if (poll && (job.status === "queued" || job.status === "running")) {
          timer = setTimeout(load, Math.max(0, 1500 - (performance.now() - started)));
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setSnapshot({
            jobId, attempt,
            error: error instanceof Error ? error.message : "无法读取任务，请重试。",
            errorCode: error instanceof ResearchApiError ? error.code : undefined,
          });
        }
      }
    }

    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [jobId, attempt, poll]);

  const current = snapshot?.jobId === jobId && snapshot.attempt === attempt ? snapshot : undefined;
  return {
    job: jobId === demoJobId ? demoJob : current?.job,
    error: current?.error,
    errorCode: current?.errorCode,
    loading: jobId !== demoJobId && !current,
    retry: () => setAttempt((value) => value + 1),
  };
}
