# ADR-0007 Synthetic fixtures 标注与隔离

- 状态：Accepted（2026-12-06）
- 决策：所有演示数据带 `is_synthetic = true`（帖子、用户、外部结果），UI 显示“示例 / Demo”徽章；是否展示由 `SHOW_SYNTHETIC_CONTENT` 控制（开发默认 true，生产默认 false）。种子用户使用 `example.invalid` 邮箱域。Mock connector 结果 `source = mock-events` 并带 synthetic 标记。
- 后果：测试内容不会混入真实公开社区，也不会冒充真实用户。
