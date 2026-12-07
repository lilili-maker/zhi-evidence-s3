import { demoResult } from "@/lib/demo-data";
import type { ResearchResult } from "@/types/research";

export const simulatedCounterSearchResult: ResearchResult = {
  ...demoResult,
  mode: "mock",
  counterSearches: [
    { claimId: "dependence", platform: "web", query: "测试模拟：代码生成与手动修改", evidenceIds: ["e-code-generators", "e-self-paced", "e-step-guidance"] },
    { claimId: "guidance", platform: "zhihu", query: "测试模拟：分步引导延迟测试", evidenceIds: [] },
  ],
  relations: [
    ...demoResult.relations,
    { claimId: "dependence", evidenceId: "e-step-guidance", stance: "context", reason: "测试模拟：比较引导方式。" },
  ],
};
