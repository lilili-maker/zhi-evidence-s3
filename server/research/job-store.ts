import { jobContext } from "../utils/request-context";
import { auditProviders } from "./audit";
import { toPublicResult } from "./public-result";
import { randomUUID } from "node:crypto";
import type { CreateResearchJobResponse, ResearchJob, ResearchResult, ResearchStage } from "../../types/research";
import type { ResearchProviders } from "../providers/contracts";
import { ResearchFailure, safeError } from "../utils/errors";
import { runResearch } from "./research-pipeline";

interface Entry { view: ResearchJob; expiresAt: number }
interface PendingJob { jobId: string; question: string; providers: ResearchProviders }
type Clock = () => number;
type Runner = (
  question: string, providers: ResearchProviders, progress: (stage: ResearchStage, percent: number) => void,
) => Promise<ResearchResult>;

const retentionMs = 30 * 60_000;
const admissionWindowMs = 60_000;

export class ResearchJobStore {
  private readonly jobs = new Map<string, Entry>();
  private readonly queue: PendingJob[] = [];
  private readonly admissions: number[] = [];
  private running = 0;

  constructor(
    private readonly clock: Clock = Date.now,
    private readonly run: Runner = async (question, providers, progress) =>
      toPublicResult(question, await runResearch(question, auditProviders(providers), progress)),
    private readonly concurrency = 2,
  ) {}

  create(question: string, providers: ResearchProviders): CreateResearchJobResponse {
    const now = this.clock();
    this.prune();
    if (this.queue.length + this.running >= 10 || this.jobs.size >= 200 || this.admissions.length >= 12) {
      throw new ResearchFailure("RATE_LIMITED", "研究任务过多，请稍后再试。");
    }
    const jobId = randomUUID();
    const timestamp = new Date(now).toISOString();
    this.jobs.set(jobId, {
      view: { jobId, status: "queued", progress: 0, createdAt: timestamp, updatedAt: timestamp },
      expiresAt: Infinity,
    });
    this.admissions.push(now);
    this.queue.push({ jobId, question, providers });
    setImmediate(() => this.drain());
    return { jobId, status: "queued" };
  }

  get(jobId: string): ResearchJob | undefined {
    this.prune();
    return this.jobs.get(jobId)?.view;
  }

  prune(): void {
    const now = this.clock();
    for (const [jobId, { expiresAt }] of this.jobs) {
      if (expiresAt <= now) this.jobs.delete(jobId);
    }
    const expired = this.admissions.findIndex((timestamp) => timestamp > now - admissionWindowMs);
    this.admissions.splice(0, expired < 0 ? this.admissions.length : expired);
  }

  private drain(): void {
    while (this.running < this.concurrency && this.queue.length) {
      const job = this.queue.shift();
      if (!job) break;
      this.running++;
      void this.execute(job);
    }
  }

  private async execute({ jobId, question, providers }: PendingJob) {
    const entry = this.jobs.get(jobId);
    try {
      if (!entry) return;
      const snapshot = () => ({ jobId, createdAt: entry.view.createdAt, stage: entry.view.stage, progress: entry.view.progress });
      const updateTime = () => new Date(this.clock()).toISOString();
      entry.view = { ...snapshot(), status: "running", updatedAt: updateTime() };
      try {
        const signal = AbortSignal.timeout(6 * 60_000);
        const result = await jobContext.run({ jobId, signal }, () => this.run(question, providers, (stage, progress) => {
          if (providers.mode === "live") console.info(JSON.stringify({ jobId, stage, progress, at: updateTime() }));
          entry.view = { ...snapshot(), status: "running", stage, progress, updatedAt: updateTime() };
        }));
        signal.throwIfAborted();
        entry.view = { ...snapshot(), status: "completed", progress: 100, result, updatedAt: updateTime() };
      } catch (error) {
        entry.view = { ...snapshot(), status: "failed", error: safeError(error), updatedAt: updateTime() };
      }
      entry.expiresAt = this.clock() + retentionMs;
    } finally {
      this.running--;
      setImmediate(() => this.drain());
    }
  }
}

const processState = globalThis as typeof globalThis & { zhiEvidenceJobs?: ResearchJobStore };
export function getResearchJobs() {
  if (!processState.zhiEvidenceJobs) {
    const store = new ResearchJobStore();
    setInterval(() => store.prune(), 60_000).unref();
    processState.zhiEvidenceJobs = store;
  }
  return processState.zhiEvidenceJobs;
}
