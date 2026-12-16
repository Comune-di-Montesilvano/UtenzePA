import { EntityManager } from 'typeorm';
import { CostStatus } from '@apis/utility/cost-status';
import { PLANT_TYPE_LABEL } from '@apis/plants/plant-type-label';
import { PlantType } from '@apis/plants/enum/plant.enum';
import { OutageNotice } from './entity/outage-notice.entity';
import { OutageNoticeStatus } from './enum/outage-notice-status.enum';
import type { SupplyInfo } from './notice-enrich';

// Letture degli avvisi e-distribuzione: cosa alimenta ogni POD e doppioni.

type Row = Record<string, unknown>;

const COST_LABEL: Record<CostStatus, string> = {
  [CostStatus.COMUNE]: 'A carico del Comune',
  [CostStatus.TO_TRANSFER]: 'Da volturare',
  [CostStatus.TRANSFERRED]: 'Volturata',
  [CostStatus.TO_RECOVER]: 'Da reintestare',
  [CostStatus.TO_DECIDE]: 'A carico da decidere',
};

const str = (v: unknown): string | null => {
  const s = v == null ? '' : String(v).trim();
  return s ? s : null;
};

const address = (r: Row): string | null =>
  str([str(r.address), str(r.civic_number)].filter(Boolean).join(' '));

function statusLabel(r: Row): string {
  if (Number(r.supply_active) === 0) return 'Cessata';
  return COST_LABEL[r.cost_status as CostStatus] ?? COST_LABEL[CostStatus.COMUNE];
}

// Utenze non cancellate per POD con immobili e impianti collegati (non cancellati).
export async function supplyInfo(
  m: EntityManager,
  pods: string[],
): Promise<Map<string, SupplyInfo>> {
  const out = new Map<string, SupplyInfo>();
  if (!pods.length) return out;

  const utilities: Row[] = await m
    .createQueryBuilder()
    .select(['u.id AS id', 'u.utility_id AS pod', 'u.utility_code AS code'])
    .addSelect(['u.supply_active AS supply_active', 'u.cost_status AS cost_status'])
    .from('utilities', 'u')
    .where('u.utility_id IN (:...pods)', { pods })
    .andWhere('u.deleted = 0')
    .orderBy('u.id', 'ASC')
    .getRawMany();
  if (!utilities.length) return out;
  const ids = utilities.map((u) => Number(u.id));

  const assets: Row[] = await m
    .createQueryBuilder()
    .select(['ua.utility_id AS utility_id', 'a.asset_name AS name', 'a.address AS address'])
    .addSelect(['a.civic_number AS civic_number', 'f.name AS fn', 'd.name AS destination'])
    .from('utility_assets', 'ua')
    .innerJoin('assets', 'a', 'a.id = ua.asset_id AND a.deleted = 0')
    .leftJoin('asset_functions', 'f', 'f.id = a.function_id')
    .leftJoin('spending_destinations', 'd', 'd.id = a.spending_destination_id AND d.deleted = 0')
    .where('ua.utility_id IN (:...ids)', { ids })
    .orderBy('a.asset_name', 'ASC')
    .getRawMany();

  const plants: Row[] = await m
    .createQueryBuilder()
    .select(['up.utility_id AS utility_id', 'p.id AS plant_id', 'p.name AS name', 'p.type AS type'])
    .addSelect(['p.address AS address', 'p.civic_number AS civic_number', 'd.name AS destination'])
    .from('utility_plants', 'up')
    .innerJoin('plants', 'p', 'p.id = up.plant_id AND p.deleted = 0')
    .leftJoin('spending_destinations', 'd', 'd.id = p.spending_destination_id AND d.deleted = 0')
    .where('up.utility_id IN (:...ids)', { ids })
    .orderBy('p.name', 'ASC')
    .getRawMany();

  const plantIds = [...new Set(plants.map((p) => Number(p.plant_id)))];
  const plantAssets: Row[] = plantIds.length
    ? await m
        .createQueryBuilder()
        .select(['pa.plant_id AS plant_id', 'a.asset_name AS name'])
        .from('plant_assets', 'pa')
        .innerJoin('assets', 'a', 'a.id = pa.asset_id AND a.deleted = 0')
        .where('pa.plant_id IN (:...plantIds)', { plantIds })
        .orderBy('a.asset_name', 'ASC')
        .getRawMany()
    : [];

  for (const u of utilities) {
    const id = Number(u.id);
    const pod = String(u.pod);
    if (out.has(pod)) continue;
    out.set(pod, {
      utilityId: id,
      status: statusLabel(u),
      customerCode: str(u.code),
      assets: assets
        .filter((a) => Number(a.utility_id) === id)
        .map((a) => ({
          name: String(a.name),
          fn: str(a.fn),
          address: address(a),
          destination: str(a.destination),
        })),
      plants: plants
        .filter((p) => Number(p.utility_id) === id)
        .map((p) => ({
          name: String(p.name),
          type: PLANT_TYPE_LABEL[p.type as PlantType] ?? str(p.type),
          address: address(p),
          destination: str(p.destination),
          assets: plantAssets
            .filter((pa) => Number(pa.plant_id) === Number(p.plant_id))
            .map((pa) => String(pa.name)),
        })),
    });
  }
  return out;
}

// Stesso testo già inoltrato da `since` in poi (es. inoltrato a mano e arrivato anche diretto).
export async function recentSentHash(
  m: EntityManager,
  hash: string,
  since: Date,
): Promise<boolean> {
  const n = await m
    .getRepository(OutageNotice)
    .createQueryBuilder('n')
    .where('n.content_hash = :hash', { hash })
    .andWhere('n.status = :status', { status: OutageNoticeStatus.SENT })
    .andWhere('n.sent_at >= :since', { since })
    .getCount();
  return n > 0;
}
