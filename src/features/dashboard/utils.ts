import type { MemberDetails } from './types';

export function getPersonLabel(member: MemberDetails | undefined, fallback: string) {
  return member?.fullName?.trim() || member?.email?.trim() || fallback;
}

export function sumBalances<T>(items: T[], getValue: (item: T) => number) {
  return items.reduce((sum, item) => sum + getValue(item), 0);
}

export function getPercent(value: number, total: number) {
  if (total <= 0) return 0;

  return Math.round((value / total) * 100);
}

/**
 * Drops any account already backing a saving pot from a list of accounts,
 * so Dashboard totals/cards/graphs built from account-type buckets
 * (every-day/investment/savings) never double-count a balance that's
 * already represented by that pot's own total. A pot's balance (see the
 * `saving_pot_balances` view) is the sum of its assigned accounts' entire
 * current balance, and each account can back at most one pot, so exclusion
 * is a simple set-membership check -- no partial allocation to reconcile.
 *
 * Deliberately narrower than "every account list in the Dashboard": Wage
 * Flow's account pickers intentionally keep listing every account (with its
 * pot shown as metadata) since "pot" means something different there --
 * only pass account lists that feed Dashboard totals/cards/graphs through
 * this helper.
 */
export function excludePotAssignedAccounts<T extends { id: string }>(
  accounts: T[],
  potAssignedAccountIds: ReadonlySet<string> | Iterable<string>,
): T[] {
  const excluded =
    potAssignedAccountIds instanceof Set ? potAssignedAccountIds : new Set(potAssignedAccountIds);
  return accounts.filter((account) => !excluded.has(account.id));
}
