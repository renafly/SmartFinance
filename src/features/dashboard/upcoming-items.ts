import type { ResolvedOccurrence } from '@/features/planned-items/types';
import { fromCents, toCents } from '@/features/transactions/utils/transaction-allocations';
import { getLocalCalendarDate, parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import type { Database } from '@/types/database.types';

export type UpcomingKind = 'bill' | 'move' | 'income';
export type UpcomingItem = { key: string; title: string; date: string; amount: number /* signed */; kind: UpcomingKind; anyDay: boolean };
/** `amount` is signed: money in is positive. */
export type AccountLeg = { id: string; title: string; accountId: string; amount: number; date: string; transferGroupId: string | null };
export type RecurringRule = Database['public']['Tables']['recurring_transactions']['Row'];

/** One step of the database's `next_recurring_occurrence`, without the excluded months. */
function addInterval(date: string, frequency: RecurringRule['frequency']): string {
  const next = parseLocalCalendarDate(date)!;
  if (frequency === 'daily' || frequency === 'weekly') {
    next.setDate(next.getDate() + (frequency === 'daily' ? 1 : 7));
  } else {
    const day = next.getDate();
    next.setMonth(next.getMonth() + (frequency === 'yearly' ? 12 : 1), 1);
    next.setDate(Math.min(day, new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
  }
  return getLocalCalendarDate(next);
}

export function recurringDates(rule: RecurringRule, today: string, monthEnd: string): string[] {
  if (!rule.is_active) return [];

  const last = rule.end_condition === 'date' && rule.end_date! < monthEnd ? rule.end_date! : monthEnd;
  const limit = rule.end_condition === 'count' ? rule.end_after_occurrences! - rule.occurrences_count : Infinity;
  const dates: string[] = [];

  for (let date = rule.next_run; date <= last && dates.length < limit; ) {
    // overdue: the money has not moved yet
    dates.push(date < today ? today : date);
    do date = addInterval(date, rule.frequency);
    // the date bound also ends a rule that excludes all twelve months
    while (rule.frequency === 'custom' && date <= last && rule.excluded_months.includes(Number(date.slice(5, 7))));
  }

  return dates;
}

type Leg = { accountId: string; amount: number };

export function buildUpcomingItems(input: {
  countedAccountIds: ReadonlySet<string>;
  legs: AccountLeg[];
  rules: RecurringRule[];
  planned: ResolvedOccurrence[];
  plannedNames: ReadonlyMap<string, string>;
  today: string;
  monthEnd: string;
}): UpcomingItem[] {
  const { countedAccountIds, today, monthEnd } = input;
  const items: UpcomingItem[] = [];

  const add = (legs: Leg[], isMove: boolean, item: Pick<UpcomingItem, 'key' | 'title' | 'date' | 'anyDay'>) => {
    const cents = legs.reduce((sum, leg) => (countedAccountIds.has(leg.accountId) ? sum + toCents(leg.amount) : sum), 0);
    if (cents === 0) return;
    const kind = isMove ? 'move' : cents < 0 ? 'bill' : 'income';
    items.push({ ...item, amount: fromCents(cents), kind });
  };

  const transfers = new Map<string, AccountLeg[]>();
  for (const leg of input.legs) {
    if (!countedAccountIds.has(leg.accountId) || leg.date <= today || leg.date > monthEnd) continue;
    const id = leg.transferGroupId ?? leg.id;
    transfers.set(id, [...(transfers.get(id) ?? []), leg]);
  }
  for (const [id, legs] of transfers) {
    add(legs, legs[0].transferGroupId !== null, {
      key: `transaction:${id}`,
      title: legs[0].title,
      date: legs[0].date,
      anyDay: false,
    });
  }

  for (const rule of input.rules) {
    const isTransfer = rule.rule_kind === 'transfer';
    const sign = isTransfer || rule.type === 'expense' ? -1 : 1;
    const legs = [{ accountId: rule.account_id, amount: sign * rule.amount }];
    // a pot destination is money leaving: accounts behind pots are not counted
    if (isTransfer && !rule.destination_pot_id && rule.destination_account_id) {
      legs.push({ accountId: rule.destination_account_id, amount: rule.amount });
    }
    recurringDates(rule, today, monthEnd).forEach((date, index) => {
      add(legs, isTransfer, { key: `rule:${rule.id}:${index}`, title: rule.title, date, anyDay: false });
    });
  }

  for (const { occurrence, transactionLegs, isValid } of input.planned) {
    if (!isValid || occurrence.status !== 'planned') continue;
    const legs = transactionLegs.map((leg) => ({
      accountId: leg.accountId,
      amount: leg.role === 'income' || leg.role === 'transfer_destination' ? leg.amount : -leg.amount,
    }));
    const isMove = transactionLegs.some((leg) => leg.role === 'transfer_source' || leg.role === 'transfer_destination');
    add(legs, isMove, {
      key: `planned:${occurrence.plannedItemId}`,
      title: input.plannedNames.get(occurrence.plannedItemId) ?? '',
      date: monthEnd,
      anyDay: true,
    });
  }

  return items.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}
