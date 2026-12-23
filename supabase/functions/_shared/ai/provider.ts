export type AiUsage = {
  inputTokens: number;
  outputTokens: number;
  /** Part of inputTokens served from the provider's prompt cache. */
  cachedTokens: number;
};

export interface AiProvider {
  /** `json` is null when the reply was cut off or is not JSON; the tokens were still used. */
  complete(input: {
    model: string;
    system: string;
    user: string;
    schema: Record<string, unknown>;
    maxCompletionTokens: number;
  }): Promise<{ json: unknown; usage: AiUsage }>;
}

export class AiProviderError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly retryAfterSeconds: number | null;

  constructor(status: number, code: string | null = null, retryAfterSeconds: number | null = null) {
    super(`ai_provider_${status}`);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
