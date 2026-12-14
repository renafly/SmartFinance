import { tradeRepublicParser } from './trade-republic';
import type { PdfTextItem, StatementParser } from './types';

/** Every supported statement format. Adding a bank = one parser file + one entry here. */
export const statementParsers: StatementParser[] = [tradeRepublicParser];

export function detectStatementParser(items: PdfTextItem[]): StatementParser | null {
  return statementParsers.find((parser) => parser.detect(items)) ?? null;
}
