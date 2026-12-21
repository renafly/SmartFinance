import type { ExpectedReposition } from './statements/repositions';

/** Which CSV column holds what. Money is either one signed `amount` column or separate `debit`/`credit` columns. */
export type CsvColumnMapping = {
  title: string;
  amount?: string;
  debit?: string;
  credit?: string;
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
  /** Own-account transfer: an existing plain row on another account becomes the other leg. */
  pairTransactionId?: string | null;
  /** Own-account transfer: the other leg is created on this account (or is the paired row's account). */
  counterpartAccountId?: string | null;
};

/**
 * The other half of an own-account transfer found for a row: an existing plain transaction on
 * another account (transactionId), or another pending notification (captureId). High confidence
 * means one match plus a transfer-like title or the account holder's name; otherwise possible.
 */
export type TransferMatch = {
  accountId: string;
  title: string;
  date: string;
  amount: number;
  confidence: 'high' | 'possible';
  transactionId: string | null;
  captureId: string | null;
};

/** What the reviewer decided for a row: pair with the match, create the other leg on an account, or not a transfer. */
export type TransferChoice =
  | { kind: 'pair'; transactionId: string; accountId: string }
  | { kind: 'new'; accountId: string }
  | { kind: 'none' };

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
  /** transfer_counterpart: another pending notification already covers this row as the other leg of a transfer. */
  status: 'ready' | 'invalid' | 'exact_duplicate' | 'probable_duplicate' | 'reposition' | 'own_transfer' | 'transfer_counterpart';
  candidate: ImportTransactionCandidate | null;
  errors: string[];
  duplicateTransactionId: string | null;
  duplicateSourceRow: number | null;
  matchedTransaction: MatchedTransaction | null;
  matchedReposition: ExpectedReposition | null;
  /** Set only when a likely other leg was found (absent otherwise). */
  transferMatch?: TransferMatch;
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
