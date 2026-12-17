import { act, renderHook } from '@testing-library/react-native';

import { useTransactionCreateForm } from './use-transaction-create-form';

const mockCreateTransaction = jest.fn();
const mockCreateTransfer = jest.fn();
const mockSetTags = jest.fn();
const mockShow = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ householdId: 'h1', profile: { id: 'u1' } }) }));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ show: mockShow }) }));
jest.mock('@/features/transactions/hooks/useCreateTransaction', () => ({
  useCreateTransaction: () => ({ mutateAsync: mockCreateTransaction, isPending: false }),
}));
jest.mock('@/features/transfers/hooks', () => ({
  useCreateTransfer: () => ({ mutateAsync: mockCreateTransfer, isPending: false }),
}));
jest.mock('@/features/tags/hooks/useTags', () => ({
  useSetTransactionTags: () => ({ mutateAsync: mockSetTags, isPending: false }),
}));
jest.mock('@/features/transactions/hooks/useTransactionAllocations', () => ({
  useSaveTransactionAllocations: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useSaveTransactionFunding: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock('@/features/transactions/category-suggestions', () => ({
  useTransactionCategorySuggestion: () => ({ data: null }),
}));
jest.mock('@/features/transactions/title-suggestions', () => ({
  useTransactionTitleSuggestions: () => ({ data: [] }),
}));

jest.setTimeout(60000);

async function openFilledForm() {
  const hook = await renderHook(() => useTransactionCreateForm({ firstAccountId: 'acc1' }));
  await act(async () => hook.result.current.openCreateTransaction());
  await act(async () => {
    hook.result.current.setTitle('  Groceries ');
    hook.result.current.setAmount('12,50');
    hook.result.current.setDate('2026-12-17');
  });
  return hook;
}

describe('useTransactionCreateForm', () => {
  beforeEach(() => {
    mockCreateTransaction.mockReset().mockResolvedValue({ id: 'tx1' });
    mockCreateTransfer.mockReset().mockResolvedValue(undefined);
    mockSetTags.mockReset().mockResolvedValue(undefined);
    mockShow.mockReset();
  });

  it('cannot submit until a title and a positive amount are entered', async () => {
    const { result } = await renderHook(() => useTransactionCreateForm({ firstAccountId: 'acc1' }));
    await act(async () => result.current.openCreateTransaction());
    expect(result.current.canCreateMovement).toBe(false);
    await act(async () => result.current.setTitle('Groceries'));
    expect(result.current.canCreateMovement).toBe(false);
    await act(async () => result.current.setAmount('0'));
    expect(result.current.canCreateMovement).toBe(false);
  });

  it('creates an expense in the first account by default and closes', async () => {
    const { result } = await openFilledForm();
    expect(result.current.canCreateMovement).toBe(true);

    await act(async () => result.current.handleCreate());

    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        household_id: 'h1',
        created_by: 'u1',
        account_id: 'acc1',
        type: 'expense',
        title: 'Groceries',
        amount: 12.5,
        notes: null,
        transaction_date: '2026-12-17',
      }),
    );
    expect(mockShow).toHaveBeenCalledWith('transactions.createSuccess');
    expect(result.current.createModalOpen).toBe(false);
    expect(result.current.title).toBe('');
  });

  it('sends a transfer to the transfer mutation, not the transaction one', async () => {
    const { result } = await openFilledForm();
    await act(async () => {
      result.current.setCreateMovementKind('transfer');
      result.current.setTransferDestination({ kind: 'account', id: 'acc2' });
    });

    await act(async () => result.current.handleCreate());

    expect(mockCreateTransaction).not.toHaveBeenCalled();
    expect(mockCreateTransfer).toHaveBeenCalledWith(
      expect.objectContaining({ householdId: 'h1', fromAccountId: 'acc1', toAccountId: 'acc2', amount: 12.5 }),
    );
  });

  it('blocks a transfer into the account it comes from', async () => {
    const { result } = await openFilledForm();
    await act(async () => {
      result.current.setCreateMovementKind('transfer');
      result.current.setTransferDestination({ kind: 'account', id: 'acc1' });
    });
    expect(result.current.canCreateMovement).toBe(false);
  });

  it('"add another" stays open and keeps account, date and tags but clears the rest', async () => {
    const { result } = await openFilledForm();
    await act(async () => {
      result.current.setAccountId('acc3');
      result.current.setTagIds(['trip']);
      result.current.setNotes('weekly shop');
    });

    await act(async () => result.current.handleCreate(true));

    expect(mockSetTags).toHaveBeenCalledWith({ transactionId: 'tx1', tagIds: ['trip'] });
    expect(result.current.createModalOpen).toBe(true);
    expect(result.current.effectiveAccountId).toBe('acc3');
    expect(result.current.date).toBe('2026-12-17');
    expect(result.current.tagIds).toEqual(['trip']);
    expect(result.current.title).toBe('');
    expect(result.current.amount).toBe('');
    expect(result.current.notes).toBe('');
  });
});
