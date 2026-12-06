/** Timezone helpers anchored to America/Toronto (GTA). */
export const TZ = "America/Toronto";

function parts(d: Date) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(d);
  const get = (t: string) => f.find((p) => p.type === t)?.value ?? "";
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { y: +get("year"), m: +get("month"), d: +get("day"), h: +get("hour"), min: +get("minute"), s: +get("second"), wd };
}

/** Offset (ms) of Toronto local time from UTC at instant `d`. */
function offsetMs(d: Date) {
  const p = parts(d);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
  return asUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/** UTC instant of local midnight, `addDays` days after the local date of `now`. */
export function torontoDayStart(now: Date, addDays = 0): Date {
  const p = parts(now);
  const guess = new Date(Date.UTC(p.y, p.m - 1, p.d + addDays, 0, 0, 0));
  // Two passes handle DST transitions.
  let t = guess.getTime() - offsetMs(guess);
  t = guess.getTime() - offsetMs(new Date(t));
  return new Date(t);
}

/** Day of week in Toronto (0 = Sunday). */
export function torontoWeekday(now: Date) {
  return parts(now).wd;
}

export function formatLocal(d: Date | string | null | undefined, locale: string) {
  if (!d) return "";
  return new Intl.DateTimeFormat(locale, {
    timeZone: TZ,
    month: "short",
    day: "numeric",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(d));
}

/** Parse "YYYY-MM-DDTHH:mm" as America/Toronto wall-clock time → UTC Date. */
export function fromTorontoLocal(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v);
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let t = guess - offsetMs(new Date(guess));
  t = guess - offsetMs(new Date(t));
  return new Date(t);
}

/** UTC Date → "YYYY-MM-DDTHH:mm" in Toronto wall-clock (for datetime-local inputs). */
export function toTorontoLocalInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  const p = parts(new Date(d));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.min)}`;
}
