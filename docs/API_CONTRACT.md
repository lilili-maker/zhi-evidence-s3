# 前后端接口约定

接口统一以 `/api` 开头，请求和响应使用 JSON。字段采用 camelCase，时间戳采用 ISO 8601 UTC。可选字段没有值时省略。共享类型定义在 [types/research.ts](../types/research.ts)，变更时请同步更新本文档。

## 研究任务

| 方法和路径 | 请求 | 成功响应 |
| --- | --- | --- |
| `POST /api/research/jobs` | `CreateResearchJobRequest`，形如 `{ "question": "待研究的问题" }` | `202`，返回 `CreateResearchJobResponse`，包含字符串 `jobId` 和 `status: "queued"` |
| `GET /api/research/jobs/{jobId}` | 路径参数 `jobId` | `200`，返回 `ResearchJob` |

后端先去掉问题首尾空白。空问题，以及 trim 之后长度超过 1000 的问题，返回 HTTP 400 `INVALID_QUESTION`。长度按 JavaScript 字符串长度计算，也就是 UTF-16 code units，与 `String.length` 和后端 `question.length` 相同。前端输入在 trim 后超过 1000 时收口到前 1000 个 code unit，并避免留下单独的代理项。`createResearchJob` 对仍超过 1000 的问题不发请求。任务状态为 `queued`、`running`、`completed` 或 `failed`。前端在排队或运行中每 1.5 秒轮询，收到完成或失败状态、离开进度页时停止。

GET 遇到网络断开、请求超时或 HTTP 408、502、503、504 时最多额外尝试两次，分别等待 400 和 800 毫秒。组件卸载时取消请求及等待中的重试。POST 由用户发起一次，不因为 503 自动重试。重试耗尽后仍展示最后一次的错误码和 `message`。

| GET 响应字段 | 类型 | 含义 |
| --- | --- | --- |
| `jobId` | string | 任务 ID |
| `status` | `JobStatus` | 任务状态 |
| `createdAt`、`updatedAt` | string | 任务建立和状态更新时间 |
| `stage` | ResearchStage，可选 | 后端当前阶段。尚未产生阶段时可省略 |
| `progress` | number，可选 | 后端提供的进度百分比，范围 0 到 100。尚未计算时可省略 |
| `result` | `ResearchResult` | `completed` 时必填，其他状态省略 |
| `error` | `ApiError` | `failed` 时必填，其他状态省略。含字符串 `code` 和 `message` |

阶段按 `decomposing_question`（问题拆解）、`searching_zhihu`（知乎搜索）、`searching_web`（全网搜索）、`extracting_claims`（观点提取）、`counter_search`（反向证据检索）、`analyzing_evidence`（证据分析）、`writing_report`（报告生成）排列。前端显示后端返回的当前阶段和百分比。

## 研究结果

以下结果字段均为必填。来源、证据、观点和关系中的单值字段为字符串，表中另有说明的字段按所列类型。

| `result` 字段 | 类型与字段 | 含义 |
| --- | --- | --- |
| `question`、`generatedAt` | string | 原始研究问题、报告生成时间 |
| `mode` | `"mock" \| "live"` | 演示或真实研究模式 |
| `sources` | `ResearchSource[]`，包含 `id`、`title`、`url`、`platform`、`retrievedAt`、`excerpt`、`isMock`，可选 `author` 和 `publishedAt` | 去重后的资料。来源平台为 `zhihu` 或 `web`，`isMock` 为布尔值 |
| `evidence` | `Evidence[]`，包含 `id`、`sourceId`、`excerpt`、`excerptType` | 证据摘录类型为 `search_snippet` 或 `retrieved_text` |
| `claims` | `Claim[]`，包含 `id`、`text`、`category`、`confidence` | 分类为 `supporting`、`opposing`、`conditional` 或 `uncertain`，可信度为 `low`、`medium` 或 `high` |
| `relations` | `EvidenceRelation[]`，包含 `claimId`、`evidenceId`、`stance`、`reason` | 图谱连线，`stance` 为 `supports`、`contradicts` 或 `context` |
| `counterSearches` | `CounterSearchRecord[]`，包含字符串 `claimId`、`query`，`platform` 为 `zhihu` 或 `web`，`evidenceIds` 为字符串数组 | 只有已经发出并成功返回的反查才写入记录。成功但没有匹配证据时保留记录，`evidenceIds` 为空数组。空数组不是反面证据，也不能说明原观点不成立。请求没有发出、调用失败或被限流时，不得用一条空 `evidenceIds` 记录伪装成成功检索。一次都没有执行反向检索时返回 `[]` |
| `report` | `ResearchReport` | 报告内容及引用 |

### 报告字段

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `title`、`executiveSummary`、`conclusion` | string | 标题、摘要和结论 |
| `executiveSummaryEvidenceIds` | string[]，可选 | 逐条填写直接支撑摘要的证据 ID |
| `conclusionEvidenceIds` | string[]，可选 | 逐条填写直接支撑结论的证据 ID |
| `sections` | `ResearchReportSection[]` | 各项含 `kind`、字符串 `heading` 和 `text`，以及字符串数组 `evidenceIds`。`kind: "analysis"` 是一般分析，`kind: "contradiction"` 标识专门比较相互冲突或结论不一致的证据的段落 |
| `limitations` | string[] | 研究局限 |
| `evidenceGaps` | string[] | 缺少哪些支撑材料或验证结果 |
| `followUpQuestions` | string[] | 建议后续研究的问题 |

同一结果内，来源、证据和观点各自的 ID 必须唯一。报告章节和反向检索记录的 `evidenceIds` 引用该结果的 `evidence[].id`，再通过证据的 `sourceId` 找到 `sources[].id` 及原始链接。反向检索记录的 `claimId` 对应 `claims[].id`。报告中证据不足的段落使用空引用列表，并在正文中标明。必填数组没有条目时返回 `[]`。

摘要与结论的直接引用字段可以省略或传空数组。前端仅链接明确给出的引用。反向检索的证据立场按同一 `claimId` 和 `evidenceId` 的 `relations[].stance` 判定。成功的反查没有匹配时可以保留查询记录。前端看到空 `evidenceIds` 时只说明这条记录没有可引用的匹配证据，不把它显示成反面证据，也不据此判断原观点是否成立。

前端校验重复 ID、失效的来源、观点与证据引用，以及 `live` 结果中的 `isMock: true` 来源，遇到这些情况会显示结果数据错误。

前端将 `example-ai-learning` 保留为本地演示任务 ID。真实 API 分配其他 ID。演示报告带有 `mode: "mock"`，演示来源带有 `isMock: true`。本地示例未执行检索，`counterSearches` 为空。

## 请求错误

错误响应使用 `ApiErrorResponse`，形如 `{ "error": { "code": "INVALID_QUESTION", "message": "请输入研究问题" } }`。前端向用户展示 `message`，其中不要包含凭据和内部错误堆栈。

| HTTP 状态 | 错误码 | 场景 |
| --- | --- | --- |
| `400` | `INVALID_QUESTION` | 请求体格式错误、问题类型错误、trim 后为空，或 trim 后超过 1000 个 UTF-16 code units |
| `404` | `JOB_NOT_FOUND` | 任务不存在、进程重启后内存任务丢失，或已结束任务超过保留时间。后端 `job-store` 当前把已结束任务保留 30 分钟 |
| `429` | `RATE_LIMITED` | 请求或搜索渠道达到频率上限。与供应方未配置、以及任务执行失败不是同一种结果 |
| `500` | `INTERNAL_ERROR` | 服务无法处理当前请求。已经创建的任务若在执行中失败，GET 仍返回 200，`status` 为 `failed` 并带 `error`。不得用空的研究结果表示失败 |
| `503` | `PROVIDER_UNAVAILABLE` | 这次请求因为真实供应方或完成请求所需的服务端配置不可用，没有创建任务。包括生产环境尚未确认单实例常驻进程、`RESEARCH_MODE` 不是 `mock` 或 `live`、live 模式缺少 DeepSeek 密钥或全部搜索凭据。它不是 429 限流。任务接受之后才发生的供应方失败，记在该任务的 `failed` 状态里，不改写成 HTTP 503，也不写成空的成功结果 |

没有 JSON 正文的 HTTP 503 只说明服务暂时不可用。前端不把它标成限流或任务失败。带 `PROVIDER_UNAVAILABLE` 的响应仍展示服务端 `message`。

最近研究只把问题、时间和任务入口保存在当前浏览器，不保存任务结果。进度页、报告页和图谱页读到带 `JOB_NOT_FOUND` 的 HTTP 404 时，展示服务重启或任务过期的说明，并提供回到研究工作台重新发起的入口。没有 JSON 正文的 HTTP 404 表示研究接口未接通，前端提示可以先查看示例报告，不把缺路由说成任务过期。云托管上的任务是否会更早丢失，要以发布验证为准。
