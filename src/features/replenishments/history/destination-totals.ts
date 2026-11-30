// "Where did the money go" summary for a confirmed replenishment: per
// replenished (destination) account, the total it received and how much
// came from each source. Cents-based so many small rows never drift.

import { fromCents, toCents } from "../algorithm/money";

type NewSource = { source_type: string; account_id: string | null; pot_id: string | null; amount: number };

type CoveredTransaction = {
  account_id: string;
  account: { id: string; name: string } | null;
  amount: number;
  new_sources: NewSource[] | null;
};

export type DestinationTotal = {
  accountId: string;
  accountName: string;
  amount: number;
  /** Largest first; empty for legacy runs that didn't record sources per transaction. */
  bySource: { label: string; amount: number }[];
};

/** Destinations largest first, each with its per-source breakdown. */
export function destinationTotals(
  transactions: CoveredTransaction[],
  sourceLabel: (source: NewSource) => string,
): DestinationTotal[] {
  const byDestination = new Map<string, { name: string; cents: number; sources: Map<string, number> }>();

  for (const transaction of transactions) {
    const entry = byDestination.get(transaction.account_id) ?? {
      name: transaction.account?.name ?? transaction.account_id,
      cents: 0,
      sources: new Map<string, number>(),
    };
    entry.cents += toCents(transaction.amount);
    for (const source of transaction.new_sources ?? []) {
      const label = sourceLabel(source);
      entry.sources.set(label, (entry.sources.get(label) ?? 0) + toCents(source.amount));
    }
    byDestination.set(transaction.account_id, entry);
  }

  return [...byDestination.entries()]
    .map(([accountId, entry]) => ({
      accountId,
      accountName: entry.name,
      amount: fromCents(entry.cents),
      bySource: [...entry.sources.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([label, cents]) => ({ label, amount: fromCents(cents) })),
    }))
    .sort((a, b) => b.amount - a.amount);
}
