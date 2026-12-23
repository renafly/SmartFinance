import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { Collapse } from './collapse';

const card = (expanded: boolean) => (
  <Collapse expanded={expanded}>
    <Text>Details</Text>
  </Collapse>
);

describe('Collapse', () => {
  it('mounts its content only while open', async () => {
    await render(card(false));
    expect(screen.queryByText('Details')).toBeNull();

    await screen.rerender(card(true));
    expect(screen.getByText('Details')).toBeTruthy();

    await screen.rerender(card(false));
    expect(screen.queryByText('Details')).toBeNull();
  });
});
