import samples from './__fixtures__/samples-2026-12-16.json';
import { parseAmount } from './amount';
import { notificationParsers } from '../registry';
import { isPrivateTransfer } from '@/features/transaction-intelligence/service';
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

// Captured 2026-12-17 to 2026-12-23; account numbers and people's names replaced.
describe('samples of 2026-12-23', () => {
  const read = (packageName: string, title: string, text: string) => parse({ packageName, title, text, postedAt: 1, key: 'k' });
  const ACTIVO = 'wit.android.bcpBankingApp.activoBank';
  const TR = 'de.traderepublic.app';
  const REVOLUT = 'com.revolut.revolut';

  it.each([' ', '\u00a0', '\u202f'])('reads Trade Republic shops whatever space precedes the euro sign (%j)', (space) => {
    expect(read(TR, 'On The Wayffle', `9,40${space}€ gastos a On The Wayffle.`)).toEqual({ direction: 'out', amount: 9.4, currency: 'EUR', title: 'On The Wayffle' });
    expect(read(TR, 'Transferência recebida', `Recebeu 843,42${space}€ de MARIA SILVA`)).toEqual({ direction: 'in', amount: 843.42, currency: 'EUR', title: 'Transferência de MARIA SILVA' });
  });

  it('reads ActivoBank transfers, salary and announced direct debits', () => {
    expect(read(ACTIVO, '🔔 Transferência realizada', 'Foi efetuada uma transferência no valor de 50,00 euros da conta 12345678901.'))
      .toEqual({ direction: 'out', amount: 50, currency: 'EUR', title: 'Transferência enviada', genericTitle: true, accountRef: '8901' });
    expect(read(ACTIVO, '🔔 Já recebeu o seu Ordenado!', 'Ordenado creditado na conta 12345678901. Montante: 2.655,64 euros.'))
      .toEqual({ direction: 'in', amount: 2655.64, currency: 'EUR', title: 'Ordenado', accountRef: '8901' });
    expect(read(ACTIVO, '🔔 Ordem de Débito', 'Em 2026/12/23, tem uma ordem de débito de Servicos Interm no valor de 17,62 euros, na conta 12345678901.'))
      .toEqual({ direction: 'out', amount: 17.62, currency: 'EUR', title: 'Servicos Interm', date: '2026-12-23', accountRef: '8901' });
  });

  it('ignores ActivoBank adverts that quote prices', () => {
    expect(read(ACTIVO, '🎄 Fatia sem juros!', 'Válido para compras a partir de 75EUR. Banco ActivoBank SA registo BdP n. 23.')).toBe('ignore');
    expect(read(ACTIVO, '⌛ Últimos dias', 'Prestação: 160,08 EUR/mês. Banco ActivoBank S.A., registo BdP n.º 23.')).toBe('ignore');
  });

  it('reads Revolut transfers both ways and samples anything else with an amount', () => {
    expect(read(REVOLUT, 'Transferência enviada ✅', 'Enviou 843,42 € para Maria Silva. Estará disponível em segundos'))
      .toEqual({ direction: 'out', amount: 843.42, currency: 'EUR', title: 'Transferência para Maria Silva' });
    expect(read(REVOLUT, 'Recebeu 50\u00a0€', 'Pagamento recebido de Maria Silva. Toque para saber mais'))
      .toEqual({ direction: 'in', amount: 50, currency: 'EUR', title: 'Transferência de Maria Silva' });
    expect(read(REVOLUT, 'LIDL', 'Pagou 5 €')).toBeNull();
  });

  it('never sends the people named in these titles to the AI', () => {
    expect(isPrivateTransfer('Transferência de MARIA SILVA')).toBe(true);
    expect(isPrivateTransfer('Transferência para Maria Silva')).toBe(true);
  });
});

describe('XTB', () => {
  it('has no parser (market alerts are not movements)', () => {
    expect(parse(byTitle('US30'))).toBeUndefined();
  });
});
