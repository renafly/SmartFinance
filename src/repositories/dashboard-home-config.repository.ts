import {
  BaseRepository,
  type RepoResult,
} from "@/repositories/base.repository";
import type { Database } from "@/types/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

export type DashboardHomeConfigRow =
  Database["public"]["Tables"]["dashboard_home_configs"]["Row"];
export type DashboardHomeConfigInsert =
  Database["public"]["Tables"]["dashboard_home_configs"]["Insert"];

export class DashboardHomeConfigRepository extends BaseRepository<"dashboard_home_configs"> {
  constructor(client: SupabaseClient<Database>) {
    super(client, "dashboard_home_configs");
  }

  /** `profile_id` is the primary key -- `null` means the profile hasn't
   * customized Home yet, not an error. */
  async getForProfile(
    profileId: string,
  ): Promise<RepoResult<DashboardHomeConfigRow | null>> {
    const { data, error } = await this.client
      .from("dashboard_home_configs")
      .select("*")
      .eq("profile_id", profileId)
      .maybeSingle();

    if (error) return { data: null, error };
    return { data: data ?? null, error: null };
  }

  async upsertForProfile(
    profileId: string,
    values: Omit<DashboardHomeConfigInsert, "profile_id">,
  ): Promise<RepoResult<DashboardHomeConfigRow>> {
    const { data, error } = await this.client
      .from("dashboard_home_configs")
      .upsert({ ...values, profile_id: profileId }, { onConflict: "profile_id" })
      .select()
      .single();

    if (error) return { data: null, error };
    return { data, error: null };
  }
}
