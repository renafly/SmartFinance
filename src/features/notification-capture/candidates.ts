import { classifyImportCandidates, normalizeImportText } from '@/features/transaction-import/preview';
import type { StatementCategoryHistory } from '@/features/transaction-import/statements/preview';
import type { ExpectedReposition } from '@/features/transaction-import/statements/repositions';
import type { ExistingTransactionMatch, ImportPreviewRow, ImportTransactionCandidate } from '@/features/transaction-import/types';
import { matchTransactionRule } from '@/features/transactions/automation/rules';
import type { TransactionRule } from '@/features/transactions/automation/types';
import { rankCategorySuggestion } from '@/features/transactions/category-suggestions/scoring';

import type { CapturedNotification, NotificationParser, PendingCapture } from './types';

const pad = (value: number) => String(value).padStart(2, '0');

/** Calendar date on this device, so a 23:50 purchase in Lisbon is not dated the next day. */
export function localDate(ms: number): string {
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const captureId = (entry: Pick<CapturedNotification, 'key' | 'postedAt'>) => `${entry.key}|${entry.postedAt}`;

/** `handled` entries were understood (movement or ignorable) and can be removed from the native log. */
export function pendingFromCaptured(captured: CapturedNotification[], parsers: NotificationParser[]) {
  const pending: PendingCapture[] = [];
  const handled: CapturedNotification[] = [];
  for (const entry of captured) {
    const parser = parsers.find((candidate) => candidate.packages.includes(entry.packageName));
    const parsed = parser?.parse(entry) ?? null;
    if (!parser || parsed === null) continue;
    handled.push(entry);
    if (parsed === 'ignore') continue;
    pending.push({ ...parsed, id: captureId(entry), packageName: entry.packageName, parserId: parser.id, date: localDate(entry.postedAt), postedAt: entry.postedAt });
  }
  return { pending, handled };
}

const typeOf = (item: PendingCapture) => (item.direction === 'in' ? 'income' : 'expense');

/** Frozen as v1: changing it needs an explicit compatibility decision (stored in transactions.import_fingerprint). */
export function notificationFingerprint(accountId: string, item: PendingCapture): string {
  return `notif-v1|${accountId}|${item.date}|${item.amount.toFixed(2)}|${typeOf(item)}|${normalizeImportText(item.title)}|${item.postedAt}`;
}

export function toImportCandidate(item: PendingCapture, accountId: string, sourceRow: number): ImportTransactionCandidate {
  return {
    sourceRow,
    title: item.title,
    amount: item.amount,
    type: typeOf(item),
    transactionDate: item.date,
    notes: null,
    categoryName: null,
    categoryId: null,
    investment: false,
    sourceFingerprint: notificationFingerprint(accountId, item),
  };
}

export type InboxGroup = { accountId: string; items: PendingCapture[]; rows: ImportPreviewRow[] };

/** Rows are numbered from 2 in posting order (the import RPC requires source_row >= 2). */
export function buildInboxGroups(input: {
  pending: PendingCapture[];
  accountByPackage: Record<string, string>;
  currencyByAccount: Record<string, string>;
  existingByAccount: Record<string, ExistingTransactionMatch[]>;
  /** Active categories only (id → name); suggestions pointing elsewhere are dropped. */
  categoryNames?: Record<string, string>;
  categoryHistory?: StatementCategoryHistory;
  rules?: TransactionRule[];
  repositionsByAccount?: Record<string, ExpectedReposition[]>;
}): { groups: InboxGroup[]; unmapped: PendingCapture[] } {
  const names = input.categoryNames ?? {};
  // A user's own rule wins; otherwise only a high-confidence match from history (same rule as statement import).
  const categoryFor = (candidate: ImportTransactionCandidate, accountId: string): string | null => {
    const ruleCategory = matchTransactionRule({ title: candidate.title, accountId, type: candidate.type }, input.rules ?? [])?.categoryId;
    if (ruleCategory && names[ruleCategory]) return ruleCategory;
    const history = (input.categoryHistory ?? []).filter((row) => !row.transactionType || row.transactionType === candidate.type);
    const suggestion = rankCategorySuggestion(candidate.title, history, accountId);
    return suggestion?.confidence === 'high' && names[suggestion.categoryId] ? suggestion.categoryId : null;
  };
  const byAccount = new Map<string, PendingCapture[]>();
  const unmapped: PendingCapture[] = [];
  for (const item of [...input.pending].sort((a, b) => a.postedAt - b.postedAt)) {
    const accountId = input.accountByPackage[item.packageName];
    if (!accountId || !input.currencyByAccount[accountId]) unmapped.push(item);
    else byAccount.set(accountId, [...(byAccount.get(accountId) ?? []), item]);
  }
  const groups = [...byAccount].map(([accountId, items]) => {
    const candidates = items.map((item, index) => {
      const candidate = toImportCandidate(item, accountId, index + 2);
      const categoryId = categoryFor(candidate, accountId);
      return { ...candidate, categoryId, categoryName: categoryId ? names[categoryId] : null };
    });
    const classified = classifyImportCandidates(candidates, accountId, input.existingByAccount[accountId] ?? [], {
      expectedRepositions: input.repositionsByAccount?.[accountId] ?? [],
    });
    const rows = classified.map((row, index): ImportPreviewRow =>
      items[index].currency.toUpperCase() === input.currencyByAccount[accountId].toUpperCase()
        ? row
        : { ...row, status: 'invalid', errors: ['currency_mismatch'], duplicateTransactionId: null, matchedTransaction: null },
    );
    return { accountId, items, rows };
  });
  return { groups, unmapped };
}
