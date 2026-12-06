# ADR-0001 模块化单体：Next.js App Router + TypeScript

- 状态：Accepted（2026-12-06）
- 背景：仓库为空；CLAUDE.md 建议 Next.js + TS、响应式 Web/PWA、先模块化单体。
- 决策：使用 Next.js 16 App Router + React 19 + TypeScript + Tailwind CSS 4，pnpm 管理依赖。业务逻辑全部放在 `src/`（框架无关的服务层），`app/` 只做路由和呈现。Classic UI 与 Circle AI UI 共用同一服务层与 `app/api` 路由。
- 后果：两套 UI 天然权限一致；未来抽出服务或 SaaS 化时只需迁移 `src/`。不引入微服务和独立 Agent 部署。
