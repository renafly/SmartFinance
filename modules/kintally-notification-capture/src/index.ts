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

export declare class NotificationCaptureModule extends NativeModule {
  isAccessGranted(): boolean;
  openAccessSettings(): void;
  getAllowedPackages(): string[];
  setAllowedPackages(packages: string[]): void;
  /** Package names that posted notifications recently, most recent first. Content of these apps is never read. */
  getSeenPackages(): string[];
  getStatus(): CaptureStatus;
  readCaptured(): CapturedNotification[];
  clearCaptured(): void;
  /** Removes entries by `${key}|${postedAt}`. */
  removeCaptured(ids: string[]): void;
}

/** Android only; `null` on web and iOS. */
export const NotificationCapture = requireOptionalNativeModule<NotificationCaptureModule>('KintallyNotificationCapture');
