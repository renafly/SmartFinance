import type { NotificationParser } from '../types';
import { hasAmount, parseAmount } from './amount';

export const tradeRepublicParser: NotificationParser = {
  id: 'trade-republic',
  version: 2,
  label: 'Trade Republic',
  packages: ['de.traderepublic.app'],
  parse(notification) {
    // Card payment: title = merchant, text "49,00 € gastos a RESTAURANTE PICCOLO."
    // `\s`, not a space: money is often written with a non-breaking one, which looks the same.
    const card = /^([\d.,]+)\s*€\s+gastos\s+a\s+(.+?)\.?$/u.exec(notification.text.trim());
    if (card) {
      const amount = parseAmount(card[1]);
      return amount ? { direction: 'out', amount, currency: 'EUR', title: card[2].trim() } : null;
    }
    // "Recebeu 843,42 € de MARIA SILVA"
    const incoming = /^Recebeu\s+([\d.,]+)\s*€\s+de\s+(.+?)\.?$/u.exec(notification.text.trim());
    if (incoming) {
      const amount = parseAmount(incoming[1]);
      return amount ? { direction: 'in', amount, currency: 'EUR', title: `Transferência de ${incoming[2].trim()}` } : null;
    }
    return hasAmount(`${notification.title} ${notification.text}`) ? null : 'ignore';
  },
};
