import assert from "node:assert/strict";
import { chromium } from "playwright";
import { demoJobId, demoResult } from "../../lib/demo-data.ts";
import { jobPath } from "./research.mjs";

const visible = (locator) => locator.waitFor({ state: "visible", timeout: 20_000 });
const pagePath = (part, id) => `/${part}/${encodeURIComponent(id)}`;
const citationHref = (id) => `#evidence-${encodeURIComponent(id)}`;
const stanceLabels = { supports: "支持", contradicts: "反对", context: "补充" };
const normalize = (text) => text.trim().replace(/\s+/g, " ");

export function openBrowser(channel) {
  return chromium.launch(channel ? { channel } : {});
}

export async function visit(page, origin, path) {
  const response = await page.goto(new URL(path, origin).href, { waitUntil: "domcontentloaded", timeout: 25_000 });
  assert.equal(response?.status(), 200, `${path} 预期 HTTP 200`);
}

async function checkCitations(container, ids, label) {
  const links = container.locator('a[href^="#evidence-"]');
  const expected = [...new Set(ids)];
  const actual = await links.evaluateAll((anchors) => anchors.map((anchor) => ({
    href: anchor.getAttribute("href"),
    targetId: document.getElementById(decodeURIComponent(anchor.hash.slice(1)))?.id,
  })));
  assert(actual.length === expected.length && actual.every(({ href, targetId }, index) =>
    href === citationHref(expected[index]) && targetId === `evidence-${expected[index]}`), `${label}与证据卡片不一致`);
  return links;
}

async function checkReport(page, result) {
  const sources = new Map(result.sources.map((source) => [source.id, source]));
  const expectedCards = result.evidence.map(({ id, sourceId }) => ({
    id: `evidence-${id}`, href: new URL(sources.get(sourceId).url).href, target: "_blank",
  }));
  const cards = await page.locator(".evidence-card").evaluateAll((elements) => elements.map((card) => ({
    id: card.id, href: card.querySelector(".source-link")?.href, target: card.querySelector(".source-link")?.target,
  })));
  assert(cards.length === expectedCards.length && cards.every(({ id, href, target }, index) => {
    const expected = expectedCards[index];
    return id === expected.id && href === expected.href && target === expected.target;
  }), "证据卡片或原文链接与 API 结果不一致");

  for (const [label, ids] of [
    ["摘要引用", result.report.executiveSummaryEvidenceIds ?? []],
    ["结论引用", result.report.conclusionEvidenceIds ?? []],
  ]) {
    const links = await checkCitations(page.getByRole("group", { name: label, exact: true }), ids, label);
    if (!ids.length) continue;
    await links.first().click();
    assert.equal(new URL(page.url()).hash, citationHref(ids[0]), `${label}点击后未跳转`);
    await visible(page.locator(".evidence-card:target"));
  }

  for (const [kind, selector] of [["analysis", "#analysis"], ["contradiction", "#contradictions"]]) {
    const sections = result.report.sections.filter((section) => section.kind === kind);
    const articles = page.locator(selector).locator("article");
    assert.equal(await articles.count(), sections.length, "报告章节数量与 API 结果不一致");
    for (const [index, { evidenceIds }] of sections.entries()) await checkCitations(articles.nth(index), evidenceIds, "章节引用");
  }

  const views = page.locator("#views").locator(".claim-item");
  const orderedClaims = ["supporting", "opposing", "conditional", "uncertain"]
    .flatMap((category) => result.claims.filter((claim) => claim.category === category));
  assert.equal(await views.count(), orderedClaims.length, "观点数量与 API 结果不一致");
  for (const [index, claim] of orderedClaims.entries()) {
    const ids = result.relations.filter(({ claimId }) => claimId === claim.id).map(({ evidenceId }) => evidenceId);
    await checkCitations(views.nth(index), ids, "观点引用");
  }

  const claims = new Map(result.claims.map((claim) => [claim.id, claim]));
  const searches = page.locator(".counter-search-record");
  assert.equal(await searches.count(), result.counterSearches.length, "反查记录数量与 API 结果不一致");
  for (const [index, record] of result.counterSearches.entries()) {
    const article = searches.nth(index);
    const claim = await article.locator("p").first().textContent();
    const query = await article.locator(".counter-query span").textContent();
    assert(normalize(claim) === normalize(claims.get(record.claimId).text) && normalize(query) === normalize(record.query),
      "反查记录的原观点或关键词与 API 结果不一致");
    await visible(article.locator(".counter-meta").getByText(record.platform === "zhihu" ? "知乎" : "公开互联网", { exact: true }));
    await checkCitations(article, record.evidenceIds, "反向检索引用");
    const uniqueIds = [...new Set(record.evidenceIds)];
    if (!uniqueIds.length) await visible(article.getByText("没有可引用的匹配证据", { exact: false }));
    for (const [citationIndex, id] of uniqueIds.entries()) {
      const labels = [...new Set(result.relations.filter(({ claimId, evidenceId }) =>
        claimId === record.claimId && evidenceId === id).map(({ stance }) => stanceLabels[stance]))];
      const actual = await article.locator(".counter-citations li").nth(citationIndex).locator(".tone-tag, .small-tag").allTextContents();
      assert.deepEqual(actual, labels.length ? labels : ["关系未标注"], "反查证据的立场与 API 关系不一致");
    }
  }
}

async function checkGraph(page, result) {
  const nodes = [
    ["question", result.question],
    ...result.claims.map(({ id, text }) => [`claim:${id}`, text]),
    ...result.evidence.map(({ id, excerpt }) => [`evidence:${id}`, excerpt]),
    ...result.sources.map(({ id, title }) => [`source:${id}`, title]),
  ];
  const edges = [
    ...result.claims.map(({ id }) => [`question-${id}`, "question", `claim:${id}`, ""]),
    ...result.relations.map(({ claimId, evidenceId, stance }, index) => [`relation-${index}`, `claim:${claimId}`, `evidence:${evidenceId}`, stanceLabels[stance]]),
    ...result.evidence.map(({ id, sourceId }) => [`source-${id}`, `evidence:${id}`, `source:${sourceId}`, ""]),
  ];
  await visible(page.getByTestId("rf__node-question"));
  if (edges.length) await page.getByTestId(`rf__edge-${edges.at(-1)[0]}`).waitFor({ state: "attached", timeout: 20_000 });
  const actualNodes = await page.locator(".react-flow__node").evaluateAll((elements) => elements.map((node) =>
    [node.dataset.testid, node.querySelector(".flow-node strong")?.textContent]));
  const actualEdges = await page.locator(".react-flow__edge").evaluateAll((elements) => elements.map((edge) =>
    [edge.dataset.testid, edge.getAttribute("aria-label"), edge.querySelector(".react-flow__edge-text")?.textContent ?? ""]));
  const matches = (expected, actual) => expected.length === actual.length
    && expected.map((entry) => JSON.stringify(entry)).sort().every((value, index) => value === actual[index]);
  assert(matches(nodes.map(([id, text]) => [`rf__node-${id}`, text]), actualNodes.map((entry) => JSON.stringify(entry)).sort()), "图谱节点或节点正文与报告数据不一致");
  assert(matches(edges.map(([id, source, target, stance]) => [`rf__edge-${id}`, `Edge from ${source} to ${target}`, stance]),
    actualEdges.map((entry) => JSON.stringify(entry)).sort()), "图谱连线、端点或立场与报告数据不一致");
  await page.getByRole("button", { name: "适应画布" }).click();
}

export async function reportAndGraph(page, origin, jobId, result) {
  const example = jobId === demoJobId;
  result ??= example ? demoResult : undefined;
  assert(result, "缺少报告和图谱的期望结果");
  if (!example) {
    await visit(page, origin, pagePath("research", jobId));
    await page.waitForURL(new URL(pagePath("report", jobId), origin).href, { timeout: 20_000 });
  }
  await visit(page, origin, pagePath("report", jobId));
  await visible(page.getByRole("heading", { name: "核心结论", exact: true }));
  await visible(page.getByRole("region", { name: "主动反证检索" }));
  await visible(page.getByText(result.mode === "mock" ? "演示模式" : "实时研究", { exact: true }));
  await checkReport(page, result);
  await visit(page, origin, pagePath("graph", jobId));
  await checkGraph(page, result);
}

export async function missingJobPage(page, origin, jobId) {
  const routes = [
    ["research", "无法读取研究任务"],
    ["report", "无法读取研究结果"],
    ["graph", "无法读取研究结果"],
  ];
  for (const [section, title] of routes) {
    await visit(page, origin, pagePath(section, jobId));
    const alert = page.getByRole("alert").filter({ hasText: title });
    await visible(alert);
    await visible(alert.getByText("这台浏览器", { exact: false }));
    await visible(alert.getByRole("link", { name: "重新发起研究" }));
  }
}

export async function failedJobFixture(page, origin, jobId) {
  const routeUrl = new URL(jobPath(jobId), origin).href;
  const time = new Date().toISOString();
  await page.route(routeUrl, (route) => route.fulfill({ json: {
    jobId, status: "failed", createdAt: time, updatedAt: time,
    error: { code: "ACCEPTANCE_FIXTURE", message: "验收夹具：研究任务失败。" },
  } }));
  try {
    await visit(page, origin, pagePath("research", jobId));
    await visible(page.getByRole("alert").filter({ hasText: "验收夹具：研究任务失败。" }));
  } finally {
    await page.unroute(routeUrl);
  }
}
