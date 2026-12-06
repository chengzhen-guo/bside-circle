# ADR-0006 AI 流程：确定性管线 + 模型适配器抽象

- 状态：Accepted（2026-12-06）
- 背景：无模型密钥；CLAUDE.md 允许 MVP 用确定性逻辑加少量模型调用，且模型不得编造结果、不得自动发布。
- 决策：管线 Intent Parser → Query Planner → (Native Search ∥ Connector Gateway) → Normalizer → Policy Gate → Ranker → Response Builder，Draft Assistant 单独。Intent Parser 默认基于规则（GTA 地名词典、中英时间短语、兴趣词表、频道映射）；`ModelAdapter` 接口（`complete`、结构化输出、超时、成本上限）默认 `MockModelAdapter`。Response Builder 只使用检索结果生成卡片与模板化说明，不让模型生成结果条目，从结构上杜绝捏造。
- 安全：模型/管线没有发布、发送消息、修改授权的能力；起草结果只返回给前端，用户确认后走普通发帖 API。记录 `search_events`（耗时、结果数、零结果、拒绝原因），不记录私人聊天正文以外的冗余信息。
- 后果：可离线测试；接入真实模型时仅替换 Intent Parser 的增强实现与 Draft 文案润色。

## 补充：时间短语（2026-12-06）
- 时间按 America/Toronto 解析。“这周末”在周一至周五指即将到来的周六–周日；周六指当前至周日结束；**周日**指当前至下周日结束（避免周日早上查询只剩当天而结果为空）。“下周末”在周日指下下个周六–周日。

## Update：真实模型适配器、成本上限与输出防护（2026-12-06）
- **适配器**：`src/ai/adapters/anthropic.ts`，直接用 `fetch` 调用 Anthropic Messages API（不新增依赖）。密钥仅取自 `ANTHROPIC_API_KEY`，不写日志、错误信息不含响应正文；模型取自 `CIRCLE_MODEL`（默认 `claude-opus-5-5`）；每次调用用 AbortController 设超时、限定 `max_tokens`、`output_config.effort = "low"`；结构化输出使用 `output_config.format`（JSON schema），调用方再用 zod 校验。请求中从不声明 tools，模型没有发布、发消息或改授权的能力。`refusal` 与 `max_tokens` 截断视为失败。**尚未对真实 API 联调**（无密钥），仅以桩化 `fetch` 测试请求形状。
- **启用条件**：`getModelAdapter()` 仅在 `FEATURE_REAL_MODEL=true` 且存在 `ANTHROPIC_API_KEY` 时返回真实适配器，否则返回 Mock，行为与此前一致。
- **成本**：按 usage 与价格表计算 `costMicros`（$/MTok 数值即每 token 的 micro-USD；未知模型按最高价计，安全失败）。`src/ai/usage.ts` 的 `guardedModelCall` 在每次调用前读取 `model_usage` 当天（America/Toronto）全局与单用户花费，加上本次最坏情况估算，若超出 `MODEL_DAILY_BUDGET_MICROS`（默认 $5）或 `MODEL_USER_DAILY_BUDGET_MICROS`（默认 $0.20；匿名用户共用一个桶）则不调用模型、记 `budget_exceeded`、走确定性逻辑。所有调用都记账：`ok`；`timeout`；`error`（HTTP/网络错误，费用记 0——超时或出错的请求仍可能被计费，属已知低估风险）；`fallback`（模型已返回并计费但输出被拒：zod 不匹配、拒答、截断或防护拦截）。预算检查与写账非事务，高并发下可能小幅超出上限。
- **使用点（仅增强，不产生结果）**：
  1. `enhanceIntent(raw, ruleIntent, deps)`（`src/ai/enhance.ts`）：模型只能返回 `{areaId?, interests?, timeLabel?, channel?}`，值须属于 `AREAS`、`INTERESTS`、时间标签、`CHANNELS` 白名单，未知值丢弃；规则解析已有的值优先；时间窗口仍由 `parseTime` 确定性计算。仅在真实适配器启用时由 `discover()` 调用；`discover` 签名向后兼容（新增可选 `deps.modelAdapter`）。
  2. Draft 语气润色（`draftInvitation` 新增可选 `deps: {db, userId}`；无 db 时不调用模型，因为无法执行预算）：系统提示要求不新增事实、价格、联系方式、链接或地址；输出经 `acceptPolish` 检查——复用 `checkContent`（电话、邮箱、微信等联系方式，精确地址，价目），另加 URL/价格正则与长度漂移检查，命中即回退模板。
- **Prompt injection**：用户文本只放在 user turn（`<query>` 包裹）作为数据；第三方文本只能放在 `ModelRequest.data`（user turn 中的 `<untrusted_data>`），绝不进入 system prompt；system prompt 只含固定指令与我们自己的词表。
