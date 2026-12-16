import type { NotificationParser } from '../types';
import { hasAmount, parseAmount } from './amount';

export const tradeRepublicParser: NotificationParser = {
  id: 'trade-republic',
  version: 1,
  label: 'Trade Republic',
  packages: ['de.traderepublic.app'],
  parse(notification) {
    // Card payment: title = merchant, text "49,00 € gastos a RESTAURANTE PICCOLO."
    const card = /^([\d.,]+) € gastos a (.+?)\.?$/u.exec(notification.text.trim());
    if (card) {
      const amount = parseAmount(card[1]);
      return amount ? { direction: 'out', amount, currency: 'EUR', title: card[2].trim() } : null;
    }
    return hasAmount(`${notification.title} ${notification.text}`) ? null : 'ignore';
  },
};
