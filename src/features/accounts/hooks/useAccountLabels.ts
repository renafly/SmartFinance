import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useHouseholdMemberDetails } from "@/features/households/hooks";

import { accountLabels } from "../account-labels";
import { useAccounts } from "./useAccounts";

/** Account id -> "Trade Republic · Ana", or the plain name for a shared account. */
export function useAccountLabels() {
  const { t } = useTranslation("common");
  const { data: accounts } = useAccounts();
  const { data: members } = useHouseholdMemberDetails();
  return useMemo(
    () =>
      accountLabels(
        (accounts ?? []) as any[],
        (ownerId) =>
          ownerId
            ? members?.find((member) => member.userId === ownerId)?.fullName?.trim().split(/\s+/)[0] || t("settings.unnamedUser")
            : t("dashboard.shared"),
        (type) => t(`accounts.types.${type}`),
        true,
      ),
    [accounts, members, t],
  );
}
