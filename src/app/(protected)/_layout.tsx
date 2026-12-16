import { ProtectedDrawerLayout } from '../../components/protected-drawer';
import { CaptureAccessPrompt } from '../../features/notification-capture/components/CaptureAccessPrompt';
import { Protected } from '../../navigation/Protected';

export default function ProtectedLayout() {
  return (
    <Protected>
      <ProtectedDrawerLayout />
      {/* First run on a phone without notification access (Android, notificationCapture flag). */}
      <CaptureAccessPrompt />
    </Protected>
  );
}
