// Custom entry (Expo Router "custom entry point"): registers what must exist before the app renders.
import { AppRegistry, Platform } from 'react-native';

if (Platform.OS === 'android') {
  // Started by the native CaptureSyncWorker after a bank notification is captured, app closed or not.
  // Same name as CaptureSync.TASK_NAME (Kotlin) and CAPTURE_SYNC_TASK (background.ts). Loaded lazily: web and iOS never pay for it.
  AppRegistry.registerHeadlessTask('KintallyCaptureSync', () => async () => {
    await require('./src/features/notification-capture/background').runCaptureSync();
  });
}

// Must stay last (Expo Router docs).
import 'expo-router/entry';
