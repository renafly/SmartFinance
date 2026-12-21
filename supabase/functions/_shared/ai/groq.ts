import type { AiProvider } from "./provider.ts";

export class GroqProvider implements AiProvider {
  constructor(private readonly apiKey: string) {}

  async complete(input: {
    model: string;
    system: string;
    user: string;
    schema: Record<string, unknown>;
    maxCompletionTokens?: number;
  }) {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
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
        max_completion_tokens: input.maxCompletionTokens ?? 4096,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "transaction_intelligence",
            strict: true,
            schema: input.schema,
          },
        },
      }),
    });

    if (!response.ok) {
      const error = new Error(`groq_${response.status}`);
      (error as Error & { status: number }).status = response.status;
      throw error;
    }

    const body = await response.json();
    const content = body?.choices?.[0]?.message?.content;
    if (typeof content !== "string") throw new Error("invalid_provider_response");

    return {
      json: JSON.parse(content),
      usage: {
        inputTokens: Number(body?.usage?.prompt_tokens ?? 0),
        outputTokens: Number(body?.usage?.completion_tokens ?? 0),
      },
    };
  }
}
