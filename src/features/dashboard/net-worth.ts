import { fromCents, toCents } from '@/features/transactions/utils/transaction-allocations';
import { parseLocalCalendarDate, getLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import type { AccountValuationRow } from '@/repositories/account-valuations.repository';

export type NetWorthPart = 'invested' | 'goals' | 'savings' | 'cash' | 'cards';
export type NetWorthAccount = { id: string; type: string; owner: string | null; balance: number }; // balance includes later-dated rows
export type NetWorthLeg = { accountId: string; amount: number /* signed */; date: string };
export type NetWorth = {
  total: number;
  change: number;
  added: number;
  returns: number;
  parts: { key: NetWorthPart; amount: number }[]; // fixed order as above, zero parts left out; cards is negative
  months: { month: string; total: number }[]; // 12, oldest first, the last one is today
};

const PARTS: NetWorthPart[] = ['invested', 'goals', 'savings', 'cash', 'cards'];
const isInvested = (account: NetWorthAccount) => account.type === 'investment' || account.type === 'ppr';
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** The first day whose rows the 12 months need: earlier when an investment was last valued before them. */
export function firstDayNeeded(valuations: AccountValuationRow[], today: string): string {
  const now = parseLocalCalendarDate(today)!;
  const start = getLocalCalendarDate(new Date(now.getFullYear(), now.getMonth() - 10, 1));
  const latestBefore = new Map<string, string>();
  for (const { account_id, as_of } of valuations) {
    if (as_of < start && as_of > (latestBefore.get(account_id) ?? '')) latestBefore.set(account_id, as_of);
  }
  return [start, ...latestBefore.values()].sort()[0];
}

export function buildNetWorth({
  accounts,
  goalAccountIds,
  legs,
  valuations,
  today,
}: {
  accounts: NetWorthAccount[];
  goalAccountIds: ReadonlySet<string>;
  legs: NetWorthLeg[];
  valuations: AccountValuationRow[];
  today: string;
}): NetWorth {
  const legCents = (accountId: string, after: string, upTo = '9999-12-31') =>
    sum(
      legs
        .filter((leg) => leg.accountId === accountId && leg.date > after && leg.date <= upTo)
        .map((leg) => toCents(leg.amount)),
    );

  const centsOn = (account: NetWorthAccount, day: string) => {
    if (isInvested(account)) {
      let latest: AccountValuationRow | null = null;
      for (const row of valuations) {
        if (row.account_id === account.id && row.as_of <= day && (!latest || row.as_of > latest.as_of)) latest = row;
      }
      // a transfer in must not look like a loss until the next valuation
      if (latest) return toCents(Number(latest.value)) + legCents(account.id, latest.as_of, day);
    }
    return toCents(account.balance) - legCents(account.id, day);
  };

  const now = parseLocalCalendarDate(today)!;
  const months = Array.from({ length: 12 }, (_, index) => {
    const month = getLocalCalendarDate(new Date(now.getFullYear(), now.getMonth() - 11 + index, 1)).slice(0, 7);
    // dates compare as text, so day 31 ends every month
    const day = index === 11 ? today : `${month}-31`;
    return { month, day, cents: sum(accounts.map((account) => centsOn(account, day))) };
  });
  const lastMonth = months[10];

  const partCents: Record<NetWorthPart, number> = { invested: 0, goals: 0, savings: 0, cash: 0, cards: 0 };
  let returns = 0;
  for (const account of accounts) {
    const cents = centsOn(account, today);
    const part: NetWorthPart = goalAccountIds.has(account.id)
      ? 'goals'
      : isInvested(account)
        ? 'invested'
        : account.type === 'savings'
          ? 'savings'
          : account.type === 'credit_card' && cents < 0
            ? 'cards'
            : 'cash';
    partCents[part] += cents;
    if (isInvested(account)) {
      returns += cents - centsOn(account, lastMonth.day) - legCents(account.id, lastMonth.day, today);
    }
  }

  const total = months[11].cents;
  const change = total - lastMonth.cents;

  return {
    total: fromCents(total),
    change: fromCents(change),
    added: fromCents(change - returns),
    returns: fromCents(returns),
    parts: PARTS.filter((key) => partCents[key] !== 0).map((key) => ({ key, amount: fromCents(partCents[key]) })),
    months: months.map(({ month, cents }) => ({ month, total: fromCents(cents) })),
  };
}
