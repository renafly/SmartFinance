import samples from './__fixtures__/samples-2026-12-16.json';
import { parseAmount } from './amount';
import { notificationParsers } from '../registry';
import type { CapturedNotification } from '../types';

const all = samples as CapturedNotification[];
const parse = (n: CapturedNotification) => {
  const parser = notificationParsers.find((p) => p.packages.includes(n.packageName));
  return parser ? parser.parse(n) : undefined;
};
const byTitle = (title: string) => all.find((n) => n.title.includes(title) || n.text.includes(title))!;

describe('parseAmount', () => {
  it.each([
    ['49,00', 49],
    ['1.234,56', 1234.56],
    ['16.80', 16.8],
    ['5', 5],
    ['0,01', 0.01],
  ])('%s → %s', (raw, value) => expect(parseAmount(raw)).toBe(value));

  it('rejects garbage and zero', () => {
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('0,00')).toBeNull();
  });
});

describe('Trade Republic', () => {
  it('reads card payments with the merchant', () => {
    expect(parse(byTitle('RESTAURANTE PICCOLO'))).toEqual({ direction: 'out', amount: 49, currency: 'EUR', title: 'RESTAURANTE PICCOLO' });
    expect(parse(byTitle('Decathlon'))).toEqual({ direction: 'out', amount: 19.9, currency: 'EUR', title: 'Decathlon' });
  });

  it('leaves unknown texts with an amount for sampling, ignores texts without one', () => {
    const base = { packageName: 'de.traderepublic.app', postedAt: 1, key: 'k' };
    expect(parse({ ...base, title: 'Ordem', text: 'Compra de 2 ações por 120,00 € executada.' })).toBeNull();
    expect(parse({ ...base, title: 'Novidades', text: 'Descobre as novas funcionalidades da app.' })).toBe('ignore');
  });
});

describe('ActivoBank', () => {
  it('reads payments, transfers and withdrawals without merchants', () => {
    expect(parse(byTitle('Pagou 16,80 EUR'))).toEqual({ direction: 'out', amount: 16.8, currency: 'EUR', title: 'Pagamento', genericTitle: true, accountRef: '9161' });
    expect(parse(byTitle('Enviou 5,00 EUR'))).toEqual({ direction: 'out', amount: 5, currency: 'EUR', title: 'Transferência enviada', genericTitle: true, accountRef: '9161' });
    expect(parse(byTitle('Levantou 20,00 EUR'))).toEqual({ direction: 'out', amount: 20, currency: 'EUR', title: 'Levantamento', genericTitle: true, kind: 'withdrawal', accountRef: '9161' });
    expect(parse(byTitle('no valor de 68,29 euros'))).toEqual({ direction: 'in', amount: 68.29, currency: 'EUR', title: 'Transferência recebida', genericTitle: true, accountRef: '9161' });
    expect(parse(byTitle('no valor de 0,01 euros'))).toMatchObject({ direction: 'in', amount: 0.01 });
  });

  it('ignores marketing', () => {
    expect(parse(byTitle('O seu 2026 em números'))).toBe('ignore');
  });

  it('keeps only the last 4 digits of the account number', () => {
    const base = { packageName: 'wit.android.bcpBankingApp.activoBank', postedAt: 1, key: 'k' };
    const paid = parse({ ...base, title: '💸 Pagou 3,20 EUR', text: 'Da conta 12345678901.' });
    const received = parse({ ...base, title: '🔔 Transferência recebida', text: 'Recebeu uma transferência no valor de 3,20 euros para a conta 12345678901.' });
    expect(paid).toMatchObject({ accountRef: '8901' });
    expect(received).toMatchObject({ accountRef: '8901' });
    expect(JSON.stringify([paid, received])).not.toContain('1234567');
  });
});

describe('MB WAY', () => {
  it('reads QR payments with the merchant and incoming transfers, as enrichers', () => {
    expect(parse(byTitle('CANTINHO S JOSE'))).toEqual({ direction: 'out', amount: 16.8, currency: 'EUR', title: 'CANTINHO S JOSE' });
    expect(parse(byTitle('Recebeu uma transferência de 5€.'))).toEqual({ direction: 'in', amount: 5, currency: 'EUR', title: 'Transferência MB WAY', genericTitle: true });
    expect(notificationParsers.find((p) => p.id === 'mbway')?.enrichOnly).toBe(true);
  });
});

describe('XTB', () => {
  it('has no parser (market alerts are not movements)', () => {
    expect(parse(byTitle('US30'))).toBeUndefined();
  });
});
