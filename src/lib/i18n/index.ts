import { enCA } from "./en-CA";
import { zhCN, type Dict } from "./zh-CN";

export type Locale = "zh-CN" | "en-CA";
export const LOCALES: Locale[] = ["zh-CN", "en-CA"];
export const DEFAULT_LOCALE: Locale = "zh-CN";
export const LOCALE_COOKIE = "bsc_locale";
export type { Dict };

export function isLocale(v: unknown): v is Locale {
  return v === "zh-CN" || v === "en-CA";
}

export function dict(locale: Locale): Dict {
  return locale === "en-CA" ? enCA : zhCN;
}
