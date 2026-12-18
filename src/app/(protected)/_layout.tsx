import { ProtectedStackLayout } from '../../components/protected-navigation';
import { CaptureAccessPrompt } from '../../features/notification-capture/components/CaptureAccessPrompt';
import { Protected } from '../../navigation/Protected';

export default function ProtectedLayout() {
  return (
    <Protected>
      <ProtectedStackLayout />
      {/* First run on a phone without notification access (Android, notificationCapture flag). */}
      <CaptureAccessPrompt />
    </Protected>
  );
}
