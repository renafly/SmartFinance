import { fromCents, toCents } from '@/features/replenishments/algorithm/money';

import { parseLocalizedNumber } from '../localization';
import { StatementParseError, type PdfTextItem, type StatementParser, type StatementRow } from './types';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
// A euro amount such as "1,46", "18 270,15" or "1.234,56", optionally followed by "€".
const AMOUNT = /(\d{1,3}(?:[   .]\d{3})*,\d{2})(?:\s*€)?/g;
// Two column distances closer than this mean the amount's column can't be told safely.
const MIN_COLUMN_MARGIN = 2;

type Amount = { cents: number; left: number; right: number };

export function parseTrDate(day: string, month: string, year: string): string | null {
  const monthIndex = MONTHS.indexOf(month.trim().toLowerCase().replace(/\.$/, ''));
  if (monthIndex < 0 || !/^\d{1,2}$/.test(day.trim()) || !/^\d{4}$/.test(year.trim())) return null;
  const y = Number(year);
  const d = Number(day);
  const date = new Date(Date.UTC(y, monthIndex, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== monthIndex || date.getUTCDate() !== d) return null;
  return `${year.trim()}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function fail(code: 'balance_mismatch' | 'no_transactions' | 'malformed', message: string): never {
  throw new StatementParseError(code, message);
}

const byPosition = (a: PdfTextItem, b: PdfTextItem) => a.y - b.y || a.x - b.x;

function joinText(items: PdfTextItem[]): string {
  return [...items].sort(byPosition).map((item) => item.str).join(' ').replace(/\s+/g, ' ').trim();
}

/** Every euro amount in the items, with its estimated horizontal extent (an item may hold several). */
// shortcut: positions inside a merged item assume equal character widths; fine for TR's PDFs (guarded by the 2pt margin and the balance check), revisit if a parser needs exact glyph positions.
function amountsIn(items: PdfTextItem[]): Amount[] {
  return [...items].sort(byPosition).flatMap((item) =>
    [...item.str.matchAll(AMOUNT)].map((match) => {
      const value = parseLocalizedNumber(match[1], 'pt-PT');
      if (value === null) fail('malformed', `Unreadable amount "${match[1]}"`);
      const start = match.index ?? 0;
      const charWidth = item.w / Math.max(item.str.length, 1);
      return { cents: toCents(value), left: item.x + start * charWidth, right: item.x + (start + match[0].length) * charWidth };
    }),
  );
}

const sameLine = (a: PdfTextItem, b: PdfTextItem) => a.page === b.page && Math.abs(a.y - b.y) <= 2;

function parseHeader(items: PdfTextItem[]) {
  const dataLabel = items.filter((item) => item.page === 1 && item.str === 'DATA').sort(byPosition)[0];
  if (!dataLabel) fail('malformed', 'Statement date header not found');
  const line = items.filter((item) => sameLine(item, dataLabel)).sort((a, b) => a.x - b.x);
  const accountHolder = line.find((item) => item.x < dataLabel.x)?.str.trim() ?? '';
  const periodText = line.find((item) => item.x > dataLabel.x)?.str ?? '';
  const period = /(\d{1,2})\s+(\S+)\s+(\d{4})\s*-\s*(\d{1,2})\s+(\S+)\s+(\d{4})/.exec(periodText);
  const periodStart = period ? parseTrDate(period[1], period[2], period[3]) : null;
  const periodEnd = period ? parseTrDate(period[4], period[5], period[6]) : null;
  if (!periodStart || !periodEnd) fail('malformed', `Unreadable statement period "${periodText}"`);

  const summaryLabel = items.find((item) => item.page === 1 && item.str === 'Conta corrente');
  if (!summaryLabel) fail('malformed', 'Account summary not found');
  const summary = amountsIn(items.filter((item) => sameLine(item, summaryLabel))).sort((a, b) => a.left - b.left);
  if (summary.length < 2) fail('malformed', 'Opening or closing balance missing');
  return { accountHolder, periodStart, periodEnd, openingCents: summary[0].cents, closingCents: summary[summary.length - 1].cents };
}

type Columns = { tipo: PdfTextItem; descricao: PdfTextItem; entrada: PdfTextItem; saida: PdfTextItem; bottom: number };

/** The transactions table header of one page; recomputed per page because positions may differ. */
function columnsOf(pageItems: PdfTextItem[], page: number): Columns {
  const tipo = pageItems.find((item) => item.str === 'TIPO');
  if (!tipo) fail('malformed', `Transactions table header missing on page ${page}`);
  const near = pageItems.filter((item) => Math.abs(item.y - tipo.y) <= 6);
  const descricao = near.find((item) => item.str === 'DESCRIÇÃO');
  const entrada = near.find((item) => item.str.startsWith('ENTRADA'));
  const saida = near.find((item) => item.str.startsWith('SAÍDA'));
  if (!descricao || !entrada || !saida) fail('malformed', `Incomplete table header on page ${page}`);
  return { tipo, descricao, entrada, saida, bottom: Math.max(...near.map((item) => item.y)) };
}

function parseRowGroup(group: PdfTextItem[], columns: Columns) {
  const dateParts = group.filter((item) => item.x < columns.tipo.x).sort(byPosition).map((item) => item.str.trim());
  const date = dateParts.length === 3 ? parseTrDate(dateParts[0], dateParts[1], dateParts[2]) : null;
  if (!date) fail('malformed', `Unreadable date "${dateParts.join(' ')}"`);
  const rawType = joinText(group.filter((item) => item.x >= columns.tipo.x && item.x < columns.descricao.x));
  const title = joinText(group.filter((item) => item.x >= columns.descricao.x && item.x < columns.entrada.x - 4));
  const amounts = amountsIn(group.filter((item) => item.x >= columns.entrada.x - 4));
  if (amounts.length !== 2) fail('malformed', `Expected an amount and a balance for "${title}"`);
  const [printed, balance] = amounts[0].right < amounts[1].right ? amounts : [amounts[1], amounts[0]];
  // In/out amounts are left-aligned under their headers (seen in the real statement).
  const toIn = Math.abs(printed.left - columns.entrada.x);
  const toOut = Math.abs(printed.left - columns.saida.x);
  if (Math.abs(toIn - toOut) < MIN_COLUMN_MARGIN) fail('malformed', `Can't tell whether "${title}" is money in or out`);
  return { date, rawType, title, direction: toIn < toOut ? ('in' as const) : ('out' as const), printed, balance };
}

function parse(items: PdfTextItem[]) {
  const header = parseHeader(items);
  const start = items.find((item) => item.str === 'TRANSAÇÕES');
  if (!start) fail('malformed', 'Transactions section not found');
  const end = items.find((item) => item.str === 'SÍNTESE DO BALANÇO');
  const lastPage = end?.page ?? Math.max(...items.map((item) => item.page));

  const rows: StatementRow[] = [];
  let previousCents = header.openingCents;
  for (let page = start.page; page <= lastPage; page += 1) {
    const footerY = Math.min(...items.filter((item) => item.page === page && item.str.startsWith('Trade Republic Bank GmbH')).map((item) => item.y), Infinity);
    const pageItems = items.filter(
      (item) =>
        item.page === page &&
        item.y < footerY &&
        (page !== start.page || item.y > start.y) &&
        (!end || page !== end.page || item.y < end.y),
    );
    if (pageItems.length === 0) continue;
    const columns = columnsOf(pageItems, page);
    const body = pageItems.filter((item) => item.y > columns.bottom + 1);
    const days = body.filter((item) => item.x < columns.tipo.x && /^\d{2}$/.test(item.str.trim())).sort(byPosition);
    days.forEach((day, index) => {
      const nextY = days[index + 1]?.y ?? Infinity;
      const group = body.filter((item) => item.y >= day.y - 2 && item.y < nextY - 2);
      const row = parseRowGroup(group, columns);
      const delta = row.balance.cents - previousCents;
      if (delta !== (row.direction === 'in' ? row.printed.cents : -row.printed.cents)) {
        fail('balance_mismatch', `Balance after "${row.title}" doesn't follow from the previous balance`);
      }
      previousCents = row.balance.cents;
      rows.push({
        sourceRow: rows.length + 2,
        date: row.date,
        title: row.title,
        rawType: row.rawType,
        kind: row.rawType === 'Comércio' ? 'investment' : row.direction === 'in' ? 'income' : 'expense',
        direction: row.direction,
        amount: fromCents(row.printed.cents),
        balanceAfter: fromCents(row.balance.cents),
      });
    });
  }

  if (rows.length === 0) fail('no_transactions', 'The statement has no transactions');
  if (previousCents !== header.closingCents) fail('balance_mismatch', 'Final balance differs from the closing balance');
  return {
    parserId: 'trade_republic',
    parserVersion: 1,
    bankName: 'Trade Republic',
    currency: 'EUR' as const,
    accountHolder: header.accountHolder,
    periodStart: header.periodStart,
    periodEnd: header.periodEnd,
    openingBalance: fromCents(header.openingCents),
    closingBalance: fromCents(header.closingCents),
    rows,
  };
}

export const tradeRepublicParser: StatementParser = {
  id: 'trade_republic',
  label: 'Trade Republic',
  detect: (items) =>
    items.some((item) => item.str.includes('TRADE REPUBLIC BANK')) && items.some((item) => item.str === 'RESUMO DO EXTRATO DE CONTA'),
  parse,
};
