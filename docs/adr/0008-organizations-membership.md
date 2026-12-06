# ADR-0008 组织 / 角色 / 入会模块（默认关闭）

- 状态：Accepted（2026-12-06）
- 决策：
  - `organizations`（type: `community_coop` | `tech_company` | `partner_community`）+ `organization_roles`（owner/admin/moderator/member/contractor）。平台级角色（`users.role`: user/moderator/admin）与组织角色分离。
  - B（tech_company）角色为 `contractor`，默认无内容处置权限，仅合同授权范围内访问（P1 落地数据访问策略）。
  - 入会：`membership_applications`（draft → pending_review → approved/rejected → withdrawn/terminated）与 `cooperative_members` 分离；只有存在 `membership_approvals` 记录且审批人具备组织授权角色时才创建正式成员。`FEATURE_MEMBERSHIP=false` 时 UI 隐藏、API 拒绝。
  - 普通账号封禁（`users.status`）与成员资格终止相互独立。
- 后果：满足验收 #5、#6；在章程与律师确认前不会对外宣称合作社成员身份。
