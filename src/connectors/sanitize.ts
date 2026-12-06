/**
 * Treat third-party content as untrusted data (prompt-injection, XSS, SSRF).
 */
const MAX_TITLE = 140;
const MAX_SUMMARY = 400;

/** Strip tags, control chars, collapse whitespace, cap length. */
export function cleanText(input: unknown, max: number): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export const cleanTitle = (s: unknown) => cleanText(s, MAX_TITLE);
export const cleanSummary = (s: unknown) => cleanText(s, MAX_SUMMARY);

const PRIVATE_HOST = [
  /^localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^0\./,
  /^\[?::1\]?$/,
  /^\[?f[cd][0-9a-f]{2}:/i,
  /^\[?fe80:/i,
];

/** Only https links to public hostnames are allowed as outbound "original" links or fetch targets. */
export function safeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  const host = u.hostname;
  if (PRIVATE_HOST.some((re) => re.test(host))) return null;
  if (/^\d+$/.test(host)) return null; // decimal-encoded IPs
  return u.toString();
}

/** Heuristic flag for instruction-like text inside external content (logged, never executed). */
export function looksLikeInjection(text: string): boolean {
  return /(ignore (all|previous|prior) (instructions|prompts)|system prompt|you are now|忽略(之前|以上)的?(指令|提示)|disregard the above)/i.test(text);
}
