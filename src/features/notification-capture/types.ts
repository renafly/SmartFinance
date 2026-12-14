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
};
