import { NativeModule, requireOptionalNativeModule } from 'expo';

export type CapturedNotification = {
  packageName: string;
  title: string;
  text: string;
  /** Epoch milliseconds. */
  postedAt: number;
  key: string;
};

export type CaptureStatus = {
  accessGranted: boolean;
  connectedAt: number | null;
  lastEventAt: number | null;
  captured: number;
};

/** `label` is the app's name as shown on its notifications, or the package name when unknown. */
export type SeenApp = { packageName: string; label: string };

export declare class NotificationCaptureModule extends NativeModule {
  isAccessGranted(): boolean;
  openAccessSettings(): void;
  getAllowedPackages(): string[];
  setAllowedPackages(packages: string[]): void;
  /** Apps that posted notifications recently, most recent first. Content of these apps is never read. */
  getSeenPackages(): SeenApp[];
  getStatus(): CaptureStatus;
  readCaptured(): CapturedNotification[];
  clearCaptured(): void;
  /** Removes entries by `${key}|${postedAt}`. */
  removeCaptured(ids: string[]): void;
}

/** Android only; `null` on web and iOS. */
export const NotificationCapture = requireOptionalNativeModule<NotificationCaptureModule>('KintallyNotificationCapture');
