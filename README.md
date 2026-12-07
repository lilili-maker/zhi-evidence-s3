# ZhiEvidence（知证）

知证是知乎黑客松 S3「AI × 知识与探索」赛道的作品。输入一个有争议的问题，知证会检索知乎讨论和公开网络资料，整理不同观点，主动寻找反例与成立条件，并生成带出处的研究报告和证据图谱。

- [在线体验](https://zhi-evidence-360179-14-1550825521.sh.run.tcloudbase.com/)
- [项目介绍与实机演示](https://lilili-maker.github.io/zhi-evidence-demo-media/ZhiEvidence-competition-demo.mp4)

## 核心功能

- 同时搜索知乎和公开网络，保留标题、来源和原始链接。
- 提取不同观点，针对每条观点追加检索，寻找反例、补充资料和成立条件。
- 从报告引用打开证据卡与原文，或在图谱中沿观点、证据和来源查看同一份研究。

## 本地运行

使用 Node.js 22.12 或更新版本。复制 `.env.example` 为 `.env.local`，将 `RESEARCH_MODE` 设为 `mock`，即可在没有 API 凭据的情况下演示研究流程。

```sh
npm ci
npm run dev
```

启动后打开 <http://localhost:3000>。在 Windows PowerShell 中也可以用 `npm.cmd ci` 和 `npm.cmd run dev`。

要运行真实检索，将 `RESEARCH_MODE` 设为 `live`，并在服务端环境中填写自己的 `ZHIHU_ACCESS_SECRET` 和 `DEEPSEEK_API_KEY`。生产环境使用单实例常驻 Node.js，确认这一点后再设置 `RESEARCH_SINGLE_PROCESS_CONFIRMED=1`。

## 技术实现

项目使用 Next.js App Router、React、TypeScript、Tailwind CSS、React Flow 和 Lucide。页面和组件位于 `app/` 和 `components/`，检索与研究流程位于 `server/`，共享类型位于 `types/`。测试使用 Vitest，可运行 `npm test`。

[研究任务 API 文档](docs/API_CONTRACT.md)
