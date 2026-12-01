import type {MapPoint} from './map-point.entity';

// Filtro «Posizione» della mappa, come la legenda: precise = coordinate GPS
// (proprie o, per un'utenza, dell'immobile/impianto collegato: bordo pieno),
// stimate = ricavate dall'indirizzo (bordo tratteggiato). Lato client sui
// punti già caricati (source di map.service.ts).
export type PositionFilter = 'all' | 'gps' | 'geocoded';

export const POSITION_FILTER_OPTIONS: {label: string; value: PositionFilter}[] = [
  {label: 'Tutte', value: 'all'},
  {label: 'Precise', value: 'gps'},
  {label: 'Stimate', value: 'geocoded'},
];

export function filterByPosition(points: MapPoint[], filter: PositionFilter): MapPoint[] {
  return filter === 'all' ? points : points.filter((p) => p.source === filter);
}
