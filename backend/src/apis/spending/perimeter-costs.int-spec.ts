import { NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SdiStatus } from '@apis/invoices/enum/sdi-status.enum';
import { SYSTEM_USER_ID } from '@apis/system-users/system-user.constants';
import { itDataSource, resetTables } from '../../test/integration/data-source';
import {
  insert,
  insertContract,
  insertInvoice,
  insertInvoiceLine,
  insertPlant,
  insertUtility,
} from '../../test/integration/fixtures';
import { SpendingService } from './spending.service';

const who = { created_by_user_id: SYSTEM_USER_ID, updated_by_user_id: SYSTEM_USER_ID };
const FROM = '2026-01-01';
const TO = '2026-12-31';

describe('Costi e consumi di immobile e impianto (integrazione)', () => {
  let ds: DataSource;
  let service: SpendingService;
  let n = 0;

  const insertAsset = (over = {}) =>
    insert(ds, 'assets', { ...who, asset_name: `Immobile ${++n}`, ownership: 1, ...over });
  const linkAsset = (utilityId: number, assetId: number) =>
    insert(ds, 'utility_assets', { utility_id: utilityId, asset_id: assetId });
  const linkPlant = (utilityId: number, plantId: number) =>
    insert(ds, 'utility_plants', { utility_id: utilityId, plant_id: plantId });
  const plantOf = (plantId: number, assetId: number) =>
    insert(ds, 'plant_assets', { plant_id: plantId, asset_id: assetId });
  const bill = async (utilityId: number, amount: number, over = {}) =>
    insertInvoiceLine(ds, await insertInvoice(ds, over), amount, {
      utility_id_fk: utilityId,
      period_start: '2026-05-01',
      period_end: '2026-05-31',
    });

  beforeAll(async () => {
    ds = await itDataSource();
    service = new SpendingService(ds);
  });

  afterAll(() => ds.destroy());

  beforeEach(() =>
    resetTables(ds, [
      'invoice_lines',
      'invoices',
      'contract_utilities',
      'contracts',
      'utility_consumptions',
      'utility_supply_events',
      'utility_plants',
      'plant_assets',
      'utility_assets',
      'plants',
      'utilities',
      'assets',
    ]),
  );

  it('conta una volta le utenze dirette e quelle tramite impianto', async () => {
    const asset = await insertAsset();
    const plant = await insertPlant(ds, { name: 'Centrale' });
    await plantOf(plant, asset);
    const direct = await insertUtility(ds);
    const viaPlant = await insertUtility(ds);
    const both = await insertUtility(ds);
    await linkAsset(direct, asset);
    await linkPlant(viaPlant, plant);
    await linkAsset(both, asset);
    await linkPlant(both, plant);
    for (const u of [direct, viaPlant, both]) await bill(u, 100);

    const r = await service.assetCosts(asset, FROM, TO);
    expect(r.total).toEqual({ spend: 300, utilities: 3 });
    const rows = r.types.flatMap((t) => t.utilities);
    expect(rows.find((u) => u.id === both)).toMatchObject({ direct: true, plants: ['Centrale'] });
    expect(rows.find((u) => u.id === viaPlant)).toMatchObject({
      direct: false,
      plants: ['Centrale'],
    });
  });

  it('segnala le utenze collegate anche a un altro immobile', async () => {
    const asset = await insertAsset();
    const other = await insertAsset();
    const u = await insertUtility(ds);
    await linkAsset(u, asset);
    await linkAsset(u, other);
    await bill(u, 10);
    const r = await service.assetCosts(asset, FROM, TO);
    expect(r.types[0].utilities[0].shared).toBe(true);
  });

  it('ignora le utenze degli impianti cancellati', async () => {
    const asset = await insertAsset();
    const plant = await insertPlant(ds, { deleted: 1 });
    await plantOf(plant, asset);
    const u = await insertUtility(ds);
    await linkPlant(u, plant);
    await bill(u, 10);
    expect((await service.assetCosts(asset, FROM, TO)).total.utilities).toBe(0);
  });

  it('esclude le fatture rifiutate', async () => {
    const asset = await insertAsset();
    const u = await insertUtility(ds);
    await linkAsset(u, asset);
    await bill(u, 10);
    await bill(u, 99, { sdi_status: SdiStatus.REJECTED });
    expect((await service.assetCosts(asset, FROM, TO)).total.spend).toBe(10);
  });

  it("per l'impianto conta solo le sue utenze", async () => {
    const plant = await insertPlant(ds);
    const mine = await insertUtility(ds);
    const other = await insertUtility(ds);
    await linkPlant(mine, plant);
    await bill(mine, 20);
    await bill(other, 50);
    const r = await service.plantCosts(plant, FROM, TO);
    expect(r.total).toEqual({ spend: 20, utilities: 1 });
  });

  it('dà 404 per un immobile cancellato', async () => {
    const asset = await insertAsset({ deleted: 1 });
    await expect(service.assetCosts(asset, FROM, TO)).rejects.toThrow(NotFoundException);
  });

  it('contratto con una sola utenza: righe senza utenza e fatture senza righe sono sue', async () => {
    const asset = await insertAsset();
    const line = await insertUtility(ds);
    const shared = await insertUtility(ds);
    await linkAsset(line, asset);
    const own = await insertContract(ds);
    await insert(ds, 'contract_utilities', { contract_id: own, utility_id: line });
    const many = await insertContract(ds);
    await insert(ds, 'contract_utilities', { contract_id: many, utility_id: line });
    await insert(ds, 'contract_utilities', { contract_id: many, utility_id: shared });
    await insertInvoiceLine(ds, await insertInvoice(ds, { contratto_id_fk: own }), 40, {
      period_start: '2026-05-01',
      period_end: '2026-05-31',
    });
    await insertInvoice(ds, {
      contratto_id_fk: own,
      total_amount: 25,
      invoice_date: '2026-06-10',
    });
    await insertInvoiceLine(ds, await insertInvoice(ds, { contratto_id_fk: many }), 100, {
      period_start: '2026-05-01',
      period_end: '2026-05-31',
    });
    await insertInvoice(ds, {
      contratto_id_fk: many,
      total_amount: 70,
      invoice_date: '2026-06-10',
    });
    const r = await service.assetCosts(asset, FROM, TO);
    expect(r.total).toEqual({ spend: 65, utilities: 1 });
    // Riepilogo della scheda: stesso totale, senza consumi.
    expect(await service.assetSpend(asset, FROM, TO)).toEqual({ spend: 65 });
  });
});
