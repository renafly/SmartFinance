import { Platform } from "react-native";

import { isPreferenceStorageAllowed } from "@/features/cookie-consent/core/storage";
import { getPersistentString, setPersistentString } from "@/shared/lib/persistent-storage";

// Per user, so a shared device never pre-selects someone else's account.
const keyFor = (userId: string) => `kintally.lastAccount.${userId}`;

// On web this is a preference cookie-consent may forbid, like the theme.
const storageAllowed = () => Platform.OS !== "web" || isPreferenceStorageAllowed();

/** The account the add sheet starts on: the last one used, if it still exists, else the first. */
export function getDefaultAccountId(userId: string, accountIds: readonly string[]): string {
  const remembered = userId && storageAllowed() ? getPersistentString(keyFor(userId)) : null;
  return remembered && accountIds.includes(remembered) ? remembered : (accountIds[0] ?? "");
}

export function rememberAccount(userId: string, accountId: string) {
  if (userId && accountId && storageAllowed()) setPersistentString(keyFor(userId), accountId);
}
