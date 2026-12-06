# ADR-0005 Connector Gateway 与 Source Policy 强制执行

- 状态：Accepted（2026-12-06）
- 背景：外部来源（小红书、Eventbrite、Google Places 等）均未获得授权；CLAUDE.md 要求未授权 provider 不得被调用。
- 决策：
  - Connector 只能通过 `ConnectorGateway` 调用，Gateway 每次调用前从 `source_policies` 表读取策略：`approvalStatus === 'approved'` 且 `allowedUses` 含 `search`，且全局 flag `FEATURE_EXTERNAL_CONNECTORS` 打开，且连接器在代码注册表中启用；否则直接拒绝并记录原因。
  - 返回结果按策略裁剪字段：无 `display` 用途则丢弃；无 `summarize` 用途则去掉 summary；无 `cache` 用途则不落库。
  - 外部文本一律视为不可信数据：剥离 HTML/控制字符、截断长度、标记为 `untrusted`，从不拼接进模型指令；URL 仅允许 https 且不得指向私有地址（SSRF 防护）。
  - 每个 connector 调用设置超时与结果数量上限。
  - 唯一实现为 `MockEventsConnector`（synthetic fixtures，`source = mock-events`），其策略在开发种子中为 approved，用于端到端验证；真实 connector 仅留接口。
- 后果：撤销授权（`revoked`）立即生效；新增来源只需实现 `SourceConnector` 并登记策略，不改动 Gateway。
