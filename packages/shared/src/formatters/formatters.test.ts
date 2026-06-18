import { describe, expect, it } from 'vitest';
import { formatArea, formatPhoneRu, formatRoomsShort, formatRub, pluralRu } from './index.js';

describe('formatRub', () => {
  it('форматирует копейки в рубли с валютой', () => {
    expect(formatRub(850_000_000).replace(/\s/g, ' ')).toMatch(/8 500 000/);
  });

  it('без валюты', () => {
    const out = formatRub(100_00, { withCurrency: false });
    expect(out).not.toContain('₽');
  });
});

describe('formatArea', () => {
  it('добавляет единицу', () => {
    expect(formatArea(42.5)).toBe('42,5 м²');
  });
});

describe('pluralRu', () => {
  const forms = ['комната', 'комнаты', 'комнат'] as const;
  it.each([
    [1, 'комната'],
    [2, 'комнаты'],
    [5, 'комнат'],
    [11, 'комнат'],
    [21, 'комната'],
    [22, 'комнаты'],
  ])('%d → %s', (n, expected) => {
    expect(pluralRu(n, forms)).toBe(expected);
  });
});

describe('formatPhoneRu', () => {
  it('маскирует российский номер', () => {
    expect(formatPhoneRu('+79161234567')).toBe('+7 (916) 123-45-67');
  });
  it('возвращает как есть если длина не 11', () => {
    expect(formatPhoneRu('12345')).toBe('12345');
  });
});

describe('formatRoomsShort', () => {
  it.each([
    [null, 'Студия'],
    [0, 'Студия'],
    [1, '1-комн.'],
    [3, '3-комн.'],
  ])('%s → %s', (input, expected) => {
    expect(formatRoomsShort(input)).toBe(expected);
  });
});
