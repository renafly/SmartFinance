import fixture from './parsers/__fixtures__/samples-2026-12-16.json';
import { notificationParsers } from './registry';
import { classifySample } from './samples';
import type { CapturedNotification } from './types';

const all = fixture as CapturedNotification[];
const find = (text: string) => all.find((n) => n.title.includes(text) || n.text.includes(text))!;

describe('classifySample', () => {
  it('separates movements, noise and texts no parser understands', () => {
    expect(classifySample(find('Pagou 16,80'), notificationParsers)).toBe('movement');
    expect(classifySample(find('CANTINHO'), notificationParsers)).toBe('movement');
    expect(classifySample(find('O seu 2026'), notificationParsers)).toBe('noise');
    // XTB has no parser, and a market alert carries no money amount.
    expect(classifySample(find('US30'), notificationParsers)).toBe('noise');
  });

  it('keeps anything with an amount that no parser understands', () => {
    const base = { postedAt: 1, key: 'k', title: '' };
    expect(classifySample({ ...base, packageName: 'de.traderepublic.app', text: 'Compra de 2 ações por 120,00 € executada.' }, notificationParsers)).toBe('unknown');
    expect(classifySample({ ...base, packageName: 'com.xtb.xmobile2', text: 'Pagaste 12,40 € com o cartão XTB.' }, notificationParsers)).toBe('unknown');
  });
});
