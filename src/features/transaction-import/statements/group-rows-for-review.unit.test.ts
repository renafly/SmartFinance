import type { ImportPreviewRow } from '../types';
import { groupRowsForReview } from './preview';

const row = (sourceRow: number, status: ImportPreviewRow['status']) => ({ sourceRow, status }) as ImportPreviewRow;

describe('groupRowsForReview', () => {
  it('puts rows needing a decision first and what will not import last', () => {
    const groups = groupRowsForReview([
      row(1, 'invalid'),
      row(2, 'ready'),
      row(3, 'probable_duplicate'),
      row(4, 'exact_duplicate'),
      row(5, 'own_transfer'),
      row(6, 'reposition'),
    ]);
    expect(groups.map((group) => group.status)).toEqual([
      'probable_duplicate',
      'own_transfer',
      'ready',
      'reposition',
      'exact_duplicate',
      'invalid',
    ]);
  });

  it('keeps file order within a group and leaves out empty groups', () => {
    const groups = groupRowsForReview([row(3, 'ready'), row(1, 'ready'), row(2, 'invalid')]);
    expect(groups).toEqual([
      { status: 'ready', rows: [row(3, 'ready'), row(1, 'ready')] },
      { status: 'invalid', rows: [row(2, 'invalid')] },
    ]);
  });
});
