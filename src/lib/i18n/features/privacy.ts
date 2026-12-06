import { defineFeatureDict } from "../feature";

export const privacyDict = defineFeatureDict({
  "zh-CN": {
    title: "隐私与数据",
    link: "隐私与数据（导出 / 注销账户）",
    exportTitle: "导出我的数据",
    exportDesc:
      "下载一个 JSON 文件，包含你的账户信息、个人资料、帖子、评论、收藏、关注、你提交的举报（原因与状态）、创作者导入、通知及数据请求记录。不包含密码或会话凭证，也不包含其他用户的私人信息。",
    exportCta: "下载我的数据（JSON）",
    deleteTitle: "注销账户",
    deleteWarning:
      "此操作不可撤销。注销后：你的邮箱和密码将被清除，无法再登录；昵称将显示为“已注销用户”，简介、地区和兴趣将被清空；你的所有帖子和评论将被删除，并从 Feed、搜索和 Circle AI 中移除；你的会话、收藏、关注、点赞和通知将被删除。",
    deleteRetained: "为履行安全与法律义务，审核记录（含你提交或涉及你的举报）及审计日志将被保留，仅以匿名账户 ID 关联。",
    deleteConfirmLabel: "请输入你的用户名以确认：",
    deleteCta: "永久注销我的账户",
    mismatch: "输入的用户名不匹配，账户未注销。",
    rateLimited: "数据请求过于频繁，请稍后再试。",
  },
  "en-CA": {
    title: "Privacy & data",
    link: "Privacy & data (export / delete account)",
    exportTitle: "Export my data",
    exportDesc:
      "Download a JSON file with your account details, profile, posts, comments, bookmarks, follows, reports you filed (reason and status), creator imports, notifications and data requests. It never includes passwords or session credentials, or other users' private information.",
    exportCta: "Download my data (JSON)",
    deleteTitle: "Delete account",
    deleteWarning:
      "This cannot be undone. After deletion your email and password are erased and you can no longer log in; your name shows as \"Deleted user\" and your bio, area and interests are cleared; all your posts and comments are deleted and removed from the feed, search and Circle AI; your sessions, bookmarks, follows, likes and notifications are deleted.",
    deleteRetained:
      "To meet safety and legal obligations, moderation records (including reports you filed or that concern you) and audit logs are retained, linked only to an opaque account ID.",
    deleteConfirmLabel: "Type your handle to confirm:",
    deleteCta: "Permanently delete my account",
    mismatch: "The handle did not match. Your account was not deleted.",
    rateLimited: "Too many data requests. Please try again later.",
  },
});
