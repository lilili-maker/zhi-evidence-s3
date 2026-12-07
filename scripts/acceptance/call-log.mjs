import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { researchPlatforms } from "../../types/research.ts";
import { isUtc } from "./contract.mjs";

const fields = new Set([
  "jobId", "phase", "provider", "callId", "searchRound", "startedAt", "finishedAt", "status", "resultCount",
  "sourceIds", "retryCount", "errorCode", "claimId", "queryHash",
]);
const identifier = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const isIdentifier = (value) => typeof value === "string" && identifier.test(value);
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const queryKey = (claimId, platform, queryHash) => JSON.stringify([claimId, platform, queryHash]);

export function verifySearchCalls(rows, { jobId, result }) {
  const { counterSearches, evidence, claims, relations } = result;
  const calls = rows.filter((row) => row?.jobId === jobId && (row.phase === "initial_search" || row.phase === "counter_search"
    || row.searchRound === 1 || row.searchRound === 2));
  assert(calls.length, "脱敏日志未包含该 jobId 的搜索调用");
  const callIds = new Set();
  const claimIds = new Set(claims.map(({ id }) => id));
  const initialSourceIds = new Set();
  const counterCalls = new Map();
  let initialSuccessfulRequests = 0;

  for (const [index, call] of calls.entries()) {
    const invalid = `搜索日志第 ${index + 1} 条记录字段无效`;
    assert(Object.keys(call).every((field) => fields.has(field)), `搜索日志第 ${index + 1} 条记录含未约定字段`);
    assert(researchPlatforms.includes(call.provider) && isIdentifier(call.callId) && !callIds.has(call.callId), invalid);
    callIds.add(call.callId);
    assert(isUtc(call.startedAt) && isUtc(call.finishedAt) && Date.parse(call.startedAt) <= Date.parse(call.finishedAt), invalid);
    assert(typeof call.queryHash === "string" && /^[a-f0-9]{64}$/.test(call.queryHash)
      && isCount(call.resultCount) && isCount(call.retryCount), invalid);
    assert(Array.isArray(call.sourceIds) && new Set(call.sourceIds).size === call.sourceIds.length
      && call.sourceIds.every(isIdentifier) && call.sourceIds.length <= call.resultCount, invalid);
    assert(call.status === "success" ? call.errorCode === null
      : call.status === "failed" && isIdentifier(call.errorCode) && call.resultCount === 0, invalid);

    if (call.phase === "initial_search") {
      assert(call.searchRound === 1 && call.claimId === null, invalid);
      if (call.status === "success") initialSuccessfulRequests++;
      call.sourceIds.forEach((id) => initialSourceIds.add(id));
      continue;
    }

    assert(call.phase === "counter_search" && call.searchRound === 2 && claimIds.has(call.claimId), invalid);
    const key = queryKey(call.claimId, call.provider, call.queryHash);
    const attempts = counterCalls.get(key) ?? [];
    attempts.push(call);
    counterCalls.set(key, attempts);
  }

  assert(initialSuccessfulRequests > 0, "缺少首轮成功发出并取得响应的搜索调用");
  for (const attempts of counterCalls.values()) {
    attempts.sort((a, b) => a.retryCount - b.retryCount);
    assert(attempts.every((call, retry) => call.retryCount === retry && (retry === attempts.length - 1 || call.status === "failed")),
      "反查日志的重试记录不完整或重复");
  }
  const observed = new Set();
  const checks = counterSearches.map(({ claimId, platform, query, evidenceIds }, index) => {
    const key = queryKey(claimId, platform, createHash("sha256").update(query).digest("hex"));
    assert(!observed.has(key), "重复的反查记录无法与调用日志唯一对应");
    observed.add(key);
    const attempts = counterCalls.get(key);
    if (!attempts) return { index, platform, status: "not_verified", reason: "no_matching_attempt" };
    const call = attempts.at(-1);
    assert(call.status === "success", "公开反查对应的终态调用未成功");
    const returned = new Set(call.sourceIds);
    const extracted = evidence.filter(({ sourceId }) => returned.has(sourceId));
    const extractedIds = new Set(extracted.map(({ id }) => id));
    assert(evidenceIds.every((id) => extractedIds.has(id)), "反查记录中的证据来源未出现在对应的返回结果中");
    const linked = new Set(relations.filter((relation) => relation.claimId === claimId && extractedIds.has(relation.evidenceId))
      .map(({ evidenceId }) => evidenceId));
    return { index, platform, requestSent: true, status: call.status, resultCount: call.resultCount,
      extractedEvidenceCount: extracted.length,
      newSourceEvidenceCount: extracted.filter(({ sourceId }) => !initialSourceIds.has(sourceId)).length,
      citedCounterEvidenceCount: new Set(evidenceIds).size, linkedEvidenceCount: linked.size };
  });
  for (const [key, attempts] of counterCalls) {
    if (attempts.at(-1).status === "success") assert(observed.has(key), "日志中存在未列入报告的成功反查");
  }
  const status = checks.some((check) => check.status === "success") && checks.every((check) => check.requestSent)
    ? "passed" : "not_verified";
  return { status, initialSuccessfulRequests, checks };
}

export async function checkSearchLog(path, job) {
  let contents;
  try {
    contents = await readFile(path, "utf8");
  } catch {
    assert.fail("无法读取脱敏搜索日志文件");
  }
  const rows = contents.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim()).map((line, index) => {
    try {
      return JSON.parse(line);
    } catch {
      assert.fail(`脱敏搜索日志第 ${index + 1} 行无法解析为 JSON`);
    }
  });
  return verifySearchCalls(rows, job);
}
