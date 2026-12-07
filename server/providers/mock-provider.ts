import type { Platform } from "../research/internal";
import { list, object } from "../utils/validation";
import type { ModelProvider, ModelTask, SearchHit, SearchProvider } from "./contracts";

const topic = "AI 编程助手对大学生学习效率和独立解题能力的影响";
const primary = "在限时编程练习中，AI 编程助手可能缩短完成任务的时间";
const conditional = "学习效果取决于使用方式和评估任务";

const fixtures: Record<Platform, Record<"initial" | "counter", SearchHit[]>> = {
  zhihu: {
    initial: [{
      title: "模拟记录：限时编程练习",
      url: "https://example.invalid/zhihu/timed-practice?utm_source=mock",
      summary: "模拟数据：课堂练习记录显示，允许使用助手的学生更快完成一次限时任务。",
    }],
    counter: [{
      title: "模拟记录：独立调试追踪",
      url: "https://example.invalid/zhihu/independent-debugging",
      summary: "模拟数据：部分学生在撤去助手后需要更多时间定位错误。",
    }],
  },
  web: {
    initial: [{
      title: "模拟资料：编程辅助与课堂效率",
      url: "https://example.invalid/web/classroom-efficiency",
      summary: "模拟数据：教师提示先尝试独立解题，学生才使用助手解释报错；该组更快完成课堂练习。",
    }, {
      title: "模拟回引：同一份限时练习记录",
      url: "https://example.invalid/zhihu/timed-practice?utm_source=repeat",
      summary: "模拟数据：以上是同一份模拟练习记录。",
    }],
    counter: [{
      title: "模拟资料：限时任务中的复核成本",
      url: "https://example.invalid/web/verification",
      summary: "模拟数据：在另一组限时练习中，核对助手输出使部分任务用时更长。",
    }],
  },
};

export class MockSearchProvider implements SearchProvider {
  constructor(readonly platform: Platform) {}

  async search(query: string): Promise<SearchHit[]> {
    const round = query.startsWith("反向检索") ? "counter" : "initial";
    return fixtures[this.platform][round];
  }
}

export class MockProvider implements ModelProvider {
  async analyze(task: ModelTask, input: unknown): Promise<unknown> {
    const data = object(input);
    const evidence = list(data.evidence).map(object);
    const [first, second] = evidence;
    const claims = list(data.claims).map(object);
    switch (task) {
      case "plan": return {
        coreQuestion: topic,
        queries: ["AI 编程助手 限时编程练习", "大学生 编程辅助 学习效果"],
        subjects: ["大学生"],
        subQuestions: ["完成速度如何变化？", "独立解题能力如何变化？"],
      };
      case "claims": return {
        claims: [
          { text: primary, kind: "supporting", evidenceIds: [first?.id, second?.id] },
          { text: conditional, kind: "conditional", evidenceIds: [second?.id] },
        ],
      };
      case "counterQueries": return {
        queries: claims.map((claim, index) => ({
          claimId: claim.id,
          query: index === 0 ? "反向检索 限时练习 复核成本 任务更慢" : "反向检索 撤除编程助手 独立调试退步",
        })),
      };
      case "relations": {
        const candidates = list(data.candidates).map(object);
        return {
          relations: candidates.map(({ claimId, evidenceId, counter }) => {
            const item = evidence.find(({ id }) => id === evidenceId);
            const opposing = counter && String(item?.excerpt).includes("用时更长") && claimId === claims[0]?.id;
            return {
              claimId, evidenceId,
              stance: counter ? opposing ? "contradicts" : "context" : "supports",
              rationale: opposing ? "模拟反向检索报告了复核使同类练习耗时增加。" : "模拟材料涉及不同的使用条件和评估目标。",
            };
          }),
        };
      }
      case "analysis": return {
        contradictions: [{
          claimId: claims[0]?.id, kind: "conditions", explanation: "模拟结果提示复核成本和任务条件可能不同。",
          evidenceIds: list(data.relations).map((relation) => object(relation).evidenceId),
        }],
        gaps: [{ kind: "unanswered", description: "模拟材料无法回答长期学习效果。", evidenceIds: [] }],
      };
      case "summary": return {
        summary: "固定演示样例展示了任务速度、复核成本和独立调试表现之间的差异。",
        conclusion: "目前证据不足。仅凭模拟材料无法判断真实学习效果。",
        evidenceIds: evidence.slice(0, 4).map(({ id }) => id),
        recommendations: ["比较有无助手条件下的延时独立测验。"],
      };
    }
  }
}
