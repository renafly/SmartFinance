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
  amount: number;
  date: string;
  accountType: string;
  categoryId?: string | null;
  categoryResolved?: boolean;
  manualCategoryOverride?: boolean;
  genericTitle?: boolean;
  allowDescription?: boolean;
  // Not yet saved (e.g. statement preview): the server skips DB checks and storage.
  ephemeral?: boolean;
};

export type AiSuggestion = {
  transactionId: string;
  kind: "category" | "description";
  payload: Record<string, unknown>;
  confidence: "high" | "possible" | "unrelated";
};

export type PreparedAiItem = {
  id: string;
  description: string;
  direction: "income" | "expense";
  amount: number;
  date: string;
  accountType: string;
  ephemeral?: boolean;
};

export type PreparedAiRequest = {
  items: PreparedAiItem[];
  tasks: AiTask[];
  allowedKindsById: Map<string, Set<AiTask>>;
};

const ibanPattern = /\b[A-Z]{2}\s?\d{2}(?:[\s-]?[A-Z0-9]){11,30}\b/gi;

export function maskTransactionDescription(value: string): string {
  return value
    .replace(ibanPattern, "•••")
    .replace(/\d{5,}/g, "•••")
    .slice(0, 200);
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
  const tasks = new Set<AiTask>();

  for (const item of items) {
    const kinds = new Set<AiTask>();
    if (
      !item.manualCategoryOverride &&
      !item.categoryId &&
      !item.categoryResolved
    ) {
      kinds.add("category");
    }
    if (item.allowDescription ?? item.genericTitle ?? isGenericTransactionTitle(item.title)) {
      kinds.add("description");
    }
    if (kinds.size === 0) continue;

    preparedItems.push({
      id: item.id,
      description: maskTransactionDescription(item.title),
      direction: item.direction,
      amount: Math.round(item.amount * 100) / 100,
      date: item.date.slice(0, 10),
      accountType: item.accountType.slice(0, 40),
      ...(item.ephemeral ? { ephemeral: true } : {}),
    });
    allowedKindsById.set(item.id, kinds);
    kinds.forEach((kind) => tasks.add(kind));
  }

  return { items: preparedItems, tasks: [...tasks], allowedKindsById };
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
      (raw.confidence !== "high" && raw.confidence !== "possible" && raw.confidence !== "unrelated")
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

// Small batches keep each model reply inside its output-token limit.
const AI_CHUNK_SIZE = 10;
const AI_PARALLEL_REQUESTS = 3;

export async function requestTransactionIntelligence(input: {
  householdId: string;
  items: AiEnrichmentItem[];
  categories: AiCategory[];
}): Promise<AiSuggestion[]> {
  const prepared = prepareTransactionIntelligenceRequest(input.items);
  if (prepared.items.length === 0) return [];

  const itemById = new Map(input.items.map((item) => [item.id, item]));
  const categoriesById = new Map(input.categories.map((category) => [category.id, category]));
  const chunks: PreparedAiItem[][] = [];
  for (let offset = 0; offset < prepared.items.length; offset += AI_CHUNK_SIZE) {
    chunks.push(prepared.items.slice(offset, offset + AI_CHUNK_SIZE));
  }

  const requestChunk = async (chunk: PreparedAiItem[]): Promise<AiSuggestion[]> => {
    const chunkTasks = new Set<AiTask>();
    chunk.forEach((item) => {
      prepared.allowedKindsById.get(item.id)?.forEach((kind) => chunkTasks.add(kind));
    });
    const { data, error } = await supabase.functions.invoke("transaction-intelligence", {
      body: {
        householdId: input.householdId,
        items: chunk,
        categories: input.categories,
        tasks: [...chunkTasks],
      },
    });
    if (error) {
      const context = (error as { context?: Response }).context;
      const detail = await context?.clone().json().catch(() => null);
      const code = typeof detail?.error === "string" ? detail.error : null;
      throw code ? new Error(`transaction-intelligence: ${code}`) : error;
    }

    return parseSuggestions(data).filter((suggestion) => {
      const original = itemById.get(suggestion.transactionId);
      if (!original || !prepared.allowedKindsById.get(suggestion.transactionId)?.has(suggestion.kind)) return false;
      if (suggestion.kind === "category") {
        const categoryId = suggestion.payload.category_id;
        const category = typeof categoryId === "string" ? categoriesById.get(categoryId) : undefined;
        return !!category && category.type === original.direction;
      }
      const description = suggestion.payload.description;
      return (
        typeof description === "string" &&
        description.trim().length > 0 &&
        description.length <= 60 &&
        !/\d{5,}|[A-Z]{2}\d{7,}/i.test(description)
      );
    });
  };

  const suggestions: AiSuggestion[] = [];
  for (let offset = 0; offset < chunks.length; offset += AI_PARALLEL_REQUESTS) {
    const results = await Promise.all(chunks.slice(offset, offset + AI_PARALLEL_REQUESTS).map(requestChunk));
    results.forEach((result) => suggestions.push(...result));
  }
  return suggestions;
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
      item.amount,
      item.date,
      item.accountType,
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
