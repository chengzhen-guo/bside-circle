import { findArea, type Area } from "@/src/lib/geo";
import { torontoDayStart, torontoWeekday } from "@/src/lib/time";
import type { Channel } from "@/src/db/schema";

/** Interest lexicon: id → synonyms (zh + en). Used for query expansion. */
export const INTERESTS: Record<string, { zh: string; en: string; terms: string[] }> = {
  tea: { zh: "喝茶", en: "tea", terms: ["喝茶", "茶", "茶友", "茶会", "tea"] },
  boardgames: { zh: "桌游", en: "board games", terms: ["桌游", "狼人杀", "剧本杀", "boardgames", "board game", "board games", "boardgame"] },
  badminton: { zh: "羽毛球", en: "badminton", terms: ["羽毛球", "badminton"] },
  hiking: { zh: "徒步", en: "hiking", terms: ["徒步", "爬山", "远足", "hiking", "hike", "trail"] },
  photography: { zh: "摄影", en: "photography", terms: ["摄影", "拍照", "街拍", "photography", "photo", "camera"] },
  drinks: { zh: "小酌", en: "drinks", terms: ["喝酒", "酒搭子", "小酌", "精酿", "drinks", "beer", "wine", "cocktail"] },
  food: { zh: "美食", en: "food", terms: ["饭搭子", "吃饭", "美食", "火锅", "brunch", "dinner", "food", "restaurant"] },
  sports: { zh: "运动", en: "sports", terms: ["运动", "篮球", "足球", "网球", "健身", "basketball", "soccer", "tennis", "gym", "sports"] },
  travel: { zh: "旅行", en: "travel", terms: ["旅行", "旅游", "自驾", "travel", "trip", "road trip"] },
  music: { zh: "音乐", en: "music", terms: ["音乐", "唱歌", "k歌", "乐队", "music", "karaoke", "band"] },
  reading: { zh: "读书", en: "reading", terms: ["读书", "书友", "读书会", "book club", "reading", "books"] },
  sideProjects: { zh: "副业", en: "side projects", terms: ["副业", "创业", "side project", "side projects", "startup", "indie"] },
  tech: { zh: "科技", en: "tech", terms: ["编程", "程序员", "ai", "coding", "tech", "developer"] },
  art: { zh: "艺术", en: "art", terms: ["画画", "手工", "艺术", "展览", "art", "craft", "painting", "exhibition"] },
};

const COMPANION_CUES = /(搭子|一起|找人|约|有人|组队|partner|buddy|anyone|join|together|meetup|group)/i;
const SHOWCASE_CUES = /(作品|作品集|展示|portfolio|showcase)/i;
const SIDE_CUES = /(副业|创业|side project|startup)/i;

export interface TimeWindow {
  label: "today" | "tonight" | "tomorrow" | "this_weekend" | "next_weekend" | "this_week" | "next_week";
  from: Date;
  to: Date;
}

export interface Intent {
  raw: string;
  locale: "zh-CN" | "en-CA";
  area?: Area;
  time?: TimeWindow;
  interests: string[];
  expansions: string[];
  channel?: Channel;
  wantsCompanions: boolean;
}

export function parseTime(text: string, now: Date): TimeWindow | undefined {
  const t = text.toLowerCase();
  const day = (n: number) => torontoDayStart(now, n);
  const wd = torontoWeekday(now); // 0 Sun … 6 Sat
  const toSat = wd === 0 ? -1 : 6 - wd;
  const weekend = (offsetWeeks: number): [Date, Date] => {
    if (wd === 0 && offsetWeeks === 0) {
      // Sunday: "this weekend" = rest of today plus the coming weekend (product decision, see ADR-0006).
      return [now, new Date(day(7).getTime() + 86_400_000 - 1)];
    }
    const sat = toSat + offsetWeeks * 7 + (wd === 0 ? 7 : 0);
    const from = offsetWeeks === 0 && wd === 6 ? now : day(sat);
    return [from, new Date(day(sat + 2).getTime() - 1)];
  };
  if (/下周末|next weekend/.test(t)) {
    const [from, to] = weekend(1);
    return { label: "next_weekend", from, to };
  }
  if (/(这|本|这个)?周末|weekend|礼拜六|星期六|周六|saturday|周日|星期天|sunday/.test(t)) {
    const [from, to] = weekend(0);
    return { label: "this_weekend", from, to };
  }
  if (/今晚|tonight/.test(t)) return { label: "tonight", from: new Date(day(0).getTime() + 17 * 3600_000), to: new Date(day(1).getTime() - 1) };
  if (/明天|tomorrow/.test(t)) return { label: "tomorrow", from: day(1), to: new Date(day(2).getTime() - 1) };
  if (/今天|today/.test(t)) return { label: "today", from: now, to: new Date(day(1).getTime() - 1) };
  if (/下周|next week/.test(t)) {
    const toMon = ((8 - wd) % 7) || 7;
    return { label: "next_week", from: day(toMon), to: new Date(day(toMon + 7).getTime() - 1) };
  }
  if (/(这|本)周|this week/.test(t)) {
    const toMon = ((8 - wd) % 7) || 7;
    return { label: "this_week", from: now, to: new Date(day(toMon).getTime() - 1) };
  }
  return undefined;
}

/** Deterministic intent extraction (ADR-0006). No model call. */
export function parseIntent(raw: string, now: Date, locale: "zh-CN" | "en-CA"): Intent {
  const text = raw.trim().slice(0, 500);
  const lower = text.toLowerCase();
  const interests = Object.entries(INTERESTS)
    .filter(([, v]) => v.terms.some((term) => lower.includes(term.toLowerCase())))
    .map(([k]) => k);
  const expansions = [...new Set(interests.flatMap((k) => INTERESTS[k].terms))];
  const wantsCompanions = COMPANION_CUES.test(text);
  let channel: Channel | undefined;
  if (SIDE_CUES.test(text)) channel = "side-projects";
  else if (SHOWCASE_CUES.test(text)) channel = "showcase";
  return {
    raw: text,
    locale,
    area: findArea(text),
    time: parseTime(text, now),
    interests,
    expansions,
    channel,
    wantsCompanions,
  };
}
