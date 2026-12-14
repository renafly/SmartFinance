import type { ExpectedReposition } from './statements/repositions';

export type CsvColumnMapping = {
  title: string;
  amount: string;
  date: string;
  type?: string;
  notes?: string;
  category?: string;
};

export type ImportTransactionCandidate = {
  sourceRow: number;
  title: string;
  amount: number;
  type: 'income' | 'expense';
  transactionDate: string;
  notes: string | null;
  categoryName: string | null;
  categoryId: string | null;
  /** ETF buy/sell: imported as a transfer to/from the chosen investment account. */
  investment: boolean;
  sourceFingerprint: string;
};

export type ExistingTransactionMatch = {
  id: string;
  accountId: string;
  title: string;
  amount: number;
  type: 'income' | 'expense';
  transactionDate: string;
  importFingerprint?: string | null;
  /** Set when a replenishment moved the transaction off its original account. */
  originalAccountId?: string | null;
};

export type MatchedTransaction = { id: string; title: string; date: string; amount: number; accountId: string };

export type ImportPreviewRow = {
  sourceRow: number;
  status: 'ready' | 'invalid' | 'exact_duplicate' | 'probable_duplicate' | 'reposition' | 'own_transfer';
  candidate: ImportTransactionCandidate | null;
  errors: string[];
  duplicateTransactionId: string | null;
  duplicateSourceRow: number | null;
  matchedTransaction: MatchedTransaction | null;
  matchedReposition: ExpectedReposition | null;
};

export type ImportPreview = {
  headers: string[];
  rows: ImportPreviewRow[];
  counts: Record<ImportPreviewRow['status'], number>;
};

export type ImportLocaleOptions = {
  locale?: string;
  dateOrder?: 'dmy' | 'mdy' | 'ymd';
  defaultType?: 'income' | 'expense';
};
