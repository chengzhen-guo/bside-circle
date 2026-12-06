export const zhCN = {
  brand: "B-Side Circle",
  tagline: "发现生活的另一面 · GTA 本地社区",
  nav: { classic: "社区", ai: "Circle AI", newPost: "发帖", search: "搜索", admin: "管理", login: "登录", register: "注册", logout: "退出", me: "我的主页", bookmarks: "收藏" },
  channels: {
    lifestyle: { name: "生活方式", desc: "日常、兴趣、文化" },
    companions: { name: "寻找搭子", desc: "非商业兴趣活动邀请" },
    connections: { name: "人际关系", desc: "自愿、非商业社交与交友" },
    showcase: { name: "个人展示", desc: "作品、技能、创意" },
    "side-projects": { name: "副业探索", desc: "合法创业构想、经验与合作交流" },
    discussion: { name: "自由讨论", desc: "社区及合法公共议题" },
  },
  feed: { latest: "最新动态", all: "全部", empty: "这里还没有内容。成为第一个发帖的人吧！", tryAi: "或者问问 Circle AI 附近有什么活动" },
  post: {
    title: "标题", body: "正文", channel: "频道", city: "地区（粗粒度，可选）", tags: "标签（逗号分隔）",
    eventStart: "活动开始时间（可选）", eventEnd: "活动结束时间（可选）", visibility: "可见范围",
    visPublic: "公开", visMembers: "仅登录用户", visPrivate: "仅自己",
    submit: "发布", comments: "评论", addComment: "写下你的评论…", commentSubmit: "发表评论",
    like: "赞", bookmark: "收藏", bookmarked: "已收藏", report: "举报", delete: "删除",
    pendingNotice: "该帖子正在等待人工审核，审核通过前仅你自己可见。",
    limitedNotice: "该帖子已被限制展示。",
    synthetic: "示例内容", by: "发布者", noComments: "还没有评论。",
    rules: "请勿发布广告招揽、价目表、交易撮合、私人联系方式或精确住址。违反社区规则的内容将被限制或删除。",
    deleted: "该内容已删除或不可见。",
  },
  report: {
    title: "举报", reason: "原因", details: "补充说明（可选）", submit: "提交举报", thanks: "感谢你的举报，我们会尽快人工复核。",
    reasons: {
      spam: "垃圾信息", commercial_solicitation: "商业招揽 / 广告", illegal_transaction: "违法交易", harassment: "骚扰",
      scam: "诈骗", exploitation: "剥削或胁迫", minor_safety: "未成年人安全", non_consensual_intimate: "未经同意的私密内容",
      privacy: "泄露隐私", copyright: "侵犯版权", other: "其他",
    },
  },
  auth: {
    email: "邮箱", password: "密码（至少 10 位）", handle: "用户名（字母数字下划线）", displayName: "昵称",
    loginTitle: "登录 B-Side Circle", registerTitle: "加入 B-Side Circle", loginCta: "登录", registerCta: "注册",
    noAccount: "还没有账户？", haveAccount: "已有账户？",
    consent: "我已阅读并同意社区规则与隐私说明。注册账户不代表成为合作社成员。",
    invalid: "邮箱或密码不正确", banned: "该账户已被限制使用", exists: "邮箱或用户名已被使用", rateLimited: "尝试次数过多，请稍后再试",
  },
  profile: { posts: "发布的帖子", joined: "加入于", follow: "关注", unfollow: "取消关注", edit: "编辑资料", bio: "简介", interests: "兴趣（逗号分隔）", save: "保存" },
  search: { placeholder: "搜索帖子、兴趣、地区…", results: "搜索结果", none: "没有找到相关帖子。" },
  ai: {
    title: "Circle AI", subtitle: "用自然语言发现 GTA 本地的活动、搭子与社区内容",
    placeholder: "例如：这周末万锦有没有喝茶或桌游的活动？", send: "发送",
    examples: ["这周末万锦有没有喝茶或桌游的活动？", "North York 有人一起打羽毛球吗", "想找多伦多的摄影爱好者", "Any hiking groups in Richmond Hill this weekend?"],
    understood: "我的理解", native: "Circle 社区帖子", external: "外部来源", source: "来源", verifiedAt: "核实于", openOriginal: "查看原文",
    nativeBadge: "Circle 原生", externalBadge: "外部结果", externalNote: "外部作者不是 Circle 成员。信息以原文为准，请自行核实。",
    noResults: "没有找到符合条件的内容。我不会编造结果。", draftOffer: "要不要我帮你起草一个活动邀请？发布前你可以完整预览和修改。",
    draftCta: "帮我起草邀请", draftTitle: "邀请草稿（未发布）", draftConfirm: "确认并发布到社区", draftEdit: "在发帖页编辑",
    draftLoginRequired: "登录后才能发布。", refused: "以下来源未获授权，未被调用：", disclaimer: "AI 只整理已检索到的结果，不会代你发帖、私信或联系任何人。",
    thinking: "正在检索…",
  },
  admin: {
    title: "管理后台", reports: "待处理举报", cases: "审核队列", sources: "来源授权策略", audit: "审计日志",
    approve: "通过", limit: "限制展示", remove: "删除", dismiss: "驳回举报", restore: "恢复", suspend: "暂停账户", ban: "封禁账户",
    noReports: "没有待处理事项。", status: "状态", uses: "允许用途", revoke: "撤销授权", forbidden: "你没有访问权限。",
  },
  common: { back: "返回", save: "保存", cancel: "取消", loading: "加载中…", optional: "可选", error: "出错了，请稍后再试", loginRequired: "请先登录", switchLang: "English" },
};

type Widen<T> = T extends string ? string : T extends readonly (infer U)[] ? Widen<U>[] : { [K in keyof T]: Widen<T[K]> };
export type Dict = Widen<typeof zhCN>;
