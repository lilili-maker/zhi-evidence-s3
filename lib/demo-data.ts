import type { ResearchJob, ResearchResult, ResearchSource } from "@/types/research";

export const demoJobId = "example-ai-learning";
export const demoQuestion = "AI 编程助手究竟是在帮助大学生学习编程，还是让大学生越来越依赖 AI？";
const exampleDate = "2024-11-01T04:00:00Z";

// These are manually selected public readings. The demo text is a Chinese summary,
// and the date identifies the fixed example rather than a live retrieval.
const sources: ResearchSource[] = [
  {
    id: "code-generators",
    title: "代码生成工具对初学者的实验研究",
    url: "https://arxiv.org/abs/2302.07427",
    platform: "web",
    retrievedAt: exampleDate,
    publishedAt: "2023-02-15T02:17:39Z",
    excerpt: "这项对照研究中，使用代码生成器的青少年完成了更多编程任务。一周后的后测差异未达到统计显著。",
    isMock: true,
  },
  {
    id: "self-paced",
    title: "初学者如何使用大模型完成编程任务",
    url: "https://arxiv.org/abs/2309.14049",
    platform: "web",
    retrievedAt: exampleDate,
    publishedAt: "2023-09-25T11:24:30Z",
    excerpt: "自学研究识别了四种编程方式。用一条指令获取完整解法的参与者编程得分最高，但随后手动修改代码的得分最低。",
    isMock: true,
  },
  {
    id: "step-guidance",
    title: "用分步引导提高编程学习中的认知投入",
    url: "https://arxiv.org/abs/2410.08922",
    platform: "web",
    retrievedAt: exampleDate,
    publishedAt: "2024-10-11T15:49:42Z",
    excerpt: "研究比较多种参与方式后，发现逐步解决问题、提示学习者解释思路的对话方式最有助于把概念应用到相似任务中。",
    isMock: true,
  },
];

export const demoResult: ResearchResult = {
  question: demoQuestion,
  generatedAt: exampleDate,
  mode: "mock",
  sources,
  evidence: sources.map((source) => ({
    id: `e-${source.id}`, sourceId: source.id, excerpt: source.excerpt, excerptType: "retrieved_text",
  })),
  claims: [
    { id: "productivity", text: "代码生成工具可以帮助初学者完成更多编程练习。", category: "supporting", confidence: "medium" },
    { id: "dependence", text: "直接索取完整解法，可能让练习得分掩盖独立修改和调试能力上的不足。", category: "opposing", confidence: "medium" },
    { id: "guidance", text: "当助手提供提示并要求解释代码时，AI 更有机会帮助学生掌握解题过程。", category: "conditional", confidence: "medium" },
    { id: "retention", text: "对大学生长时间独立编程能力的影响，仍需要直接、长期的测量。", category: "uncertain", confidence: "low" },
  ],
  counterSearches: [],
  relations: [
    { claimId: "productivity", evidenceId: "e-code-generators", stance: "supports", reason: "对照实验观察到使用工具时的任务完成率提升。研究对象为青少年，不能直接外推至大学课堂。" },
    { claimId: "productivity", evidenceId: "e-self-paced", stance: "context", reason: "任务内得分较高，但手动修改结果提醒读者将产出和掌握程度分开衡量。" },
    { claimId: "dependence", evidenceId: "e-self-paced", stance: "supports", reason: "单条指令生成完整答案的小组，在后续代码修改上表现最弱。这是风险信号，不能单独证明因果。" },
    { claimId: "dependence", evidenceId: "e-code-generators", stance: "contradicts", reason: "另一项实验未发现短期手动修改能力下降，提示依赖风险会随使用方式和任务变化。" },
    { claimId: "guidance", evidenceId: "e-step-guidance", stance: "supports", reason: "分步引导组对无助手情况下的相似题表现更好。" },
    { claimId: "retention", evidenceId: "e-code-generators", stance: "context", reason: "一周后测没有足够证据证明组间差异，无法回答整学期的学习保持问题。" },
  ],
  report: {
    title: "AI 编程助手与大学生编程学习",
    executiveSummary: "编程助手能帮助学习者更快完成任务。能否转化为独立编程能力，取决于学生是否仍在做关键的推理、验证和调试。",
    executiveSummaryEvidenceIds: ["e-code-generators", "e-step-guidance"],
    conclusion: "把 AI 当作可以追问的助教，先自己拆解问题，再用提示查漏。用无 AI 的迁移练习观察学生能否解释并修改代码。",
    conclusionEvidenceIds: ["e-step-guidance"],
    sections: [
      {
        kind: "contradiction",
        heading: "任务完成和独立掌握可能分离",
        text: "对照实验中，代码生成工具帮助参与者完成更多任务，手动修改表现没有下降。自学情境中，直接生成完整解法的学习者后续修改表现最低。两项研究的使用条件和评估方式不同，需要分别解读。",
        evidenceIds: ["e-code-generators", "e-self-paced"],
      },
      {
        kind: "analysis",
        heading: "助手的引导方式会影响迁移表现",
        text: "先规划、再逐步编写并解释代码，有助于评估学生是否掌握了解题思路。类似题上的迁移结果提供了比原题得分更直接的线索。",
        evidenceIds: ["e-step-guidance"],
      },
    ],
    limitations: ["部分研究样本为青少年，课程结构和学习目标与大学课堂有差异。", "演示使用预选公开论文的中文译述，未执行实时检索，也未覆盖知乎讨论。"],
    evidenceGaps: ["缺少覆盖完整学期的大学生随机试验与延迟测试。", "还需要对比不同基础学生在禁用助手后的调试、解释和迁移表现。"],
    followUpQuestions: ["在同一门编程课中，提示模式和直接答案模式会如何影响期末独立编程？", "四周后关闭助手，学生是否还能解释和修改刚学过的算法？"],
  },
};

export const demoJob = {
  jobId: demoJobId,
  status: "completed",
  createdAt: exampleDate,
  updatedAt: exampleDate,
  stage: "writing_report",
  progress: 100,
  result: demoResult,
} satisfies ResearchJob;
