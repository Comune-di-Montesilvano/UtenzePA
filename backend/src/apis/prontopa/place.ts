import { Asset } from '@apis/asset/entity/asset.entity';
import { AssetStatusEnum } from '@apis/asset/enum/asset-status.enum';
import { Plant } from '@apis/plants/entity/plant.entity';
import { PlantStatus } from '@apis/plants/enum/plant.enum';
import { firstLocatedAsset, resolvePlantPosition } from '@apis/plants/plant.calc';
import { PLANT_TYPE_LABEL } from '@apis/plants/plant-type-label';

export enum PlaceType {
  ASSET = 'asset',
  PLANT = 'plant',
}

// Ciò che ProntoPA vede di un immobile o di un impianto: dove sta e come si
// chiama. Niente contratti, utenze, spese o note.
export interface Place {
  type: PlaceType;
  id: number;
  name: string;
  kind: string | null;
  code: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  active: boolean;
}

interface Addressed {
  toponym?: string | null;
  address?: string | null;
  civic_number?: string | null;
}

const fullAddress = (a: Addressed | null): string | null =>
  a?.address?.trim()
    ? [a.toponym, a.address, a.civic_number]
        .map((v) => v?.trim())
        .filter(Boolean)
        .join(' ')
    : null;

// Coordinate salvate come testo, anche con la virgola decimale.
function point(lat?: string | null, lng?: string | null): { lat: number; lng: number } | null {
  const values = [lat, lng].map((v) => (v?.trim() ? Number(v.trim().replace(',', '.')) : NaN));
  return values.every(Number.isFinite) ? { lat: values[0], lng: values[1] } : null;
}

export function assetToPlace(a: Asset): Place {
  const p = point(a.latitude, a.longitude) ?? point(a.geocoded_latitude, a.geocoded_longitude);
  return {
    type: PlaceType.ASSET,
    id: a.id,
    name: a.asset_name,
    kind: a.assetFunction?.name ?? null,
    code: null,
    address: fullAddress(a),
    lat: p?.lat ?? null,
    lng: p?.lng ?? null,
    active: a.status !== AssetStatusEnum.DISMESSO,
  };
}

export function plantToPlace(plant: Plant): Place {
  const asset = firstLocatedAsset(plant.assets);
  const position = resolvePlantPosition({ ...plant, asset });
  const p = point(position?.lat, position?.lng);
  return {
    type: PlaceType.PLANT,
    id: plant.id,
    name: plant.name,
    kind: PLANT_TYPE_LABEL[plant.type] ?? null,
    code: plant.code,
    address: fullAddress(plant) ?? fullAddress(asset),
    lat: p?.lat ?? null,
    lng: p?.lng ?? null,
    active: plant.status !== PlantStatus.DECOMMISSIONED,
  };
}

const normalize = (v: string): string =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const METERS_PER_DEGREE = 111_320;

export function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const y = (a.lat - b.lat) * METERS_PER_DEGREE;
  const x = (a.lng - b.lng) * METERS_PER_DEGREE * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(x, y);
}

export interface PlaceSearch {
  q?: string;
  lat?: number;
  lng?: number;
  limit: number;
}

// Tutte le parole cercate devono comparire in nome, tipo, codice o indirizzo.
// Con un punto: i più vicini prima, senza posizione in fondo; altrimenti per nome.
export function searchPlaces(places: Place[], search: PlaceSearch): Place[] {
  const words = normalize(search.q ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const { lat, lng } = search;
  const from = lat !== undefined && lng !== undefined ? { lat, lng } : null;
  const distance = (p: Place): number =>
    from && p.lat !== null && p.lng !== null
      ? distanceMeters(from, { lat: p.lat, lng: p.lng })
      : Number.MAX_SAFE_INTEGER;

  return places
    .filter((p) => p.active)
    .filter((p) => {
      const text = normalize([p.name, p.kind, p.code, p.address].filter(Boolean).join(' '));
      return words.every((w) => text.includes(w));
    })
    .map((place) => ({ place, meters: distance(place) }))
    .sort((a, b) => a.meters - b.meters || a.place.name.localeCompare(b.place.name, 'it'))
    .slice(0, search.limit)
    .map(({ place }) => place);
}
