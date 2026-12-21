import { activoBankParser } from './activobank';
import { tradeRepublicParser } from './trade-republic';
import { parseTradeRepublicCsv } from './trade-republic-csv';
import { parseTrading212Csv } from './trading212-csv';
import type { ParsedStatement, PdfTextItem, StatementParser } from './types';

/** Every supported statement format. Adding a bank = one parser file + one entry here. */
export const statementParsers: StatementParser[] = [tradeRepublicParser, activoBankParser];

export function detectStatementParser(items: PdfTextItem[]): StatementParser | null {
  return statementParsers.find((parser) => parser.detect(items)) ?? null;
}

/** A supported bank's CSV export, or null when no CSV parser recognises the headers. Throws StatementParseError. */
export function parseStatementCsv(text: string): ParsedStatement | null {
  return parseTradeRepublicCsv(text) ?? parseTrading212Csv(text);
}
