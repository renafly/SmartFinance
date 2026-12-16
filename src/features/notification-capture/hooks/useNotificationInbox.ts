import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { StatementCategoryHistory } from '@/features/transaction-import/statements/preview';
import { expectedRepositionTransfers } from '@/features/transaction-import/statements/repositions';
import { invalidateHouseholdData } from '@/lib/query-invalidation';
import { repositories } from '@/repositories';
import { transactionAutomationRepository } from '@/repositories/transaction-automation.repository';
import { notificationCaptureRepository } from '@/repositories/notification-capture.repository';
import { transactionImportRepository } from '@/repositories/transaction-import.repository';

import { NotificationCapture, type CaptureStatus } from '../../../../modules/kintally-notification-capture/src';
import { accountKey, buildInboxGroups, captureId, pendingFromCaptured } from '../candidates';
import { notificationParsers } from '../registry';
import { emptyCaptureState, loadCaptureState, mergePending, removePending, saveCaptureState, type CaptureState } from '../store';
import type { PendingCapture } from '../types';

type AccountLike = { id: string; currency: string };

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
 * Device-side inbox: drains the native capture log through the parsers into a pending list (on this phone only),
 * classifies pending items against existing transactions, and confirms them through the statement-import RPC.
 */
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

  const sync = useCallback(() => {
    // Until auth has loaded, the scope is incomplete: draining now would file items under the wrong key and lose them.
    if (!householdId || !userId) return;
    setState(loadCaptureState(scope));
    if (!NotificationCapture) return;
    const { pending, handled } = pendingFromCaptured(NotificationCapture.readCaptured(), notificationParsers);
    if (pending.length > 0) mutate((current) => mergePending(current, pending));
    if (handled.length > 0) NotificationCapture.removeCaptured(handled.map(captureId));
    setStatus(NotificationCapture.getStatus());
  }, [householdId, mutate, scope, userId]);

  useEffect(sync, [sync]);

  // Bank app (+ last 4 digits) → account, stored per person in notification_account_mappings.
  const mappingsQuery = useQuery({
    queryKey: ['notification-capture', 'mappings', householdId, userId],
    enabled: !!householdId && !!userId,
    queryFn: async () => Object.fromEntries(
      unwrap(await notificationCaptureRepository.listMappings(householdId))
        .map((row) => [accountKey({ packageName: row.package_name, accountRef: row.account_ref || undefined }), row.account_id]),
    ) as Record<string, string>,
  });
  const accountByKey = useMemo(() => mappingsQuery.data ?? {}, [mappingsQuery.data]);

  const mapAccountMutation = useMutation({
    mutationFn: async ({ key, accountId }: { key: string; accountId: string }) =>
      unwrap(await notificationCaptureRepository.upsertMapping(householdId, key, accountId)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notification-capture', 'mappings', householdId, userId] }),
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
  const mapped = useMemo(() => buildInboxGroups({ pending: state.pending, accountByPackage: accountByKey, currencyByAccount, existingByAccount: {} }), [state, accountByKey, currencyByAccount]);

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
        const [existing, runs] = await Promise.all([
          transactionImportRepository.listDuplicateCandidates(householdId, w.accountId, w.from, w.to).then(unwrap),
          transactionImportRepository.listRepositionRuns(householdId, w.accountId, shiftDays(w.from, -4), shiftDays(w.to, 4)).then(unwrap),
        ]);
        return { accountId: w.accountId, existing, repositions: expectedRepositionTransfers(runs, w.accountId) };
      }));
      return {
        existingByAccount: Object.fromEntries(perAccount.map((a) => [a.accountId, a.existing])),
        repositionsByAccount: Object.fromEntries(perAccount.map((a) => [a.accountId, a.repositions])),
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
      ? buildInboxGroups({ pending: state.pending, accountByPackage: accountByKey, currencyByAccount, ...existingQuery.data, ...suggestionsQuery.data })
      : { groups: [], unmapped: mapped.unmapped }),
    [existingQuery.data, suggestionsQuery.data, state, accountByKey, currencyByAccount, mapped.unmapped],
  );

  const confirmMutation = useMutation({
    mutationFn: async ({ accountId, ids }: { accountId: string; ids: string[] }) => {
      const group = inbox.groups.find((candidate) => candidate.accountId === accountId);
      if (!group) throw new Error('nothing_to_import');
      const chosen = new Set(ids);
      const picked = group.rows.flatMap((row, index) => (chosen.has(group.items[index].id) && row.status !== 'exact_duplicate' && row.status !== 'invalid' && row.status !== 'reposition' && row.candidate ? [{ row, item: group.items[index] }] : []));
      if (picked.length === 0) throw new Error('nothing_selected');
      const today = new Date().toISOString().slice(0, 10);
      const batch = unwrap(await transactionImportRepository.createBatch({
        householdId,
        accountId,
        createdBy: userId,
        fileName: `Notifications ${today}`,
        totalRows: group.rows.length,
        mapping: { source: 'android_notification', parsers: [...new Set(picked.map(({ item }) => item.parserId))] },
      }));
      const imported = unwrap(await transactionImportRepository.importRows(batch.id, picked.map(({ row }) => row.candidate!), null));
      const items = picked.map(({ item }) => item);
      mutate((current) => removePending(current, items.map((item) => item.id)));
      return { batchId: batch.id, imported, items };
    },
    onSuccess: () => invalidateHouseholdData(queryClient),
  });

  const undoMutation = useMutation({
    mutationFn: async ({ batchId, items }: { batchId: string; items: PendingCapture[] }) => {
      unwrap(await transactionImportRepository.rollbackBatch(batchId));
      mutate((current) => mergePending(current, items));
    },
    onSuccess: () => invalidateHouseholdData(queryClient),
  });

  return {
    state,
    status,
    inbox,
    isLoading: mappingsQuery.isLoading || existingQuery.isLoading || suggestionsQuery.isLoading,
    /** Mapping key (`accountKey`) → account id, from notification_account_mappings. */
    accounts: accountByKey,
    sync,
    consent: () => mutate((current) => ({ ...current, consentAt: Date.now() })),
    turnOff: () => mutate(() => emptyCaptureState()),
    /** `key` is `accountKey(item)`: `<package>#<last4>` or `<package>` for the whole bank app. */
    mapAccount: (key: string, accountId: string) => mapAccountMutation.mutateAsync({ key, accountId }),
    dismiss: (ids: string[]) => mutate((current) => removePending(current, ids)),
    confirm: confirmMutation.mutateAsync,
    isConfirming: confirmMutation.isPending,
    undo: undoMutation.mutateAsync,
    isUndoing: undoMutation.isPending,
  };
}
