import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const researchPostSource = "app/api/research/jobs/route.ts";
export const researchGetSource = "app/api/research/jobs/[jobId]/route.ts";
export const researchPostKey = "/api/research/jobs/route";
export const researchGetKey = "/api/research/jobs/[jobId]/route";
export const researchPostBuild = "app/api/research/jobs/route.js";
export const researchGetBuild = "app/api/research/jobs/[jobId]/route.js";

// postResearchJob rejects a missing question before the production single-process
// check and before getResearchProviders(). An unknown id is read from the
// in-memory store. No research credentials or RESEARCH_SINGLE_PROCESS_CONFIRMED.
export const invalidQuestionBody = {
  error: { code: "INVALID_QUESTION", message: "请输入有效的研究问题（最多 1000 字符）。" },
};
export const missingJobBody = {
  error: { code: "JOB_NOT_FOUND", message: "任务不存在或已过期。" },
};

function normalize(value) {
  return String(value).replaceAll("\\", "/");
}

function matches(entry, key, file) {
  const [route, asset] = entry;
  const assetPath = normalize(asset);
  return route === key || assetPath === file || assetPath.endsWith(`/${file}`);
}

export function decideResearchRouteMode({ sourcePost, sourceGet, manifest, files }) {
  if (typeof sourcePost !== "boolean" || typeof sourceGet !== "boolean") {
    throw new Error("研究路由源文件状态无效");
  }
  if (sourcePost !== sourceGet) throw new Error("研究路由源文件必须同时存在或同时缺失");
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    throw new Error("构建路由清单无效");
  }
  if (!files || typeof files !== "object" || Array.isArray(files)) throw new Error("构建路由文件状态无效");

  const entries = Object.entries(manifest);
  const post = entries.filter((entry) => matches(entry, researchPostKey, researchPostBuild));
  const get = entries.filter((entry) => matches(entry, researchGetKey, researchGetBuild));
  if (post.length > 1 || get.length > 1 || post.length !== get.length) {
    throw new Error("研究构建路由不完整或重复");
  }
  const built = post.length === 1;
  if (built) {
    for (const [, asset] of [post[0], get[0]]) {
      const rel = normalize(asset);
      if (files[rel] !== true) throw new Error(`构建路由文件缺失: ${rel}`);
    }
  }
  if (sourcePost !== built) {
    throw new Error(sourcePost ? "源文件有研究路由，镜像构建路由缺失" : "源文件没有研究路由，镜像却包含构建路由");
  }
  return built ? "present" : "absent";
}

export function expectedResearchProbe(mode) {
  if (mode === "absent") {
    return { postData: "{\"question\":\"x\"}", postStatus: 404, postBody: null, getStatus: 404, getBody: null };
  }
  if (mode === "present") {
    return { postData: "{}", postStatus: 400, postBody: invalidQuestionBody, getStatus: 404, getBody: missingJobBody };
  }
  throw new Error("研究路由判定无效");
}

export function assertResearchProbe(mode, observed) {
  const expected = expectedResearchProbe(mode);
  if (observed.postStatus !== expected.postStatus || observed.getStatus !== expected.getStatus) {
    throw new Error(`研究接口状态不符合 ${mode}：POST ${observed.postStatus}，GET ${observed.getStatus}`);
  }
  if (expected.postBody && JSON.stringify(observed.postBody) !== JSON.stringify(expected.postBody)) {
    throw new Error("POST 响应不是问题校验错误");
  }
  if (expected.getBody && JSON.stringify(observed.getBody) !== JSON.stringify(expected.getBody)) {
    throw new Error("未知任务响应不是 JOB_NOT_FOUND JSON");
  }
}

function readFlag(argv, name) {
  const index = argv.indexOf(name);
  const value = argv[index + 1];
  if (index === -1 || value === undefined || value.startsWith("--")) throw new Error(`缺少 ${name}`);
  return value;
}

function sameFile(left, right) {
  return pathToFileURL(resolve(left)).href === pathToFileURL(resolve(right)).href;
}

export function runResearchRouteCli(argv = process.argv) {
  if (argv.includes("--check")) {
    const mode = readFlag(argv, "--mode");
    const expected = expectedResearchProbe(mode);
    const observed = {
      postStatus: Number(readFlag(argv, "--post-status")),
      getStatus: Number(readFlag(argv, "--get-status")),
    };
    if (!Number.isInteger(observed.postStatus) || !Number.isInteger(observed.getStatus)) {
      throw new Error("研究接口状态码无效");
    }
    if (expected.postBody) observed.postBody = JSON.parse(readFileSync(readFlag(argv, "--post-body"), "utf8"));
    if (expected.getBody) observed.getBody = JSON.parse(readFileSync(readFlag(argv, "--get-body"), "utf8"));
    assertResearchProbe(mode, observed);
    return "";
  }

  const root = resolve(readFlag(argv, "--root"));
  const report = JSON.parse(readFileSync(readFlag(argv, "--report"), "utf8"));
  return decideResearchRouteMode({
    sourcePost: existsSync(resolve(root, researchPostSource)),
    sourceGet: existsSync(resolve(root, researchGetSource)),
    manifest: report.manifest,
    files: report.files,
  });
}

const entryPath = fileURLToPath(import.meta.url);
if (process.argv[1] && sameFile(process.argv[1], entryPath)) {
  process.stdout.write(runResearchRouteCli());
}
