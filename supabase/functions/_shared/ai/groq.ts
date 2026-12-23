import { type AiProvider, AiProviderError } from "./provider.ts";

const timeoutMs = 30_000;

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export class GroqProvider implements AiProvider {
  private readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async complete(input: Parameters<AiProvider["complete"]>[0]) {
    let response: Response;
    let body;
    try {
      response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: input.model,
          messages: [
            { role: "system", content: input.system },
            { role: "user", content: input.user },
          ],
          max_completion_tokens: input.maxCompletionTokens,
          // Labelling needs little reasoning. Only the gpt-oss models accept these two.
          ...(input.model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low", include_reasoning: false } : {}),
          response_format: {
            type: "json_schema",
            json_schema: { name: "transaction_intelligence", strict: true, schema: input.schema },
          },
        }),
      });
      // An error page may not be JSON; a success that cannot be read is a failure.
      body = response.ok ? await response.json() : await response.json().catch(() => null);
    } catch (error) {
      // Timeout or network failure: treated like a provider outage.
      throw new AiProviderError(504, error instanceof Error ? error.name : null);
    }

    if (!response.ok) {
      // Only the code is kept: the message can quote the prompt.
      const code = body?.error?.code ?? body?.error?.type;
      const retryAfter = Number(response.headers.get("retry-after"));
      throw new AiProviderError(
        response.status,
        typeof code === "string" ? code : null,
        Number.isFinite(retryAfter) && retryAfter > 0 ? Math.ceil(retryAfter) : null,
      );
    }

    return {
      json: parseJson(body?.choices?.[0]?.message?.content),
      usage: {
        inputTokens: Number(body?.usage?.prompt_tokens ?? 0),
        outputTokens: Number(body?.usage?.completion_tokens ?? 0),
        cachedTokens: Number(body?.usage?.prompt_tokens_details?.cached_tokens ?? 0),
      },
    };
  }
}
