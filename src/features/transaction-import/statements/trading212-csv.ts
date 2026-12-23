import { fromCents, toCents } from '@/features/replenishments/algorithm/money';

import { parseCsv } from '../csv';
import { StatementParseError, type ParsedStatement, type StatementRow } from './types';

const REQUIRED_HEADERS = ['Action', 'Time (UTC)', 'ID', 'Total', 'Currency (Total)'];
// Cash actions with a known direction; the direction comes from the action, not the sign of Total.
// shortcut: trades, dividends and anything else are refused rather than guessed; extend with a real export that has them.
const DIRECTIONS: Record<string, 'in' | 'out'> = {
  Deposit: 'in',
  Withdrawal: 'out',
  'Card debit': 'out',
};
// Rewards and interest are not imported.
const IGNORED_ACTIONS = new Set(['Spending cashback', 'Interest on cash']);

/** Trading 212's transaction history CSV export, or null when the text is some other CSV. */
export function parseTrading212Csv(text: string): ParsedStatement | null {
  let document;
  try {
    document = parseCsv(text, ',');
  } catch {
    return null;
  }
  if (!REQUIRED_HEADERS.every((header) => document.headers.includes(header))) return null;

  const rows: StatementRow[] = [];
  document.records.forEach((record, index) => {
    const line = index + 2; // header is line 1
    const action = record.Action;
    if (IGNORED_ACTIONS.has(action)) return;
    const direction = DIRECTIONS[action];
    if (!direction) throw new StatementParseError('unsupported_rows', `Line ${line}: "${action}" rows aren't supported yet`);
    if (record['Currency (Total)'] !== 'EUR') throw new StatementParseError('malformed', `Line ${line}: currency ${record['Currency (Total)']}`);
    const date = record['Time (UTC)'].slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new StatementParseError('malformed', `Line ${line}: time "${record['Time (UTC)']}"`);
    const total = Number(record.Total);
    if (!record.Total || !Number.isFinite(total)) throw new StatementParseError('malformed', `Line ${line}: total "${record.Total}"`);
    if (!record.ID) throw new StatementParseError('malformed', `Line ${line}: missing ID`);
    const cents = Math.abs(toCents(total));
    if (cents === 0) return; // nothing moved; there is no zero-amount transaction to create
    rows.push({
      sourceRow: line,
      date,
      // The merchant (card payments, in newer exports), else the action -- never the notes: they hold
      // per-row references that would defeat category suggestions.
      title: record['Merchant name'] || action,
      rawType: action,
      kind: direction === 'in' ? 'income' : 'expense',
      direction,
      amount: fromCents(cents),
      balanceAfter: null,
      externalId: record.ID,
    });
  });

  if (rows.length === 0) throw new StatementParseError('no_transactions', 'The export has no transactions');
  const dates = rows.map((row) => row.date).sort();
  return {
    parserId: 'trading212_csv',
    parserVersion: 1,
    bankName: 'Trading 212',
    currency: 'EUR',
    accountHolder: '',
    periodStart: dates[0],
    periodEnd: dates[dates.length - 1],
    openingBalance: null,
    closingBalance: null,
    rows,
  };
}
