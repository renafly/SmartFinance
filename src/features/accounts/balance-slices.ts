import { ACCOUNT_TYPE_ORDER } from "./account-ordering";
import type { AccountWithBalance } from "./types";

export type BalanceSlice = { key: string; label: string; value: number; accounts: AccountWithBalance[] };

type BalanceSlicesInput = {
  accounts: readonly AccountWithBalance[];
  pots: readonly { id: string; name: string }[];
  assignments: readonly { pot_id: string; account_id: string }[];
  typeLabel: (type: string) => string;
  potLabel: (name: string) => string;
};

/**
 * Slices of the balance chart: one per account type, then one per saving pot.
 * An account that backs a pot counts in the pot only. Negative balances count
 * as zero, and a slice with nothing in it is left out.
 */
export function buildBalanceSlices({ accounts, pots, assignments, typeLabel, potLabel }: BalanceSlicesInput): BalanceSlice[] {
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const potIds = new Set(pots.map((pot) => pot.id));
  const potAccountIds = new Set(
    assignments.filter((assignment) => potIds.has(assignment.pot_id)).map((assignment) => assignment.account_id),
  );
  const slice = (key: string, label: string, members: AccountWithBalance[]): BalanceSlice => ({
    key,
    label,
    value: members.reduce((sum, account) => sum + Math.max(0, Number(account.current_balance ?? 0)), 0),
    accounts: members,
  });

  return [
    ...ACCOUNT_TYPE_ORDER.map((type) =>
      slice(`type-${type}`, typeLabel(type), accounts.filter((account) => account.type === type && !potAccountIds.has(account.id))),
    ),
    ...pots.map((pot) =>
      slice(
        `pot-${pot.id}`,
        potLabel(pot.name),
        assignments.flatMap((assignment) => {
          const account = assignment.pot_id === pot.id ? accountById.get(assignment.account_id) : undefined;
          return account ? [account] : [];
        }),
      ),
    ),
  ].filter(({ value }) => value > 0);
}
