import {describe, expect, it} from 'vitest';
import {filterByPosition, POSITION_FILTER_OPTIONS} from './map-position-filter';
import type {MapPoint} from './map-point.entity';

const p = (id: number, source: 'gps' | 'geocoded'): MapPoint =>
  ({id, type: 'asset', name: `P${id}`, address: null, lat: '42.4', lng: '14.1', source} as MapPoint);

describe('filterByPosition', () => {
  const points = [p(1, 'gps'), p(2, 'geocoded'), p(3, 'gps')];

  it('tutte: nessun filtro', () => {
    expect(filterByPosition(points, 'all')).toBe(points);
  });

  it('precise = solo GPS, stimate = solo da indirizzo', () => {
    expect(filterByPosition(points, 'gps').map((x) => x.id)).toEqual([1, 3]);
    expect(filterByPosition(points, 'geocoded').map((x) => x.id)).toEqual([2]);
  });

  it('opzioni del selettore', () => {
    expect(POSITION_FILTER_OPTIONS.map((o) => o.label)).toEqual(['Tutte', 'Precise', 'Stimate']);
  });
});
