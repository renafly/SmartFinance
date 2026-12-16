import { getPersistentString, setPersistentString } from '@/shared/lib/persistent-storage';

import type { PendingCapture } from './types';

/** Device-only state. Pending items never reach the server until the user confirms them. */
export type CaptureState = {
  /** When the user accepted the in-app disclosure (required before asking for notification access). */
  consentAt: number | null;
  /** Legacy (before notification_account_mappings): uploaded once by the inbox hook, then emptied. */
  accounts: Record<string, string>;
  pending: PendingCapture[];
};

const PENDING_TTL_MS = 30 * 86_400_000;
const key = (scope: string) => `kintally.notificationCapture.${scope}`;
export const emptyCaptureState = (): CaptureState => ({ consentAt: null, accounts: {}, pending: [] });

/** `scope` is `${profileId}:${householdId}`, so households and people never see each other's captures. */
export function loadCaptureState(scope: string, now = Date.now()): CaptureState {
  try {
    const stored = JSON.parse(getPersistentString(key(scope)) ?? 'null') as CaptureState | null;
    if (!stored) return emptyCaptureState();
    return { ...emptyCaptureState(), ...stored, pending: (stored.pending ?? []).filter((item) => item.postedAt >= now - PENDING_TTL_MS) };
  } catch {
    return emptyCaptureState();
  }
}

export function saveCaptureState(scope: string, state: CaptureState) {
  setPersistentString(key(scope), JSON.stringify(state));
}

export function mergePending(state: CaptureState, items: PendingCapture[]): CaptureState {
  const known = new Set(state.pending.map((item) => item.id));
  return { ...state, pending: [...state.pending, ...items.filter((item) => !known.has(item.id) && known.add(item.id))] };
}

export function removePending(state: CaptureState, ids: string[]): CaptureState {
  const drop = new Set(ids);
  return { ...state, pending: state.pending.filter((item) => !drop.has(item.id)) };
}
