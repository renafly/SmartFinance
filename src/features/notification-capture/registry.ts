import type { NotificationParser } from './types';

/**
 * Supported bank apps. Adding a bank = one parser file + one entry here, written and tested
 * against real notifications captured on a device (see the investigation report §6).
 */
export const notificationParsers: NotificationParser[] = [];
