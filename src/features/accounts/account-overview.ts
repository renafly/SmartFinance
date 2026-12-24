import { combineBalanceForecasts, type BalanceForecast } from "@/features/forecast/services/balance-forecast.service";
import { DEFAULT_FORECAST_PERIOD_MONTHS } from "@/features/forecast/ui-utils";
import type { ThemeColors } from "@/theme/colors";

import { ACCOUNT_TYPE_ORDER } from "./account-ordering";
import type { AccountWithBalance } from "./types";

type Balance = Pick<AccountWithBalance, "type" | "current_balance">;

const amountOf = (account: Pick<AccountWithBalance, "current_balance">) => Number(account.current_balance ?? 0);

export const sumBalances = (accounts: readonly Pick<AccountWithBalance, "current_balance">[]) =>
  accounts.reduce((sum, account) => sum + amountOf(account), 0);

/** What the household has and owes, and each account type's balance. `held` leaves out what is owed. */
export function summarizeBalances(accounts: readonly Balance[]) {
  const order: string[] = [...ACCOUNT_TYPE_ORDER];
  const types = [...new Set([...order, ...accounts.map((account) => account.type)])].flatMap((type) => {
    const members = accounts.filter((account) => account.type === type);
    if (!members.length) return [];
    return { type, amount: sumBalances(members), held: sumBalances(members.filter((account) => amountOf(account) > 0)) };
  });
  const have = types.reduce((sum, { held }) => sum + held, 0);
  const total = sumBalances(accounts);
  return { total, have, owe: have - total, types };
}

const flatForecast = (currentBalance: number): BalanceForecast => ({ currentBalance, monthlyMovement: 0, sources: [], timeline: [] });

/** An account without a forecast (an archived one) keeps its balance, so this starts at the household total. */
export function householdForecast(accounts: readonly AccountWithBalance[], forecasts: ReadonlyMap<string, BalanceForecast>) {
  return combineBalanceForecasts(accounts.map((account) => forecasts.get(account.id) ?? flatForecast(amountOf(account))));
}

/** The first month ("YYYY-MM") in the next year that ends below zero, for an account that isn't there yet. */
export function firstMonthBelowZero(account: Balance, forecast: BalanceForecast | undefined) {
  if (account.type === "credit_card" || amountOf(account) < 0) return null;
  return forecast?.timeline.slice(0, DEFAULT_FORECAST_PERIOD_MONTHS).find(({ balance }) => balance < 0)?.month ?? null;
}

/** Savings and investments keep the colour their money type has everywhere else. */
export function accountTypeColor(type: string, colors: ThemeColors) {
  const byType: Record<string, string> = {
    bank: colors.text,
    cash: colors.textSecondary,
    savings: colors.financialGoal,
    credit_card: colors.financialAttention,
    investment: colors.financialInvested,
    ppr: colors.financialNeutral,
  };
  return byType[type] ?? colors.borderStrong;
}
