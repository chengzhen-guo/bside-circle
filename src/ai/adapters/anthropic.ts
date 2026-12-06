/**
 * Anthropic Messages API adapter (ADR-0006 update). Plain `fetch`, no SDK dependency.
 *
 * - API key comes only from `ANTHROPIC_API_KEY` and is never logged or echoed in errors.
 * - Model from `CIRCLE_MODEL` (default `claude-opus-5-5`).
 * - Per-call timeout via AbortController, bounded `max_tokens`.
 * - Optional structured output via `output_config.format` (JSON schema); callers validate with zod.
 * - Text-in/text-out only: no tools are ever declared, so the model cannot publish, message,
 *   or change authorization state.
 *
 * NOTE: written against the documented request shape; not yet exercised against the live API.
 */
import type { ZodType } from "zod";
import type { ModelAdapter, ModelRequest, ModelResponse } from "../model";

export const DEFAULT_MODEL = "claude-opus-5-5";
const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";

/**
 * USD per million tokens. Because 1 USD = 1e6 micros, cost in micros per token equals
 * the $/MTok figure, so costMicros = tokens × price. Unknown models use the most
 * expensive row so budgets fail safe.
 */
export const PRICING: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-fable-5-2": { input: 8, output: 40 },
};
const FALLBACK_PRICE = { input: 10, output: 50 };

export function priceFor(model: string) {
  return PRICING[model] ?? FALLBACK_PRICE;
}

export function costMicros(model: string, inputTokens: number, outputTokens: number): number {
  const p = priceFor(model);
  return Math.ceil(inputTokens * p.input + outputTokens * p.output);
}

/** Upper-bound estimate used for the pre-call budget check (≈2 chars/token is conservative for CJK). */
export function estimateMaxCostMicros(model: string, req: ModelRequest): number {
  const chars = req.system.length + req.user.length + (req.data?.length ?? 0) + (req.jsonSchema ? JSON.stringify(req.jsonSchema).length : 0);
  return costMicros(model, Math.ceil(chars / 2) + 50, req.maxOutputTokens);
}

export type ModelErrorKind = "timeout" | "http" | "network" | "refusal" | "truncated" | "invalid_output";
export class ModelError extends Error {
  constructor(
    readonly kind: ModelErrorKind,
    message: string,
    /** Usage already billed when the failure happened after a response (e.g. invalid output). */
    readonly usage?: { inputTokens: number; outputTokens: number; costMicros: number },
  ) {
    super(message);
    this.name = "ModelError";
  }
}

interface ApiUsage {
  input_tokens?: number;
  output_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
}
interface ApiResponse {
  model?: string;
  stop_reason?: string;
  content?: { type: string; text?: string }[];
  usage?: ApiUsage;
}

export class AnthropicAdapter implements ModelAdapter {
  readonly id = "anthropic";
  readonly model: string;
  readonly #apiKey: string;

  constructor(opts: { apiKey: string; model?: string }) {
    if (!opts.apiKey) throw new Error("AnthropicAdapter requires an API key");
    this.#apiKey = opts.apiKey;
    this.model = opts.model || DEFAULT_MODEL;
  }

  /** Builds the request body. Exported for tests (request shape). */
  buildBody(req: ModelRequest) {
    // User text and any third-party data are passed as data in the user turn, never in `system`.
    const content: { type: "text"; text: string }[] = [{ type: "text", text: req.user }];
    if (req.data) content.push({ type: "text", text: `<untrusted_data>\n${req.data}\n</untrusted_data>` });
    const outputConfig: Record<string, unknown> = { effort: "low" };
    if (req.jsonSchema) outputConfig.format = { type: "json_schema", schema: req.jsonSchema };
    return {
      model: this.model,
      max_tokens: req.maxOutputTokens,
      system: req.system,
      messages: [{ role: "user", content }],
      output_config: outputConfig,
    };
  }

  async complete(req: ModelRequest): Promise<ModelResponse> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), req.timeoutMs);
    let res: Response;
    try {
      res = await fetch(API_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": this.#apiKey,
          "anthropic-version": API_VERSION,
        },
        body: JSON.stringify(this.buildBody(req)),
        signal: ctrl.signal,
      });
    } catch (e) {
      clearTimeout(timer);
      if (ctrl.signal.aborted) throw new ModelError("timeout", "model_timeout");
      throw new ModelError("network", `model_network_error: ${(e as Error)?.name ?? "unknown"}`);
    }
    let json: ApiResponse;
    try {
      if (!res.ok) {
        // Do not include the response body: it is untrusted and may echo request data.
        throw new ModelError("http", `model_http_${res.status}`);
      }
      json = (await res.json()) as ApiResponse;
    } catch (e) {
      if (e instanceof ModelError) throw e;
      if (ctrl.signal.aborted) throw new ModelError("timeout", "model_timeout");
      throw new ModelError("invalid_output", "model_bad_json");
    } finally {
      clearTimeout(timer);
    }

    const u = json.usage ?? {};
    const inputTokens = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    const outputTokens = u.output_tokens ?? 0;
    const model = json.model || this.model;
    const usage = { inputTokens, outputTokens, costMicros: costMicros(model, inputTokens, outputTokens) };

    if (json.stop_reason === "refusal") throw new ModelError("refusal", "model_refusal", usage);
    if (json.stop_reason === "max_tokens") throw new ModelError("truncated", "model_truncated", usage);
    const text = (json.content ?? [])
      .filter((b) => b.type === "text" && typeof b.text === "string")
      .map((b) => b.text)
      .join("")
      .trim();
    if (!text) throw new ModelError("invalid_output", "model_empty", usage);
    return { text, adapter: this.id, model, ...usage };
  }
}

/** Parse + validate structured output. Throws ModelError("invalid_output") on any mismatch. */
export function parseStructured<T>(res: ModelResponse, schema: ZodType<T>): T {
  const usage = { inputTokens: res.inputTokens ?? 0, outputTokens: res.outputTokens ?? 0, costMicros: res.costMicros };
  let raw: unknown;
  try {
    raw = JSON.parse(res.text);
  } catch {
    throw new ModelError("invalid_output", "model_output_not_json", usage);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ModelError("invalid_output", "model_output_schema_mismatch", usage);
  return parsed.data;
}
