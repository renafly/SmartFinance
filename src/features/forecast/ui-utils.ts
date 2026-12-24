import type { BalanceForecastTimelineItem } from './services/balance-forecast.service';

export const FORECAST_PERIOD_OPTIONS = [3, 6, 12, 24] as const;
export type ForecastPeriodMonths = (typeof FORECAST_PERIOD_OPTIONS)[number];

export const DEFAULT_FORECAST_PERIOD_MONTHS: ForecastPeriodMonths = 12;

export function formatForecastMonth(month: string) {
  if (!month) return '';
  return new Date(`${month}-01T12:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    year: 'numeric',
  });
}

export type ForecastYearRow = {
  year: string;
  movement: number;
  balance: number;
};

export function buildForecastYearRows(timeline: BalanceForecastTimelineItem[]): ForecastYearRow[] {
  const rows = new Map<string, ForecastYearRow>();

  for (const item of timeline) {
    const year = item.month.slice(0, 4);
    const current = rows.get(year) ?? { year, movement: 0, balance: 0 };

    current.movement += item.movement;
    current.balance = item.balance;
    rows.set(year, current);
  }

  return [...rows.values()];
}

/** Balance extent (including zero) across a timeline slice, used to scale the bar visualization. */
export function getForecastBalanceExtent(timeline: BalanceForecastTimelineItem[]) {
  const balances = timeline.map((item) => item.balance);
  return {
    min: Math.min(0, ...balances, 0),
    max: Math.max(0, ...balances, 0),
  };
}

/** 0-100 bar-fill height for one timeline balance, scaled against the extent of the visible period. */
export function getForecastBarHeightPercent(balance: number, extent: { min: number; max: number }) {
  const range = extent.max - extent.min;
  if (range <= 0) return balance >= 0 ? 100 : 0;
  return Math.max(3, Math.round(((balance - extent.min) / range) * 100));
}
