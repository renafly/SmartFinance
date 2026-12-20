import { replenishmentsRepository } from "@/repositories/replenishments.repository";
import type { LinkTransaction, ReplenishmentLinks } from "@/repositories/replenishments.repository";

class ReplenishmentService {
  async listLinks(input: { legIds: string[]; expenseIds: string[] }): Promise<ReplenishmentLinks> {
    const { data, error } = await replenishmentsRepository.listLinks(input);
    if (error) throw error;
    return data ?? { allocations: [], routings: [] };
  }

  async listHouseholdLinks(householdId: string): Promise<ReplenishmentLinks> {
    const { data, error } = await replenishmentsRepository.listHouseholdLinks(householdId);
    if (error) throw error;
    return data ?? { allocations: [], routings: [] };
  }

  async saveLinks(input: Parameters<typeof replenishmentsRepository.saveLinks>[0]): Promise<void> {
    const { error } = await replenishmentsRepository.saveLinks(input);
    if (error) throw error;
  }

  /** Keyed by `${transactionId}:${accountId}`. */
  async getReplenishableUnits(householdId: string, transactionIds: string[]) {
    const { data, error } = await replenishmentsRepository.getReplenishableUnits(householdId, transactionIds);
    if (error) throw error;
    return new Map((data ?? []).map((unit) => [`${unit.transactionId}:${unit.accountId}`, unit]));
  }

  async listTransactions(ids: string[]): Promise<LinkTransaction[]> {
    const { data, error } = await replenishmentsRepository.listTransactions(ids);
    if (error) throw error;
    return data ?? [];
  }

  async listTransferLegs(transferGroupIds: string[]): Promise<LinkTransaction[]> {
    const { data, error } = await replenishmentsRepository.listTransferLegs(transferGroupIds);
    if (error) throw error;
    return data ?? [];
  }

  async listRecentInboundLegs(householdId: string, since: string): Promise<LinkTransaction[]> {
    const { data, error } = await replenishmentsRepository.listRecentInboundLegs(householdId, since);
    if (error) throw error;
    return data ?? [];
  }

  async listOnAccount(input: Parameters<typeof replenishmentsRepository.listOnAccount>[0]): Promise<LinkTransaction[]> {
    const { data, error } = await replenishmentsRepository.listOnAccount(input);
    if (error) throw error;
    return data ?? [];
  }
}

export const replenishmentService = new ReplenishmentService();
