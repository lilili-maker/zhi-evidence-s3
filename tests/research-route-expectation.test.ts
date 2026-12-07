import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertResearchProbe,
  decideResearchRouteMode,
  expectedResearchProbe,
  invalidQuestionBody,
  missingJobBody,
  researchGetBuild,
  researchGetKey,
  researchPostBuild,
  researchPostKey,
  runResearchRouteCli,
} from "../scripts/ci/research-route-expectation.mjs";

const pageOnly = { manifest: { "/page": "app/page.js" }, files: { "app/page.js": true } };
const withRoutes = {
  manifest: {
    "/page": "app/page.js",
    [researchPostKey]: researchPostBuild,
    [researchGetKey]: researchGetBuild,
  },
  files: { "app/page.js": true, [researchPostBuild]: true, [researchGetBuild]: true },
};

describe("研究路由烟测预期", () => {
  it("源文件和构建路由都没有时只接受 HTTP 404", () => {
    expect(decideResearchRouteMode({ sourcePost: false, sourceGet: false, ...pageOnly })).toBe("absent");
    const expected = expectedResearchProbe("absent");
    expect(expected).toMatchObject({ postStatus: 404, getStatus: 404, postBody: null, getBody: null });
    expect(() => assertResearchProbe("absent", { postStatus: 404, getStatus: 404 })).not.toThrow();
    expect(() => assertResearchProbe("absent", {
      postStatus: 400, getStatus: 404, postBody: invalidQuestionBody, getBody: missingJobBody,
    })).toThrow(/不符合 absent/);
    expect(() => assertResearchProbe("absent", { postStatus: 200, getStatus: 404 })).toThrow(/不符合 absent/);
  });

  it("两边都有路由时只接受校验错误和未知任务 JSON", () => {
    expect(decideResearchRouteMode({ sourcePost: true, sourceGet: true, ...withRoutes })).toBe("present");
    const expected = expectedResearchProbe("present");
    expect(expected.postData).toBe("{}");
    expect(expected.postStatus).not.toBe(expectedResearchProbe("absent").postStatus);
    expect(() => assertResearchProbe("present", {
      postStatus: 400, getStatus: 404, postBody: invalidQuestionBody, getBody: missingJobBody,
    })).not.toThrow();
    expect(() => assertResearchProbe("present", { postStatus: 404, getStatus: 404 })).toThrow(/不符合 present/);
    expect(() => assertResearchProbe("present", {
      postStatus: 400, getStatus: 404, postBody: { error: { code: "OTHER", message: "no" } }, getBody: missingJobBody,
    })).toThrow(/问题校验错误/);
    expect(() => assertResearchProbe("present", {
      postStatus: 400, getStatus: 404, postBody: invalidQuestionBody, getBody: { missing: true },
    })).toThrow(/JOB_NOT_FOUND/);
    expect(() => assertResearchProbe("present", {
      postStatus: 503, getStatus: 404, postBody: invalidQuestionBody, getBody: missingJobBody,
    })).toThrow(/不符合 present/);
  });

  it("源文件与构建路由不一致、缺文件或只存在一半时失败", () => {
    expect(() => decideResearchRouteMode({ sourcePost: true, sourceGet: true, ...pageOnly }))
      .toThrow(/镜像构建路由缺失/);
    expect(() => decideResearchRouteMode({ sourcePost: false, sourceGet: false, ...withRoutes }))
      .toThrow(/镜像却包含构建路由/);
    expect(() => decideResearchRouteMode({ sourcePost: true, sourceGet: false, ...pageOnly }))
      .toThrow(/同时存在或同时缺失/);
    expect(() => decideResearchRouteMode({
      sourcePost: true,
      sourceGet: true,
      manifest: { [researchPostKey]: researchPostBuild },
      files: { [researchPostBuild]: true },
    })).toThrow(/不完整或重复/);
    expect(() => decideResearchRouteMode({
      sourcePost: true,
      sourceGet: true,
      manifest: withRoutes.manifest,
      files: { ...withRoutes.files, [researchPostBuild]: false },
    })).toThrow(/构建路由文件缺失/);
  });

  it("命令行用报告判定，并核对响应文件", () => {
    const directory = mkdtempSync(join(tmpdir(), "zhievidence-routes-"));
    const report = join(directory, "report.json");
    const postBody = join(directory, "post.json");
    const getBody = join(directory, "get.json");
    writeFileSync(report, JSON.stringify(pageOnly));
    writeFileSync(postBody, JSON.stringify(invalidQuestionBody));
    writeFileSync(getBody, JSON.stringify(missingJobBody));
    expect(runResearchRouteCli(["node", "research-route-expectation.mjs", "--root", directory, "--report", report])).toBe("absent");
    expect(() => runResearchRouteCli([
      "node", "research-route-expectation.mjs", "--check", "--mode", "present",
      "--post-status", "400", "--get-status", "404", "--post-body", postBody, "--get-body", getBody,
    ])).not.toThrow();
    expect(() => runResearchRouteCli([
      "node", "research-route-expectation.mjs", "--check", "--mode", "absent",
      "--post-status", "400", "--get-status", "404",
    ])).toThrow(/不符合 absent/);
  });
});
