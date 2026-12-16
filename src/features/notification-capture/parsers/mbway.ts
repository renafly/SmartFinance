import type { NotificationParser } from '../types';
import { hasAmount, parseAmount } from './amount';

/** MB WAY repeats the linked bank's notification about a second earlier, but knows the merchant. */
export const mbWayParser: NotificationParser = {
  id: 'mbway',
  version: 1,
  label: 'MB WAY',
  packages: ['pt.sibs.android.mbway'],
  enrichOnly: true,
  parse(notification) {
    // "Compra QR Code no comerciante CANTINHO S JOSE, no valor de 16.80€, efetuada."
    const qr = /Compra QR Code no comerciante (.+?), no valor de ([\d.,]+)\s*€/u.exec(notification.text);
    if (qr) {
      const amount = parseAmount(qr[2]);
      return amount ? { direction: 'out', amount, currency: 'EUR', title: qr[1].trim() } : null;
    }
    // "Recebeu uma transferência de 5€."
    const incoming = /Recebeu uma transferência de ([\d.,]+)\s*€/u.exec(notification.text);
    if (incoming) {
      const amount = parseAmount(incoming[1]);
      return amount ? { direction: 'in', amount, currency: 'EUR', title: 'Transferência MB WAY', genericTitle: true } : null;
    }
    return hasAmount(`${notification.title} ${notification.text}`) ? null : 'ignore';
  },
};
