import { fromCents, toCents } from '@/features/replenishments/algorithm/money';

import { StatementParseError, type PdfTextItem, type StatementParser, type StatementRow } from './types';

// "1 234.56": dot decimals, a space between thousands (the PDF splits those into separate items).
const AMOUNT = /^-?\d{1,3}(?: \d{3})*\.\d{2}-?$/;
const ROW_DATES = /^(\d{2})\.(\d{2}) \d{2}\.\d{2}$/;

function fail(code: 'balance_mismatch' | 'no_transactions' | 'malformed', message: string): never {
  throw new StatementParseError(code, message);
}

const byX = (a: PdfTextItem, b: PdfTextItem) => a.x - b.x;
const onLine = (item: PdfTextItem, anchor: PdfTextItem) => item.page === anchor.page && Math.abs(item.y - anchor.y) <= 0.5;

type Amount = { cents: number; left: number; right: number };

/** Amount items on one line, with the pieces of a split "2 790.83" joined back together. */
function amountsOn(items: PdfTextItem[]): Amount[] {
  const merged: { text: string; left: number; right: number }[] = [];
  for (const item of [...items].sort(byX)) {
    const last = merged[merged.length - 1];
    if (last && item.x - last.right <= 6) {
      last.text += ` ${item.str.trim()}`;
      last.right = item.x + item.w;
    } else merged.push({ text: item.str.trim(), left: item.x, right: item.x + item.w });
  }
  return merged.map((part) => {
    if (!AMOUNT.test(part.text)) fail('malformed', `Unreadable amount "${part.text}"`);
    const negative = part.text.includes('-');
    const cents = toCents(Number(part.text.replace(/[ -]/g, '')));
    return { cents: negative ? -cents : cents, left: part.left, right: part.right };
  });
}

function parse(items: PdfTextItem[]) {
  const periodDates = items.filter((item) => item.page === 1 && /^\d{4}\/\d{2}\/\d{2}$/.test(item.str)).map((item) => item.str.replace(/\//g, '-'));
  if (periodDates.length < 2) fail('malformed', 'Statement period not found');
  const [periodStart, periodEnd] = periodDates;
  const holderStart = items.find((item) => item.page === 1 && item.str === '#S#');
  const accountHolder = (holderStart && items.find((item) => onLine(item, holderStart) && item.x > holderStart.x && item.str !== '#E#')?.str.trim()) ?? '';

  const opening = items.find((item) => item.str === 'SALDO INICIAL');
  if (!opening) fail('malformed', 'Opening balance not found');
  // shortcut: only the first account section is read (a combined statement lists the current account first); add a section picker if a statement with more accounts shows up.
  const closing = items.find((item) => item.str === 'SALDO FINAL' && (item.page > opening.page || item.y > opening.y));
  if (!closing) fail('malformed', 'Closing balance not found');
  const balanceOn = (label: PdfTextItem) => {
    const found = amountsOn(items.filter((item) => item.page === label.page && Math.abs(item.y - label.y) <= 1.5 && item.x > label.x + label.w));
    if (found.length !== 1) fail('malformed', `Balance missing next to "${label.str}"`);
    return found[0].cents;
  };
  const openingCents = balanceOn(opening);
  const closingCents = balanceOn(closing);

  const [startYear, startMonth] = periodStart.split('-').map(Number);
  const rows: StatementRow[] = [];
  let previousCents = openingCents;
  for (let page = opening.page; page <= closing.page; page += 1) {
    const header = (label: string) => items.find((item) => item.page === page && item.str === label);
    const descritivo = header('DESCRITIVO');
    const debito = header('DEBITO');
    const credito = header('CREDITO');
    const saldo = header('SALDO');
    if (!descritivo || !debito || !credito || !saldo) fail('malformed', `Table header missing on page ${page}`);
    const dateItems = items
      .filter((item) => item.page === page && item.x < descritivo.x && ROW_DATES.test(item.str) && (page !== opening.page || item.y > opening.y) && (page !== closing.page || item.y < closing.y))
      .sort((a, b) => a.y - b.y);

    for (const dateItem of dateItems) {
      const [, month, day] = ROW_DATES.exec(dateItem.str)!;
      // MM.DD only: a month before the period's start month belongs to the next year (December -> January statements).
      const year = Number(month) < startMonth ? startYear + 1 : startYear;
      const date = `${year}-${month}-${day}`;
      const description = items
        .filter((item) => item.page === page && item.y >= dateItem.y - 2 && item.y <= dateItem.y + 0.5 && item.x >= descritivo.x - 4 && item.x < debito.x - 15)
        .sort(byX);
      const title = description.map((item) => item.str.trim()).join(' ').replace(/\s+/g, ' ');
      if (!title) fail('malformed', `Missing description on ${date}`);
      const amounts = amountsOn(items.filter((item) => onLine(item, dateItem) && item.x >= debito.x - 15));
      if (amounts.length !== 2) fail('malformed', `Expected an amount and a balance for "${title}"`);
      const [printed, balance] = amounts;
      // Amounts are right-aligned under their headers.
      const toDebit = Math.abs(printed.right - (debito.x + debito.w));
      const toCredit = Math.abs(printed.right - (credito.x + credito.w));
      if (Math.abs(toDebit - toCredit) < 2 || printed.cents <= 0) fail('malformed', `Can't tell whether "${title}" is money in or out`);
      const direction = toCredit < toDebit ? ('in' as const) : ('out' as const);
      if (balance.cents - previousCents !== (direction === 'in' ? printed.cents : -printed.cents)) {
        fail('balance_mismatch', `Balance after "${title}" doesn't follow from the previous balance`);
      }
      previousCents = balance.cents;
      rows.push({
        sourceRow: rows.length + 2,
        date,
        title,
        rawType: title.split(' ')[0],
        kind: direction === 'in' ? 'income' : 'expense',
        direction,
        amount: fromCents(printed.cents),
        balanceAfter: fromCents(balance.cents),
      });
    }
  }

  if (rows.length === 0) fail('no_transactions', 'The statement has no transactions');
  if (previousCents !== closingCents) fail('balance_mismatch', 'Final balance differs from the closing balance');
  return {
    parserId: 'activobank',
    parserVersion: 1,
    bankName: 'ActivoBank',
    currency: 'EUR' as const,
    accountHolder,
    periodStart,
    periodEnd,
    openingBalance: fromCents(openingCents),
    closingBalance: fromCents(closingCents),
    rows,
  };
}

export const activoBankParser: StatementParser = {
  id: 'activobank',
  label: 'ActivoBank',
  detect: (items) => items.some((item) => item.str.startsWith('Banco ActivoBank, S.A.')) && items.some((item) => item.str === 'SALDO INICIAL'),
  parse,
};
