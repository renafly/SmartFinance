import type { CapturedNotification, NotificationParser, PendingCapture } from './types';
import { accountKey, captureId, pendingFromCaptured } from './candidates';

/** A row of public.transaction_candidates (numeric comes back from PostgREST as a string). */
export type CandidateRow = {
  id: string;
  household_id: string;
  created_by: string;
  capture_id: string;
  parser_id: string;
  parser_version: number;
  package_name: string;
  account_ref: string;
  account_id: string | null;
  kind: 'withdrawal' | null;
  generic_title: boolean;
  type: 'income' | 'expense';
  amount: number | string;
  currency: string;
  title: string;
  /** The reviewer's own text for the payment; absent until the column exists. */
  description?: string | null;
  occurred_on: string;
  posted_at: string;
  category_id: string | null;
  category_cleared: boolean;
  tag_ids: string[];
  status: 'pending' | 'dismissed' | 'imported';
  import_batch_id: string | null;
};

export type CandidateInsert = Omit<CandidateRow, 'id' | 'created_by' | 'description' | 'category_id' | 'category_cleared' | 'tag_ids' | 'status' | 'import_batch_id'>;

type CaptureLog = { readCaptured(): CapturedNotification[]; removeCaptured(ids: string[]): void };
type Upload = (rows: CandidateInsert[]) => Promise<{ error: unknown }>;

/**
 * Parses the native capture log on this phone and uploads the movements as `pending` candidates. Raw text never
 * leaves the phone. Entries are removed from the log only after the upload succeeds, so the log is the offline
 * queue; unrecognised entries always stay (Diagnostics sampler). Shared by the app and the background task.
 */
export async function syncCaptures(input: {
  householdId: string;
  capture: CaptureLog | null;
  parsers: NotificationParser[];
  upload: Upload;
  /** Mapping key (`accountKey`) → account id. */
  accountByKey: Record<string, string>;
  /** Accounts the user may still use (own or shared, not archived); anything else is uploaded unmapped. */
  usableAccountIds: Set<string>;
  /** Already-parsed items to upload as well (items kept on the phone by an older version). */
  pending?: PendingCapture[];
  now?: number;
}): Promise<{ uploaded: number; error?: unknown }> {
  if (!input.capture || !input.householdId) return { uploaded: 0 };
  const parsed = pendingFromCaptured(input.capture.readCaptured(), input.parsers, input.now);
  const pending = [...(input.pending ?? []), ...parsed.pending];
  const handled = parsed.handled;
  if (pending.length > 0) {
    const versions = new Map(input.parsers.map((parser) => [parser.id, parser.version]));
    const rows = pending.map((item): CandidateInsert => {
      const mapped = input.accountByKey[accountKey(item)] ?? input.accountByKey[item.packageName] ?? null;
      return {
        household_id: input.householdId,
        capture_id: item.id,
        parser_id: item.parserId,
        parser_version: versions.get(item.parserId) ?? 1,
        package_name: item.packageName,
        account_ref: item.accountRef ?? '',
        account_id: mapped && input.usableAccountIds.has(mapped) ? mapped : null,
        kind: item.kind ?? null,
        generic_title: !!item.genericTitle,
        type: item.direction === 'in' ? 'income' : 'expense',
        amount: item.amount,
        currency: item.currency.toUpperCase(),
        title: item.title,
        occurred_on: item.date,
        posted_at: new Date(item.postedAt).toISOString(),
      };
    });
    const { error } = await input.upload(rows);
    if (error) return { uploaded: 0, error };
  }
  if (handled.length > 0) input.capture.removeCaptured(handled.map(captureId));
  return { uploaded: pending.length };
}

/** notification_account_mappings rows → mapping key (`accountKey`) → account id. */
export const accountByKeyFrom = (rows: { package_name: string; account_ref: string; account_id: string }[]): Record<string, string> =>
  Object.fromEntries(rows.map((row) => [accountKey({ packageName: row.package_name, accountRef: row.account_ref || undefined }), row.account_id]));

/** Back to the shape the inbox classifies; `id` is the row id (used to confirm, dismiss and undo). */
export function fromCandidateRow(row: CandidateRow): PendingCapture {
  return {
    id: row.id,
    packageName: row.package_name,
    parserId: row.parser_id,
    date: row.occurred_on,
    postedAt: Date.parse(row.posted_at),
    direction: row.type === 'income' ? 'in' : 'out',
    amount: Number(row.amount),
    currency: row.currency,
    ...(row.description
      ? { title: row.description, bankTitle: row.title }
      : { title: row.title, ...(row.generic_title ? { genericTitle: true } : {}) }),
    ...(row.kind ? { kind: row.kind } : {}),
    ...(row.account_ref ? { accountRef: row.account_ref } : {}),
    accountId: row.account_id,
    createdBy: row.created_by,
    ...(row.category_id ? { categoryOverride: row.category_id } : row.category_cleared ? { categoryOverride: null } : {}),
    ...(row.tag_ids?.length ? { tagIds: row.tag_ids } : {}),
  };
}
