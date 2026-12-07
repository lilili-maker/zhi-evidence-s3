import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { summarizeEvaluation } from "./metrics.mjs";

try {
  const { values } = parseArgs({ options: { input: { type: "string" }, output: { type: "string" } } });
  if (!values.input) throw new Error("用法：node scripts/evaluation/summarize.mjs --input <实验记录.json> [--output <统计.json>]");
  const source = await readFile(values.input, "utf8");
  const summary = JSON.stringify(summarizeEvaluation(JSON.parse(source.replace(/^\uFEFF/, ""))), null, 2);
  if (values.output) await writeFile(values.output, `${summary}\n`, "utf8");
  console.log(summary);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
