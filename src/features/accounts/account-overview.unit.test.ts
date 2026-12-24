import type { BalanceForecast } from "@/features/forecast/services/balance-forecast.service";

import { firstMonthBelowZero, householdForecast, summarizeBalances } from "./account-overview";
import type { AccountWithBalance } from "./types";

const account = (id: string, type: string, current_balance: number | null) => ({ id, type, current_balance }) as AccountWithBalance;
const forecast = (currentBalance: number, balances: number[]): BalanceForecast => ({
  currentBalance,
  monthlyMovement: balances.length ? balances[0] - currentBalance : 0,
  sources: [],
  timeline: balances.map((balance, index) => ({ month: `2027-${String(index + 1).padStart(2, "0")}`, movement: 1, balance })),
});

it("splits the total into what the household has and owes, per type", () => {
  const summary = summarizeBalances([
    account("a", "credit_card", -40),
    account("b", "bank", 100),
    account("c", "bank", -10),
    account("d", "old_type", 5),
    account("e", "cash", null),
  ]);
  expect(summary).toMatchObject({ total: 55, have: 105, owe: 50 });
  expect(summary.types).toEqual([
    { type: "bank", amount: 90, held: 100 },
    { type: "cash", amount: 0, held: 0 },
    { type: "credit_card", amount: -40, held: 0 },
    { type: "old_type", amount: 5, held: 5 },
  ]);
});

it("starts the household forecast at the total, keeping accounts without a forecast flat", () => {
  const accounts = [account("a", "bank", 100), account("archived", "bank", 12.5)];
  const result = householdForecast(accounts, new Map([["a", forecast(100, [110, 120])]]));
  expect(result.currentBalance).toBe(112.5);
  expect(result.timeline.map((item) => item.balance)).toEqual([122.5, 132.5]);
});

it("finds the first month below zero, except for credit cards, overdrawn accounts and later years", () => {
  expect(firstMonthBelowZero(account("a", "bank", 10), forecast(10, [5, -1, -6]))).toBe("2027-02");
  expect(firstMonthBelowZero(account("a", "bank", 10), forecast(10, [5, 0]))).toBeNull();
  expect(firstMonthBelowZero(account("a", "credit_card", 10), forecast(10, [-5]))).toBeNull();
  expect(firstMonthBelowZero(account("a", "bank", -3), forecast(-3, [-5]))).toBeNull();
  expect(firstMonthBelowZero(account("a", "bank", 10), forecast(10, [...Array(12).fill(1), -1]))).toBeNull();
  expect(firstMonthBelowZero(account("a", "bank", 10), undefined)).toBeNull();
});
