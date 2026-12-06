# ADR-0002 Drizzle ORM + PostgreSQL；本地与测试使用 PGlite

- 状态：Accepted（2026-12-06）
- 背景：需要 PostgreSQL + pgvector；本机 Docker 守护进程未运行、无 psql。测试需快速、隔离、可在 CI 无服务依赖运行。
- 决策：
  - ORM 选 Drizzle（SQL 透明、迁移为纯 SQL 文件、轻量）。
  - `DATABASE_URL` 存在时使用 `node-postgres` 连接真实 PostgreSQL（生产、Docker Compose）。
  - 未设置时使用 `@electric-sql/pglite`（WASM 版 Postgres，带 pgvector 扩展），数据存于 `.data/pglite`；测试使用内存实例。
  - 同一套 `drizzle/` 迁移在两种驱动上执行。
  - 提供 `docker-compose.yml`（pgvector/pgvector 镜像）供需要真实数据库时使用。
- 后果：零依赖即可开发与测试；PGlite 为单连接，不适合生产或多进程。所有访问数据库的页面强制动态渲染，避免构建期打开数据库。
