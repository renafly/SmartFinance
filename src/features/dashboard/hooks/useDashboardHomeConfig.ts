import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  // The last choice the server is known to hold, shared by every user of
  // this hook: the cache above may already show a choice still being saved.
  const savedKey = ["dashboard-home-config-saved", profile?.id];
  const mutationKey = ["dashboard-home-config", profile?.id];

  const query = useQuery({
    queryKey,
    queryFn: () => dashboardHomeConfigService.get(profile!.id),
    enabled: !!profile?.id,
  });
  const canEdit = query.data !== undefined;

  // True while a save other than the one now finishing is still waiting.
  const newerSaveWaiting = () => queryClient.isMutating({ mutationKey }) > 1;

  const mutation = useMutation({
    mutationKey,
    // One at a time, in the order they were made: the last choice wins.
    scope: { id: "dashboard-home-config" },
    mutationFn: (next: HomeConfig) => dashboardHomeConfigService.save(profile!.id, next),
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, next);
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(savedKey, saved);
      if (!newerSaveWaiting()) queryClient.setQueryData(queryKey, saved);
    },
    onError: () => {
      // A waiting save carries the whole config, so it settles what is shown.
      if (!newerSaveWaiting()) queryClient.setQueryData(queryKey, queryClient.getQueryData(savedKey));
      show(t("dashboard.home.saveFailed"));
    },
  });

  return {
    config: query.data ?? DEFAULT_HOME_CONFIG,
    canEdit,
    isPending: query.isPending,
    save(next: HomeConfig) {
      if (!canEdit) return;
      if (!queryClient.isMutating({ mutationKey })) {
        queryClient.setQueryData(savedKey, queryClient.getQueryData(queryKey));
      }
      mutation.mutate(next);
    },
  };
}
