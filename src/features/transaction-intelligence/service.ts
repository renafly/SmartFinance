import { supabase } from "@/shared/lib/supabase/client";

export type AiTask = "category" | "description";

export type AiCategory = {
  id: string;
  name: string;
  type: "income" | "expense";
};

export type AiEnrichmentItem = {
  id: string;
  title: string;
  direction: "income" | "expense";
  categoryId?: string | null;
  categoryResolved?: boolean;
  manualCategoryOverride?: boolean;
  genericTitle?: boolean;
  allowDescription?: boolean;
  /** Where the row lives: a saved transaction (default), a notification waiting for review, or nowhere yet. */
  source?: "transaction" | "candidate" | "ephemeral";
};

export type AiSuggestion = {
  transactionId: string;
  kind: "category" | "description";
  payload: Record<string, unknown>;
  confidence: "high" | "possible";
};

export type PreparedAiItem = {
  id: string;
  description: string;
  direction: "income" | "expense";
  tasks: AiTask[];
  candidateId?: string;
  ephemeral?: boolean;
};

export type PreparedAiRequest = {
  items: PreparedAiItem[];
  allowedKindsById: Map<string, Set<AiTask>>;
};

// Mirrors supabase/functions/_shared/ai/enrichment.ts, which masks again; enrichment.unit.test.ts compares them.
export function maskTransactionDescription(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/\S+@\S+\.\S+/g, "•••")
    .replace(/\b[A-Z]{2}\s?\d{2}(?:[\s-]?[A-Z0-9]){11,30}\b/gi, "•••")
    .replace(/\+?\d(?:[\s.-]?\d){8,}/g, "•••")
    .replace(/\d{5,}/g, "•••")
    .slice(0, 200);
}

/** Transfers usually name a person, so they are never sent to the AI. Company names are fine. */
export function isPrivateTransfer(value: string): boolean {
  const text = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\b(?:lda|unipessoal|ltd|limited|gmbh|llc|inc|plc)\b|\bs\.a\b/.test(text)) return false;
  return (
    /\b(?:trf|transf|transferencias?|transfers?)\b/.test(text) ||
    /\bmb ?way\s+(?:para|de|p\/|to|from)\s*\S/.test(text) ||
    /^\s*(?:to|from|enviad[oa]|recebid[oa]|sent|received)\s/.test(text)
  );
}

export function isGenericTransactionTitle(value: string): boolean {
  const title = value.trim().toLocaleLowerCase();
  return /^(pagamento|compra|payment|purchase|card payment|card purchase|transa[cç][aã]o|movimento|debit|credit)(?:\s+(?:cart[aã]o|card))?$/i.test(title);
}

export function prepareTransactionIntelligenceRequest(
  items: AiEnrichmentItem[],
): PreparedAiRequest {
  const preparedItems: PreparedAiItem[] = [];
  const allowedKindsById = new Map<string, Set<AiTask>>();

  for (const item of items) {
    if (isPrivateTransfer(item.title)) continue;
    const kinds = new Set<AiTask>();
    const generic = item.genericTitle ?? isGenericTransactionTitle(item.title);
    // "Pagamento" says nothing about what was bought, so there is no category to read from it.
    if (
      !generic &&
      !item.manualCategoryOverride &&
      !item.categoryId &&
      !item.categoryResolved
    ) {
      kinds.add("category");
    }
    if (item.allowDescription ?? generic) {
      kinds.add("description");
    }
    if (kinds.size === 0) continue;

    preparedItems.push({
      id: item.id,
      description: maskTransactionDescription(item.title),
      direction: item.direction,
      tasks: [...kinds],
      ...(item.source === "candidate" ? { candidateId: item.id } : {}),
      ...(item.source === "ephemeral" ? { ephemeral: true } : {}),
    });
    allowedKindsById.set(item.id, kinds);
  }

  return { items: preparedItems, allowedKindsById };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseSuggestions(value: unknown): AiSuggestion[] {
  if (!isRecord(value) || !Array.isArray(value.suggestions)) return [];
  return value.suggestions.flatMap((raw): AiSuggestion[] => {
    if (!isRecord(raw) || !isRecord(raw.payload)) return [];
    if (
      typeof raw.transaction_id !== "string" ||
      (raw.kind !== "category" && raw.kind !== "description") ||
      (raw.confidence !== "high" && raw.confidence !== "possible")
    ) {
      return [];
    }
    return [{
      transactionId: raw.transaction_id,
      kind: raw.kind,
      payload: raw.payload,
      confidence: raw.confidence,
    }];
  });
}

const AI_CHUNK_SIZE = 20;
const MAX_RATE_LIMIT_WAITS = 2;
const MAX_WAIT_SECONDS = 60;

class TransactionIntelligenceError extends Error {
  constructor(readonly code: string, readonly retryAfterSeconds: number | null) {
    super(`transaction-intelligence: ${code}`);
  }
}

async function invokeChunk(householdId: string, items: PreparedAiItem[]): Promise<unknown> {
  const { data, error } = await supabase.functions.invoke("transaction-intelligence", {
    body: { householdId, items },
  });
  if (!error) return data;
  const detail = await (error as { context?: Response }).context?.clone().json().catch(() => null);
  if (typeof detail?.error !== "string") throw error;
  throw new TransactionIntelligenceError(
    detail.error,
    typeof detail.retry_after === "number" ? detail.retry_after : null,
  );
}

/** Asks for one chunk, waiting when Groq's per-minute limit is reached. */
async function requestChunk(householdId: string, items: PreparedAiItem[], signal?: AbortSignal): Promise<unknown> {
  for (let waits = 0; ; waits += 1) {
    try {
      return await invokeChunk(householdId, items);
    } catch (error) {
      const waitSeconds = error instanceof TransactionIntelligenceError ? error.retryAfterSeconds : null;
      if (waitSeconds === null || waitSeconds > MAX_WAIT_SECONDS || waits >= MAX_RATE_LIMIT_WAITS) throw error;
      await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
      if (signal?.aborted) throw error;
    }
  }
}

/**
 * Chunks go one at a time: Groq limits tokens per minute, and the shared category list is only
 * cached for the next request once the previous one is done. When a later chunk fails, the
 * suggestions already received are kept and `incomplete` is set.
 */
export async function requestTransactionIntelligence(input: {
  householdId: string;
  items: AiEnrichmentItem[];
  categories: AiCategory[];
  signal?: AbortSignal;
}): Promise<{ suggestions: AiSuggestion[]; incomplete: boolean }> {
  const prepared = prepareTransactionIntelligenceRequest(input.items);
  const directionById = new Map(prepared.items.map((item) => [item.id, item.direction]));
  const categoriesById = new Map(input.categories.map((category) => [category.id, category]));

  const isUsable = (suggestion: AiSuggestion) => {
    if (!prepared.allowedKindsById.get(suggestion.transactionId)?.has(suggestion.kind)) return false;
    if (suggestion.kind === "category") {
      const category = categoriesById.get(String(suggestion.payload.category_id));
      return !!category && category.type === directionById.get(suggestion.transactionId);
    }
    const description = suggestion.payload.description;
    return (
      typeof description === "string" &&
      description.trim().length > 0 &&
      description.length <= 60 &&
      !/\d/.test(description)
    );
  };

  const suggestions: AiSuggestion[] = [];
  for (let offset = 0; offset < prepared.items.length; offset += AI_CHUNK_SIZE) {
    if (input.signal?.aborted) return { suggestions, incomplete: true };
    try {
      const chunk = prepared.items.slice(offset, offset + AI_CHUNK_SIZE);
      const data = await requestChunk(input.householdId, chunk, input.signal);
      suggestions.push(...parseSuggestions(data).filter(isUsable));
    } catch (error) {
      if (offset === 0) throw error;
      return { suggestions, incomplete: true };
    }
  }
  return { suggestions, incomplete: false };
}

export function stableAiItemId(value: string): string {
  let first = 2166136261;
  let second = 5381;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    first = Math.imul(first ^ code, 16777619);
    second = Math.imul(second, 33) ^ code;
  }
  const hex = `${(first >>> 0).toString(16).padStart(8, "0")}${(second >>> 0).toString(16).padStart(8, "0")}${(Math.imul(first, 31) >>> 0).toString(16).padStart(8, "0")}${(Math.imul(second, 17) >>> 0).toString(16).padStart(8, "0")}`;
  const chars = hex.split("");
  chars[12] = "4";
  chars[16] = ((parseInt(chars[16], 16) & 3) | 8).toString(16);
  const uuid = chars.join("");
  return `${uuid.slice(0, 8)}-${uuid.slice(8, 12)}-${uuid.slice(12, 16)}-${uuid.slice(16, 20)}-${uuid.slice(20)}`;
}

export function aiRequestSignature(input: {
  items: AiEnrichmentItem[];
  categories: AiCategory[];
}): string {
  const source = JSON.stringify({
    items: input.items.map((item) => [
      item.id,
      maskTransactionDescription(item.title),
      item.direction,
      item.categoryId ?? null,
      item.categoryResolved ?? false,
      item.manualCategoryOverride ?? false,
      item.allowDescription ?? item.genericTitle ?? false,
    ]),
    categories: input.categories.map((category) => [category.id, category.type, category.name]),
  });
  let hashA = 0;
  let hashB = 0;
  for (let index = 0; index < source.length; index += 1) {
    const code = source.charCodeAt(index);
    hashA = Math.imul(hashA ^ code, 16777619);
    hashB = Math.imul(hashB + code, 31);
  }
  return `${(hashA >>> 0).toString(16)}-${(hashB >>> 0).toString(16)}`;
}
