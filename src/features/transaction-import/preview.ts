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
    title: ['title', 'description', 'descricao', 'merchant', 'concept', 'descritivo', 'movimento', 'descricao do movimento', 'payee', 'name'],
    amount: ['amount', 'value', 'valor', 'montante', 'total', 'montante eur', 'valor eur', 'importancia'],
    debit: ['debit', 'debito', 'debitos', 'saida', 'saidas', 'money out', 'paid out'],
    credit: ['credit', 'credito', 'creditos', 'entrada', 'entradas', 'money in', 'paid in'],
    date: ['date', 'data', 'transaction date', 'booking date', 'data movimento', 'data mov', 'data lancamento', 'data operacao', 'started date', 'completed date'],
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

/** Reads every CSV record through a column mapping; invalid records carry error codes instead of a candidate. */
export function parseMappedRows(input: {
  csv: string;
  mapping: CsvColumnMapping;
  accountId: string;
  locale?: ImportLocaleOptions;
  delimiter?: string;
}) {
  const document = parseCsv(input.csv, input.delimiter);
  const parsed = document.records.map((record, index) => {
    const number = (column?: string) => (column ? parseLocalizedNumber(record[column] ?? '', input.locale?.locale) : null);
    const sourceRow = index + 2;
    const errors: string[] = [];
    const credit = number(input.mapping.credit);
    const debit = number(input.mapping.debit);
    // Separate columns: credit is money in, debit is money out whatever sign the bank printed.
    const rawAmount = input.mapping.amount
      ? number(input.mapping.amount)
      : credit ? Math.abs(credit) : debit ? -Math.abs(debit) : null;
    // A trailing time ("2026-12-01 09:30:33") is not part of the date.
    const date = parseLocalizedDate((record[input.mapping.date] ?? '').trim().split(/[ T]/)[0], input.locale);
    const title = (record[input.mapping.title] ?? '').trim();
    if (!title) errors.push('title_required');
    if (rawAmount === null || rawAmount === 0) errors.push('amount_invalid');
    if (!date) errors.push('date_invalid');
    const rawType = input.mapping.type ? normalizeImportText(record[input.mapping.type] ?? '') : '';
    const type = inferType(rawType, rawAmount, input.locale?.defaultType);
    if (!type && rawAmount !== null) errors.push('type_invalid'); // without an amount this says nothing new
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
  return { headers: document.headers, records: document.records, parsed };
}

export function buildImportPreview(input: {
  csv: string;
  mapping: CsvColumnMapping;
  accountId: string;
  existing?: ExistingTransactionMatch[];
  locale?: ImportLocaleOptions;
  delimiter?: string;
}): ImportPreview {
  const { headers, parsed } = parseMappedRows(input);
  const classified = classifyImportCandidates(
    parsed.flatMap((row) => (row.candidate ? [row.candidate] : [])),
    input.accountId,
    input.existing ?? [],
  );
  const rows = parsed.map((row) => classified.find((c) => c.sourceRow === row.sourceRow) ?? invalidRow(row.sourceRow, row.errors));
  return { headers, rows, counts: countStatuses(rows) };
}

export function countStatuses(rows: ImportPreviewRow[]): ImportPreview['counts'] {
  const counts = { ready: 0, invalid: 0, exact_duplicate: 0, probable_duplicate: 0, reposition: 0, own_transfer: 0, transfer_counterpart: 0 };
  rows.forEach((row) => { counts[row.status] += 1; });
  return counts;
}

export function invalidRow(sourceRow: number, errors: string[]): ImportPreviewRow {
  return { sourceRow, status: 'invalid', candidate: null, errors, duplicateTransactionId: null, duplicateSourceRow: null, matchedTransaction: null, matchedReposition: null };
}

// Words a bank puts in the description of a transfer (normalised: no accents, lower case).
const TRANSFER_HINTS = ['transferencia', 'transfer', 'trf'];

/** True when the description reads like a transfer between accounts. */
export function hasTransferHint(title: string): boolean {
  const words = ` ${normalizeImportText(title)} `;
  return TRANSFER_HINTS.some((hint) => words.includes(` ${hint}`));
}

/**
 * Classifies valid candidates in row order; the first matching rule wins and each existing
 * transaction / expected reposition / transfer counterpart is claimed at most once:
 * within-file duplicate → exact duplicate → reposition → probable duplicate → own transfer → ready.
 *
 * Own transfer: an opposite row of the same amount on another of the household's accounts
 * (`counterparts`, plain rows only) within 3 days. One such match plus a transfer-like title or
 * the account holder's name is `high` (status own_transfer); anything else found is `possible`
 * and stays ready, only carrying the suggestion. The holder's name alone still means own_transfer.
 */
export function classifyImportCandidates(
  candidates: ImportTransactionCandidate[],
  accountId: string,
  existing: ExistingTransactionMatch[],
  options: { expectedRepositions?: ExpectedReposition[]; accountHolder?: string; counterparts?: ExistingTransactionMatch[] } = {},
): ImportPreviewRow[] {
  const seen = new Map<string, number>();
  const claimedExisting = new Set<string>();
  const claimedRepositions = new Set<ExpectedReposition>();
  const claimedCounterparts = new Set<string>();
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

    const holderNamed = isPlainIncome && holder.length > 0 && normalizeImportText(candidate.title).includes(holder);
    if (!candidate.investment) {
      const matches = (options.counterparts ?? [])
        .filter((e) => !claimedCounterparts.has(e.id) && e.accountId !== accountId && e.type !== candidate.type
          && toCents(e.amount) === cents && dayGap(e.transactionDate, candidate.transactionDate) <= 3)
        .sort((a, b) => dayGap(a.transactionDate, candidate.transactionDate) - dayGap(b.transactionDate, candidate.transactionDate) || a.id.localeCompare(b.id));
      if (matches.length > 0) {
        const best = matches[0];
        const confidence = matches.length === 1 && (holderNamed || hasTransferHint(candidate.title)) ? 'high' : 'possible';
        if (confidence === 'high') claimedCounterparts.add(best.id);
        const transferMatch = {
          accountId: best.accountId, title: best.title, date: calendarDate(best.transactionDate), amount: best.amount,
          confidence, transactionId: best.id, captureId: null,
        } as const;
        return row(confidence === 'high' ? 'own_transfer' : 'ready', { transferMatch });
      }
    }
    if (holderNamed) return row('own_transfer');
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
