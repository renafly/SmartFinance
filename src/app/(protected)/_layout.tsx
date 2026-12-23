import { ProtectedStackLayout } from '../../components/protected-navigation';
import { CaptureAccessPrompt } from '../../features/notification-capture/components/CaptureAccessPrompt';
import { Protected } from '../../navigation/Protected';

// Opening or refreshing a pushed screen keeps the tabs underneath, so it has a way back.
export const unstable_settings = { anchor: '(tabs)' };

export default function ProtectedLayout() {
  return (
    <Protected>
      <ProtectedStackLayout />
      {/* First run on a phone without notification access (Android, notificationCapture flag). */}
      <CaptureAccessPrompt />
    </Protected>
  );
}
