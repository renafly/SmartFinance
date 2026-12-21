import { fromCents, toCents } from '@/features/replenishments/algorithm/money';

import { parseCsv } from '../csv';
import { StatementParseError, type ParsedStatement, type StatementRow } from './types';

const REQUIRED_HEADERS = ['date', 'account_type', 'category', 'type', 'amount', 'fee', 'tax', 'currency', 'description', 'transaction_id', 'mcc_code'];

/** Trade Republic's "Extrato de transações" CSV export, or null when the text is some other CSV. */
export function parseTradeRepublicCsv(text: string): ParsedStatement | null {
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
    // shortcut: only cash-account rows are mapped (the only kind seen in a real export); trades, fees and other account types are refused rather than guessed. Extend with a real sample that has them.
    if (record.account_type !== 'DEFAULT' || record.category !== 'CASH' || [record.fee, record.tax].some((value) => value && Number(value) !== 0)) {
      throw new StatementParseError('unsupported_rows', `Line ${line}: ${record.category} ${record.type} rows aren't supported yet`);
    }
    if (record.currency !== 'EUR') throw new StatementParseError('malformed', `Line ${line}: currency ${record.currency}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date)) throw new StatementParseError('malformed', `Line ${line}: date "${record.date}"`);
    const amount = Number(record.amount);
    if (!record.amount || !Number.isFinite(amount)) throw new StatementParseError('malformed', `Line ${line}: amount "${record.amount}"`);
    if (!record.transaction_id) throw new StatementParseError('malformed', `Line ${line}: missing transaction_id`);
    const cents = toCents(amount);
    if (cents === 0) return; // nothing moved; there is no zero-amount transaction to create
    const direction = cents > 0 ? ('in' as const) : ('out' as const);
    rows.push({
      sourceRow: line,
      date: record.date,
      // The description is the title the PDF statement prints, so both formats dedupe against each other.
      title: record.description || record.name || record.type,
      rawType: record.type,
      kind: direction === 'in' ? 'income' : 'expense',
      direction,
      amount: fromCents(Math.abs(cents)),
      balanceAfter: null,
      externalId: record.transaction_id,
    });
  });

  if (rows.length === 0) throw new StatementParseError('no_transactions', 'The export has no transactions');
  const dates = rows.map((row) => row.date).sort();
  return {
    parserId: 'trade_republic_csv',
    parserVersion: 1,
    bankName: 'Trade Republic',
    currency: 'EUR',
    accountHolder: '',
    periodStart: dates[0],
    periodEnd: dates[dates.length - 1],
    openingBalance: null,
    closingBalance: null,
    rows,
  };
}
