/** One positioned piece of text from a PDF page, as returned by the extract-pdf-text edge function. */
export type PdfTextItem = { page: number; x: number; y: number; w: number; str: string };

export type StatementRowKind = 'income' | 'expense' | 'investment';

export type StatementRow = {
  /** Row order in the statement, starting at 2 (the DB requires import_source_row >= 2). */
  sourceRow: number;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  rawType: string;
  kind: StatementRowKind;
  direction: 'in' | 'out';
  /** Positive. */
  amount: number;
  balanceAfter: number;
};

export type ParsedStatement = {
  parserId: string;
  parserVersion: number;
  bankName: string;
  currency: 'EUR';
  accountHolder: string;
  periodStart: string;
  periodEnd: string;
  openingBalance: number;
  closingBalance: number;
  rows: StatementRow[];
};

export type StatementParser = {
  id: string;
  label: string;
  detect(items: PdfTextItem[]): boolean;
  /** Throws StatementParseError. */
  parse(items: PdfTextItem[]): ParsedStatement;
};

export type StatementParseErrorCode = 'balance_mismatch' | 'no_transactions' | 'malformed';

export class StatementParseError extends Error {
  constructor(
    public readonly code: StatementParseErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'StatementParseError';
  }
}
