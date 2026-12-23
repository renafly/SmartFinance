import type { NotificationParser, ParsedMovement } from '../types';
import { hasAmount, parseAmount } from './amount';

// Title "💸 Pagou 16,80 EUR" / "💸 Enviou 5,00 EUR" / "💶 Levantou 20,00 EUR", text "Da conta <number>." (no merchant).
const OUTGOING: Record<string, Pick<ParsedMovement, 'title' | 'kind'>> = {
  Pagou: { title: 'Pagamento' },
  Enviou: { title: 'Transferência enviada' },
  Levantou: { title: 'Levantamento', kind: 'withdrawal' },
};

// "Da conta XXXXXXX1234." / "para a conta XXXXXXX1234." → "1234" (the full number is never kept).
// Masked forms ("XXXXXXX9161", "****9161") are accepted too.
const accountRef = (text: string) => /\bconta\s+[\dX*]*(\d{4})\b/u.exec(text)?.[1];

export const activoBankParser: NotificationParser = {
  id: 'activobank',
  version: 2,
  label: 'ActivoBank',
  packages: ['wit.android.bcpBankingApp.activoBank'],
  parse(notification) {
    const out = /\b(Pagou|Enviou|Levantou)\s+([\d.,]+)\s+([A-Z]{3})\b/u.exec(notification.title);
    if (out) {
      const amount = parseAmount(out[2]);
      if (!amount) return null;
      const { title, kind } = OUTGOING[out[1]];
      const ref = accountRef(notification.text);
      return { direction: 'out', amount, currency: out[3], title, genericTitle: true, ...(kind ? { kind } : {}), ...(ref ? { accountRef: ref } : {}) };
    }
    // "Recebeu uma transferência no valor de 68,29 euros para a conta <number>."
    const incoming = /Recebeu uma transferência no valor de ([\d.,]+)\s+euros/u.exec(notification.text);
    if (incoming) {
      const amount = parseAmount(incoming[1]);
      const ref = accountRef(notification.text);
      return amount ? { direction: 'in', amount, currency: 'EUR', title: 'Transferência recebida', genericTitle: true, ...(ref ? { accountRef: ref } : {}) } : null;
    }
    // "Foi efetuada uma transferência no valor de 50,00 euros da conta <number>."
    const sent = /Foi efetuada uma transferência no valor de ([\d.,]+)\s+euros/u.exec(notification.text);
    if (sent) {
      const amount = parseAmount(sent[1]);
      const ref = accountRef(notification.text);
      return amount ? { direction: 'out', amount, currency: 'EUR', title: 'Transferência enviada', genericTitle: true, ...(ref ? { accountRef: ref } : {}) } : null;
    }
    // "Ordenado creditado na conta <number>. Montante: 2.655,64 euros."
    const salary = /Ordenado creditado na conta.*Montante:\s*([\d.,]+)\s+euros/u.exec(notification.text);
    if (salary) {
      const amount = parseAmount(salary[1]);
      const ref = accountRef(notification.text);
      return amount ? { direction: 'in', amount, currency: 'EUR', title: 'Ordenado', ...(ref ? { accountRef: ref } : {}) } : null;
    }
    // "Em 2026/12/23, tem uma ordem de débito de Servicos Interm no valor de 17,62 euros, na conta <number>." (sent days ahead)
    const debit = /Em (\d{4})\/(\d{2})\/(\d{2}), tem uma ordem de débito de (.+?) no valor de ([\d.,]+)\s+euros/u.exec(notification.text);
    if (debit) {
      const amount = parseAmount(debit[5]);
      const ref = accountRef(notification.text);
      return amount
        ? { direction: 'out', amount, currency: 'EUR', title: debit[4].trim(), date: `${debit[1]}-${debit[2]}-${debit[3]}`, ...(ref ? { accountRef: ref } : {}) }
        : null;
    }
    // Adverts quote prices too, but close with the bank's legal line; movements never do.
    if (/registo BdP/u.test(notification.text)) return 'ignore';
    return hasAmount(`${notification.title} ${notification.text}`) ? null : 'ignore';
  },
};
