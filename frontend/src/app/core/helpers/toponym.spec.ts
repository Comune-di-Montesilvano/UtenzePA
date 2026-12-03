import {describe, expect, it} from 'vitest';
import {normalizeToponym, toponymOptions, TOPONYMS} from './toponym';

describe('toponym', () => {
  it('normalizza le maiuscole sui toponimi in elenco, lascia gli altri', () => {
    expect(normalizeToponym('via')).toBe('Via');
    expect(normalizeToponym(' PIAZZA ')).toBe('Piazza');
    expect(normalizeToponym('VA')).toBe('VA');
    expect(normalizeToponym(null)).toBe('');
  });

  it('opzioni: elenco fisso più il valore salvato fuori elenco', () => {
    expect(toponymOptions().map(o => o.value)).toEqual([...TOPONYMS]);
    expect(toponymOptions('via')).toHaveLength(TOPONYMS.length);
    expect(toponymOptions('VA').at(-1)).toEqual({label: 'VA', value: 'VA'});
  });
});
