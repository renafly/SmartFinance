// The "spider" picture of where replenishment money came from or went
// (docs/transaction-intelligence-replenishment-plan.md §8). Pure: built from links already
// loaded, in integer cents. Nodes are accounts per column, plus expense and income (salary) nodes.

import type { LinkTransaction, ReplenishmentLinks } from "@/repositories/replenishments.repository";

import { fromCents, toCents } from "./algorithm/money";

export const MAX_FLOW_DEPTH = 6;

export type FlowNode = {
  key: string;
  column: number;
  /** Account nodes. */
  accountId?: string;
  /** Expense nodes. */
  expense?: LinkTransaction;
  /** Income nodes: a salary or other income where the money entered. */
  income?: LinkTransaction;
  /** Money in (or out, whichever is larger), plus the stub. Drives the bar height. */
  amount: number;
  /** Grey "unallocated" (transfer) or dashed "outstanding" (expense) remainder. */
  stub?: { kind: "unallocated" | "outstanding"; amount: number };
};

export type FlowEdge = {
  from: string;
  to: string;
  amount: number;
  /** What tapping the ribbon opens: the transfer leg that carried the money, or the expense. */
  transactionId: string;
};

export type Flow = { nodes: FlowNode[]; edges: FlowEdge[] };

type Input = ReplenishmentLinks & {
  /** Every leg and expense the links touch, plus the other leg of each transfer. */
  transactions: Map<string, LinkTransaction>;
};

function createBuilder(input: Input) {
  const legsByGroup = new Map<string, LinkTransaction[]>();
  for (const tx of input.transactions.values()) {
    if (!tx.transferGroupId) continue;
    legsByGroup.set(tx.transferGroupId, [...(legsByGroup.get(tx.transferGroupId) ?? []), tx]);
  }
  const otherLeg = (leg: LinkTransaction | undefined) =>
    leg?.transferGroupId ? legsByGroup.get(leg.transferGroupId)?.find((t) => t.id !== leg.id) : undefined;

  const nodes = new Map<string, Omit<FlowNode, "column" | "amount"> & { depth: number }>();
  const edges: FlowEdge[] = [];
  const account = (accountId: string, depth: number) => {
    const key = `a:${accountId}:${depth}`;
    if (!nodes.has(key)) nodes.set(key, { key, depth, accountId });
    return key;
  };
  const expense = (tx: LinkTransaction, depth: number) => {
    const key = `e:${tx.id}`;
    if (!nodes.has(key)) nodes.set(key, { key, depth, expense: tx });
    return key;
  };
  const income = (tx: LinkTransaction, depth: number) => {
    // Per depth, like accounts: one salary can feed the picture at two different hops.
    const key = `i:${tx.id}:${depth}`;
    if (!nodes.has(key)) nodes.set(key, { key, depth, income: tx });
    return key;
  };
  const edge = (from: string, to: string, amount: number, transactionId: string) => edges.push({ from, to, amount, transactionId });

  /** Columns run left to right; `reverse` when depth was counted backwards from the target. */
  const finish = (reverse: boolean, stubs: Map<string, FlowNode["stub"]>): Flow => {
    const depths = [...nodes.values()].map((n) => n.depth);
    const maxDepth = Math.max(0, ...depths);
    const minDepth = Math.min(maxDepth, ...depths);
    const sum = (list: FlowEdge[]) => list.reduce((total, e) => total + toCents(e.amount), 0);
    return {
      edges,
      nodes: [...nodes.values()].map(({ depth, ...node }) => {
        const stub = stubs.get(node.key);
        const into = sum(edges.filter((e) => e.to === node.key));
        const out = sum(edges.filter((e) => e.from === node.key)) + toCents(stub?.amount ?? 0);
        const inPlusStub = into + (stub?.kind === "outstanding" ? toCents(stub.amount) : 0);
        return { ...node, column: reverse ? maxDepth - depth : depth - minDepth, amount: fromCents(Math.max(inPlusStub, out)), stub };
      }),
    };
  };

  return { input, otherLeg, account, expense, income, edge, finish };
}

/**
 * Where an expense's replenishment came from, walking back through onward transfers to the income.
 * shortcut: an onward transfer that fed several expenses shows all routings into it, not
 * only the share that reached this expense; switch to pro-rata attribution if that confuses.
 */
export function buildExpenseFlow(expenseId: string, replenishable: number, input: Input): Flow {
  const b = createBuilder(input);
  const target = input.transactions.get(expenseId);
  if (!target) return { nodes: [], edges: [] };
  const expenseKey = b.expense(target, 0);

  const walkBack = (outLeg: LinkTransaction, depth: number) => {
    if (depth >= MAX_FLOW_DEPTH) return;
    for (const routing of input.routings.filter((r) => r.outboundLegId === outLeg.id)) {
      const inLeg = input.transactions.get(routing.inboundLegId);
      if (inLeg && !inLeg.transferGroupId) {
        b.edge(b.income(inLeg, depth + 1), b.account(outLeg.accountId, depth), routing.amount, inLeg.id);
        continue;
      }
      const previous = b.otherLeg(inLeg);
      if (!inLeg || !previous) continue;
      b.edge(b.account(previous.accountId, depth + 1), b.account(outLeg.accountId, depth), routing.amount, inLeg.id);
      walkBack(previous, depth + 1);
    }
  };

  let replenished = 0;
  for (const allocation of input.allocations.filter((a) => a.expenseId === expenseId)) {
    const leg = input.transactions.get(allocation.inboundLegId);
    const source = b.otherLeg(leg);
    replenished += toCents(allocation.amount);
    if (!leg || !source) continue;
    b.edge(b.account(source.accountId, 1), expenseKey, allocation.amount, leg.id);
    walkBack(source, 1);
  }

  const outstanding = fromCents(Math.max(toCents(replenishable) - replenished, 0));
  return b.finish(true, new Map(outstanding > 0 ? [[expenseKey, { kind: "outstanding" as const, amount: outstanding }]] : []));
}

/** Where an incoming transfer's money went: expenses it repays and onward transfers. */
export function buildTransferFlow(inboundLegId: string, input: Input): Flow {
  const b = createBuilder(input);
  const leg = input.transactions.get(inboundLegId);
  if (!leg) return { nodes: [], edges: [] };
  const stubs = new Map<string, FlowNode["stub"]>();

  const walkForward = (inLeg: LinkTransaction, depth: number) => {
    const here = b.account(inLeg.accountId, depth);
    const allocations = input.allocations.filter((a) => a.inboundLegId === inLeg.id);
    const routings = input.routings.filter((r) => r.inboundLegId === inLeg.id);
    if (inLeg.id === inboundLegId) {
      const used = [...allocations, ...routings].reduce((sum, a) => sum + toCents(a.amount), 0);
      const left = toCents(inLeg.amount) - used;
      if (left > 0) stubs.set(here, { kind: "unallocated", amount: fromCents(left) });
    }
    if (depth >= MAX_FLOW_DEPTH) return;
    for (const allocation of allocations) {
      const target = input.transactions.get(allocation.expenseId);
      if (target) b.edge(here, b.expense(target, depth + 1), allocation.amount, target.id);
    }
    for (const routing of routings) {
      const outLeg = input.transactions.get(routing.outboundLegId);
      const next = b.otherLeg(outLeg);
      if (!outLeg || !next) continue;
      b.edge(here, b.account(next.accountId, depth + 1), routing.amount, outLeg.id);
      walkForward(next, depth + 1);
    }
  };

  const source = b.otherLeg(leg);
  if (source) b.edge(b.account(source.accountId, 0), b.account(leg.accountId, 1), leg.amount, leg.id);
  walkForward(leg, 1);
  return b.finish(false, stubs);
}
