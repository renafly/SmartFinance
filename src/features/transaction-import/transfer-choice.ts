import type { ImportPreviewRow, ImportTransactionCandidate, TransferChoice } from './types';

/** Choices the reviewer made, by source row; rows absent from the map use defaultTransferChoice. */
export type TransferChoices = Map<number, TransferChoice>;

/**
 * Before the reviewer touches a row: a high-confidence existing match is paired, a match with
 * another pending notification creates the other leg on its account, and a row that only looks
 * like an own transfer (holder's name) has no default: undefined means it still needs a decision.
 */
export function defaultTransferChoice(row: ImportPreviewRow): TransferChoice | undefined {
  const match = row.transferMatch;
  if (match?.confidence === 'high') {
    return match.transactionId
      ? { kind: 'pair', transactionId: match.transactionId, accountId: match.accountId }
      : { kind: 'new', accountId: match.accountId };
  }
  if (row.status === 'own_transfer') return undefined;
  return { kind: 'none' };
}

export function transferChoiceFor(row: ImportPreviewRow, choices: TransferChoices): TransferChoice | undefined {
  return choices.get(row.sourceRow) ?? defaultTransferChoice(row);
}

/** The candidate as it will be imported: the choice decides whether (and how) it becomes a transfer leg. */
export function withTransferChoice(candidate: ImportTransactionCandidate, choice: TransferChoice | undefined): ImportTransactionCandidate {
  if (candidate.investment || !choice || choice.kind === 'none') {
    return { ...candidate, pairTransactionId: null, counterpartAccountId: null };
  }
  return {
    ...candidate,
    // A transfer leg carries no income/expense category.
    categoryId: null,
    categoryName: null,
    pairTransactionId: choice.kind === 'pair' ? choice.transactionId : null,
    counterpartAccountId: choice.accountId,
  };
}

export function isTransferChoice(choice: TransferChoice | undefined): boolean {
  return !!choice && choice.kind !== 'none';
}

/** Selected rows that look like own transfers but have no decision yet. */
export function rowsNeedingTransferDecision(rows: ImportPreviewRow[], selectedRows: Set<number>, choices: TransferChoices): ImportPreviewRow[] {
  return rows.filter((row) => selectedRows.has(row.sourceRow) && row.candidate && !row.candidate.investment && transferChoiceFor(row, choices) === undefined);
}

/** Rows ticked before the reviewer changes anything: ready ones, and own transfers whose other leg is settled. */
export function defaultSelectedRows(rows: ImportPreviewRow[]): Set<number> {
  return new Set(
    rows
      .filter((row) => row.status === 'ready' || (row.status === 'own_transfer' && isTransferChoice(defaultTransferChoice(row))))
      .map((row) => row.sourceRow),
  );
}
