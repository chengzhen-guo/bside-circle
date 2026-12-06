# B-Side Circle — 开发路线图 / Roadmap

> 基线来源：根目录 `CLAUDE.md`（产品与工程启动说明）。本路线图是工程执行计划，不构成法律意见或商业决策。
> 进度与测试结果见 [`TASKS.md`](./TASKS.md)；架构决策见 [`adr/`](./adr/)。

## 0. 环境检查结论（2026-12-06）

| 项 | 状态 | 影响 |
|---|---|---|
| 本地目录 | 空目录，非 git 仓库 | 按建议栈新建项目 |
| 远程仓库 `github.com/chengzhen-guo/bside-circle` | 存在、无任何提交 | 本地初始化后作为 `origin`，推送需用户确认 |
| Node / pnpm | Node 24、pnpm 10 | 使用 pnpm |
| Docker | 已安装，守护进程未运行 | 本地/测试默认使用 PGlite（嵌入式 Postgres），生产使用真实 PostgreSQL，见 ADR-0002 |
| psql / 本地 PostgreSQL | 无 | 同上 |
| `gh` CLI | 无 | CI 只提供 GitHub Actions 配置，不在本地触发 |
| 模型供应商密钥 | 无 | AI 默认使用确定性规则 + Mock 模型适配器，见 ADR-0006 |
| 外部数据源授权 | 无 | 全部 Connector 默认禁用，仅 Mock Provider + synthetic fixtures，见 ADR-0005 |

## 1. 架构总览（模块化单体）

```text
app/(classic)     Classic Circle：Feed、频道、搜索、帖子、个人主页、发帖
app/ai            Circle AI：自然语言发现、结果卡片、邀请起草
app/account       登录 / 注册 / 设置
app/admin         举报处置、来源策略、审计
app/api           两套 UI 共享的 HTTP API（search / discover / draft）
src/domain        users, posts, comments, reactions, organizations, membership
src/search        混合检索（关键词 + 向量）、排序、来源归属
src/ai            intent parser、query planner、model adapter、response builder、draft assistant
src/connectors    Connector SDK、source policy registry、gateway、mock provider
src/safety        内容策略检查、举报、审核、申诉、审计
src/governance    组织 / 角色 / 入会申请（feature flag 默认关闭）
src/db            Drizzle schema、迁移、客户端
src/lib           i18n、feature flags、auth/session、工具函数
tests/            unit / integration（PGlite 内存库）
```

两套 UI 只是不同的呈现层：所有读写都经过 `src/` 中同一套服务函数，从而保证“同一原生帖子在两个 UI 中权限一致”。

## 2. 阶段与里程碑

### P0-A Foundation / 原生社区（本轮开发）
- 项目脚手架、Drizzle 迁移、`.env.example`、README、CI
- 账户（注册/登录/登出，scrypt + 数据库会话）、个人主页
- 6 个频道、发帖、Feed、帖子详情、评论、点赞、收藏、举报
- 中英文界面（zh-CN 默认，en-CA 完整）
- 可见性、软删除、内容状态（active / limited / removed）
- 管理端：举报队列、内容处置、封禁、审计日志
- synthetic fixtures 明确标注，生产默认不展示

### P0-B Circle AI / Discovery（本轮开发）
- Intent Parser（地区 / 时间 / 兴趣 / 频道，中英双语，确定性规则）
- Query Planner → 原生搜索 + Connector Gateway
- Connector SDK、Source Policy Registry、Mock Provider（synthetic）
- Policy Gate：授权、用途、到期、内容安全、prompt-injection 隔离
- Ranker：相关性、地区、日期、来源可靠度、时效
- 结果卡片（来源、核实时间、原文链接、原生/外部区分）
- 无结果明确说明 + 邀请起草（预览 → 用户确认 → 发布）

### P1 Community Growth（下一阶段）
- 真实模型适配器（Anthropic 等），成本上限 / 超时 / fallback
- 创作者授权导入（粘贴本人笔记链接 + 自有素材）与删除同步
- 选定一个已授权外部来源，打通完整生命周期
- 私信 + 反骚扰、通知
- 入会申请、文档版本、审批（等待章程与律师确认）
- Playwright e2e、对象存储媒体上传

### P2 Scale
- 授权 Bot 网络、更多来源、缓存与异步索引、运营分析
- 多租户 SaaS（B 公司技术服务），独立治理功能

## 3. 待确认决策（不阻塞开发）

1. A/B 法律结构、合作社章程与入会审批流程 —— 代码中 membership 模块默认关闭。
2. 模型供应商与预算 —— 当前 Mock，接口已抽象。
3. 首个外部授权来源（Eventbrite / Meetup / Google Places / 小红书创作者导入）—— 当前 Mock。
4. 部署平台（Vercel + Neon / Supabase / 自建）—— 未部署。
5. 设计资产与品牌 —— 当前为中性占位样式。
6. 成人创作者垂直业务 —— 不实施，无相关代码。
