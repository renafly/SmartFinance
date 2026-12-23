import { MAX_FLOW_DEPTH } from '@/features/replenishments/flow';
import { summarizeExpense } from '@/features/replenishments/links';
import { fromCents, toCents } from '@/features/transactions/utils/transaction-allocations';
import type { LinkTransaction, ReplenishmentAllocation, ReplenishmentLinks } from '@/repositories/replenishments.repository';

/** `accountId` is empty for a side of a transfer the viewer cannot see. */
export type RepaymentStep = { accountId: string; amount: number; date: string };
export type Repayment = {
  expenseId: string;
  title: string;
  steps: RepaymentStep[];
  paid: number;
  total: number;
  outstanding: number;
  transfers: number;
};
export type HomeTransfer = { groupId: string; from: string | null; to: string | null; amount: number; date: string };

type RepaymentInput = {
  links: ReplenishmentLinks;
  transactions: ReadonlyMap<string, LinkTransaction>;
  replenishable: ReadonlyMap<string, number>;
};

/** `routings` are by group id. */
export function movedThisMonth(
  transfers: HomeTransfer[],
  routings: { from: string; to: string; amount: number }[],
  today: string,
): number {
  const month = today.slice(0, 7);
  const counted = transfers.filter(({ date }) => date.slice(0, 7) === month && date.slice(0, 10) <= today);
  const ids = new Set(counted.map((transfer) => transfer.groupId));
  const moved = counted.reduce((sum, transfer) => sum + toCents(transfer.amount), 0);
  // money passed on would otherwise count twice
  const onward = routings
    .filter(({ from, to }) => ids.has(from) && ids.has(to))
    .reduce((sum, routing) => sum + toCents(routing.amount), 0);
  return fromCents(Math.max(moved - onward, 0));
}

function walkRepayment({ links, transactions, replenishable }: RepaymentInput) {
  const byExpense = new Map<string, ReplenishmentAllocation[]>();
  for (const allocation of links.allocations) {
    byExpense.set(allocation.expenseId, [...(byExpense.get(allocation.expenseId) ?? []), allocation]);
  }

  let best: { expense: LinkTransaction; allocations: ReplenishmentAllocation[]; newest: LinkTransaction } | null = null;
  for (const [expenseId, allocations] of byExpense) {
    const expense = transactions.get(expenseId);
    if (!expense || summarizeExpense(replenishable.get(expenseId) ?? 0, allocations).outstanding <= 0) continue;
    for (const allocation of allocations) {
      const leg = transactions.get(allocation.inboundLegId);
      if (leg && (!best || leg.transactionDate.slice(0, 10) > best.newest.transactionDate.slice(0, 10))) {
        best = { expense, allocations, newest: leg };
      }
    }
  }
  if (!best) return null;
  const { expense, allocations, newest } = best;

  const otherLeg = (leg: LinkTransaction) =>
    leg.transferGroupId
      ? [...transactions.values()].find((row) => row.transferGroupId === leg.transferGroupId && row.id !== leg.id)
      : undefined;
  const groupIds = new Set<string>();
  const seen = new Set<string>();
  const step = (leg: LinkTransaction | undefined, cents: number, date: string): RepaymentStep => ({
    accountId: leg?.accountId ?? '',
    amount: fromCents(cents),
    date: date.slice(0, 10),
  });

  let cents = allocations
    .filter((allocation) => allocation.inboundLegId === newest.id)
    .reduce((sum, allocation) => sum + toCents(allocation.amount), 0);
  let source = otherLeg(newest);
  groupIds.add(newest.transferGroupId!);
  seen.add(newest.id);
  // built from the destination backwards
  const steps = [step(newest, cents, newest.transactionDate), step(source, cents, (source ?? newest).transactionDate)];

  while (source && steps.length < MAX_FLOW_DEPTH && !seen.has(source.id)) {
    seen.add(source.id);
    const outId = source.id;
    const [routing] = links.routings
      .filter((item) => item.outboundLegId === outId)
      .sort((a, b) => toCents(b.amount) - toCents(a.amount));
    const inbound = routing && transactions.get(routing.inboundLegId);
    if (!inbound?.transferGroupId || seen.has(inbound.id)) break;
    seen.add(inbound.id);
    groupIds.add(inbound.transferGroupId);
    cents = Math.min(cents, toCents(routing.amount));
    source = otherLeg(inbound);
    steps.push(step(source, cents, (source ?? inbound).transactionDate));
  }

  const summary = summarizeExpense(replenishable.get(expense.id) ?? 0, allocations);
  const repayment: Repayment = {
    expenseId: expense.id,
    title: expense.title,
    steps: steps.reverse(),
    paid: summary.replenished,
    total: summary.replenishable,
    outstanding: summary.outstanding,
    transfers: new Set(allocations.map((allocation) => allocation.inboundLegId)).size,
  };
  return { repayment, groupIds };
}

export function buildRepayment(input: RepaymentInput): Repayment | null {
  return walkRepayment(input)?.repayment ?? null;
}

/** The transfers the repayment chain already shows. */
export function repaymentGroupIds(input: RepaymentInput): Set<string> {
  return walkRepayment(input)?.groupIds ?? new Set();
}

export function latestTransfers(transfers: HomeTransfer[], usedGroupIds: ReadonlySet<string>): HomeTransfer[] {
  return transfers
    .filter((transfer) => !usedGroupIds.has(transfer.groupId))
    .sort((a, b) => b.date.slice(0, 10).localeCompare(a.date.slice(0, 10)))
    .slice(0, 2);
}
