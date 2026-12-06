# ADR-0013 并行 Agent 团队的开发方式

- 状态：Accepted（2026-12-06）
- 背景：负责人开启全自动模式，要求通过 Agent Teams 提速。
- 决策：
  - 主线程先统一做所有共享 schema 变更与迁移（`drizzle/0001_sprint2.sql`），并提供扩展点：`notify()`、`assertWithinLimits()`、`src/lib/i18n/features/*` 独立字典、功能内 `actions.ts`。
  - 每个团队在独立 git worktree / 分支工作，禁止修改 schema、迁移、核心字典、`app/actions.ts`；共享文件只允许最小局部改动。只有 e2e 团队可改依赖。
  - 主线程负责合并、冲突处理、全量测试与文档。
- 后果：5 个分支合并时只出现 1 处重复 import 冲突。代价是每个 worktree 都要单独执行 `pnpm install`，在本机并行安装很慢（团队改用主仓 node_modules 运行检查）。下次可让 worktree 复用主仓依赖，或减少并行安装数。
