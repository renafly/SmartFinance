import { parseMappedRows } from '../preview';
import type { CsvColumnMapping, ImportLocaleOptions } from '../types';
import { StatementParseError, type ParsedStatement, type StatementRow } from './types';

/**
 * Any bank's CSV, read through columns the user picked. No balance to check against, so rows
 * that can't be read are returned separately and shown as "Cannot import" instead of failing the file.
 */
export function parseMappedCsv(text: string, mapping: CsvColumnMapping, locale: ImportLocaleOptions) {
  const { parsed } = parseMappedRows({ csv: text, mapping, accountId: '', locale });
  const rows: StatementRow[] = parsed.flatMap(({ sourceRow, candidate }) =>
    candidate
      ? [{
          sourceRow,
          date: candidate.transactionDate,
          title: candidate.title,
          rawType: candidate.type,
          kind: candidate.type,
          direction: candidate.type === 'income' ? ('in' as const) : ('out' as const),
          amount: candidate.amount,
          balanceAfter: null,
          // No bank id: the line number keeps two identical rows of one file apart.
          externalId: `line:${sourceRow}`,
        }]
      : [],
  );
  if (rows.length === 0) throw new StatementParseError('no_transactions', 'No row could be read with this column mapping');
  const dates = rows.map((row) => row.date).sort();
  const statement: ParsedStatement = {
    parserId: 'generic_csv',
    parserVersion: 1,
    bankName: 'CSV',
    currency: 'EUR',
    accountHolder: '',
    periodStart: dates[0],
    periodEnd: dates[dates.length - 1],
    openingBalance: null,
    closingBalance: null,
    rows,
  };
  return { statement, invalid: parsed.filter((row) => !row.candidate).map(({ sourceRow, errors }) => ({ sourceRow, errors })) };
}
