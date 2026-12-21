import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/shared/lib/supabase/client";

export type AiSettings = {
  aiEnabled: boolean;
  mode: "shared" | "byok";
  keyLast4: string | null;
  keyStatus: "none" | "valid" | "invalid" | "revoked";
  consentAt: string | null;
  consentVersion: number;
};

export const AI_CONSENT_VERSION = 1;

async function loadSettings(userId: string): Promise<AiSettings> {
  const { data, error } = await supabase
    .from("user_ai_settings")
    .select("ai_enabled, mode, key_last4, key_status, consent_at, consent_version")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return {
    aiEnabled: data?.ai_enabled ?? false,
    mode: data?.mode === "byok" ? "byok" : "shared",
    keyLast4: data?.key_last4 ?? null,
    keyStatus: data?.key_status ?? "none",
    consentAt: data?.consent_at ?? null,
    consentVersion: data?.consent_version ?? 0,
  };
}

export function useAiSettings(userId: string | null | undefined) {
  return useQuery({
    queryKey: ["ai", "settings", userId],
    enabled: !!userId,
    queryFn: () => loadSettings(userId!),
  });
}

export function useUpdateAiSettings(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (update: { aiEnabled?: boolean; mode?: "shared" | "byok"; consent?: boolean }) => {
      const current = await loadSettings(userId);
      const next = {
        ai_enabled: update.aiEnabled ?? current.aiEnabled,
        mode: update.mode ?? current.mode,
        consent_at: update.consent ? new Date().toISOString() : current.consentAt,
        consent_version: update.consent ? AI_CONSENT_VERSION : current.consentVersion,
      };
      const { error } = await supabase
        .from("user_ai_settings")
        .upsert({ user_id: userId, ...next, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ai", "settings", userId] }),
  });
}

export async function setAiKey(key: string) {
  const { data, error } = await supabase.functions.invoke("ai-credentials", {
    method: "POST",
    body: { key },
  });
  if (error) throw error;
  return data as { ok: true; key_last4: string };
}

export async function deleteAiKey() {
  const { error } = await supabase.functions.invoke("ai-credentials", {
    body: { action: "delete" },
  });
  if (error) throw error;
}

export function useAiUsage(userId: string | null | undefined) {
  return useQuery({
    queryKey: ["ai", "usage", userId],
    enabled: !!userId,
    queryFn: async () => {
      const today = new Date().toISOString().slice(0, 10);
      const { data, error } = await supabase
        .from("ai_usage_daily")
        .select("requests, input_tokens, output_tokens")
        .eq("user_id", userId!)
        .eq("day", today)
        .maybeSingle();
      if (error) throw error;
      return data ?? { requests: 0, input_tokens: 0, output_tokens: 0 };
    },
  });
}
