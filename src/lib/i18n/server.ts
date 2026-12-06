import "server-only";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, dict, isLocale, LOCALE_COOKIE, type Locale } from ".";

export async function getLocale(): Promise<Locale> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

export async function getDict() {
  const locale = await getLocale();
  return { locale, t: dict(locale) };
}
