/**
 * Automated content policy check.
 * Signals here never silently delete content: they either allow it or hold it
 * for human review (status = pending + moderation case). Keywords alone are not
 * treated as a final verdict (CLAUDE.md §9).
 */
export type PolicySignal =
  | "contact_info"
  | "precise_address"
  | "price_list"
  | "commercial_solicitation"
  | "illegal_transaction"
  | "minor_risk";

export interface PolicyResult {
  decision: "allow" | "review";
  signals: PolicySignal[];
  priority: "low" | "normal" | "urgent";
}

const RULES: { signal: PolicySignal; patterns: RegExp[] }[] = [
  {
    signal: "contact_info",
    patterns: [
      /(\+?1[\s-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/, // NA phone
      /[\w.+-]+@[\w-]+\.[\w.]+/, // email
      /(微信|vx|wx|v信|wechat|telegram|tg|whatsapp)\s*[:：号]?\s*[a-z0-9_-]{5,}/i,
    ],
  },
  {
    signal: "precise_address",
    patterns: [/\b\d{1,5}\s+[A-Za-z][A-Za-z\s]{1,30}\s(st|street|ave|avenue|rd|road|dr|drive|blvd|cres|crt|way)\b/i, /\b[A-Z]\d[A-Z]\s?\d[A-Z]\d\b/],
  },
  {
    signal: "price_list",
    patterns: [/(\$|cad|加币|刀|元)\s*\d{2,}.*(\/|每|per)\s*(h|hr|hour|小时|次|位|晚|night|session)/i, /价目表|price\s*list|全套|包夜|一条龙/i],
  },
  {
    signal: "commercial_solicitation",
    patterns: [/(私信|加我|dm\s*me|联系我).{0,8}(下单|预约|报价|价格|优惠|book)/i, /限时优惠|招代理|代购下单|接单|预约从速|book\s+now|limited\s+offer/i],
  },
  {
    signal: "illegal_transaction",
    patterns: [/(出售|收购|卖|buy|sell).{0,10}(枪|毒品|大麻糖|假证|身份证|银行卡|gun|fake\s*id|drugs)/i, /代开发票|洗钱|套现|fake\s+documents/i],
  },
  {
    signal: "minor_risk",
    patterns: [/(未成年|学生妹|萝莉|underage|minor|teen).{0,10}(约|陪|服务|date|meet)/i],
  },
];

export function checkContent(...parts: (string | null | undefined)[]): PolicyResult {
  const text = parts.filter(Boolean).join("\n");
  const signals = RULES.filter((r) => r.patterns.some((p) => p.test(text))).map((r) => r.signal);
  if (signals.length === 0) return { decision: "allow", signals, priority: "low" };
  const urgent = signals.includes("minor_risk") || signals.includes("illegal_transaction");
  return { decision: "review", signals, priority: urgent ? "urgent" : "normal" };
}

/** Signals that make an item ineligible for recommendation (discovery results). */
export function isRecommendable(result: PolicyResult): boolean {
  return result.decision === "allow";
}
