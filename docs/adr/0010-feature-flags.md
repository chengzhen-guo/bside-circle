# ADR-0010 环境变量 Feature Flags，默认安全关闭

- 状态：Accepted（2026-12-06）
- 决策：`src/lib/flags.ts` 集中读取：`FEATURE_EXTERNAL_CONNECTORS`、`FEATURE_MEMBERSHIP`、`FEATURE_DIRECT_MESSAGES`、`FEATURE_REAL_MODEL`、`SHOW_SYNTHETIC_CONTENT`。除开发环境展示 synthetic 外，均默认 false。付费曝光、支付、成人内容不存在代码路径，不设 flag。
- 后果：未授权能力无法被意外开启到生产；开关变化需改环境变量并重启。
