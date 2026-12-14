import { parseCsv } from './csv';
import { parseLocalizedDate, parseLocalizedNumber } from './localization';
import { toCents } from '@/features/replenishments/algorithm/money';

import type { ExpectedReposition } from './statements/repositions';
import type { CsvColumnMapping, ExistingTransactionMatch, ImportLocaleOptions, ImportPreview, ImportPreviewRow, ImportTransactionCandidate } from './types';

export function normalizeImportText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function suggestCsvMapping(headers: string[]): Partial<CsvColumnMapping> {
  const aliases: Record<keyof CsvColumnMapping, string[]> = {
    title: ['title', 'description', 'descricao', 'descrição', 'merchant', 'concept'],
    amount: ['amount', 'value', 'valor', 'montante', 'total'],
    date: ['date', 'data', 'transaction date', 'booking date'],
    type: ['type', 'tipo', 'direction', 'debit credit'],
    notes: ['notes', 'memo', 'observacoes', 'observações'],
    category: ['category', 'categoria'],
  };
  const result: Partial<CsvColumnMapping> = {};
  for (const [field, names] of Object.entries(aliases) as [keyof CsvColumnMapping, string[]][]) {
    const found = headers.find((header) => names.includes(normalizeImportText(header)));
    if (found) result[field] = found;
  }
  return result;
}

export function buildImportPreview(input: {
  csv: string;
  mapping: CsvColumnMapping;
  accountId: string;
  existing?: ExistingTransactionMatch[];
  locale?: ImportLocaleOptions;
  delimiter?: string;
}): ImportPreview {
  const document = parseCsv(input.csv, input.delimiter);
  const parsed = document.records.map((record, index) => {
    const sourceRow = index + 2;
    const errors: string[] = [];
    const rawAmount = parseLocalizedNumber(record[input.mapping.amount] ?? '', input.locale?.locale);
    const date = parseLocalizedDate(record[input.mapping.date] ?? '', input.locale);
    const title = (record[input.mapping.title] ?? '').trim();
    if (!title) errors.push('title_required');
    if (rawAmount === null || rawAmount === 0) errors.push('amount_invalid');
    if (!date) errors.push('date_invalid');
    const rawType = input.mapping.type ? normalizeImportText(record[input.mapping.type] ?? '') : '';
    const type = inferType(rawType, rawAmount, input.locale?.defaultType);
    if (!type) errors.push('type_invalid');
    if (errors.length || rawAmount === null || !date || !type) return { sourceRow, errors, candidate: null };
    const candidate: ImportTransactionCandidate = {
      sourceRow, title, amount: Math.abs(rawAmount), type, transactionDate: date,
      notes: input.mapping.notes ? (record[input.mapping.notes]?.trim() || null) : null,
      categoryName: input.mapping.category ? (record[input.mapping.category]?.trim() || null) : null,
      categoryId: null,
      investment: false,
      sourceFingerprint: exactKey(input.accountId, title, Math.abs(rawAmount), type, date),
    };
    return { sourceRow, errors, candidate };
  });
  const classified = classifyImportCandidates(
    parsed.flatMap((row) => (row.candidate ? [row.candidate] : [])),
    input.accountId,
    input.existing ?? [],
  );
  const rows = parsed.map((row) => classified.find((c) => c.sourceRow === row.sourceRow) ?? invalidRow(row.sourceRow, row.errors));
  return { headers: document.headers, rows, counts: countStatuses(rows) };
}

export function countStatuses(rows: ImportPreviewRow[]): ImportPreview['counts'] {
  const counts = { ready: 0, invalid: 0, exact_duplicate: 0, probable_duplicate: 0, reposition: 0, own_transfer: 0 };
  rows.forEach((row) => { counts[row.status] += 1; });
  return counts;
}

function invalidRow(sourceRow: number, errors: string[]): ImportPreviewRow {
  return { sourceRow, status: 'invalid', candidate: null, errors, duplicateTransactionId: null, duplicateSourceRow: null, matchedTransaction: null, matchedReposition: null };
}

/**
 * Classifies valid candidates in row order; the first matching rule wins and each existing
 * transaction / expected reposition is claimed at most once:
 * within-file duplicate → exact duplicate → reposition → probable duplicate → own transfer → ready.
 */
export function classifyImportCandidates(
  candidates: ImportTransactionCandidate[],
  accountId: string,
  existing: ExistingTransactionMatch[],
  options: { expectedRepositions?: ExpectedReposition[]; accountHolder?: string } = {},
): ImportPreviewRow[] {
  const seen = new Map<string, number>();
  const claimedExisting = new Set<string>();
  const claimedRepositions = new Set<ExpectedReposition>();
  const holder = normalizeImportText(options.accountHolder ?? '');

  return candidates.map((candidate) => {
    const row = (status: ImportPreviewRow['status'], extra: Partial<ImportPreviewRow> = {}): ImportPreviewRow => ({
      sourceRow: candidate.sourceRow, status, candidate, errors: [], duplicateTransactionId: null, duplicateSourceRow: null,
      matchedTransaction: null, matchedReposition: null, ...extra,
    });
    const matched = (match: ExistingTransactionMatch) => {
      claimedExisting.add(match.id);
      return { duplicateTransactionId: match.id, matchedTransaction: { id: match.id, title: match.title, date: calendarDate(match.transactionDate), amount: match.amount, accountId: match.accountId } };
    };

    const priorRow = seen.get(candidate.sourceFingerprint);
    if (priorRow) return row('exact_duplicate', { duplicateSourceRow: priorRow });
    seen.set(candidate.sourceFingerprint, candidate.sourceRow);

    const candidateKey = exactKey(accountId, candidate.title, candidate.amount, candidate.type, candidate.transactionDate);
    const exact = existing.find((e) => !claimedExisting.has(e.id) && (
      (!!e.importFingerprint && e.importFingerprint === candidate.sourceFingerprint) ||
      exactKey(e.accountId, e.title, e.amount, e.type, calendarDate(e.transactionDate)) === candidateKey
    ));
    if (exact) return row('exact_duplicate', matched(exact));

    const cents = toCents(candidate.amount);
    const isPlainIncome = candidate.type === 'income' && !candidate.investment;
    if (isPlainIncome) {
      const reposition = (options.expectedRepositions ?? [])
        .filter((r) => !claimedRepositions.has(r) && toCents(r.amount) === cents && dayGap(r.confirmedAt, candidate.transactionDate) <= 7)
        .sort((a, b) => dayGap(a.confirmedAt, candidate.transactionDate) - dayGap(b.confirmedAt, candidate.transactionDate)
          || a.confirmedAt.localeCompare(b.confirmedAt) || a.runId.localeCompare(b.runId))[0];
      if (reposition) {
        claimedRepositions.add(reposition);
        return row('reposition', { matchedReposition: reposition });
      }
    }

    const probable = existing
      .filter((e) => !claimedExisting.has(e.id) && (e.accountId === accountId || e.originalAccountId === accountId)
        && e.type === candidate.type && toCents(e.amount) === cents && dayGap(e.transactionDate, candidate.transactionDate) <= 3)
      .sort((a, b) => dayGap(a.transactionDate, candidate.transactionDate) - dayGap(b.transactionDate, candidate.transactionDate) || a.id.localeCompare(b.id))[0];
    if (probable) return row('probable_duplicate', matched(probable));

    if (isPlainIncome && holder.length > 0 && normalizeImportText(candidate.title).includes(holder)) return row('own_transfer');
    return row('ready');
  });
}

function inferType(value: string, amount: number | null, fallback?: 'income' | 'expense') {
  if (['income', 'credit', 'credito', 'cr'].includes(value)) return 'income' as const;
  if (['expense', 'debit', 'debito', 'dr'].includes(value)) return 'expense' as const;
  if (amount !== null && amount < 0) return 'expense' as const;
  return fallback ?? (amount !== null ? 'income' as const : null);
}

function exactKey(accountId: string, title: string, amount: number, type: string, date: string) {
  return `${accountId}|${date}|${amount.toFixed(2)}|${type}|${normalizeImportText(title)}`;
}

/** Calendar date of a stored timestamp, never shifted through a local timezone. */
export function calendarDate(value: string): string {
  return value.slice(0, 10);
}

function dayGap(a: string, b: string): number {
  return Math.abs(Date.parse(calendarDate(a)) - Date.parse(calendarDate(b))) / 86400000;
}
