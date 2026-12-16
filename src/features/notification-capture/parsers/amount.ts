/** "1.234,56" (pt-PT), "16.80" (dot decimal) or "5" → number; `null` unless a positive amount with at most 2 decimals. */
export function parseAmount(raw: string): number | null {
  const text = raw.trim();
  const normalized = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  return value > 0 ? value : null;
}

/** Any money amount in the text. Notifications without one can never be a movement. */
export const hasAmount = (text: string) => /\d[\d.,]*\s*(€|EUR\b|euros?\b)/i.test(text);
