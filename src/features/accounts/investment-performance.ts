import type { AccountValuationRow } from '@/repositories/account-valuations.repository';

export const INVESTMENT_ACCOUNT_TYPES = ['investment', 'ppr'];

export type InvestmentPerformance = {
  /** Money put in: the account's balance from its starting balance and transactions. */
  contributed: number;
  value: number | null;
  asOf: string | null;
  /** Value minus money put in; null until a value is recorded. */
  gain: number | null;
  /** Gain as a fraction of money put in; null without a value or with nothing put in. */
  gainRatio: number | null;
};

const cents = (amount: number | string) => Math.round(Number(amount) * 100);

/** An investment account's return from its latest recorded value. Sums in cents so decimals don't drift. */
export function investmentPerformance(contributed: number, valuations: readonly AccountValuationRow[]): InvestmentPerformance {
  const latest = valuations.reduce<AccountValuationRow | null>((best, row) => (!best || row.as_of > best.as_of ? row : best), null);
  if (!latest || !Number.isFinite(Number(latest.value))) {
    return { contributed, value: null, asOf: null, gain: null, gainRatio: null };
  }
  const gainCents = cents(latest.value) - cents(contributed);
  return {
    contributed,
    value: cents(latest.value) / 100,
    asOf: latest.as_of,
    gain: gainCents / 100,
    gainRatio: cents(contributed) > 0 ? gainCents / cents(contributed) : null,
  };
}
