import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import i18n from '@/config/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';

import { RecurringTransferCreateForm } from './transfers-content';

const mockCreate = jest.fn();

jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ householdId: 'h1', profile: { id: 'u1' } }) }));
jest.mock('@/features/accounts/hooks', () => ({ useActiveAccountsWithBalances: () => [] }));
jest.mock('@/features/households/hooks', () => ({ useHouseholdMemberDetails: () => ({ data: [] }) }));
jest.mock('@/features/saving-pots/hooks', () => ({
  useSavingPots: () => ({ data: [] }),
  useSavingPotAccountAssignments: () => ({ data: [] }),
}));
jest.mock('@/features/recurring-transactions/hooks', () => ({
  useCreateRecurringTransaction: () => ({ mutateAsync: mockCreate, isPending: false }),
}));
jest.mock('./movement-fields', () => {
  const { Text } = jest.requireActual('react-native');
  const filled = { title: 'Rent', amount: '10', sourceAccountId: 'a1', destination: { kind: 'account', id: 'a2' } };
  return {
    MovementFields: ({ onChange }: { onChange: (patch: object) => void }) => (
      <Text onPress={() => onChange(filled)}>FILL</Text>
    ),
  };
});

jest.setTimeout(60000);

it('says what is missing, and says when saving failed', async () => {
  await i18n.changeLanguage('en');
  const onCreated = jest.fn();
  const view = await render(
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
    >
      <ThemeProvider>
        <RecurringTransferCreateForm onCreated={onCreated} />
      </ThemeProvider>
    </SafeAreaProvider>,
  );

  expect(view.getByText(/Still missing: title, amount/)).toBeTruthy();

  mockCreate.mockRejectedValueOnce({ message: 'offline' });
  await fireEvent.press(view.getByText('FILL'));
  expect(view.queryByText(/Still missing/)).toBeNull();
  await fireEvent.press(view.getByText('Create scheduled movement'));
  expect(view.getByText(/Couldn't save the movement: offline/)).toBeTruthy();
  expect(onCreated).not.toHaveBeenCalled();
});
