import { EMBEDDING_DIM } from "@/src/db/schema";
import { tokenize } from "./tokenize";

/** Pluggable embedding provider (ADR-0004). */
export interface Embedder {
  readonly id: string;
  readonly dim: number;
  embed(text: string): Promise<number[]>;
}

/** FNV-1a 32-bit. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Deterministic feature-hashing embedder. No network, no model — a stand-in
 * that gives lexical-semantic overlap until a real embedding model is approved.
 */
export class HashingEmbedder implements Embedder {
  readonly id = "hashing-v1";
  constructor(readonly dim = EMBEDDING_DIM) {}

  async embed(text: string): Promise<number[]> {
    const v = new Array<number>(this.dim).fill(0);
    for (const tok of tokenize(text)) {
      const h = fnv1a(tok);
      v[h % this.dim] += (h & 0x80000000) === 0 ? 1 : -1;
    }
    const norm = Math.hypot(...v);
    return norm === 0 ? v : v.map((x) => x / norm);
  }
}

let current: Embedder = new HashingEmbedder();
export const getEmbedder = () => current;
export const setEmbedder = (e: Embedder) => {
  current = e;
};

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
