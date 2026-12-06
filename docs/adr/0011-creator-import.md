# ADR-0011 创作者授权导入与外部内容移除请求

- 状态：Accepted（2026-12-06）
- 背景：CLAUDE.md §5 要求小红书等外部平台内容以“创作者授权导入”为优先路径，且需维护删除请求与来源失效流程。尚无经核实的官方搜索 API。

## 决策

1. **只校验、不抓取**：创作者粘贴本人笔记链接，服务器仅用 `safeExternalUrl`（https、无凭据、非私网/本地主机）校验并按 hostname 识别平台（xiaohongshu.com / xhslink.com / instagram.com / mp.weixin.qq.com / other）。任何代码路径都不 fetch 该 URL（集成测试断言 `fetch` 未被调用），因此不存在 SSRF 面，也不绕过平台访问控制。
2. **正文由创作者自行粘贴**；AI 辅助（`parseIntent` + 模型适配器，经 `completeWithFallback`，创作者文本只放在 `data`/`user`，不进入 system prompt）给出频道、标签、粗粒度地区与摘要建议。建议仅用于可编辑预览，不写数据库。
3. **明确同意**：发布需勾选授权声明，服务器校验 `consent === true` 且 `consentVersion === IMPORT_CONSENT_VERSION`（`creator-import-consent-v1`）。措辞变化时提升版本号。
4. **发布即原生帖**：调用 `createPost`（`origin: "creator_import"`，`createPostSchema` 的 origin 枚举相应扩展），随后写入 `posts.original_url` 与 `creator_imports` 行。内容政策检查、审核队列、可见性规则与普通帖子完全一致。限流 `assertWithinLimits(userId, "import")`。审计 `import.publish`，并发送 `import` 通知。
5. **撤回 = 删除同步**：仅导入者本人（管理员也不行；管理员走既有审核处置）可撤回；帖子置 `deleted`、清空 embedding，`creator_imports.status = withdrawn`、记录 `withdrawnAt`，审计 `import.withdraw`。帖子即从 Feed、搜索、Circle AI 检索及详情页消失（验收 #4）。
6. **帖子页溯源**：显示“创作者授权导入 · 原文链接”，链接仅在导入仍有效时展示，`rel="noopener noreferrer nofollow ugc"`。
7. **外部内容移除请求**：`/source-removal` 公开页面（无需登录），按 client key 限流（5 次/小时），校验 source 标识、https 原文链接和可选邮箱后写入 `source_deletion_requests`。管理端 `components/admin/source-removals.tsx`：`done` 删除 `external_results` 中同一 source 且 externalId 或 `payload.originalUrl` 匹配的缓存行；`rejected` 不改缓存。两种决定均审计。

## 后果

- 不依赖任何未核实的第三方接口即可冷启动小红书相关原生内容。
- 无法自动证明链接确属该用户本人；依赖用户声明 + 举报/审核流程 + 外部作者移除请求兜底。后续可考虑在原文中放置验证码等所有权验证（不抓取前提下需用户配合）。
- 帖子作者若通过普通“删除帖子”删除导入帖，`creator_imports` 行仍为 `published`（帖子已不可见）；后续可同步状态。
- 移除请求的邮箱属个人信息，仅管理员可见，保留期限待隐私政策确定。
- 限流为单进程内存实现，多实例部署前需迁移至 Redis（ROADMAP P1）。
