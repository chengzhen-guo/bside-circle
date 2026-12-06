import { INTERESTS, parseIntent } from "./intent";
import { getModelAdapter, completeWithFallback, MockModelAdapter } from "./model";
import { torontoDayStart } from "@/src/lib/time";
import type { Channel } from "@/src/db/schema";

export interface InvitationDraft {
  channel: Channel;
  title: string;
  body: string;
  city: string | null;
  tags: string[];
  eventStartsAt: string | null;
  /** Always true: drafts are never published without explicit user confirmation. */
  requiresConfirmation: true;
}

const TIME_ZH: Record<string, string> = {
  today: "今天", tonight: "今晚", tomorrow: "明天", this_weekend: "这周末", next_weekend: "下周末", this_week: "这周", next_week: "下周",
};
const TIME_EN: Record<string, string> = {
  today: "today", tonight: "tonight", tomorrow: "tomorrow", this_weekend: "this weekend", next_weekend: "next weekend", this_week: "this week", next_week: "next week",
};

/**
 * Draft Assistant: turns a discovery request into an editable, non-commercial invitation.
 * Returns a draft only — publishing goes through the normal createPost path after the user confirms.
 */
export async function draftInvitation(
  text: string,
  locale: "zh-CN" | "en-CA",
  now = new Date(),
): Promise<InvitationDraft> {
  const intent = parseIntent(text, now, locale);
  const zh = locale === "zh-CN";
  const what = intent.interests.length
    ? intent.interests.map((k) => (zh ? INTERESTS[k].zh : INTERESTS[k].en)).join(zh ? " / " : " / ")
    : zh
      ? "一起玩"
      : "a casual meetup";
  const where = intent.area ? (zh ? intent.area.zh : intent.area.en) : zh ? "GTA" : "the GTA";
  const when = intent.time ? (zh ? TIME_ZH[intent.time.label] : TIME_EN[intent.time.label]) : zh ? "最近" : "soon";

  const title = zh ? `【找搭子】${when}${where}${what}` : `Looking for ${what} buddies in ${where} ${when}`;
  const body = zh
    ? [
        `想${when}在${where}附近找几位朋友一起${what}，轻松交流，AA 或各自付费，非商业活动。`,
        "",
        "· 时间：（请填写具体时间）",
        "· 地点：（建议写公共场所的大致区域，不要公开精确住址）",
        "· 人数：（例如 3–6 人）",
        "· 适合：新手友好",
        "",
        "有兴趣的朋友请在评论区留言～",
      ].join("\n")
    : [
        `Hoping to find a few people for ${what} around ${where} ${when}. Casual, non-commercial, everyone covers their own costs.`,
        "",
        "· Time: (fill in)",
        "· Place: (a public spot / general area — no exact addresses)",
        "· Group size: (e.g. 3–6)",
        "· Level: beginner friendly",
        "",
        "Leave a comment if you're interested!",
      ].join("\n");

  // Optional model polish — mock adapter returns text unchanged; never adds facts.
  const polished = await completeWithFallback(getModelAdapter(), new MockModelAdapter(), {
    system: "Polish tone only. Do not add facts, prices, contact details or addresses.",
    user: body,
    maxOutputTokens: 400,
    timeoutMs: 3000,
  });

  const start = intent.time
    ? new Date(Math.max(intent.time.from.getTime(), torontoDayStart(intent.time.from, 0).getTime() + 14 * 3600_000))
    : null;

  return {
    channel: intent.channel === "side-projects" ? "side-projects" : "companions",
    title: title.slice(0, 120),
    body: polished.text,
    city: intent.area?.id ?? null,
    tags: intent.interests.map((k) => (zh ? INTERESTS[k].zh : INTERESTS[k].en)).slice(0, 5),
    eventStartsAt: start?.toISOString() ?? null,
    requiresConfirmation: true,
  };
}
