import { fromCents, toCents } from '@/features/transactions/utils/transaction-allocations';
import { parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';

import type { HomeConfig } from './home-config';
import type { AccountLeg, UpcomingItem } from './upcoming-items';

export type DayBalance = { date: string; balance: number; expected: boolean };
export type FreeToSpend = { balanceToday: number; freeToSpend: number; perDay: number | null; days: DayBalance[]; items: UpcomingItem[] };

const sumCents = (entries: { amount: number }[]) => entries.reduce((sum, entry) => sum + toCents(entry.amount), 0);

export function buildFreeToSpend(input: {
  accounts: { id: string; current_balance: number }[] /* counted only */;
  legs: AccountLeg[];
  upcoming: UpcomingItem[];
  counts: Pick<HomeConfig, 'countBills' | 'countPlannedMoves' | 'countExpectedIncome'>;
  today: string;
}): FreeToSpend {
  const { today, counts } = input;
  const countedIds = new Set(input.accounts.map((account) => account.id));
  const legs = input.legs.filter((leg) => countedIds.has(leg.accountId));
  const counted = { bill: counts.countBills, move: counts.countPlannedMoves, income: counts.countExpectedIncome };
  const items = input.upcoming.filter((item) => counted[item.kind]);

  // current_balance already includes future-dated transactions
  const todayCents =
    input.accounts.reduce((sum, account) => sum + toCents(account.current_balance), 0) -
    sumCents(legs.filter((leg) => leg.date > today));
  const freeCents = todayCents + sumCents(items);

  const now = parseLocalCalendarDate(today)!;
  const monthLength = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: monthLength }, (_, index) => {
    const date = `${today.slice(0, 8)}${String(index + 1).padStart(2, '0')}`;
    const cents =
      date < today
        ? todayCents - sumCents(legs.filter((leg) => leg.date > date && leg.date <= today))
        : todayCents + sumCents(items.filter((item) => item.date <= date));
    return { date, balance: fromCents(cents), expected: date > today };
  });

  const daysLeft = monthLength - now.getDate() + 1;

  return {
    balanceToday: fromCents(todayCents),
    freeToSpend: fromCents(freeCents),
    perDay: freeCents > 0 ? Math.floor(freeCents / 100 / daysLeft) : null,
    days,
    items,
  };
}
