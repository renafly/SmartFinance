import type {
  DashboardHomeConfigInsert,
  DashboardHomeConfigRow,
} from "@/repositories/dashboard-home-config.repository";

export const HOME_SECTIONS = ["spend", "wealth", "needs", "budgets", "transfers", "latest", "invest", "goals"] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];

export type HomeConfig = {
  sectionOrder: HomeSection[];
  hiddenSections: HomeSection[];
  showMainNumber: boolean;
  showDailyAmount: boolean;
  showTimeline: boolean;
  excludedAccountIds: string[];
  countBills: boolean;
  countPlannedMoves: boolean;
  countExpectedIncome: boolean;
};

export const DEFAULT_HOME_CONFIG: HomeConfig = {
  sectionOrder: [...HOME_SECTIONS],
  hiddenSections: [],
  showMainNumber: true,
  showDailyAmount: true,
  showTimeline: true,
  excludedAccountIds: [],
  countBills: true,
  countPlannedMoves: true,
  countExpectedIncome: false,
};

const isHomeSection = (name: string): name is HomeSection =>
  (HOME_SECTIONS as readonly string[]).includes(name);

/** Saved names may be older or newer than this app version: unknown and
 * repeated ones are dropped, missing ones go to the end. */
export function normalizeSectionOrder(saved: readonly string[]): HomeSection[] {
  return [...new Set([...saved.filter(isHomeSection), ...HOME_SECTIONS])];
}

/** Swaps `section` with the next available one in that direction, so a move
 * is always visible even with unavailable sections in between. */
export function moveSection(
  order: HomeSection[],
  section: HomeSection,
  by: -1 | 1,
  available: readonly HomeSection[],
): HomeSection[] {
  const from = order.indexOf(section);
  let to = from + by;
  while (to >= 0 && to < order.length && !available.includes(order[to])) to += by;
  if (from < 0 || to < 0 || to >= order.length) return order;

  const next = [...order];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function rowToHomeConfig(row: DashboardHomeConfigRow): HomeConfig {
  return {
    sectionOrder: normalizeSectionOrder(row.section_order),
    hiddenSections: row.hidden_sections.filter(isHomeSection),
    showMainNumber: row.show_main_number,
    showDailyAmount: row.show_daily_amount,
    showTimeline: row.show_timeline,
    excludedAccountIds: row.excluded_account_ids,
    countBills: row.count_bills,
    countPlannedMoves: row.count_planned_moves,
    countExpectedIncome: row.count_expected_income,
  };
}

export function homeConfigToRowValues(config: HomeConfig): Omit<DashboardHomeConfigInsert, "profile_id"> {
  return {
    section_order: config.sectionOrder,
    hidden_sections: config.hiddenSections,
    show_main_number: config.showMainNumber,
    show_daily_amount: config.showDailyAmount,
    show_timeline: config.showTimeline,
    excluded_account_ids: config.excludedAccountIds,
    count_bills: config.countBills,
    count_planned_moves: config.countPlannedMoves,
    count_expected_income: config.countExpectedIncome,
  };
}
