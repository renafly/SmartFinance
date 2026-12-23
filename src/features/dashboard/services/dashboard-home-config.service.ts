import { repositories } from "@/repositories";

import { homeConfigToRowValues, rowToHomeConfig, type HomeConfig } from "../home-config";

class DashboardHomeConfigService {
  /** `null` means nothing is saved -- the caller uses the defaults. */
  async get(profileId: string): Promise<HomeConfig | null> {
    const { data, error } = await repositories.dashboardHomeConfig.getForProfile(profileId);
    if (error) throw error;
    return data ? rowToHomeConfig(data) : null;
  }

  async save(profileId: string, config: HomeConfig): Promise<HomeConfig> {
    const { data, error } = await repositories.dashboardHomeConfig.upsertForProfile(
      profileId,
      homeConfigToRowValues(config),
    );
    if (error) throw error;
    return rowToHomeConfig(data);
  }
}

export const dashboardHomeConfigService = new DashboardHomeConfigService();
