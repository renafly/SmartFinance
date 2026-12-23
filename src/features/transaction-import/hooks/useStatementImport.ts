import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { invalidateHouseholdData } from '@/lib/query-invalidation';
import { repositories } from '@/repositories';
import { transactionAutomationRepository } from '@/repositories/transaction-automation.repository';
import { transactionImportRepository } from '@/repositories/transaction-import.repository';
import type { AiSuggestion } from '@/features/transaction-intelligence/service';

import { parseCsv } from '../csv';
import { countStatuses, invalidRow, suggestCsvMapping } from '../preview';
import { extractPdfText } from '../services/extract-pdf-text';
import { parseMappedCsv } from '../statements/generic-csv';
import { buildStatementPreview, validateImportSelection, type StatementCategoryHistory } from '../statements/preview';
import { detectStatementParser, parseStatementCsv } from '../statements/registry';
import { transferChoiceFor, withTransferChoice, type TransferChoices } from '../transfer-choice';
import { StatementParseError, type ParsedStatement } from '../statements/types';
import type { CsvColumnMapping, ImportLocaleOptions, ImportPreview } from '../types';

/** A CSV no bank parser knows: its columns, first record and a guessed mapping, for the user to confirm. */
export type CsvMappingRequest = { headers: string[]; sample: Record<string, string>; suggestion: Partial<CsvColumnMapping> };
export type CsvMapping = { columns: CsvColumnMapping; locale: ImportLocaleOptions };
/** A reviewer's manual changes to one preview row. */
export type RowEdit = { title?: string; categoryId?: string | null };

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
  const [csvMappingRequest, setCsvMappingRequest] = useState<CsvMappingRequest | null>(null);
  // Kept across failed confirms so a retry reuses the same batch (the RPC is idempotent per batch).
  // shortcut: a batch left in 'preview' by a confirm that fails and is never retried is not cleaned up (it holds no transactions); add a cleanup job if import history shows clutter.
  // Bound to the exact selection: a changed selection gets a new batch, so a completed batch's old count
  // can never be returned for rows it didn't import (the RPC then refuses overlaps as already_imported).
  const batchIdRef = useRef<{ id: string; selectionKey: string } | null>(null);

  const analyze = useCallback(
    /**
     * `file` is a PDF statement; `csv` is the text of a CSV export. A CSV no bank parser knows
     * sets `csvMappingRequest` instead; call again with the user's `mapping`.
     */
    async ({ file, csv, mapping, fileName, accountId }: { file?: Blob; csv?: string; mapping?: CsvMapping; fileName: string; accountId: string }) => {
      batchIdRef.current = null;
      setAnalysis(null);
      setError(null);
      // Kept while re-reading with a mapping, so the user can adjust the columns.
      if (!mapping) setCsvMappingRequest(null);
      setIsAnalyzing(true);
      try {
        let statement: ParsedStatement | null;
        let invalid: { sourceRow: number; errors: string[] }[] = [];
        if (csv !== undefined && mapping) {
          ({ statement, invalid } = parseMappedCsv(csv, mapping.columns, mapping.locale));
        } else if (csv !== undefined) {
          statement = parseStatementCsv(csv);
          if (!statement) {
            const { headers, records } = parseCsv(csv);
            if (headers.length >= 2 && records.length > 0) {
              setCsvMappingRequest({ headers, sample: records[0], suggestion: suggestCsvMapping(headers) });
              return;
            }
          }
        } else {
          const items = file ? await extractPdfText(file) : [];
          const parser = items.length > 0 ? detectStatementParser(items) : null;
          statement = parser ? parser.parse(items) : null;
        }
        if (!statement) {
          setError('unsupported_format');
          return;
        }
        const [existing, counterparts, rules, incomeHistory, expenseHistory, categories] = await Promise.all([
          transactionImportRepository.listDuplicateCandidates(householdId, accountId, shiftDays(statement.periodStart, -3), shiftDays(statement.periodEnd, 3)).then(unwrap),
          transactionImportRepository.listTransferCounterparts(householdId, accountId, shiftDays(statement.periodStart, -3), shiftDays(statement.periodEnd, 3)).then(unwrap),
          transactionAutomationRepository.listActiveRules(householdId).then(unwrap),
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
        const activeCategoryNames = Object.fromEntries(categories.map((category) => [category.id, category.name]));
        let preview = buildStatementPreview({ statement, accountId, existing, categoryHistory, counterparts, rules, activeCategoryNames });
        if (invalid.length > 0) {
          const rows = [...preview.rows, ...invalid.map((row) => invalidRow(row.sourceRow, row.errors))].sort((a, b) => a.sourceRow - b.sourceRow);
          preview = { ...preview, rows, counts: countStatuses(rows) };
        }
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
    mutationFn: async ({
      selectedRows,
      investmentAccountId,
      transferChoices = new Map(),
      aiSuggestions = {},
      edits = {},
    }: {
      selectedRows: Set<number>;
      investmentAccountId: string | null;
      transferChoices?: TransferChoices;
      aiSuggestions?: Record<number, AiSuggestion[]>;
      edits?: Record<number, RowEdit>;
    }) => {
      if (!analysis) throw new Error('nothing_to_import');
      const { preview, statement, accountId, fileName } = analysis;
      const check = validateImportSelection({ rows: preview.rows, selectedRows, investmentAccountId, statementAccountId: accountId, transferChoices });
      if (!check.ok) throw new Error(check.reason);
      const acceptedDescriptions = new Map<number, string>();
      const rows = preview.rows.flatMap((row) => {
        if (!row.candidate || !selectedRows.has(row.sourceRow)) return [];
        const candidate = withTransferChoice(row.candidate, transferChoiceFor(row, transferChoices));
        for (const suggestion of aiSuggestions[row.sourceRow] ?? []) {
          if (suggestion.kind === 'category' && !candidate.categoryId) {
            const categoryId = suggestion.payload.category_id;
            if (typeof categoryId === 'string') candidate.categoryId = categoryId;
          }
          if (suggestion.kind === 'description') {
            const description = suggestion.payload.description;
            if (typeof description === 'string' && description.trim()) {
              const original = statement.rows.find((source) => source.sourceRow === row.sourceRow)?.title;
              if (original !== undefined) acceptedDescriptions.set(row.sourceRow, original);
              candidate.title = description.trim();
            }
          }
        }
        const edit = edits[row.sourceRow];
        const editedTitle = edit?.title?.trim();
        if (editedTitle && editedTitle !== candidate.title) {
          // The bank's wording is kept as the transaction's original bank text.
          const original = statement.rows.find((source) => source.sourceRow === row.sourceRow)?.title;
          if (original !== undefined) acceptedDescriptions.set(row.sourceRow, original);
          candidate.title = editedTitle;
        }
        if (edit && edit.categoryId !== undefined) {
          candidate.categoryId = edit.categoryId;
        }
        return [candidate];
      });
      // The batch is bound to the exact rows sent, transfer choices included.
      const selectionKey = `${JSON.stringify(rows.map((row) => [row.sourceRow, row.title, row.categoryId, row.pairTransactionId, row.counterpartAccountId]))}|${investmentAccountId ?? ''}`;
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
      const imported = unwrap(await transactionImportRepository.importRows(batchId, rows, investmentAccountId));
      batchIdRef.current = null;
      let bankDescriptionsFailed = false;
      if (acceptedDescriptions.size > 0) {
        const created = await transactionImportRepository.listBatchTransactions(batchId);
        if (created.error) {
          bankDescriptionsFailed = true;
        } else {
          for (const transaction of created.data ?? []) {
            const original = acceptedDescriptions.get(transaction.import_source_row);
            if (original === undefined) continue;
            const saved = await transactionImportRepository.preserveBankDescription(transaction.id, original);
            if (saved.error) bankDescriptionsFailed = true;
          }
        }
      }
      return { batchId, imported, bankDescriptionsFailed };
    },
    onSuccess: () => void invalidateHouseholdData(queryClient),
  });

  const undoMutation = useMutation({
    mutationFn: async (batchId: string) => unwrap(await transactionImportRepository.rollbackBatch(batchId)),
    onSuccess: () => void invalidateHouseholdData(queryClient),
  });

  return {
    analyze,
    preview: analysis?.preview ?? null,
    statement: analysis?.statement ?? null,
    fileName: analysis?.fileName ?? null,
    accountId: analysis?.accountId ?? null,
    error,
    isAnalyzing,
    csvMappingRequest,
    confirm: confirmMutation.mutateAsync,
    isImporting: confirmMutation.isPending,
    undo: undoMutation.mutateAsync,
    isUndoing: undoMutation.isPending,
  };
}
