import type { NotificationParser } from '../types';
import { hasAmount, parseAmount } from './amount';

/** Transfers only: card payments have no captured sample yet, so they stay in the log for sampling. */
export const revolutParser: NotificationParser = {
  id: 'revolut',
  version: 1,
  label: 'Revolut',
  packages: ['com.revolut.revolut'],
  parse(notification) {
    // "Enviou 843,42 € para Maria Silva. Estará disponível em segundos"
    const sent = /^Enviou\s+([\d.,]+)\s*€\s+para\s+(.+?)(?:\.\s|\.?$)/u.exec(notification.text.trim());
    if (sent) {
      const amount = parseAmount(sent[1]);
      return amount ? { direction: 'out', amount, currency: 'EUR', title: `Transferência para ${sent[2].trim()}` } : null;
    }
    // Title "Recebeu 50 €", text "Pagamento recebido de Maria Silva. Toque para saber mais"
    const received = /^Recebeu\s+([\d.,]+)\s*€/u.exec(notification.title.trim());
    const sender = /^Pagamento recebido de\s+(.+?)(?:\.\s|\.?$)/u.exec(notification.text.trim());
    if (received && sender) {
      const amount = parseAmount(received[1]);
      return amount ? { direction: 'in', amount, currency: 'EUR', title: `Transferência de ${sender[1].trim()}` } : null;
    }
    return hasAmount(`${notification.title} ${notification.text}`) ? null : 'ignore';
  },
};
