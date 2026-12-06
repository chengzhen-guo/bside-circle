# ADR-0003 自建会话认证（scrypt + 数据库会话）

- 状态：Accepted（2026-12-06）
- 背景：MVP 需要邮箱/密码注册登录；第三方 OAuth 尚未确定，且引入 Auth 库会增加 schema 约束。
- 决策：密码使用 Node `crypto.scrypt`（随机盐，常量时间比较）；会话令牌为 32 字节随机值，数据库只存 SHA-256 哈希；cookie `bsc_session` 为 httpOnly、SameSite=Lax、生产环境 Secure；会话 30 天过期。所有写操作在服务端校验会话与角色（RBAC）。Server Actions 自带 Origin 校验，提供 CSRF 防护。
- 后果：简单可控；后续可加 OAuth/Passkey 而不改变 `users`/`sessions` 结构。需自行实现限流（MVP 为内存级登录限流，P1 换 Redis）。
