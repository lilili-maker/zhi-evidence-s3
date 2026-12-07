import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { failedJobFixture, missingJobPage, openBrowser, reportAndGraph, visit } from "./browser.mjs";
import { checkSearchLog } from "./call-log.mjs";
import { validateLiveResult } from "./contract.mjs";
import { assessDemoQuality } from "./quality.mjs";
import { apiJson, collectResearch, createRequest, jobPath, requestApi, siteOrigin } from "./research.mjs";
import { checkSourceLinks } from "./sources.mjs";

const usage = `用法：node scripts/acceptance/run.mjs --url <网站根地址> --smoke | --live
  --smoke               检查首页与演示报告/图谱，不创建真实任务
  --live --question …   创建一个实际研究任务，可能产生 API 用量
  --job-id <id>         对现有真实任务复验，不再创建研究
  --logs <路径>         由服务端导出的脱敏搜索调用 JSONL
  --timeout-ms <ms>     任务总超时，默认 480000
  --poll-ms <ms>        轮询间隔，默认 1500
  --channel <名称>      使用已安装的浏览器，例如 msedge
  --output <路径>       另存 JSON 验收结果`;

function milliseconds(value, label, fallback) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  assert(/^\d+$/.test(value) && Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 2_147_483_647, `${label} 必须为有效的正整数毫秒值`);
  return parsed;
}

function expectApiError(reply, code) {
  assert.equal(reply?.error?.code, code);
  assert(typeof reply.error.message === "string" && reply.error.message.trim(), "错误响应缺少 message");
}

async function checkLiveApi(origin, question, { timeoutMs, pollMs, existingJobId }, report, check) {
  try {
    const job = await check(existingJobId ? "读取现有任务并确认完成" : "创建、轮询并完成研究", () => collectResearch(origin, question, {
      timeoutMs, pollMs, existingJobId, onObservation: (observation) => {
        report.jobId = observation.jobId;
        report.observations.push(observation);
      },
    }));
    report.resultCounts = await check("验证 Live 结果结构和引用", () => validateLiveResult(job.result, question));
    await check("空问题返回 HTTP 400", async () => {
      const reply = await requestApi(origin, "/api/research/jobs", createRequest(""))
        .then((response) => apiJson(response, 400, "提交空问题"));
      expectApiError(reply, "INVALID_QUESTION");
    });
    const missing = randomUUID();
    await check("未知任务返回 HTTP 404", async () => {
      const reply = await requestApi(origin, jobPath(missing))
        .then((response) => apiJson(response, 404, "读取未知任务"));
      expectApiError(reply, "JOB_NOT_FOUND");
    });
    report.apiContract.status = "passed";
    return { job, missing };
  } catch (error) {
    if (error instanceof assert.AssertionError) report.apiContract.status = "failed";
    throw error;
  }
}

export async function runAcceptance(options) {
  assert(options.smoke !== options.live, "请指定 --smoke 或 --live");
  const origin = siteOrigin(options.url);
  const question = options.question?.trim();
  if (options.live) assert(question, "Live 验收需要 --question");
  const existingJobId = options["job-id"];
  assert(existingJobId === undefined || (options.live && existingJobId.trim()), "--job-id 仅用于 Live 验收且不能为空");
  assert(options.logs === undefined || (options.live && options.logs.trim()), "--logs 仅用于 Live 验收且路径不能为空");
  const timeoutMs = milliseconds(options["timeout-ms"], "--timeout-ms", 480_000);
  const pollMs = milliseconds(options["poll-ms"], "--poll-ms", 1_500);
  const report = { origin, scope: options.live ? "live-e2e" : "demo-smoke", checks: [], observations: [] };
  if (options.live) {
    report.apiContract = { status: "not_verified" };
    report.demoQuality = { status: "not_verified" };
    report.sourceLinks = { status: "not_verified" };
    report.searchLog = { status: "not_verified" };
  }
  let browser;

  async function check(name, action) {
    try {
      const outcome = await action();
      report.checks.push({ name, status: "passed" });
      return outcome;
    } catch (error) {
      report.checks.push({ name, status: "failed", message: error.message });
      throw error;
    }
  }

  try {
    browser = await check("启动 Chromium", () => openBrowser(options.channel));
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
    await check("访问首页", async () => {
      await visit(page, origin, "/");
      await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 20_000 });
    });
    if (options.live) {
      const { job, missing } = await checkLiveApi(origin, question, { timeoutMs, pollMs, existingJobId }, report, check);
      report.demoQuality = assessDemoQuality(report.resultCounts);
      await check("验证实际报告、引用跳转及图谱", () => reportAndGraph(page, origin, job.jobId, job.result)).catch(() => {});
      await check("未知任务的页面提示", () => missingJobPage(page, origin, missing)).catch(() => {});
      report.sourceLinks = await checkSourceLinks(job.result.sources);
      report.checks.push({ name: "探测外部来源链接", status: report.sourceLinks.status });
      if (options.logs) {
        try {
          report.searchLog = await checkSearchLog(options.logs, job);
        } catch (error) {
          report.searchLog = { status: "failed", message: error.message };
        }
      }
      report.checks.push({ name: "核对服务端脱敏调用日志", status: report.searchLog.status });
    } else {
      await check("加载演示报告及图谱", () => reportAndGraph(page, origin, "example-ai-learning"));
      await check("任务失败界面（浏览器合成夹具）", () => failedJobFixture(page, origin, randomUUID()));
    }
    const statuses = [...report.checks.map(({ status }) => status), report.demoQuality?.status];
    report.status = statuses.includes("failed") ? "failed" : statuses.includes("not_verified") ? "incomplete" : "passed";
  } catch {
    report.status = "failed";
  } finally {
    await browser?.close();
  }

  const lastSample = report.observations.at(-1);
  if (!existingJobId && lastSample?.status === "completed") report.observedResearchMs = lastSample.elapsedMs;
  return report;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const { values } = parseArgs({ options: {
      help: { type: "boolean" }, url: { type: "string" }, smoke: { type: "boolean", default: false },
      live: { type: "boolean", default: false }, question: { type: "string" }, output: { type: "string" },
      "job-id": { type: "string" }, logs: { type: "string" },
      "timeout-ms": { type: "string" }, "poll-ms": { type: "string" }, channel: { type: "string" },
    } });
    if (values.help) {
      console.log(usage);
    } else {
      assert(values.url, usage);
      const report = await runAcceptance(values);
      const json = JSON.stringify(report, null, 2);
      if (values.output) await writeFile(values.output, `${json}\n`, "utf8");
      console.log(json);
      if (report.status !== "passed") process.exitCode = 1;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
