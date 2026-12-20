// Pure replenishment-link math, in integer cents. The server (save_replenishment_links)
// is authoritative; these only drive what the screens show and pre-fill.

import { fromCents, toCents } from "./algorithm/money";

type Amount = { amount: number };

export type ExpenseLinkSummary = {
  /** What can be replenished (amount minus reimbursed share), summed over its parts. */
  replenishable: number;
  replenished: number;
  outstanding: number;
  /** 0-100, rounded down so "100%" means fully replenished. */
  percent: number;
};

export type LegLinkSummary = {
  amount: number;
  allocated: number;
  unallocated: number;
  /** Expenses repaid plus onward transfers fed by this leg. */
  linkCount: number;
};

export function summarizeExpense(replenishable: number, allocations: Amount[]): ExpenseLinkSummary {
  const cap = toCents(replenishable);
  const done = allocations.reduce((sum, a) => sum + toCents(a.amount), 0);
  return {
    replenishable: fromCents(cap),
    replenished: fromCents(done),
    outstanding: fromCents(Math.max(cap - done, 0)),
    percent: cap > 0 ? Math.min(100, Math.floor((done * 100) / cap)) : 0,
  };
}

export function summarizeLeg(amount: number, allocations: Amount[], routings: Amount[]): LegLinkSummary {
  const total = toCents(amount);
  const used = [...allocations, ...routings].reduce((sum, a) => sum + toCents(a.amount), 0);
  return {
    amount: fromCents(total),
    allocated: fromCents(used),
    unallocated: fromCents(Math.max(total - used, 0)),
    linkCount: allocations.length + routings.length,
  };
}

/** Pre-filled amount for a new link: as much as both sides allow. */
export function defaultLinkAmount(outstanding: number, unallocated: number): number {
  return fromCents(Math.max(Math.min(toCents(outstanding), toCents(unallocated)), 0));
}

const KNOWN_ERRORS = [
  "not_authorized",
  "invalid_inbound_leg",
  "invalid_amount",
  "invalid_expense",
  "expense_not_on_leg_account",
  "expense_over_replenished",
  "invalid_routing",
  "outbound_over_routed",
  "inbound_over_allocated",
  "replenishment_links_exist",
] as const;

/** i18n key under replenishments.errors for a server error, or null when unknown. */
export function replenishmentErrorKey(error: unknown): (typeof KNOWN_ERRORS)[number] | null {
  const message = typeof error === "object" && error !== null && "message" in error ? String((error as any).message) : String(error ?? "");
  return KNOWN_ERRORS.find((code) => message.includes(code)) ?? null;
}
