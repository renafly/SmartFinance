import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { StatementCategoryHistory } from '@/features/transaction-import/statements/preview';
import { invalidateHouseholdData } from '@/lib/query-invalidation';
import { repositories } from '@/repositories';
import { transactionAutomationRepository } from '@/repositories/transaction-automation.repository';
import { notificationCaptureRepository } from '@/repositories/notification-capture.repository';
import { transactionImportRepository } from '@/repositories/transaction-import.repository';
import type { AiSuggestion } from '@/features/transaction-intelligence/service';

import { NotificationCapture, type CaptureStatus } from '../../../../modules/kintally-notification-capture/src';
import { rowsNeedingTransferDecision, transferChoiceFor, withTransferChoice, type TransferChoices } from '@/features/transaction-import/transfer-choice';
import { buildInboxGroups } from '../candidates';
import { notificationParsers } from '../registry';
import { emptyCaptureState, loadCaptureState, saveCaptureState, type CaptureState } from '../store';
import { accountByKeyFrom, fromCandidateRow, syncCaptures } from '../sync';

type AccountLike = { id: string; currency: string; owner_profile_id?: string | null };

function unwrap<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

function shiftDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/**
 * Review inbox: uploads parsed notifications from this phone to transaction_candidates (raw text stays on the phone),
 * classifies the pending ones against existing transactions, and confirms them through the statement-import RPC.
 */
/** Pending captures this person may act on. Shares the inbox's cache, so a count elsewhere costs no extra request. */
export function usePendingCaptures(householdId: string, userId: string) {
  return useQuery({
    queryKey: ['notification-capture', 'pending', householdId, userId],
    enabled: !!householdId && !!userId,
    queryFn: async () => unwrap(await notificationCaptureRepository.listPendingCandidates(householdId)).map(fromCandidateRow),
  });
}

export function useNotificationInbox({ householdId, userId, accounts }: { householdId: string; userId: string; accounts: AccountLike[] }) {
  const queryClient = useQueryClient();
  const scope = `${userId}:${householdId}`;
  const [state, setState] = useState<CaptureState>(() => loadCaptureState(scope));
  const [status, setStatus] = useState<CaptureStatus | null>(null);

  // Always read-modify-write the stored copy, and persist before touching the native log.
  const mutate = useCallback((change: (current: CaptureState) => CaptureState) => {
    const next = change(loadCaptureState(scope));
    saveCaptureState(scope, next);
    setState(next);
  }, [scope]);

  const pendingKey = ['notification-capture', 'pending', householdId, userId];
  const pendingQuery = usePendingCaptures(householdId, userId);
  const pending = useMemo(() => pendingQuery.data ?? [], [pendingQuery.data]);

  // Bank app (+ last 4 digits) → account, stored per person in notification_account_mappings.
  const mappingsQuery = useQuery({
    queryKey: ['notification-capture', 'mappings', householdId, userId],
    enabled: !!householdId && !!userId,
    queryFn: async () => accountByKeyFrom(unwrap(await notificationCaptureRepository.listMappings(householdId))),
  });
  const accountByKey = useMemo(() => mappingsQuery.data ?? {}, [mappingsQuery.data]);
  // Keyed on the ids: callers pass a new array each render, which would re-run the upload every time.
  // Uploads only ever go to this person's own or shared accounts; `accounts` also has the other members' ones, to review.
  const accountIds = accounts.filter((account) => !account.owner_profile_id || account.owner_profile_id === userId).map((account) => account.id).join(',');
  const usableAccountIds = useMemo(() => new Set(accountIds.split(',').filter(Boolean)), [accountIds]);

  const sync = useCallback(() => {
    // Until auth and the mappings have loaded, uploading would file items without their account.
    if (!householdId || !userId || !mappingsQuery.isSuccess) return;
    setState(loadCaptureState(scope));
    if (NotificationCapture) setStatus(NotificationCapture.getStatus());
    void (async () => {
      const upload = (rows: Parameters<typeof notificationCaptureRepository.uploadCandidates>[0]) => notificationCaptureRepository.uploadCandidates(rows);
      const legacy = loadCaptureState(scope).pending;
      if (legacy.length > 0) {
        // One-time move of items kept on this phone before the table existed; cleared only once uploaded.
        const result = await syncCaptures({
          householdId, upload, parsers: [], accountByKey, usableAccountIds,
          capture: { readCaptured: () => [], removeCaptured: () => {} },
          pending: legacy,
        });
        if (!result.error) mutate((current) => ({ ...current, pending: [] }));
      }
      await syncCaptures({ householdId, capture: NotificationCapture, parsers: notificationParsers, upload, accountByKey, usableAccountIds });
      await queryClient.invalidateQueries({ queryKey: pendingKey });
    })();
    // pendingKey is derived from householdId/userId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountByKey, householdId, mappingsQuery.isSuccess, mutate, queryClient, scope, usableAccountIds, userId]);

  // Syncs with the native capture module and the server: an effect is the right place.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(sync, [sync]);

  const mapAccountMutation = useMutation({
    mutationFn: async ({ key, accountId }: { key: string; accountId: string }) => {
      unwrap(await notificationCaptureRepository.upsertMapping(householdId, key, accountId));
      // Also file this person's still-unmapped items, so the household can review them too.
      unwrap(await notificationCaptureRepository.assignAccount(householdId, userId, key, accountId));
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notification-capture', 'mappings', householdId, userId] });
      await queryClient.invalidateQueries({ queryKey: pendingKey });
    },
  });

  // One-time move of mappings saved on this phone (before the table existed). Each is cleared only once uploaded.
  const legacyAccounts = state.accounts;
  useEffect(() => {
    if (!mappingsQuery.isSuccess || Object.keys(legacyAccounts).length === 0) return;
    void (async () => {
      const uploaded: string[] = [];
      for (const [key, accountId] of Object.entries(legacyAccounts)) {
        const result = await notificationCaptureRepository.upsertMapping(householdId, key, accountId);
        if (!result.error) uploaded.push(key);
      }
      if (uploaded.length === 0) return;
      mutate((current) => ({ ...current, accounts: Object.fromEntries(Object.entries(current.accounts).filter(([key]) => !uploaded.includes(key))) }));
      await queryClient.invalidateQueries({ queryKey: ['notification-capture', 'mappings', householdId, userId] });
    })();
  }, [householdId, legacyAccounts, mappingsQuery.isSuccess, mutate, queryClient, userId]);

  const currencyByAccount = useMemo(() => Object.fromEntries(accounts.map((account) => [account.id, account.currency])), [accounts]);
  const mapped = useMemo(() => buildInboxGroups({ pending, accountByPackage: accountByKey, currencyByAccount, existingByAccount: {} }), [pending, accountByKey, currencyByAccount]);

  // One duplicate-candidate window per account, covering its pending dates ±3 days (same rule as statements).
  const windows = mapped.groups.map((group) => ({
    accountId: group.accountId,
    from: shiftDays(group.items[0].date, -3),
    to: shiftDays(group.items[group.items.length - 1].date, 3),
  }));
  const existingQuery = useQuery({
    queryKey: ['notification-inbox', 'existing', householdId, windows],
    enabled: !!householdId && windows.length > 0,
    queryFn: async () => {
      const perAccount = await Promise.all(windows.map(async (w) => {
        const [existing, counterparts] = await Promise.all([
          transactionImportRepository.listDuplicateCandidates(householdId, w.accountId, w.from, w.to).then(unwrap),
          transactionImportRepository.listTransferCounterparts(householdId, w.accountId, w.from, w.to).then(unwrap),
        ]);
        return { accountId: w.accountId, existing, counterparts };
      }));
      return {
        existingByAccount: Object.fromEntries(perAccount.map((a) => [a.accountId, a.existing])),
        counterpartsByAccount: Object.fromEntries(perAccount.map((a) => [a.accountId, a.counterparts])),
      };
    },
  });

  // Same inputs as the statement import: the household's categorised history, active categories and rules.
  const suggestionsQuery = useQuery({
    queryKey: ['notification-inbox', 'suggestions', householdId],
    enabled: !!householdId && windows.length > 0,
    queryFn: async () => {
      const [incomeHistory, expenseHistory, categories, rules] = await Promise.all([
        repositories.transactions.listCategorySuggestionHistory(householdId, 'income', 500).then(unwrap),
        repositories.transactions.listCategorySuggestionHistory(householdId, 'expense', 500).then(unwrap),
        repositories.categories.listForHousehold(householdId).then(unwrap),
        transactionAutomationRepository.listActiveRules(householdId).then(unwrap),
      ]);
      const categoryNames: Record<string, string> = Object.fromEntries(categories.map((category) => [category.id, category.name]));
      const categoryHistory: StatementCategoryHistory = [...incomeHistory, ...expenseHistory].flatMap((row) =>
        row.category_id && row.category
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
      return { categoryNames, categoryHistory, rules };
    },
  });

  const inbox = useMemo(
    () => (existingQuery.data && suggestionsQuery.data
      ? buildInboxGroups({ pending, accountByPackage: accountByKey, currencyByAccount, ...existingQuery.data, ...suggestionsQuery.data })
      : { groups: [], unmapped: mapped.unmapped }),
    [existingQuery.data, suggestionsQuery.data, pending, accountByKey, currencyByAccount, mapped.unmapped],
  );

  const confirmMutation = useMutation({
    mutationFn: async ({
      accountId,
      ids,
      transferChoices = new Map(),
      aiSuggestions = {},
      descriptions = {},
    }: {
      accountId: string;
      ids: string[];
      transferChoices?: TransferChoices;
      aiSuggestions?: Record<string, AiSuggestion[]>;
      /** Names typed on the rows by item id: confirming right after typing must not race the save. */
      descriptions?: Record<string, string>;
    }) => {
      const group = inbox.groups.find((candidate) => candidate.accountId === accountId);
      if (!group) throw new Error('nothing_to_import');
      const chosen = new Set(ids);
      const picked = group.rows.flatMap((row, index) => (chosen.has(group.items[index].id) && row.status !== 'exact_duplicate' && row.status !== 'invalid' && row.status !== 'reposition' && row.candidate ? [{ row, item: group.items[index] }] : []));
      if (picked.length === 0) throw new Error('nothing_selected');
      if (rowsNeedingTransferDecision(picked.map(({ row }) => row), new Set(picked.map(({ row }) => row.sourceRow)), transferChoices).length > 0) {
        throw new Error('transfer_account_required');
      }
      const acceptedDescriptions = new Map<number, string>();
      const toImport = picked.map(({ row, item }) => {
        const candidate = withTransferChoice(row.candidate!, transferChoiceFor(row, transferChoices));
        const bankTitle = item.bankTitle ?? item.title;
        const named = (descriptions[item.id] ?? (item.bankTitle ? item.title : '')).trim();
        candidate.title = named || bankTitle;
        if (named && named !== bankTitle) acceptedDescriptions.set(candidate.sourceRow, bankTitle);
        for (const suggestion of aiSuggestions[item.id] ?? []) {
          if (suggestion.kind === 'category' && !candidate.categoryId && item.categoryOverride === undefined) {
            const categoryId = suggestion.payload.category_id;
            if (typeof categoryId === 'string') candidate.categoryId = categoryId;
          }
          if (suggestion.kind === 'description' && !named) {
            const description = suggestion.payload.description;
            if (typeof description === 'string' && description.trim()) {
              acceptedDescriptions.set(candidate.sourceRow, bankTitle);
              candidate.title = description.trim();
            }
          }
        }
        return { row, item, candidate };
      });
      // The other side's own pending notification is covered by the leg created on its account.
      const coveredIds = toImport.flatMap(({ row, candidate }) =>
        row.transferMatch?.captureId && candidate.counterpartAccountId === row.transferMatch.accountId && !candidate.pairTransactionId
          ? [row.transferMatch.captureId]
          : [],
      );
      const today = new Date().toISOString().slice(0, 10);
      const batch = unwrap(await transactionImportRepository.createBatch({
        householdId,
        accountId,
        createdBy: userId,
        fileName: `Notifications ${today}`,
        totalRows: group.rows.length,
        mapping: { source: 'android_notification', parsers: [...new Set(picked.map(({ item }) => item.parserId))] },
      }));
      const imported = unwrap(await transactionImportRepository.importRows(batch.id, toImport.map(({ candidate }) => candidate), null));
      const importedIds = [...picked.map(({ item }) => item.id), ...coveredIds];
      unwrap(await notificationCaptureRepository.setCandidateStatus(importedIds, 'imported', batch.id));
      // The import RPC takes no tags, so they go on afterwards; a failure keeps the import and is reported.
      const tagsBySourceRow = new Map(picked.flatMap(({ row, item }) => (item.tagIds?.length ? [[row.sourceRow, item.tagIds] as const] : [])));
      let taggedTransactionIds: string[] = [];
      let tagsFailed = false;
      let bankDescriptionsFailed = false;
      if (tagsBySourceRow.size > 0 || acceptedDescriptions.size > 0) {
        try {
          const created = unwrap(await notificationCaptureRepository.listBatchTransactions(batch.id));
          const byTagSet = new Map<string, { tagIds: string[]; transactionIds: string[] }>();
          for (const transaction of created) {
            const tagIds = tagsBySourceRow.get(transaction.import_source_row);
            const originalDescription = acceptedDescriptions.get(transaction.import_source_row);
            if (originalDescription !== undefined) {
              const { error } = await transactionImportRepository.preserveBankDescription(transaction.id, originalDescription);
              if (error) bankDescriptionsFailed = true;
            }
            if (!tagIds) continue;
            const key = [...tagIds].sort().join(',');
            const entry = byTagSet.get(key) ?? { tagIds, transactionIds: [] };
            entry.transactionIds.push(transaction.id);
            byTagSet.set(key, entry);
          }
          taggedTransactionIds = [...byTagSet.values()].flatMap((entry) => entry.transactionIds);
          for (const entry of byTagSet.values()) {
            unwrap(await transactionAutomationRepository.replaceTags(householdId, entry.transactionIds, entry.tagIds));
          }
        } catch {
          if (tagsBySourceRow.size > 0) tagsFailed = true;
          if (acceptedDescriptions.size > 0) bankDescriptionsFailed = true;
        }
      }
      return { batchId: batch.id, imported, ids: importedIds, taggedTransactionIds, tagsFailed, bankDescriptionsFailed };
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: pendingKey });
      await invalidateHouseholdData(queryClient);
    },
  });

  const undoMutation = useMutation({
    mutationFn: async ({ batchId, ids, taggedTransactionIds = [] }: { batchId: string; ids: string[]; taggedTransactionIds?: string[] }) => {
      // Rollback refuses a batch whose transactions carry tags (import_batch_modified), so remove ours first.
      if (taggedTransactionIds.length > 0) unwrap(await transactionAutomationRepository.replaceTags(householdId, taggedTransactionIds, []));
      unwrap(await transactionImportRepository.rollbackBatch(batchId));
      unwrap(await notificationCaptureRepository.setCandidateStatus(ids, 'pending', null));
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: pendingKey });
      await invalidateHouseholdData(queryClient);
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Parameters<typeof notificationCaptureRepository.updateCandidate>[1] }) =>
      unwrap(await notificationCaptureRepository.updateCandidate(id, patch)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: pendingKey }),
  });

  const dismissMutation = useMutation({
    mutationFn: async (ids: string[]) => unwrap(await notificationCaptureRepository.setCandidateStatus(ids, 'dismissed')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: pendingKey }),
  });

  return {
    state,
    status,
    /** Pending items this person may act on (their own, plus every household one that has an account). */
    pending,
    inbox,
    isLoading: pendingQuery.isLoading || mappingsQuery.isLoading || existingQuery.isLoading || suggestionsQuery.isLoading,
    /** Mapping key (`accountKey`) → account id, from notification_account_mappings. */
    accounts: accountByKey,
    sync,
    consent: () => mutate((current) => ({ ...current, consentAt: Date.now() })),
    turnOff: () => mutate(() => emptyCaptureState()),
    /** `key` is `accountKey(item)`: `<package>#<last4>` or `<package>` for the whole bank app. */
    mapAccount: (key: string, accountId: string) => mapAccountMutation.mutateAsync({ key, accountId }),
    dismiss: dismissMutation.mutateAsync,
    /** `null` = an explicit "no category", which also beats a rule or history match. */
    setCategory: (id: string, categoryId: string | null) =>
      reviewMutation.mutateAsync({ id, patch: { category_id: categoryId, category_cleared: categoryId === null } }),
    /** Empty text goes back to the captured title. */
    setDescription: (id: string, text: string) => reviewMutation.mutateAsync({ id, patch: { description: text.trim() || null } }),
    setTags: (id: string, tagIds: string[]) => reviewMutation.mutateAsync({ id, patch: { tag_ids: tagIds } }),
    confirm: confirmMutation.mutateAsync,
    isConfirming: confirmMutation.isPending,
    undo: undoMutation.mutateAsync,
    isUndoing: undoMutation.isPending,
  };
}
