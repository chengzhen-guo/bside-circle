/**
 * Model provider abstraction (ADR-0006). The MVP ships only the mock adapter;
 * a real adapter is enabled by FEATURE_REAL_MODEL once a provider and budget are approved.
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
}
export interface ModelResponse {
  text: string;
  costMicros: number;
  adapter: string;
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

export function getModelAdapter(): ModelAdapter {
  // No real provider is wired yet; see docs/ROADMAP.md P1.
  return new MockModelAdapter();
}
