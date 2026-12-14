import { destinationTotals } from '@/features/replenishments/history/destination-totals';

export type RepositionRunInput = {
  runId: string;
  runTitle: string | null;
  confirmedAt: string;
  sources: { pot_id: string | null; resolved_account_id: string; amount: number }[];
  transactions: {
    account_id: string;
    amount: number;
    new_sources: { source_type: string; account_id: string | null; pot_id: string | null; amount: number }[] | null;
  }[];
};

/** A bank transfer a confirmed replenishment should have caused into the statement account. */
export type ExpectedReposition = { runId: string; runTitle: string | null; sourceAccountId: string; amount: number; confirmedAt: string };

/**
 * One expected incoming transfer per outside account that funded a run's expenses on the statement account.
 * Pots backed by the statement account itself move no money and produce nothing.
 */
export function expectedRepositionTransfers(runs: RepositionRunInput[], statementAccountId: string): ExpectedReposition[] {
  return runs.flatMap((run) => {
    const sourceAccount = (source: { account_id: string | null; pot_id: string | null }) =>
      (source.pot_id ? run.sources.find((s) => s.pot_id === source.pot_id)?.resolved_account_id : null) ?? source.account_id ?? 'unknown';
    const entry = destinationTotals(
      run.transactions.map((transaction) => ({ ...transaction, account: null })),
      sourceAccount,
    ).find((total) => total.accountId === statementAccountId);
    if (!entry) return [];
    const expected = (sourceAccountId: string, amount: number): ExpectedReposition => ({
      runId: run.runId,
      runTitle: run.runTitle,
      sourceAccountId,
      amount,
      confirmedAt: run.confirmedAt,
    });

    if (entry.bySource.length > 0) {
      // 'unknown' = a source we can't resolve to an account; better unmatched (row stays visible) than guessed.
      return entry.bySource
        .filter((source) => source.label !== statementAccountId && source.label !== 'unknown')
        .map((source) => expected(source.label, source.amount));
    }

    // Older runs didn't record per-expense sources: only safe when one outside account paid for everything.
    const outside = run.sources.filter((source) => source.resolved_account_id !== statementAccountId);
    const inside = run.sources.filter((source) => source.resolved_account_id === statementAccountId);
    return outside.length === 1 && inside.length === 0 ? [expected(outside[0].resolved_account_id, entry.amount)] : [];
  });
}
