import { toCents } from '@/features/replenishments/algorithm/money';
import { rankCategorySuggestion } from '@/features/transactions/category-suggestions/scoring';
import type { CategorySuggestionCandidate } from '@/features/transactions/category-suggestions/types';

import { classifyImportCandidates, countStatuses, normalizeImportText } from '../preview';
import type { ExistingTransactionMatch, ImportPreview, ImportPreviewRow, ImportTransactionCandidate } from '../types';
import { expectedRepositionTransfers, type RepositionRunInput } from './repositions';
import type { ParsedStatement } from './types';

/** History used for category suggestions; tagged entries only suggest for rows of the same type. */
export type StatementCategoryHistory = (CategorySuggestionCandidate & { transactionType?: 'income' | 'expense' })[];

export function buildStatementPreview(input: {
  statement: ParsedStatement;
  accountId: string;
  existing: ExistingTransactionMatch[];
  categoryHistory: StatementCategoryHistory;
  repositionRuns?: RepositionRunInput[];
}): ImportPreview {
  const candidates = input.statement.rows.map((row): ImportTransactionCandidate => {
    const type = row.direction === 'in' ? 'income' : 'expense';
    const investment = row.kind === 'investment';
    const suggestion = investment
      ? null
      : rankCategorySuggestion(row.title, input.categoryHistory.filter((h) => !h.transactionType || h.transactionType === type), input.accountId);
    const confident = suggestion?.confidence === 'high' ? suggestion : null;
    return {
      sourceRow: row.sourceRow,
      title: row.title,
      amount: row.amount,
      type,
      transactionDate: row.date,
      notes: null,
      categoryId: confident?.categoryId ?? null,
      categoryName: confident?.categoryName ?? null,
      investment,
      // Frozen as v1: changing this formula needs an explicit compatibility decision.
      sourceFingerprint: `${input.accountId}|${row.date}|${row.amount.toFixed(2)}|${type}|${normalizeImportText(row.title)}|${row.balanceAfter.toFixed(2)}`,
    };
  });
  const rows = classifyImportCandidates(candidates, input.accountId, input.existing, {
    expectedRepositions: expectedRepositionTransfers(input.repositionRuns ?? [], input.accountId),
    accountHolder: input.statement.accountHolder,
  });
  return { headers: [], rows, counts: countStatuses(rows) };
}

const LOCKED: ImportPreviewRow['status'][] = ['exact_duplicate', 'reposition', 'invalid'];

export type ImportSelectionCheck =
  | { ok: true }
  | { ok: false; reason: 'nothing_selected' | 'locked_row_selected' | 'investment_account_required' | 'investment_account_same_as_statement' };

export function validateImportSelection(input: {
  rows: ImportPreviewRow[];
  selectedRows: Set<number>;
  investmentAccountId: string | null;
  statementAccountId: string;
}): ImportSelectionCheck {
  const selected = input.rows.filter((row) => input.selectedRows.has(row.sourceRow));
  if (selected.length === 0) return { ok: false, reason: 'nothing_selected' };
  if (selected.some((row) => LOCKED.includes(row.status))) return { ok: false, reason: 'locked_row_selected' };
  if (selected.some((row) => row.candidate?.investment)) {
    if (!input.investmentAccountId) return { ok: false, reason: 'investment_account_required' };
    if (input.investmentAccountId === input.statementAccountId) return { ok: false, reason: 'investment_account_same_as_statement' };
  }
  return { ok: true };
}

export function summarizeSelection(rows: ImportPreviewRow[], selectedRows: Set<number>) {
  const summary = { selected: 0, total: rows.length, incomeCents: 0, expenseCents: 0, investmentCents: 0, netCents: 0 };
  for (const row of rows) {
    if (!row.candidate || !selectedRows.has(row.sourceRow)) continue;
    summary.selected += 1;
    const cents = toCents(row.candidate.amount);
    if (row.candidate.investment) summary.investmentCents += row.candidate.type === 'income' ? cents : -cents;
    else if (row.candidate.type === 'income') summary.incomeCents += cents;
    else summary.expenseCents += cents;
  }
  summary.netCents = summary.incomeCents - summary.expenseCents + summary.investmentCents;
  return summary;
}

// What needs a decision first, then what will import, then what won't.
const REVIEW_ORDER: ImportPreviewRow['status'][] = ['probable_duplicate', 'ready', 'own_transfer', 'reposition', 'exact_duplicate', 'invalid'];

/** Preview rows grouped by status in review order; empty groups are left out and file order is kept within a group. */
export function groupRowsForReview(rows: ImportPreviewRow[]) {
  return REVIEW_ORDER.map((status) => ({ status, rows: rows.filter((row) => row.status === status) })).filter(
    (group) => group.rows.length > 0,
  );
}
