import {formatEuro, formatNumber} from './number-format';

describe('formatNumber', () => {
  it('groups thousands with a dot even at four digits', () => {
    expect(formatNumber(9000)).toBe('9.000');
    expect(formatNumber(460000)).toBe('460.000');
    expect(formatNumber(1234567)).toBe('1.234.567');
  });

  it('uses a comma for decimals and rounds to the given digits', () => {
    expect(formatNumber(494487.88, 2)).toBe('494.487,88');
    expect(formatNumber('1234.5', 2)).toBe('1.234,50');
    expect(formatNumber(1234.567, 0, 2)).toBe('1.234,57');
    expect(formatNumber(1234.5)).toBe('1.235');
  });

  it('handles negatives, zero, strings and missing values', () => {
    expect(formatNumber(-1234.5, 1)).toBe('-1.234,5');
    expect(formatNumber(-0.001, 2)).toBe('0,00');
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber('120.50', 2)).toBe('120,50');
    expect(formatNumber(null)).toBe('');
    expect(formatNumber('')).toBe('');
    expect(formatNumber('abc')).toBe('');
  });
});

describe('formatEuro', () => {
  it('formats amounts with two decimals and the euro sign', () => {
    expect(formatEuro(9000)).toBe('9.000,00 €');
    expect(formatEuro('460000')).toBe('460.000,00 €');
    expect(formatEuro(null)).toBe('');
  });
});
