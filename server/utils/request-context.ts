import { AsyncLocalStorage } from "node:async_hooks";
interface Context { jobId: string; signal: AbortSignal; limitedChannels?: Set<string> }
export const jobContext = new AsyncLocalStorage<Context>();
export const searchContext = new AsyncLocalStorage<{ round: 1 | 2; claimId?: string; sent?: boolean; callId?: string }>();
export const attemptContext = new AsyncLocalStorage<{ sent: boolean }>();
