# ADR-0006 AI 流程：确定性管线 + 模型适配器抽象

- 状态：Accepted（2026-12-06）
- 背景：无模型密钥；CLAUDE.md 允许 MVP 用确定性逻辑加少量模型调用，且模型不得编造结果、不得自动发布。
- 决策：管线 Intent Parser → Query Planner → (Native Search ∥ Connector Gateway) → Normalizer → Policy Gate → Ranker → Response Builder，Draft Assistant 单独。Intent Parser 默认基于规则（GTA 地名词典、中英时间短语、兴趣词表、频道映射）；`ModelAdapter` 接口（`complete`、结构化输出、超时、成本上限）默认 `MockModelAdapter`。Response Builder 只使用检索结果生成卡片与模板化说明，不让模型生成结果条目，从结构上杜绝捏造。
- 安全：模型/管线没有发布、发送消息、修改授权的能力；起草结果只返回给前端，用户确认后走普通发帖 API。记录 `search_events`（耗时、结果数、零结果、拒绝原因），不记录私人聊天正文以外的冗余信息。
- 后果：可离线测试；接入真实模型时仅替换 Intent Parser 的增强实现与 Draft 文案润色。

## 补充：时间短语（2026-12-06）
- 时间按 America/Toronto 解析。“这周末”在周一至周五指即将到来的周六–周日；周六指当前至周日结束；**周日**指当前至下周日结束（避免周日早上查询只剩当天而结果为空）。“下周末”在周日指下下个周六–周日。
