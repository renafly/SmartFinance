import { ProtectedStackLayout } from '../../components/protected-navigation';
import { Protected } from '../../navigation/Protected';

export default function ProtectedLayout() {
  return (
    <Protected>
      <ProtectedStackLayout />
    </Protected>
  );
}
