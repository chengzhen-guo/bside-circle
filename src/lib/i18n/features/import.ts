import { defineFeatureDict } from "../feature";

const zh = {
  title: "创作者授权导入",
  intro:
    "把你自己在小红书、Instagram、公众号等平台发布的笔记带到 Circle。Circle 不会抓取或访问该链接，只作为“原文链接”展示；请自行粘贴你本人的文字。",
  url: "你本人笔记的链接（https）",
  postTitle: "标题（可选）",
  text: "笔记正文（请粘贴你本人的文字）",
  suggest: "生成预览",
  previewTitle: "预览与编辑 — 确认前不会发布",
  aiNote: "AI 建议了频道、标签、地区和摘要，你可以修改。",
  summary: "AI 摘要",
  platform: "来源平台",
  consent:
    "我确认这是我本人的原创内容，并授权 B-Side Circle 转载展示；我可以随时撤回授权，撤回后帖子将被删除。",
  publish: "确认并发布",
  back: "返回修改",
  mine: "我的导入",
  none: "还没有导入记录。",
  withdraw: "撤回授权并删除",
  withdrawn: "已撤回",
  published: "已发布",
  withdrawnOk: "已撤回授权，帖子已从社区、搜索和 Circle AI 中移除。",
  provenance: "创作者授权导入",
  originalLink: "原文链接",
  removalLink: "非本人内容？申请移除外部内容",
  errors: {
    url: "链接无效：仅支持公开的 https 链接。",
    consent_required: "请勾选授权声明后再发布。",
    rate_limited: "操作过于频繁，请稍后再试。",
    invalid: "内容不符合要求，请检查后重试。",
  } as Record<string, string>,
  removal: {
    title: "申请移除外部内容",
    intro:
      "如果你是外部内容的作者或权利人，可以请求 Circle 停止展示来自其他平台的内容。无需登录。我们会人工审核并清除相关缓存。",
    source: "来源（例如 xiaohongshu、eventbrite）",
    url: "内容原文链接（https）",
    email: "联系邮箱（可选，仅用于处理此请求）",
    submit: "提交移除请求",
    thanks: "已收到你的请求，我们会尽快处理。",
    adminTitle: "外部内容移除请求",
    adminNone: "暂无待处理的移除请求。",
    done: "已处理（清除缓存）",
    reject: "驳回",
  },
};

export const importDict = defineFeatureDict<typeof zh>({
  "zh-CN": zh,
  "en-CA": {
    title: "Creator-authorized import",
    intro:
      "Bring a note you published yourself on Xiaohongshu, Instagram, WeChat, etc. to Circle. Circle never fetches or visits the link — it is only shown as the original link. Please paste your own text.",
    url: "Link to your own note (https)",
    postTitle: "Title (optional)",
    text: "Note text (paste your own words)",
    suggest: "Generate preview",
    previewTitle: "Preview & edit — nothing is published until you confirm",
    aiNote: "AI suggested a channel, tags, area and summary. Edit freely.",
    summary: "AI summary",
    platform: "Source platform",
    consent:
      "I confirm this is my own original content and I authorize B-Side Circle to republish it. I can withdraw anytime, and the post will then be deleted.",
    publish: "Confirm & publish",
    back: "Back",
    mine: "My imports",
    none: "No imports yet.",
    withdraw: "Withdraw & delete",
    withdrawn: "Withdrawn",
    published: "Published",
    withdrawnOk: "Authorization withdrawn. The post was removed from the feed, search and Circle AI.",
    provenance: "Creator-authorized import",
    originalLink: "Original link",
    removalLink: "Not your content? Request removal of external content",
    errors: {
      url: "Invalid link: only public https links are accepted.",
      consent_required: "Please tick the authorization statement first.",
      rate_limited: "Too many requests. Please try again later.",
      invalid: "Please check the content and try again.",
    },
    removal: {
      title: "Request removal of external content",
      intro:
        "If you authored or own external content shown on Circle, you can ask us to stop showing it. No login needed. Requests are reviewed by a person and cached copies are purged.",
      source: "Source (e.g. xiaohongshu, eventbrite)",
      url: "Original link (https)",
      email: "Contact email (optional, used only for this request)",
      submit: "Submit removal request",
      thanks: "Request received. We will process it soon.",
      adminTitle: "External content removal requests",
      adminNone: "No open removal requests.",
      done: "Done (purge cache)",
      reject: "Reject",
    },
  },
});

export function importErrorText(d: ReturnType<typeof importDict>, code: string | undefined | null): string | null {
  if (!code) return null;
  const key = code.includes(":") ? code.split(":")[1] : code;
  return d.errors[key] ?? d.errors[code.split(":")[0]] ?? d.errors.invalid;
}
