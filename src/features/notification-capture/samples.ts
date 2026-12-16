import { hasAmount } from './parsers/amount';
import type { CapturedNotification, NotificationParser } from './types';

export type SampleKind = 'movement' | 'noise' | 'unknown';

/**
 * For the Diagnostics sampler: `unknown` is what's worth sharing to build or fix a parser,
 * `noise` can be dropped from the log, and `movement` stays until the inbox takes it.
 */
export function classifySample(entry: CapturedNotification, parsers: NotificationParser[]): SampleKind {
  const parser = parsers.find((candidate) => candidate.packages.includes(entry.packageName));
  if (!parser) return hasAmount(`${entry.title} ${entry.text}`) ? 'unknown' : 'noise';
  const parsed = parser.parse(entry);
  if (parsed === null) return 'unknown';
  return parsed === 'ignore' ? 'noise' : 'movement';
}
