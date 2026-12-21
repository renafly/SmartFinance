import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { LinkTransaction, ReplenishmentLinks } from "@/repositories/replenishments.repository";

import { buildExpenseFlow, buildTransferFlow, type Flow } from "../flow";
import { summarizeExpense, summarizeLeg, type ExpenseLinkSummary, type LegLinkSummary } from "../links";
import { replenishmentService } from "../services/replenishment.service";

// Every key starts with "replenishments", which invalidateHouseholdData already refreshes.

/**
 * Chips for the Activity list: per visible expense how much is replenished, per visible
 * transfer how much of it is allocated. Rows without links are absent from both maps.
 */
export function useLinkSummaries(householdId: string | null | undefined, expenseIds: string[], transferGroupIds: string[]) {
  return useQuery({
    queryKey: ["replenishments", "summaries", householdId, expenseIds, transferGroupIds],
    enabled: !!householdId && (expenseIds.length > 0 || transferGroupIds.length > 0),
    queryFn: async () => {
      const legs = (await replenishmentService.listTransferLegs(transferGroupIds)).filter((leg) => leg.type === "income");
      const links = await replenishmentService.listLinks({ legIds: legs.map((leg) => leg.id), expenseIds });

      const linkedExpenseIds = [...new Set(links.allocations.map((a) => a.expenseId).filter((id) => expenseIds.includes(id)))];
      const units = await replenishmentService.getReplenishableUnits(householdId!, linkedExpenseIds);

      const expenseById = new Map<string, ExpenseLinkSummary>();
      for (const expenseId of linkedExpenseIds) {
        const cap = [...units.values()].filter((u) => u.transactionId === expenseId).reduce((sum, u) => sum + u.replenishableAmount, 0);
        expenseById.set(expenseId, summarizeExpense(cap, links.allocations.filter((a) => a.expenseId === expenseId)));
      }

      const legByGroup = new Map<string, LegLinkSummary>();
      for (const leg of legs) {
        const allocations = links.allocations.filter((a) => a.inboundLegId === leg.id);
        const routings = links.routings.filter((r) => r.inboundLegId === leg.id);
        if (allocations.length + routings.length > 0 && leg.transferGroupId) {
          legByGroup.set(leg.transferGroupId, summarizeLeg(leg.amount, allocations, routings));
        }
      }
      return { expenseById, legByGroup };
    },
  });
}

export type ExpenseLinksData = {
  units: { accountId: string; replenishableAmount: number }[];
  summary: ExpenseLinkSummary;
  links: ReplenishmentLinks;
  /** The incoming legs used, by id. */
  legs: Map<string, LinkTransaction>;
};

/** One expense: what can be replenished on each of its accounts and which transfers repay it. */
export function useExpenseLinks(householdId: string | null | undefined, expenseId: string | null | undefined) {
  return useQuery({
    queryKey: ["replenishments", "expense", householdId, expenseId],
    enabled: !!householdId && !!expenseId,
    queryFn: async (): Promise<ExpenseLinksData> => {
      const units = [...(await replenishmentService.getReplenishableUnits(householdId!, [expenseId!])).values()];
      const links = await replenishmentService.listLinks({ legIds: [], expenseIds: [expenseId!] });
      const legs = await replenishmentService.listTransactions([...new Set(links.allocations.map((a) => a.inboundLegId))]);
      return {
        units: units.map((u) => ({ accountId: u.accountId, replenishableAmount: u.replenishableAmount })),
        summary: summarizeExpense(units.reduce((sum, u) => sum + u.replenishableAmount, 0), links.allocations),
        links,
        legs: new Map(legs.map((leg) => [leg.id, leg])),
      };
    },
  });
}

export type LegLinksData = {
  leg: LinkTransaction;
  summary: LegLinkSummary;
  links: ReplenishmentLinks;
  /** Expenses and onward legs the links point at, by id. */
  targets: Map<string, LinkTransaction>;
};

/** One transfer (by group): its incoming leg and what that money repays or passes on. */
export function useTransferLinks(householdId: string | null | undefined, transferGroupId: string | null | undefined) {
  return useQuery({
    queryKey: ["replenishments", "transfer", householdId, transferGroupId],
    enabled: !!householdId && !!transferGroupId,
    queryFn: async (): Promise<LegLinksData | null> => {
      const leg = (await replenishmentService.listTransferLegs([transferGroupId!])).find((l) => l.type === "income");
      if (!leg) return null;
      const all = await replenishmentService.listLinks({ legIds: [leg.id], expenseIds: [] });
      const links = {
        allocations: all.allocations.filter((a) => a.inboundLegId === leg.id),
        routings: all.routings.filter((r) => r.inboundLegId === leg.id),
      };
      const targets = await replenishmentService.listTransactions([
        ...links.allocations.map((a) => a.expenseId),
        ...links.routings.map((r) => r.outboundLegId),
      ]);
      return {
        leg,
        summary: summarizeLeg(leg.amount, links.allocations, links.routings),
        links,
        targets: new Map(targets.map((t) => [t.id, t])),
      };
    },
  });
}

export type LinkCandidate = LinkTransaction & {
  /** Expenses: still to replenish on this account. Legs: not yet allocated or routed. */
  available: number;
};

/**
 * Expenses paid (in whole or in part) from an account that still have something to
 * replenish there, with that amount as `available`. Pass `rows` when already loaded.
 */
export async function loadOpenExpenses(householdId: string, accountId: string, rows?: LinkTransaction[]): Promise<LinkCandidate[]> {
  const expenses = rows ?? (await replenishmentService.listOnAccount({ householdId, accountId, kind: "expense" }));
  const ids = expenses.map((r) => r.id);
  const [units, links] = await Promise.all([
    replenishmentService.getReplenishableUnits(householdId, ids),
    replenishmentService.listLinks({ legIds: [], expenseIds: ids }),
  ]);
  return expenses
    .map((row) => {
      const cap = units.get(`${row.id}:${accountId}`)?.replenishableAmount ?? 0;
      const done = links.allocations.filter((a) => a.expenseId === row.id && a.expenseAccountId === accountId);
      return { ...row, available: summarizeExpense(cap, done).outstanding };
    })
    .filter((row) => row.available > 0);
}

/**
 * What can be linked on one account: expenses still owed there, incoming transfers with
 * money left, or onward transfers that can still carry routed money.
 */
export function useLinkCandidates(
  householdId: string | null | undefined,
  accountId: string | null | undefined,
  kind: "inbound" | "outbound" | "expense",
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["replenishments", "candidates", householdId, accountId, kind],
    enabled: enabled && !!householdId && !!accountId,
    queryFn: async (): Promise<LinkCandidate[]> => {
      const rows = await replenishmentService.listOnAccount({ householdId: householdId!, accountId: accountId!, kind });
      const ids = rows.map((r) => r.id);
      if (kind === "expense") return loadOpenExpenses(householdId!, accountId!, rows);
      const links = await replenishmentService.listLinks({ legIds: ids, expenseIds: [] });
      return rows
        .map((row) => {
          const used =
            kind === "inbound"
              ? summarizeLeg(row.amount, links.allocations.filter((a) => a.inboundLegId === row.id), links.routings.filter((r) => r.inboundLegId === row.id))
              : summarizeLeg(row.amount, [], links.routings.filter((r) => r.outboundLegId === row.id));
          return { ...row, available: used.unallocated };
        })
        .filter((row) => row.available > 0);
    },
  });
}

/** Every link in the household, with the transactions it joins (Replenishments screen). */
export function useHouseholdLinks(householdId: string | null | undefined) {
  return useQuery({
    queryKey: ["replenishments", "household", householdId],
    enabled: !!householdId,
    queryFn: async () => {
      const links = await replenishmentService.listHouseholdLinks(householdId!);
      const ids = new Set<string>();
      links.allocations.forEach((a) => ids.add(a.inboundLegId).add(a.expenseId));
      links.routings.forEach((r) => ids.add(r.inboundLegId).add(r.outboundLegId));
      const transactions = await replenishmentService.listTransactions([...ids]);
      return { links, transactions: new Map(transactions.map((t) => [t.id, t])) };
    },
  });
}

/** The flow picture for one expense or one transfer (by group), from every link in the household. */
export function useReplenishmentFlow(
  householdId: string | null | undefined,
  target: { expenseId?: string; transferGroupId?: string; inboundLegId?: string },
) {
  return useQuery({
    queryKey: ["replenishments", "flow", householdId, target.expenseId, target.transferGroupId, target.inboundLegId],
    enabled: !!householdId && !!(target.expenseId || target.transferGroupId || target.inboundLegId),
    queryFn: async (): Promise<{ flow: Flow; title: string | null }> => {
      const links = await replenishmentService.listHouseholdLinks(householdId!);
      const ids = new Set<string>([target.expenseId, target.inboundLegId].filter((id): id is string => !!id));
      links.allocations.forEach((a) => ids.add(a.inboundLegId).add(a.expenseId));
      links.routings.forEach((r) => ids.add(r.inboundLegId).add(r.outboundLegId));
      const rows = await replenishmentService.listTransactions([...ids]);
      const groups = new Set(rows.map((r) => r.transferGroupId).filter((g): g is string => !!g));
      if (target.transferGroupId) groups.add(target.transferGroupId);
      const legs = await replenishmentService.listTransferLegs([...groups]);
      const transactions = new Map([...rows, ...legs].map((t) => [t.id, t]));

      if (target.expenseId) {
        const units = await replenishmentService.getReplenishableUnits(householdId!, [target.expenseId]);
        const replenishable = [...units.values()].reduce((sum, u) => sum + u.replenishableAmount, 0);
        return {
          flow: buildExpenseFlow(target.expenseId, replenishable, { ...links, transactions }),
          title: transactions.get(target.expenseId)?.title ?? null,
        };
      }
      if (target.inboundLegId) {
        const leg = transactions.get(target.inboundLegId);
        return {
          flow: leg?.type === "income"
            ? buildTransferFlow(leg.id, { ...links, transactions })
            : { nodes: [], edges: [] },
          title: leg?.title ?? null,
        };
      }
      const leg = legs.find((l) => l.transferGroupId === target.transferGroupId && l.type === "income");
      return { flow: leg ? buildTransferFlow(leg.id, { ...links, transactions }) : { nodes: [], edges: [] }, title: leg?.title ?? null };
    },
  });
}

export function useSaveReplenishmentLinks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<typeof replenishmentService.saveLinks>[0]) => replenishmentService.saveLinks(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["replenishments"] }),
  });
}
