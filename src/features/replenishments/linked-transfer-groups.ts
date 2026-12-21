import type { LinkTransaction, ReplenishmentLinks } from "@/repositories/replenishments.repository";

export function getLinkedTransferGroupIds(
  links: ReplenishmentLinks,
  transactions: ReadonlyMap<string, LinkTransaction>,
): Set<string> {
  const groups = new Set<string>();
  const include = (transactionId: string) => {
    const groupId = transactions.get(transactionId)?.transferGroupId;
    if (groupId) groups.add(groupId);
  };

  links.allocations.forEach((allocation) => include(allocation.inboundLegId));
  links.routings.forEach((routing) => {
    include(routing.inboundLegId);
    include(routing.outboundLegId);
  });

  return groups;
}
