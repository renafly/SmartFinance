import type { CapturedNotification } from '../../../modules/kintally-notification-capture/src';

export type { CapturedNotification };

/** A money movement read from one bank notification. Amount is positive; direction carries the sign. */
export type ParsedMovement = {
  direction: 'in' | 'out';
  amount: number;
  /** ISO 4217, as shown in the notification. */
  currency: string;
  /** Merchant or counterparty, used as the transaction title. */
  title: string;
  /** The title is a label the parser made up ("Pagamento"), not a merchant: no category suggestion from it. */
  genericTitle?: boolean;
  /** Cash withdrawal: never gets a suggested category, the cash can be spent on anything. */
  kind?: 'withdrawal';
  /** Last 4 digits of the account or card shown in the notification. Never the full number. */
  accountRef?: string;
  /** Set only when the notification names another day than its own (a direct debit announced ahead). YYYY-MM-DD. */
  date?: string;
};

/**
 * One bank app. Built from real captured samples (Diagnostics → Bank notification capture), never from guesses.
 * `parse` returns `'ignore'` for notifications it recognises but that are not movements (declined, 3DS, OTP,
 * marketing), and `null` for text it does not recognise (kept in the native log so it can be sampled).
 */
export type NotificationParser = {
  id: string;
  version: number;
  label: string;
  packages: string[];
  /**
   * The app mirrors a bank's own notification (MB WAY → ActivoBank): its movement is merged into the bank's
   * matching one (lending its merchant name) instead of becoming a second transaction.
   */
  enrichOnly?: boolean;
  parse(notification: CapturedNotification): ParsedMovement | 'ignore' | null;
};

/** A parsed movement waiting on this device for the user to confirm it. Raw notification text is not kept. */
export type PendingCapture = ParsedMovement & {
  /** `${key}|${postedAt}` of the native log entry. */
  id: string;
  packageName: string;
  parserId: string;
  /** Device-local calendar date of `postedAt` (YYYY-MM-DD). */
  date: string;
  postedAt: number;
  /** Account stored on the transaction_candidates row; when absent, the mapping by bank + digits decides. */
  accountId?: string | null;
  /** The member whose phone captured it (server rows only). */
  createdBy?: string;
  /** Set when the reviewer named the payment: `title` is then their text and this is what was captured. */
  bankTitle?: string;
  /** Category picked on the row: an id, `null` for an explicit "no category"; absent when not chosen. */
  categoryOverride?: string | null;
  /** Tags picked on the row, applied to the transaction after it is imported. */
  tagIds?: string[];
};
