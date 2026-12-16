import type { NotificationParser, ParsedMovement } from '../types';
import { hasAmount, parseAmount } from './amount';

// Title "💸 Pagou 16,80 EUR" / "💸 Enviou 5,00 EUR" / "💶 Levantou 20,00 EUR", text "Da conta <number>." (no merchant).
const OUTGOING: Record<string, Pick<ParsedMovement, 'title' | 'kind'>> = {
  Pagou: { title: 'Pagamento' },
  Enviou: { title: 'Transferência enviada' },
  Levantou: { title: 'Levantamento', kind: 'withdrawal' },
};

// "Da conta XXXXXXX1234." / "para a conta XXXXXXX1234." → "9161" (the full number is never kept).
// Masked forms ("XXXXXXX9161", "****9161") are accepted too.
const accountRef = (text: string) => /\bconta\s+[\dX*]*(\d{4})\b/u.exec(text)?.[1];

export const activoBankParser: NotificationParser = {
  id: 'activobank',
  version: 1,
  label: 'ActivoBank',
  packages: ['wit.android.bcpBankingApp.activoBank'],
  parse(notification) {
    const out = /\b(Pagou|Enviou|Levantou) ([\d.,]+) ([A-Z]{3})\b/u.exec(notification.title);
    if (out) {
      const amount = parseAmount(out[2]);
      if (!amount) return null;
      const { title, kind } = OUTGOING[out[1]];
      const ref = accountRef(notification.text);
      return { direction: 'out', amount, currency: out[3], title, genericTitle: true, ...(kind ? { kind } : {}), ...(ref ? { accountRef: ref } : {}) };
    }
    // "Recebeu uma transferência no valor de 68,29 euros para a conta <number>."
    const incoming = /Recebeu uma transferência no valor de ([\d.,]+) euros/u.exec(notification.text);
    if (incoming) {
      const amount = parseAmount(incoming[1]);
      const ref = accountRef(notification.text);
      return amount ? { direction: 'in', amount, currency: 'EUR', title: 'Transferência recebida', genericTitle: true, ...(ref ? { accountRef: ref } : {}) } : null;
    }
    return hasAmount(`${notification.title} ${notification.text}`) ? null : 'ignore';
  },
};
