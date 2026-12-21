export type AiUsage = {
  inputTokens: number;
  outputTokens: number;
};

export interface AiProvider {
  complete(input: {
    model: string;
    system: string;
    user: string;
    schema: Record<string, unknown>;
    maxCompletionTokens?: number;
  }): Promise<{ json: unknown; usage: AiUsage }>;
}
