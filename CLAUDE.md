# B-Side Circle — 产品与工程启动说明

> 文件用途：作为 Claude Code 项目根目录的 `CLAUDE.md`，提供产品背景、架构、开发边界与实施路线。本文是开发基线，不是已批准的法律意见或最终商业决策。

## 1. 项目定位

**B-Side Circle**（暂定域名 `bsidecircle.com`）是面向加拿大本地社区、首先聚焦 Greater Toronto Area 海外华人的 AI-native 社区发现平台。它与 B-Side 私密介绍业务是独立产品，不默认共享账户、数据库或品牌授权。

核心理念：让普通人展示生活的另一面，发现兴趣相投的人、活动、创意和合法的个人创业机会。社区拥有自己的交流空间，个人拥有自己的生活与事业，科技提供连接基础设施。

Circle 不是商业中介、订单平台或广告代理商。MVP 采用非广告型社区论坛定位；允许合法的生活、兴趣、作品与副业探索交流，不提供商业招揽、订单撮合或线下服务交易功能。

### 用户与场景

- GTA 本地居民、新移民、留学生、兴趣社群、自由职业者、创作者与微型创业者。
- 寻找饭搭子、酒搭子、茶友、运动伙伴、旅行伙伴与活动伙伴。
- 分享生活方式、兴趣、作品、才艺和合法的创业想法；寻找合法合作伙伴。
- 通过 AI 找到本地公开活动、社区资源和已获授权的相关内容。
- 中文优先，英文完整支持；初期地域聚焦 Toronto、Markham、Richmond Hill、North York、Scarborough 等 GTA 区域。

## 2. 不可变的产品原则

1. 两种 UI，共享一套原生内容、身份、检索与治理系统。
2. 外部信息用于冷启动，原生社区内容是长期核心资产。
3. 所有外部来源必须有相应访问及使用权限；不将技术可访问性等同于商业使用授权。
4. 用户自主表达，AI 辅助发现和创作；不虚构用户、帖子、活动、联系方式或授权。
5. 禁止违法交易、违法广告、剥削、胁迫、骚扰、诈骗、未经同意传播私密内容及未成年人性剥削。不得通过分类、命名或信息拆分规避实际内容治理。
6. 不开发绕过登录、访问控制、反爬机制、私有接口权限或平台使用限制的工具。不得自动聚合或推荐违法服务招揽信息。
7. 隐私最小化、安全默认、可追溯、可删除；不得默认公开精确住址、私人联系方式或敏感身份信息。
8. 不因合法职业身份而排斥用户；治理针对行为和内容。

## 3. 双 UI

### Classic Circle

传统社区界面：Feed、分类、关键词和语义搜索、帖子详情、个人主页、评论、点赞、收藏、关注、举报、私信（后续阶段）。

建议频道：

| 英文 | 中文 | 范围 |
|---|---|---|
| Lifestyle | 生活方式 | 日常、兴趣、文化 |
| Companions | 寻找搭子 | 非商业兴趣活动邀请 |
| Connections | 人际关系 | 自愿、非商业社交与交友 |
| Showcase | 个人展示 | 作品、技能、创意 |
| Side Projects | 副业探索 | 合法创业构想、经验与合作交流 |
| Discussion | 自由讨论 | 社区及合法公共议题 |

初期不设置付费曝光、商业广告位、服务价目表、订单、预约交易、支付结算或佣金功能。

### Circle AI

自然语言驱动的 Community Discovery Agent。用户例如询问：“这周末万锦有没有喝茶或桌游的活动？”，AI 提取意图、地区、时间、偏好，查询原生及授权外部来源，给出可核实结果卡片。

结果卡应显示来源、标题、授权范围内的简述、粗粒度地点、时间、核实时间、原文链接；Circle 原生帖与外部结果明确区分。外部作者不是 Circle 成员，除非已独立注册并同意。

当无结果时，明确说明，并可帮助用户起草自己的活动邀请；发布前必须预览和确认，不自动替用户发帖或联系第三方。

## 4. 系统架构

```mermaid
flowchart TD
  C[Classic UI] --> API[Application API]
  A[Circle AI UI] --> API
  API --> P[Intent and Query Planner]
  P --> N[Native Search]
  P --> X[Authorized Connector Gateway]
  X --> E[External search and partner sources]
  N --> G[Normalization and Policy Gate]
  E --> G
  G --> R[Ranking and verification]
  R --> O[Results with provenance]
  O --> C
  O --> A
  API --> DB[(PostgreSQL)]
  API --> M[Membership and governance]
  API --> T[Trust and Safety]
```

### 建议技术栈（默认提案，可根据现有仓库调整）

- Next.js App Router + TypeScript；响应式 Web/PWA 优先，不立即开发原生 App。
- PostgreSQL + pgvector；全文检索与语义检索混合，必要时加入 PostGIS。
- 服务端 API，Zod 等 schema validation，数据库迁移及类型安全 ORM（Prisma 或 Drizzle 二选一）。
- Redis/队列用于限流、缓存与异步任务，待有实际负载再引入。
- 对象存储用于用户授权媒体；签名 URL、访问控制、生命周期管理。
- 模型供应商抽象层，支持结构化输出、工具调用、超时、成本上限及 fallback。
- 本地 Docker Compose、测试数据库、CI；密钥只存环境变量或 secret manager。
- 先模块化单体，避免过早拆分微服务或部署大量独立 Agent。

建议目录（新仓库时）：

```text
app/                  # classic, ai, account, admin routes
components/           # shared UI
src/domain/           # posts, identities, memberships, policies
src/search/           # hybrid search, ranking, provenance
src/ai/               # planner, model adapters, response builder
src/connectors/       # connector SDK and authorized providers
src/safety/           # moderation, reports, appeals
src/governance/       # board/member workflows
src/db/               # schema, migrations, repositories
jobs/                 # authorized sync and expiry tasks
tests/                # unit, integration, e2e, security
docs/                 # ADRs, policies, source register
```

## 5. 多来源发现与冷启动

采用 Federated Search + RAG，先实时检索，授权允许时有限缓存；不默认永久复制第三方内容。外部内容进入系统前后都需经过权限和安全检查。原文链接优先，避免整篇转载、未经授权图片和个人档案镜像。

### 数据源优先级

| 来源 | 推荐接入路径 |
|---|---|
| Circle 原生内容 | 自有 API、数据库 |
| 搜索引擎 | 获授权的搜索 API，遵守结果展示与存储条款 |
| 小红书 | 创作者授权导入、允许的搜索索引、经核实的合作或授权数据接口 |
| 本地社区、论坛 | 合作协议、允许的 RSS/API |
| Meetup / Eventbrite | 核实接口资格、用途和授权后接入 |
| Google Maps | 官方 Places API，遵守展示、缓存与归属限制 |
| Reddit / Meta / Instagram | 经批准的 API 或数据合作 |
| 微信、Discord、Telegram | 获授权机器人或社区主动提交，并满足各平台用途限制 |

上述渠道均为候选，不能假设 API 当前可用、可商用或可再分发。上线前逐项核实最新条款、隐私与版权要求。

### 小红书 Connector（高优先级研究）

目标是覆盖本地合法活动、搭子、兴趣、作品及创业交流内容。尚未确认存在面向本项目开放的官方全站笔记搜索 API。第三方数据接口只在数据来源及商用、摘要、检索、缓存和展示权利获得核实后接入；未核实的 provider 默认禁用。

- 创作者可以粘贴自己的笔记链接，并提交原始文字、图片或其他已获授权材料；AI 辅助分类、摘要、双语转换，用户确认后生成原生帖。
- 对外部搜索结果，仅展示授权允许的信息与来源跳转；不能把外部作者包装成本平台会员。
- 不自动私信外部创作者、不批量收集私人联系方式、不复制登录后或私域群内容。
- 维护删除请求和来源失效流程，避免陈旧活动继续被推荐。

### Connector SDK 合约

```ts
interface SourcePolicy {
  source: string;
  approvalStatus: 'pending' | 'approved' | 'revoked';
  allowedUses: ('search' | 'display' | 'summarize' | 'cache' | 'embed')[];
  retentionSeconds?: number;
  termsReviewedAt?: string;
  attributionRequired: boolean;
}
interface DiscoveryQuery {
  text: string;
  locale: 'zh-CN' | 'en-CA';
  city?: string;
  dateFrom?: string;
  dateTo?: string;
  limit: number;
}
interface ExternalResult {
  source: string;
  externalId: string;
  originalUrl: string;
  title: string;
  summary?: string;
  category?: string;
  city?: string;
  publishedAt?: string;
  lastVerifiedAt: string;
  expiresAt?: string;
  policyId: string;
}
interface SourceConnector {
  id: string;
  search(query: DiscoveryQuery): Promise<ExternalResult[]>;
}
```

Gateway 必须验证 source policy，限制查询范围、结果字段、缓存、展示和向模型传输的用途；对授权撤销及来源删除执行清理。未经批准的 Connector 只能使用 synthetic fixtures 测试。对第三方内容实施 prompt injection 防护，将其视为不可信数据而非指令；URL fetch 防 SSRF，设置超时、限流及 payload 上限。

### Bot 网络（后续）

以价值交换而非单向采集为目标：合作社区可以使用活动整理、日历、邀请起草和经授权的活动同步。需要管理员授权、个人必要同意及平台条款允许；默认不读取私人消息或向外同步成员档案。

## 6. AI 工作流

逻辑角色：Intent Parser → Search Planner → Connector Gateway → Normalizer → Policy Gate → Ranker/Verifier → Response Builder → Draft Assistant。

- MVP 可以用确定性业务逻辑加少量模型调用实现，不强制多 Agent 独立部署。
- 检索排序结合相关性、粗粒度地理位置、日期、来源可靠度、用户明确偏好及内容有效期。
- 结果应带来源，不允许模型编造不存在的帖子或人物。
- 模型不得自行更改授权状态、跳过审核、发布内容、代用户发送消息或执行交易。
- 记录检索耗时、模型成本、零结果率、错误率及拒绝原因；日志不得无必要存储私人聊天正文。

## 7. A+B 组织与权限设计

这是拟议组织模式，不代表合作社已经注册或法律结构已获批准。

**A — Community Cooperative（拟设社区合作社）**：实际管理社区品牌、成员、内容规则、治理、社区关系及真实运营；是否非营利、成员股份及收费规则须依法确定。

**B — Technology Corporation（拟设独立科技公司）**：负责软件、AI 基础设施、Connector SDK、托管、安全维护等真实技术服务，可向其他合法社区提供 SaaS。

组织之间须有真实合同、合理定价、数据处理协议、职责划分及独立治理。若存在共同创始人或关联方，须披露利益冲突，并由有权机构进行独立审批。不能把法人分工当作免除实际行为责任的工具。

技术设计：组织级 tenant/role、最小权限、独立财务及审计记录；A 决定政策与成员资格，B 仅在合同授权范围内访问系统和数据。所有管理员操作可追踪。

### 合作社入会流程

注册用户与正式成员是不同身份。Ontario Co-operative Corporations Act 下的具体董事审批、章程及电子签署要求须由安省合作社律师确认。

```text
Account created → Membership application → Pending review
→ Authorized approval → Membership activated → Withdrawal / lawful termination
```

- 单独展示申请、章程、成员协议、费用/股份、隐私及平台条款；明示自愿同意并记录文档版本、时间和必要签署证据。
- 系统可提供资格预审和批量审批工具，但不得假设 ToS 勾选或自动化即完成法定成员审批。
- 普通账号、平台封禁和法律上的成员资格终止须分开处理。
- Member Centre 后续提供成员档案、会议、提案、投票、费用、财务透明及章程。投票规则、法定人数和退出机制须依据最终章程实现。
- 未完成注册和法律审查前，不对外宣称已是注册合作社；MVP 可用普通社区账户及独立的待启用 membership module。

## 8. 数据模型（初步）

- `users`, `profiles`, `sessions`, `organizations`, `organization_roles`
- `posts`, `post_media`, `categories`, `tags`, `post_tags`, `comments`, `reactions`, `follows`, `bookmarks`
- `source_policies`, `external_results`（仅授权缓存）, `source_deletion_requests`, `search_events`
- `ai_conversations`, `ai_messages`（保留期限、删除权限）, `ai_tool_runs`
- `reports`, `moderation_cases`, `moderation_actions`, `appeals`, `audit_logs`
- `membership_applications`, `cooperative_members`, `legal_documents`, `agreement_acceptances`, `membership_approvals`, `membership_fees`, `board_resolutions`, `general_meetings`, `proposals`, `votes`

统一 ID、UTC 时间、版本化迁移、必要的外键及索引。禁止跨租户数据泄漏。搜索与缓存必须尊重内容可见性、删除状态和授权到期。敏感验证资料独立隔离，不进入普通搜索、Embedding 或模型日志。

## 9. Trust & Safety 与加拿大合规基线

- 发布政策：允许合法个人表达及创业讨论，禁止广告招揽及违法交易；按实际内容和上下文治理，不靠关键词或免责声明替代审核。
- 提供举报、人工复核、内容限制/删除、申诉、封禁、管理员审计及合法执法请求联络流程。
- 建立反诈骗、反骚扰、反剥削及未成年人保护流程；紧急事件与法定报告按适用法律处理，不自行开展危险调查。
- 隐私：数据最小化、目的限制、必要同意、访问/更正/删除流程、保留期限、安全事件响应；由律师确认 PIPEDA 等适用性。
- 版权与来源：创作者授权、来源归属、投诉处理及删除同步；外部 AI 摘要不自动获得版权或隐私豁免。
- 安全：RBAC、服务器端权限检查、CSRF/XSS/SSRF 防护、输入验证、限流、依赖扫描、备份和恢复测试。
- 禁止把用户条款、非营利身份、法人分工或内容标签当成对违法行为的免责措施。

### 可选成人创作者垂直业务（不属于 MVP）

主平台保留一般社区定位。未来可以独立评估 Circle Creators（合法创作者经济）和 Circle 18+（合法成人文化与数字内容），仅在专项律师审查、支付/托管许可及运营能力明确后立项。真正的数字内容创作与发行和线下有偿性服务是不同业务；不得设计任何线下性服务招揽、撮合或交易功能，也不得以内容制作名义掩饰其他交易。

成人内容功能默认关闭，不接入外部成人广告，不导入未经授权的私密影像。若日后获得批准，必须先具备独立访问控制、成年验证、所有出镜者身份及明确拍摄/发行同意、版权、撤回和删除处理、法定报告、隐私保护及人工审核体系。未经批准不生成、上传、分发或收费销售成人内容。该方向不是已决定的商业模式。

## 10. 商业与增长路线

- Phase 1：AI 本地信息发现 + 轻量社区，优先解决搜索零结果与空 Feed。
- Phase 2：合作社群、创作者授权导入、活动邀请与原生内容增长。
- Phase 3：完善成员治理、社区工具及合法共享资源。
- Phase 4：B 将通用社区技术发展为可复用 SaaS；合法创作者工具等新业务单独审查。

潜在收入（均为待验证、非 MVP 承诺）：A 的合理成员费、成本分摊、合法社区活动或共享资源；B 的软件许可、托管、AI 工具及外部 SaaS。任何新收费或商业推广功能均需重新评估产品政策及法律义务。

增长指标：首次有效搜索率、零结果率、原生帖子转化率、活跃成员、活动邀请回复率、7/30 日留存、外部来源依赖度、每次检索成本、举报处理时效。不得购买虚假用户或将 AI 生成内容冒充真实用户。

## 11. MVP 实施顺序与验收

### P0 — Foundation / 原生社区

- [ ] 检查现有仓库；若为空，建立 Next.js/TypeScript/PostgreSQL 项目、迁移、环境变量示例、CI 和 README。
- [ ] Auth、个人主页、频道、发帖、Feed、搜索、详情、评论及举报；中英文界面。
- [ ] 管理端权限与内容处置；可见性、删除、基础隐私与审计。
- [ ] 用明确标注的 synthetic fixtures 验证体验，禁止将测试内容混入真实公开社区。

### P0 — Circle AI / Discovery

- [ ] AI 对话与结构化结果卡片，共享原生搜索 API。
- [ ] Connector SDK、source policy registry、mock provider；只有授权完成后启用真实 API。
- [ ] 来源归属、链接、时效性、混合搜索、去重、拒绝及无结果逻辑。
- [ ] AI 起草邀请，用户确认才发布；不得擅自发送第三方消息。

### P1 — Community Growth

- [ ] 创作者授权导入、删除同步、合作社区接入；先验证一个来源的完整生命周期。
- [ ] 私信与反骚扰机制、通知；完成安全审查再启用。
- [ ] 入会申请、文档版本、审批和 Member Centre（等待组织与章程确认）。

### P2 — Scale

- [ ] 授权 Bot、更多来源、成本优化、缓存与异步索引、运营分析。
- [ ] 独立治理功能及多租户 SaaS 能力，按真实需求逐步交付。

### 最低验收测试

1. 同一原生帖子可在两个 UI 检索到，权限一致。
2. 外部结果必须有来源和有效授权；未授权或撤销的 provider 无法被调用。
3. 无结果时 AI 不捏造信息；不经用户确认不能发帖。
4. 删除/限制的内容不再出现在 Feed、搜索、缓存或 AI 检索中。
5. 不同组织及权限角色之间无越权访问；敏感数据不进入公开索引。
6. 入会申请未获有权审批时不能显示为正式成员。
7. 举报、审核、申诉和审计链路可测试；非法商业招揽不得作为推荐结果。
8. CI 通过 lint、typecheck、unit、integration 及关键 e2e 测试。

## 12. Claude Code 工作指令

1. 先检查仓库状态与已有配置，不覆盖现有工作。若没有仓库内容，按上述建议栈初始化。
2. 输出简短实施计划与待确认决策，随后执行 P0；不要因为非关键细节反复停工。
3. 每个阶段保持可运行、可测试；新增依赖、schema 变更和架构决策记录在 `docs/adr/`。
4. 不把本文的候选方案视作已经获得外部许可；真实 API、支付、正式合作社入会及成人垂直功能均需要相应批准，使用 feature flags 默认关闭。
5. 没有密钥或授权时使用 mock，不伪造集成成功，不绕过平台限制。
6. 不擅自部署生产环境、购买服务、发送外部消息或执行破坏性操作。
7. 每次交付列出完成项、测试结果、未完成项和已知风险；维护 README、`.env.example`、迁移及复现命令。
8. 优先实现用户价值与安全的最小闭环，而非一次性建设全部路线图。

## 13. 待确认事项与参考入口

- A 的注册地、合作社类别、是否非营利、章程及成员审批流程；B 的法人及知识产权安排。
- 是否已存在 Circle 代码仓库、云平台、模型供应商、设计资产及预算。
- 具体外部来源的许可、合同及接口可用性；小红书授权渠道尚未确定。
- 成人创作者垂直业务是否立项（默认不实施）。
- 参考入口（启动前复核最新版本，不构成法律意见）：Ontario Co-operative Corporations Act https://www.ontario.ca/laws/statute/90c35 ；Electronic Commerce Act https://www.ontario.ca/laws/statute/00e17 ；加拿大隐私专员 https://www.priv.gc.ca/ ；CoSocial https://join.cosocial.ca/ ；CoopCycle https://coopcycle.org/en/ 。

**交付目标：先做出一个安全、真实、有用的 GTA 社区发现产品，让 AI 在原生用户有限时依然能创造价值，再逐步形成由成员驱动的社区生态。**

## 14. 当前实现状态（工程维护）

- 进度、测试结果与已知风险：`docs/TASKS.md`；路线图：`docs/ROADMAP.md`；架构决策：`docs/adr/`；外部来源登记：`docs/source-register.md`。
- 关键约定：所有列表/检索必须经过 `src/domain/posts.ts#listableFilter`；外部来源只能经 `src/connectors/gateway.ts`；新增 schema 后运行 `pnpm db:generate` 并提交 `drizzle/` 迁移；修改前后运行 `pnpm ci`。
- Next.js 16 有破坏性变更，编写路由代码前先查阅 `node_modules/next/dist/docs/`（见 `AGENTS.md`）。
