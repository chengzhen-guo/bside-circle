import { flags } from "@/src/lib/flags";
import { AnthropicAdapter, DEFAULT_MODEL } from "./adapters/anthropic";

/**
 * Model provider abstraction (ADR-0006). The mock adapter is the default; the Anthropic
 * adapter is used only when FEATURE_REAL_MODEL is on AND ANTHROPIC_API_KEY is set.
 * Adapters are text-in/text-out helpers: they never get tools that publish, message or
 * change authorization state.
 */
export interface ModelRequest {
  system: string;
  /** Untrusted third-party text must be passed in `data`, never concatenated into `system`. */
  user: string;
  data?: string;
  maxOutputTokens: number;
  timeoutMs: number;
  /** Optional JSON schema for structured output; the caller still validates with zod. */
  jsonSchema?: Record<string, unknown>;
}
export interface ModelResponse {
  text: string;
  costMicros: number;
  adapter: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
}
export interface ModelAdapter {
  readonly id: string;
  complete(req: ModelRequest): Promise<ModelResponse>;
}

/** Deterministic: echoes the user text. Lets the pipeline run without any provider. */
export class MockModelAdapter implements ModelAdapter {
  readonly id = "mock";
  async complete(req: ModelRequest): Promise<ModelResponse> {
    return { text: req.user, costMicros: 0, adapter: this.id };
  }
}

/** Enforce a timeout and a fallback around any adapter. */
export async function completeWithFallback(
  primary: ModelAdapter,
  fallback: ModelAdapter,
  req: ModelRequest,
): Promise<ModelResponse> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      primary.complete(req),
      new Promise<never>((_, rej) => {
        timer = setTimeout(() => rej(new Error("model_timeout")), req.timeoutMs);
      }),
    ]);
  } catch {
    return fallback.complete(req);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Real adapter only when the flag is on and a key is present; otherwise the deterministic mock. */
export function getModelAdapter(): ModelAdapter {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (flags.realModel && apiKey) {
    return new AnthropicAdapter({ apiKey, model: process.env.CIRCLE_MODEL || DEFAULT_MODEL });
  }
  return new MockModelAdapter();
}

export function isRealAdapter(a: ModelAdapter): boolean {
  return a.id !== "mock";
}
