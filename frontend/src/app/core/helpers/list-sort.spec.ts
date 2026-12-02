import {compareSortValues, listSortData, readSavedSort, saveSort, toSortNumber} from './list-sort';

describe('toSortNumber', () => {
  it('reads numbers and numeric strings, nothing else', () => {
    expect(toSortNumber(12)).toBe(12);
    expect(toSortNumber('120.50')).toBe(120.5);
    expect(toSortNumber('-3')).toBe(-3);
    expect(toSortNumber('IT001E')).toBeNull();
    expect(toSortNumber('')).toBeNull();
    expect(toSortNumber(NaN)).toBeNull();
  });
});

describe('compareSortValues', () => {
  it('orders numeric strings as numbers', () => {
    const sorted = ['10', '9', '100.5'].sort((a, b) => compareSortValues(a, b, 1));
    expect(sorted).toEqual(['9', '10', '100.5']);
  });

  it('keeps empty values last in both directions', () => {
    expect([null, 2, 1].sort((a, b) => compareSortValues(a, b, 1))).toEqual([1, 2, null]);
    expect([null, 2, 1].sort((a, b) => compareSortValues(a, b, -1))).toEqual([2, 1, null]);
    expect(['', 'b', 'a'].sort((a, b) => compareSortValues(a, b, 1))).toEqual(['a', 'b', '']);
  });

  it('compares text in Italian order, case-insensitive', () => {
    expect(['zeta', 'Àrea', 'beta'].sort((a, b) => compareSortValues(a, b, 1))).toEqual(['Àrea', 'beta', 'zeta']);
  });
});

describe('saved sort', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips and forgets an empty direction', () => {
    saveSort('X', {active: 'name', direction: 'desc'});
    expect(readSavedSort('X')).toEqual({active: 'name', direction: 'desc'});
    saveSort('X', {active: 'name', direction: ''});
    expect(readSavedSort('X')).toEqual({active: '', direction: ''});
  });

  it('ignores broken values', () => {
    localStorage.setItem('list-sort:X', '{oops');
    expect(readSavedSort('X')).toEqual({active: '', direction: ''});
  });
});

describe('listSortData', () => {
  it('sorts with the accessor and leaves data untouched without a direction', () => {
    const sort = listSortData<{n: string}>((r) => r.n);
    const data = [{n: '10'}, {n: '9'}];
    expect(sort(data, {active: 'n', direction: 'asc'}).map(r => r.n)).toEqual(['9', '10']);
    expect(sort(data, {active: 'n', direction: ''})).toBe(data);
  });
});
