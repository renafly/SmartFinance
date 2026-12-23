import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/providers/AuthProvider";
import { useToast } from "@/providers/ToastProvider";

import { DEFAULT_HOME_CONFIG, type HomeConfig } from "../home-config";
import { dashboardHomeConfigService } from "../services/dashboard-home-config.service";

/** What the current person shows on Home. `config` is always usable (the
 * defaults stand in while loading, after a failed load and when nothing is
 * saved); `canEdit` is false until the saved choice is known, so a save can
 * never overwrite it with defaults. */
export function useDashboardHomeConfig() {
  const { profile } = useAuth();
  const { show } = useToast();
  const { t } = useTranslation("common");
  const queryClient = useQueryClient();
  const queryKey = ["dashboard-home-config", profile?.id];
  const mutationKey = ["dashboard-home-config", profile?.id];

  const query = useQuery({
    queryKey,
    queryFn: () => dashboardHomeConfigService.get(profile!.id),
    enabled: !!profile?.id,
  });
  const canEdit = query.data !== undefined;

  // A choice still being saved is shown from the mutation, not written to the
  // cache, where a refetch (any successful mutation starts one) would undo it.
  const pending = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: (mutation) => mutation.state.variables as HomeConfig,
  }).at(-1);

  const mutation = useMutation({
    mutationKey,
    // One at a time, in the order they were made: the last choice wins.
    scope: { id: "dashboard-home-config" },
    mutationFn: (next: HomeConfig) => dashboardHomeConfigService.save(profile!.id, next),
    // Runs before the mutation stops being pending, so no old value shows between.
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey, saved);
    },
    onError: () => {
      // The failing save still counts; with a newer one waiting, nothing is put back.
      if (queryClient.isMutating({ mutationKey }) === 1) show(t("dashboard.home.saveFailed"));
    },
  });

  return {
    config: pending ?? query.data ?? DEFAULT_HOME_CONFIG,
    canEdit,
    isPending: query.isPending,
    /** Waiting for a connection. */
    isPaused: query.isPaused,
    save(next: HomeConfig) {
      if (canEdit) mutation.mutate(next);
    },
  };
}
