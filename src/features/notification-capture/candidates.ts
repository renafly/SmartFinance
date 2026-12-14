import { classifyImportCandidates, normalizeImportText } from '@/features/transaction-import/preview';
import type { ExistingTransactionMatch, ImportPreviewRow, ImportTransactionCandidate } from '@/features/transaction-import/types';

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
}): { groups: InboxGroup[]; unmapped: PendingCapture[] } {
  const byAccount = new Map<string, PendingCapture[]>();
  const unmapped: PendingCapture[] = [];
  for (const item of [...input.pending].sort((a, b) => a.postedAt - b.postedAt)) {
    const accountId = input.accountByPackage[item.packageName];
    if (!accountId || !input.currencyByAccount[accountId]) unmapped.push(item);
    else byAccount.set(accountId, [...(byAccount.get(accountId) ?? []), item]);
  }
  const groups = [...byAccount].map(([accountId, items]) => {
    const candidates = items.map((item, index) => toImportCandidate(item, accountId, index + 2));
    const classified = classifyImportCandidates(candidates, accountId, input.existingByAccount[accountId] ?? []);
    const rows = classified.map((row, index): ImportPreviewRow =>
      items[index].currency.toUpperCase() === input.currencyByAccount[accountId].toUpperCase()
        ? row
        : { ...row, status: 'invalid', errors: ['currency_mismatch'], duplicateTransactionId: null, matchedTransaction: null },
    );
    return { accountId, items, rows };
  });
  return { groups, unmapped };
}
