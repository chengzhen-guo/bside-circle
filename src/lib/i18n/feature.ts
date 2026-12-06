/**
 * Feature-scoped dictionaries. New features add their own file
 * (e.g. src/lib/i18n/features/import.ts) exporting `defineFeatureDict({...})`
 * instead of editing the core zh-CN / en-CA files — keeps parallel work conflict-free.
 */
import type { Locale } from ".";

export function defineFeatureDict<T extends Record<string, unknown>>(d: { "zh-CN": T; "en-CA": T }) {
  return (locale: Locale): T => d[locale];
}
