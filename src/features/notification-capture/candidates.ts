import { calendarDate, classifyImportCandidates, hasTransferHint, normalizeImportText } from '@/features/transaction-import/preview';
import type { StatementCategoryHistory } from '@/features/transaction-import/statements/preview';
import type { ExistingTransactionMatch, ImportPreviewRow, ImportTransactionCandidate } from '@/features/transaction-import/types';
import { matchTransactionRule } from '@/features/transactions/automation/rules';
import type { TransactionRule } from '@/features/transactions/automation/types';
import { rankCategorySuggestion } from '@/features/transactions/category-suggestions/scoring';

import { toCents } from '@/features/replenishments/algorithm/money';

import type { CapturedNotification, NotificationParser, ParsedMovement, PendingCapture } from './types';

const pad = (value: number) => String(value).padStart(2, '0');

/** Calendar date on this device, so a 23:50 purchase in Lisbon is not dated the next day. */
export function localDate(ms: number): string {
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const captureId = (entry: Pick<CapturedNotification, 'key' | 'postedAt'>) => `${entry.key}|${entry.postedAt}`;

const ENRICH_WINDOW_MS = 2 * 60_000;

type Parsed = { entry: CapturedNotification; parser: NotificationParser; movement: ParsedMovement };

/**
 * `handled` entries were understood (movement, ignorable, or merged) and can be removed from the native log.
 * A movement from an `enrichOnly` app (MB WAY) is merged into the bank movement with the same direction and
 * cents posted within 2 minutes, giving it the merchant name; without a partner it waits up to 2 minutes
 * (the bank's notification usually follows within a second) and then becomes a pending item of its own.
 */
export function pendingFromCaptured(captured: CapturedNotification[], parsers: NotificationParser[], now = Date.now()) {
  const handled = new Set<CapturedNotification>();
  const movements: Parsed[] = [];
  for (const entry of captured) {
    const parser = parsers.find((candidate) => candidate.packages.includes(entry.packageName));
    const parsed = parser?.parse(entry) ?? null;
    if (!parser || parsed === null) continue;
    if (parsed === 'ignore') handled.add(entry);
    else movements.push({ entry, parser, movement: parsed });
  }

  const banks = movements.filter((m) => !m.parser.enrichOnly);
  const enrichedBy = new Map<Parsed, Parsed>();
  const pending: PendingCapture[] = [];
  const add = ({ entry, parser, movement }: Parsed, override: Partial<ParsedMovement> = {}) => {
    handled.add(entry);
    const { accountRef, ...rest } = { ...movement, ...override };
    pending.push({
      ...rest,
      // Guard against a parser bug: only ever keep exactly 4 digits, never a full account or card number.
      ...(accountRef && /^\d{4}$/.test(accountRef) ? { accountRef } : {}),
      id: captureId(entry), packageName: entry.packageName, parserId: parser.id, date: movement.date ?? localDate(entry.postedAt), postedAt: entry.postedAt,
    });
  };

  for (const mirror of movements.filter((m) => m.parser.enrichOnly)) {
    const partner = banks.find((bank) => !enrichedBy.has(bank)
      && bank.movement.direction === mirror.movement.direction
      && toCents(bank.movement.amount) === toCents(mirror.movement.amount)
      && Math.abs(bank.entry.postedAt - mirror.entry.postedAt) <= ENRICH_WINDOW_MS);
    if (partner) {
      enrichedBy.set(partner, mirror);
      handled.add(mirror.entry);
    } else if (now - mirror.entry.postedAt > ENRICH_WINDOW_MS) {
      add(mirror);
    }
  }
  for (const bank of banks) {
    const mirror = enrichedBy.get(bank);
    add(bank, mirror && bank.movement.genericTitle && !mirror.movement.genericTitle ? { title: mirror.movement.title, genericTitle: false } : {});
  }

  return { pending, handled: captured.filter((entry) => handled.has(entry)) };
}

const typeOf = (item: PendingCapture) => (item.direction === 'in' ? 'income' : 'expense');

/** Frozen as v1: changing it needs an explicit compatibility decision (stored in transactions.import_fingerprint). */
export function notificationFingerprint(accountId: string, item: PendingCapture): string {
  return `notif-v1|${accountId}|${item.date}|${item.amount.toFixed(2)}|${typeOf(item)}|${normalizeImportText(item.bankTitle ?? item.title)}|${item.postedAt}`;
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

/** Mapping key: `<package>#<last4>` for one account or card, `<package>` for the whole bank app. */
export const accountKey = (item: Pick<PendingCapture, 'packageName' | 'accountRef'>) =>
  (item.accountRef ? `${item.packageName}#${item.accountRef}` : item.packageName);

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
  /** Per account: plain rows on the household's other accounts (possible other legs of a transfer). */
  counterpartsByAccount?: Record<string, ExistingTransactionMatch[]>;
}): { groups: InboxGroup[]; unmapped: PendingCapture[] } {
  const names = input.categoryNames ?? {};
  // A user's own rule wins; otherwise only a high-confidence match from history (same rule as statement import).
  const categoryFor = (candidate: ImportTransactionCandidate, accountId: string, item: PendingCapture): string | null => {
    // The reviewer's own choice beats everything, withdrawals included; a category since archived falls back.
    if (item.categoryOverride === null) return null;
    if (item.categoryOverride && names[item.categoryOverride]) return item.categoryOverride;
    // A withdrawal's cash can go anywhere, and a made-up title ("Pagamento") says nothing about the merchant.
    if (item.kind === 'withdrawal' || item.genericTitle) return null;
    const ruleCategory = matchTransactionRule({ title: candidate.title, accountId, type: candidate.type }, input.rules ?? [])?.categoryId;
    if (ruleCategory && names[ruleCategory]) return ruleCategory;
    const history = (input.categoryHistory ?? []).filter((row) => !row.transactionType || row.transactionType === candidate.type);
    const suggestion = rankCategorySuggestion(candidate.title, history, accountId);
    return suggestion?.confidence === 'high' && names[suggestion.categoryId] ? suggestion.categoryId : null;
  };
  const byAccount = new Map<string, PendingCapture[]>();
  const unmapped: PendingCapture[] = [];
  for (const item of [...input.pending].sort((a, b) => a.postedAt - b.postedAt)) {
    const accountId = item.accountId ?? input.accountByPackage[accountKey(item)] ?? input.accountByPackage[item.packageName];
    if (!accountId || !input.currencyByAccount[accountId]) unmapped.push(item);
    else byAccount.set(accountId, [...(byAccount.get(accountId) ?? []), item]);
  }
  const groups = [...byAccount].map(([accountId, items]) => {
    const candidates = items.map((item, index) => {
      const candidate = toImportCandidate(item, accountId, index + 2);
      const categoryId = categoryFor(candidate, accountId, item);
      return { ...candidate, categoryId, categoryName: categoryId ? names[categoryId] : null };
    });
    // Transfers are recognised by the bank's wording, so classify on it; the reviewer's name goes back on below.
    const asCaptured = candidates.map((candidate, index) => ({ ...candidate, title: items[index].bankTitle ?? candidate.title }));
    const classified = classifyImportCandidates(asCaptured, accountId, input.existingByAccount[accountId] ?? [], {
      counterparts: input.counterpartsByAccount?.[accountId] ?? [],
    });
    const rows = classified.map((row, index): ImportPreviewRow =>
      items[index].currency.toUpperCase() === input.currencyByAccount[accountId].toUpperCase()
        ? row
        : { ...row, status: 'invalid', errors: ['currency_mismatch'], duplicateTransactionId: null, matchedTransaction: null },
    );
    return { accountId, items, rows };
  });
  pairPendingTransfers(groups);
  for (const group of groups) {
    group.rows = group.rows.map((row, index) => (row.candidate ? { ...row, candidate: { ...row.candidate, title: group.items[index].title } } : row));
  }
  return { groups, unmapped };
}

/**
 * Two pending notifications on different accounts, opposite directions, same cents, within 3 days
 * are probably both sides of one transfer (bank A "sent 100", bank B "received 100"). The expense
 * side carries the match (its other leg is created on B's account when imported); the income side
 * becomes transfer_counterpart when the match is confident, so it is not imported a second time.
 * Rows already matched to something in the database are left alone. Mutates `groups`.
 */
function pairPendingTransfers(groups: InboxGroup[]) {
  type Ref = { group: InboxGroup; index: number };
  const open: Ref[] = groups.flatMap((group) =>
    group.rows.map((row, index) => ({ group, index, row })).filter(({ row }) => row.status === 'ready' && !row.transferMatch && row.candidate && !row.candidate.investment),
  );
  const claimed = new Set<Ref>();
  const dayGap = (a: string, b: string) => Math.abs(Date.parse(calendarDate(a)) - Date.parse(calendarDate(b))) / 86400000;
  for (const expense of open) {
    const candidate = expense.group.rows[expense.index].candidate!;
    if (claimed.has(expense) || candidate.type !== 'expense') continue;
    const matches = open.filter((other) => {
      const c = other.group.rows[other.index].candidate!;
      return !claimed.has(other) && other.group.accountId !== expense.group.accountId && c.type === 'income'
        && toCents(c.amount) === toCents(candidate.amount) && dayGap(c.transactionDate, candidate.transactionDate) <= 3;
    });
    if (matches.length === 0) continue;
    const income = matches[0];
    const incomeRow = income.group.rows[income.index];
    const hinted = hasTransferHint(candidate.title) || hasTransferHint(incomeRow.candidate!.title);
    const confidence = matches.length === 1 && hinted ? 'high' : 'possible';
    const expenseRow = expense.group.rows[expense.index];
    expense.group.rows[expense.index] = {
      ...expenseRow,
      status: confidence === 'high' ? 'own_transfer' : 'ready',
      transferMatch: {
        accountId: income.group.accountId, title: incomeRow.candidate!.title, date: incomeRow.candidate!.transactionDate,
        amount: incomeRow.candidate!.amount, confidence, transactionId: null, captureId: income.group.items[income.index].id,
      },
    };
    if (confidence === 'high') {
      claimed.add(expense);
      claimed.add(income);
      income.group.rows[income.index] = {
        ...incomeRow,
        status: 'transfer_counterpart',
        transferMatch: {
          accountId: expense.group.accountId, title: candidate.title, date: candidate.transactionDate,
          amount: candidate.amount, confidence, transactionId: null, captureId: expense.group.items[expense.index].id,
        },
      };
    }
  }
}
