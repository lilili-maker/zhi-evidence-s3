# ZhiEvidence（知证）

An AI-powered knowledge intelligence and evidence reasoning platform.

ZhiEvidence 是知乎黑客松 S3 项目。用户提出一个研究问题，AI Agent 从知乎和互联网检索资料，提取不同观点，主动寻找反面证据，并用知识关系图和可追溯的报告呈现结论、来源和仍待验证的问题。

## 核心功能

- 搜索知乎和互联网资料，保留标题、原始链接和来源信息。
- 提取观点，对同一主张查找支持材料、反证和背景资料。
- 通过知识关系图展示主张与证据的联系。
- 生成研究报告，让读者从结论追溯到原始链接。

## 技术栈与启动

前端使用 Next.js App Router、React、TypeScript、Tailwind CSS、React Flow 和 Lucide，测试使用 Vitest。前端页面与组件放在 `app/` 和 `components/`，搜索与证据分析由 `server/` 接入，前后端共享类型放在 `types/`。

在 Windows PowerShell 中进入项目根目录，执行 `npm.cmd ci` 和 `npm.cmd run dev`，然后打开 `http://localhost:3000`。示例报告和图谱可以直接查看。发起真实研究需要接通任务 API。详见 [开发指南](docs/DEVELOPMENT.md)。

- [协作流程](CONTRIBUTING.md)
- [项目计划](docs/PROJECT_PLAN.md)
- [前后端接口约定](docs/API_CONTRACT.md)
- [????](https://zhi-evidence-360179-14-1550825521.sh.run.tcloudbase.com/)
- [?????????](https://lilili-maker.github.io/zhi-evidence-demo-media/ZhiEvidence-competition-demo.mp4)

?? Node.js 22.12 ???????????????? .env.example ? .env.local?? RESEARCH_MODE ?? mock ?????? API ???????????

    npm ci
    npm run dev

?? http://localhost:3000 ??????????? RESEARCH_MODE ?? live???????????????? Access Secret ? DeepSeek API Key???????????? Node.js?????????? RESEARCH_SINGLE_PROCESS_CONFIRMED=1?

?????? [???? API](docs/API_CONTRACT.md)?
