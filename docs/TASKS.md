# 任务清单与进度 / Task Tracker

> 每次交付更新：完成项、测试结果、未完成项、已知风险。路线图见 [`ROADMAP.md`](./ROADMAP.md)。

## 交付记录

### 2026-12-06 · 第二轮冲刺（全自动模式，5 个并行 Agent 团队）

| 团队 | 交付 | 状态 |
|---|---|---|
| 主线程 | 共享 schema（notifications、creator_imports、data_requests、model_usage、posts.edited_at）+ 迁移 0001；运营指标页 `/admin/metrics`；成员中心 `/members`（flag 关闭）；合并与集成修复 | ✅ |
| A · e2e | Playwright 配置与关键流程 spec、CI e2e job | ✅ 已合并，运行结果见下 |
| B · 社区完善 | 帖子编辑（重新审核/重嵌入/已编辑标记）、评论删除、分页、站内通知 + 未读角标、申诉 UI 与审核员申诉队列、评论限流 | ✅ |
| C · 创作者授权导入 | `/import`（只校验链接、绝不抓取；明确同意 + 版本；预览后确认）、撤回同步删除、`/source-removal` 公开移除申请 + 管理处理清缓存（ADR-0011） | ✅ |
| D · 真实模型适配器 | Anthropic 适配器（fetch、超时、结构化输出、白名单）、全局/单用户日预算、用量台账、起草润色输出守卫；`FEATURE_REAL_MODEL` 默认关闭，未用真实密钥调用 | ✅ |
| E · 隐私与安全 | 数据导出、账户注销（PII 清除、内容隐藏）、发帖/举报限流、CSP + HSTS（ADR-0012）；生产构建 + `next start` 已用 curl 验证响应头 | ✅ |

决策记录见 [`DECISIONS.md`](./DECISIONS.md)，团队协作方式见 ADR-0013。

**测试结果（合并后的 main，13:20）**
- `pnpm typecheck`、`pnpm lint`：通过。
- `pnpm test`：13 个测试文件，96 项全部通过（第一轮为 37 项）。
- `pnpm test:e2e`（Playwright / Chromium）：7 项全部通过 —— Feed 与示例标注、频道过滤、语言切换、注册→发帖→Feed/搜索/AI 均可见、外部结果来源与违规 fixture 过滤、零结果→起草→未确认不发帖、举报→管理员移除→匿名 404。
- `pnpm build` + `next start`（Team E 工作树）：通过；CSP 与 HSTS 响应头已用 curl 确认。浏览器打开 `/`、`/ai`、`/source-removal`、`/members`，控制台无 CSP 报错（开发模式）。
- 修复：Playwright 先启动 webServer、后执行 globalSetup，原 globalSetup 删除 `.data/e2e` 会破坏运行中的 PGlite（`mdopenfork`）；改为在 webServer 命令里先清库。本机文件系统慢（Next 报 “Slow filesystem”），冷编译需 4–6 分钟，所以本地允许复用已启动的 e2e 服务器（CI 不复用），超时提高到 10 分钟。
- 验收标准 #8（CI 含 lint、typecheck、unit、integration、关键 e2e）：✅ 本地与 GitHub Actions 首次运行均全部通过。


### 2026-12-06 · P0 MVP 第一轮

**测试结果**
- `pnpm test`：6 个测试文件，37 项测试全部通过（unit 15 + integration 22；PGlite 内存库 + pgvector）。
- `pnpm typecheck`、`pnpm lint`：通过，无错误。
- `pnpm build`：通过，16 条路由均为动态渲染。
- 浏览器手动验证（本地 dev）：Feed、频道、帖子详情、搜索、注册、Circle AI 检索（原生 + Mock 外部结果分区展示、违规 fixture 被过滤）、AI 起草 → 确认发布、管理后台（来源策略、审计）。

**最低验收标准覆盖（CLAUDE.md §11）** — `tests/integration/acceptance.test.ts`

| # | 标准 | 状态 |
|---|---|---|
| 1 | 同一原生帖在两个 UI 可检索，权限一致 | ✅ 公开 / 登录可见 / 私密三种可见性在 Feed、搜索、AI 一致 |
| 2 | 外部结果有来源与有效授权；未授权/撤销 provider 不可调用 | ✅ pending、未登记、revoked、全局 flag 关闭、超时 |
| 3 | 无结果不捏造；未经确认不发帖 | ✅ 零结果返回空列表 + 起草建议；起草不写库 |
| 4 | 删除/限制内容不出现在 Feed、搜索、缓存、AI | ✅ 作者删除（同时清除 embedding）、限制、移除、来源撤销清缓存 |
| 5 | 组织/角色无越权；敏感数据不进公开索引 | ✅ 普通用户无法审核；跨组织审批被拒；Feed 不含邮箱 |
| 6 | 入会未获授权审批不显示为正式成员 | ✅ 文档未接受不可提交；自审批、无 authorityRef、无角色均拒绝 |
| 7 | 举报→审核→申诉→审计可测试；非法招揽不推荐 | ✅ 申诉需不同审核员；紧急原因升级；招揽帖进入 pending；违规外部结果丢弃 |
| 8 | CI 通过 lint、typecheck、unit、integration、关键 e2e | ✅ 第二轮补齐 e2e（7 项本地通过）；GitHub Actions 首次运行全部通过（2026-12-06） |

## P0-A Foundation / 原生社区

- [x] 环境检查、Next.js 16 + TS + Tailwind 4 + Drizzle 脚手架、`.env.example`、README、CI、Docker Compose
- [x] PGlite（开发/测试）与 node-postgres（生产）双驱动，同一套迁移（ADR-0002）
- [x] 注册 / 登录 / 登出（scrypt、哈希会话、登录限流）
- [x] 个人主页、资料编辑、关注
- [x] 6 个频道、发帖（可见性、粗粒度地区、活动时间、标签）、Feed、详情、评论、点赞、收藏、删除
- [x] Classic 搜索（与 AI 共用混合检索）
- [x] 举报、审核队列（优先级）、处置（通过/驳回/限制/删除/暂停/封禁）、申诉、审计日志
- [x] 自动内容策略检查 → 人工复核（不自动删除）
- [x] 中英文界面（cookie 切换）
- [x] synthetic fixtures 标注与生产隔离
- [x] 申诉的用户界面与审核员申诉队列（第二轮）
- [x] 评论删除、帖子编辑（第二轮）
- [x] 分页（第二轮；游标待加 `(createdAt, id)` 复合排序）
- [x] 站内通知、创作者授权导入、来源移除申请、数据导出/注销、运营指标（第二轮）

## P0-B Circle AI / Discovery

- [x] 确定性 Intent Parser（地区词典、中英时间短语、兴趣词表、频道/搭子意图）
- [x] Connector SDK、Source Policy Registry、Gateway（flag→授权→用途→超时→清洗→策略→字段裁剪→可选缓存）
- [x] Mock Events Provider（synthetic，含两条故意违规 fixture 用于验证过滤）
- [x] 混合检索（关键词 + pgvector 余弦）、排序（地区/时间/时效/来源可靠度）、去重
- [x] 结果卡片：来源、核实时间、原文链接、原生/外部明确区分、拒绝来源说明
- [x] 零结果说明 + 邀请起草 → 预览/编辑 → 用户确认发布
- [x] `search_events` 指标（只存结构化意图，不存原始提问）
- [x] 模型适配器抽象（Mock + 超时/回退包装）
- [x] 真实模型适配器与成本上限（Anthropic，flag 默认关闭；未用真实密钥验证）
- [ ] 真实 Embedding（当前为确定性哈希向量）

## P1 / P2

见 [`ROADMAP.md`](./ROADMAP.md) §2。

## 已知风险与限制

1. **PGlite 为单连接嵌入式数据库**，仅用于开发与测试；生产必须设置 `DATABASE_URL`。
2. **登录/接口限流为进程内存实现**，多实例部署前需换 Redis。
3. **内容策略检查为规则匹配**，只用于把内容送入人工复核，覆盖面有限；需要人工审核运营与后续模型辅助。
4. **中文检索为二元组匹配 + 哈希向量**，语义召回有限；规模增长后换 pg_trgm / 专用搜索与真实 embedding。
5. **Schema 枚举仅在应用层约束**（text 列），尚未加数据库 CHECK 约束。
6. **本地 `.env.local` 开启了 `FEATURE_EXTERNAL_CONNECTORS=true`** 以演示 Mock Provider；生产默认关闭且不写入 mock 策略。
7. 尚未实现：私信、媒体上传；Member Centre 已有骨架但 flag 关闭，等待章程与律师确认。
9. **第二轮遗留风险**：被暂停/封禁用户无法进入申诉页；账户注销立即生效（无二次验证/冷静期）；模型调用超时按 $0 记账；预算检查非事务性；CSP 使用 `'unsafe-inline'`（后续改 nonce），尚未在浏览器控制台确认无拦截。
8. 法律相关（合作社章程、PIPEDA 适用性、各平台条款）均未经律师确认，代码中相关功能默认关闭。
