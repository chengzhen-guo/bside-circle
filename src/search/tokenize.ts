/**
 * Mixed Chinese/English tokenizer.
 * - Latin: lower-cased words (len ≥ 2), minus stopwords.
 * - CJK: character bigrams (plus single chars for 1-char runs).
 */
const STOP = new Set([
  "the", "a", "an", "and", "or", "in", "on", "at", "for", "to", "of", "is", "are", "any", "anyone",
  "this", "that", "with", "up", "me", "my", "i", "we", "you", "there", "near", "looking",
]);
const CJK_STOP = new Set(["有没", "没有", "有人", "一起", "什么", "哪里", "附近", "这周", "周末", "活动", "的"]);

const CJK = /[㐀-鿿]/;

export function tokenize(text: string): string[] {
  const out: string[] = [];
  const lower = text.toLowerCase();
  for (const w of lower.match(/[a-z0-9][a-z0-9'-]*/g) ?? []) {
    if (w.length >= 2 && !STOP.has(w)) out.push(w);
  }
  for (const run of lower.match(/[㐀-鿿]+/g) ?? []) {
    if (run.length === 1) out.push(run);
    for (let i = 0; i < run.length - 1; i++) {
      const bg = run.slice(i, i + 2);
      if (!CJK_STOP.has(bg)) out.push(bg);
    }
  }
  return out;
}

export function hasCjk(text: string) {
  return CJK.test(text);
}

/** Fraction of query tokens found in the document tokens (0..1). */
export function keywordScore(queryTokens: string[], docText: string): number {
  if (queryTokens.length === 0) return 0;
  const doc = new Set(tokenize(docText));
  const uniq = [...new Set(queryTokens)];
  const hit = uniq.filter((t) => doc.has(t)).length;
  return hit / uniq.length;
}
