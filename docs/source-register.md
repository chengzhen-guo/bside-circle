# 外部来源登记 / Source Register

> 每个外部来源在启用前必须完成：条款审阅、用途范围（search/display/summarize/cache/embed）、保留期限、归属要求、删除请求流程。
> 运行时以数据库 `source_policies` 为准；本文件为人工审阅记录。未核实前一律 `pending`，Gateway 拒绝调用。

| source | 状态 | 允许用途 | 保留 | 审阅记录 / 待办 |
|---|---|---|---|---|
| `mock-events` | approved（仅开发环境，生产不写入） | search, display, summarize | 不缓存 | Synthetic fixtures，`.example` 域名，用于验证 Gateway 全流程 |
| `xiaohongshu` | pending（搜索 Connector）；创作者授权导入路径已实现 | —（导入路径不调用任何小红书接口） | — | 未确认官方全站搜索 API，搜索 Connector 保持禁用。**已实现**创作者授权导入（`/import`，ADR-0011）：创作者粘贴本人笔记链接（仅校验 https/公网域名，从不抓取）+ 自行粘贴文字，AI 辅助预览，勾选授权声明（`consentVersion` 记录）后生成 `origin=creator_import` 原生帖；可随时撤回（帖子删除、Embedding 清除）。外部内容移除请求：`/source-removal`（公开，管理员处理并清除缓存）。第三方数据接口仍需核实来源与商用、摘要、缓存、展示权利 |
| `eventbrite` | pending | — | — | 核实 API 资格、展示/缓存条款、归属要求 |
| `meetup` | pending | — | — | 核实 API 资格与用途限制 |
| `google-places` | pending | — | — | 仅官方 Places API；遵守展示、缓存（多数字段不可长期缓存）与归属限制 |
| Reddit / Meta / Instagram | 未登记 | — | — | 需经批准的 API 或数据合作 |
| 微信 / Discord / Telegram | 未登记 | — | — | 仅获授权机器人或社区主动提交；P2 |

## 删除与撤销
- 撤销授权：管理后台“撤销授权”→ `revokeSource()` 将状态置为 `revoked` 并清除该来源全部缓存。
- 过期清理：`pnpm jobs:purge-external`（部署时以 cron 定期执行）删除过期缓存及非 approved 来源缓存。
- 来源删除请求：`source_deletion_requests` 表已建立；处理 UI 计划于 P1。
