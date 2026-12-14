import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { invalidateHouseholdData } from '@/lib/query-invalidation';
import { repositories } from '@/repositories';
import { transactionImportRepository } from '@/repositories/transaction-import.repository';

import { extractPdfText } from '../services/extract-pdf-text';
import { buildStatementPreview, validateImportSelection, type StatementCategoryHistory } from '../statements/preview';
import { detectStatementParser } from '../statements/registry';
import { StatementParseError, type ParsedStatement } from '../statements/types';
import type { ImportPreview } from '../types';

type Analysis = { preview: ImportPreview; statement: ParsedStatement; accountId: string; fileName: string };

/** Turns anything thrown (Error, PostgrestError, StatementParseError) into an error code / message. */
export function importErrorCode(error: unknown): string {
  if (error instanceof StatementParseError) return error.code;
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : 'unknown_error';
}

function shiftDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function unwrap<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

export function useStatementImport({ householdId, userId }: { householdId: string; userId: string }) {
  const queryClient = useQueryClient();
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  // Kept across failed confirms so a retry reuses the same batch (the RPC is idempotent per batch).
  // shortcut: a batch left in 'preview' by a confirm that fails and is never retried is not cleaned up (it holds no transactions); add a cleanup job if import history shows clutter.
  // Bound to the exact selection: a changed selection gets a new batch, so a completed batch's old count
  // can never be returned for rows it didn't import (the RPC then refuses overlaps as already_imported).
  const batchIdRef = useRef<{ id: string; selectionKey: string } | null>(null);

  const analyze = useCallback(
    async ({ file, fileName, accountId }: { file: Blob; fileName: string; accountId: string }) => {
      batchIdRef.current = null;
      setAnalysis(null);
      setError(null);
      setIsAnalyzing(true);
      try {
        const items = await extractPdfText(file);
        const parser = items.length > 0 ? detectStatementParser(items) : null;
        if (!parser) {
          setError('unsupported_format');
          return;
        }
        const statement = parser.parse(items);
        const [existing, repositionRuns, incomeHistory, expenseHistory, categories] = await Promise.all([
          transactionImportRepository.listDuplicateCandidates(householdId, accountId, shiftDays(statement.periodStart, -3), shiftDays(statement.periodEnd, 3)).then(unwrap),
          transactionImportRepository.listRepositionRuns(householdId, accountId, shiftDays(statement.periodStart, -7), shiftDays(statement.periodEnd, 7)).then(unwrap),
          repositories.transactions.listCategorySuggestionHistory(householdId, 'income', 500).then(unwrap),
          repositories.transactions.listCategorySuggestionHistory(householdId, 'expense', 500).then(unwrap),
          repositories.categories.listForHousehold(householdId).then(unwrap),
        ]);
        const activeCategoryIds = new Set(categories.map((category) => category.id));
        const categoryHistory: StatementCategoryHistory = [...incomeHistory, ...expenseHistory].flatMap((row) =>
          row.category_id && row.category && activeCategoryIds.has(row.category_id)
            ? [{
                title: row.title,
                accountId: row.account_id,
                categoryId: row.category_id,
                categoryName: row.category.name,
                transactionDate: row.transaction_date,
                createdAt: row.created_at,
                transactionType: row.type === 'income' ? ('income' as const) : ('expense' as const),
              }]
            : [],
        );
        const preview = buildStatementPreview({ statement, accountId, existing, categoryHistory, repositionRuns });
        setAnalysis({ preview, statement, accountId, fileName });
      } catch (caught) {
        setError(importErrorCode(caught));
      } finally {
        setIsAnalyzing(false);
      }
    },
    [householdId],
  );

  const confirmMutation = useMutation({
    mutationFn: async ({ selectedRows, investmentAccountId }: { selectedRows: Set<number>; investmentAccountId: string | null }) => {
      if (!analysis) throw new Error('nothing_to_import');
      const { preview, statement, accountId, fileName } = analysis;
      const check = validateImportSelection({ rows: preview.rows, selectedRows, investmentAccountId, statementAccountId: accountId });
      if (!check.ok) throw new Error(check.reason);
      const selectionKey = `${[...selectedRows].sort((a, b) => a - b).join(',')}|${investmentAccountId ?? ''}`;
      if (batchIdRef.current?.selectionKey !== selectionKey) {
        const batch = unwrap(await transactionImportRepository.createBatch({
          householdId,
          accountId,
          createdBy: userId,
          fileName,
          totalRows: preview.rows.length,
          mapping: { parser: statement.parserId, parserVersion: statement.parserVersion },
        }));
        batchIdRef.current = { id: batch.id, selectionKey };
      }
      const batchId = batchIdRef.current.id;
      const rows = preview.rows.flatMap((row) => (row.candidate && selectedRows.has(row.sourceRow) ? [row.candidate] : []));
      const imported = unwrap(await transactionImportRepository.importRows(batchId, rows, investmentAccountId));
      batchIdRef.current = null;
      return { batchId, imported };
    },
    onSuccess: () => invalidateHouseholdData(queryClient),
  });

  const undoMutation = useMutation({
    mutationFn: async (batchId: string) => unwrap(await transactionImportRepository.rollbackBatch(batchId)),
    onSuccess: () => invalidateHouseholdData(queryClient),
  });

  return {
    analyze,
    preview: analysis?.preview ?? null,
    statement: analysis?.statement ?? null,
    accountId: analysis?.accountId ?? null,
    error,
    isAnalyzing,
    confirm: confirmMutation.mutateAsync,
    isImporting: confirmMutation.isPending,
    undo: undoMutation.mutateAsync,
    isUndoing: undoMutation.isPending,
  };
}
