# B-Side Circle

AI-native 本地社区发现平台（GTA 海外华人优先，中文优先 / English supported）。
产品与工程基线见 [`CLAUDE.md`](./CLAUDE.md)，路线图见 [`docs/ROADMAP.md`](./docs/ROADMAP.md)，进度与测试结果见 [`docs/TASKS.md`](./docs/TASKS.md)，架构决策见 [`docs/adr/`](./docs/adr/)。

> 状态：P0 MVP（本地可运行）。所有外部来源均未获授权，仅启用 synthetic Mock Provider；合作社入会模块默认关闭；未部署任何生产环境。

## 快速开始

需要 Node 24+ 与 pnpm 10+。默认使用嵌入式 PGlite（WASM Postgres + pgvector），无需 Docker。

```bash
pnpm install
cp .env.example .env.local     # 设置 SEED_ADMIN_PASSWORD（≥10 位，仅本地）
pnpm dev                       # http://localhost:3000
```

首次启动会自动执行迁移，并在开发环境写入带“示例”标注的 synthetic 用户与帖子。
本地管理员：`admin@example.invalid` / `.env.local` 中的 `SEED_ADMIN_PASSWORD`。

| 命令 | 作用 |
|---|---|
| `pnpm dev` | 开发服务器 |
| `pnpm build && pnpm start` | 生产构建 |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | 质量检查（`pnpm ci` 一次执行） |
| `pnpm test:e2e` | Playwright 关键流程 e2e（首次需 `pnpm exec playwright install chromium`；自动在 3200 端口启动 dev server，使用全新的 `.data/e2e` PGlite 与合成数据） |
| `pnpm db:generate` | 修改 `src/db/schema.ts` 后生成新的 SQL 迁移到 `drizzle/` |
| `pnpm db:reset` | 删除本地 PGlite 数据（下次 `pnpm dev` 重新迁移与播种） |
| `pnpm jobs:purge-external` | 清理过期 / 撤销来源的外部缓存（部署时用 cron） |

### 使用真实 PostgreSQL

```bash
docker compose up -d
# .env.local
DATABASE_URL=postgres://circle:circle_local_only@localhost:5432/circle
```

连接真实数据库时自动迁移（`DB_AUTO_MIGRATE=false` 可关闭），不会写入演示数据。

## 结构

```text
app/                 路由：Classic（/、/c、/p、/u、/new、/search）、Circle AI（/ai）、account、admin、api
components/          共享 UI（PostCard、AiChat、ReportForm…）
src/db/              Drizzle schema、客户端（PGlite / node-postgres）、种子数据
src/domain/          账户、帖子、评论、点赞、收藏、关注、可见性规则
src/search/          分词、Embedding 抽象、混合检索、排序
src/ai/              意图解析、模型适配器、discover 管线、邀请起草
src/connectors/      Connector SDK、Gateway（授权强制）、Mock Provider、fixtures
src/safety/          内容策略检查、举报、审核、申诉、审计
src/governance/      组织角色、合作社入会（flag 默认关闭）
src/lib/             i18n、flags、session、时间/地区、限流
drizzle/             SQL 迁移
tests/               unit + integration（PGlite 内存库，覆盖 8 条最低验收标准）
docs/                路线图、任务进度、ADR、来源登记
```

## Feature flags

| 变量 | 默认 | 说明 |
|---|---|---|
| `FEATURE_EXTERNAL_CONNECTORS` | false | 关闭时 Gateway 拒绝全部外部来源；打开后仍需 `source_policies` 为 approved |
| `FEATURE_MEMBERSHIP` | false | 合作社入会模块（等待章程与律师确认） |
| `FEATURE_DIRECT_MESSAGES` | false | 私信（P1，未实现） |
| `FEATURE_REAL_MODEL` | false | 真实模型（Anthropic 适配器；还需 `ANTHROPIC_API_KEY`，受全局/单用户日预算约束，只做意图补全与起草润色） |
| `SHOW_SYNTHETIC_CONTENT` | 开发 true / 生产 false | 是否显示 synthetic 演示内容 |

## 安全与合规要点

- 外部内容一律视为不可信数据：剥离标记、限长、注入检测、仅 https 公网链接（SSRF 防护）。
- 不提供广告位、价目表、订单、支付或佣金功能；疑似招揽、联系方式、精确地址的内容进入人工审核。
- AI 只整理检索结果，不会编造条目、不会代用户发帖或联系任何人；邀请草稿必须由用户确认后发布。
- 会话令牌只存哈希；密码使用 scrypt；所有权限在服务端校验；管理操作写入审计日志。
