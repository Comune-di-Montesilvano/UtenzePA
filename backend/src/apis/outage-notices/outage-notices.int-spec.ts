import { DataSource } from 'typeorm';
import { SYSTEM_USER_ID } from '@apis/system-users/system-user.constants';
import { itDataSource, resetTables } from '../../test/integration/data-source';
import { insert, insertPlant, insertUtility } from '../../test/integration/fixtures';
import { recentSentHash, supplyInfo } from './outage-notices.queries';

const AUTHOR = { created_by_user_id: SYSTEM_USER_ID, updated_by_user_id: SYSTEM_USER_ID };

describe('avvisi e-distribuzione: letture (integrazione)', () => {
  let ds: DataSource;

  beforeAll(async () => {
    ds = await itDataSource();
  });

  afterAll(() => ds.destroy());

  beforeEach(() =>
    resetTables(ds, [
      'outage_notices',
      'utility_assets',
      'utility_plants',
      'plant_assets',
      'plants',
      'utilities',
      'assets',
      'asset_functions',
      'spending_destinations',
    ]),
  );

  const asset = (name: string, over: Record<string, unknown> = {}) =>
    insert(ds, 'assets', { ...AUTHOR, asset_name: name, ownership: 1, ...over });

  it('utenza con immobile e impianto (con il suo immobile), destinazioni e funzione', async () => {
    const dest = await insert(ds, 'spending_destinations', { ...AUTHOR, name: 'Fognature' });
    const fn = await insert(ds, 'asset_functions', { ...AUTHOR, name: 'Ufficio' });
    const office = await asset('Sede comunale', {
      function_id: fn,
      address: 'Via Roma',
      civic_number: '1',
      spending_destination_id: dest,
    });
    const plantAsset = await asset('Depuratore');
    const plant = await insertPlant(ds, {
      name: 'Pompa nord',
      type: 'LIFTING_PUMP',
      address: 'Via Milano',
      spending_destination_id: dest,
    });
    await insert(ds, 'plant_assets', { plant_id: plant, asset_id: plantAsset });
    const u = await insertUtility(ds, {
      utility_id: 'IT001E00000001',
      utility_code: 'C-1',
      supply_active: 1,
      cost_status: 'COMUNE',
    });
    await insert(ds, 'utility_assets', { utility_id: u, asset_id: office });
    await insert(ds, 'utility_plants', { utility_id: u, plant_id: plant });

    const map = await supplyInfo(ds.manager, ['IT001E00000001', 'IT001E00000009']);

    expect([...map.keys()]).toEqual(['IT001E00000001']);
    const s = map.get('IT001E00000001')!;
    expect(s.utilityId).toBe(u);
    expect(s.customerCode).toBe('C-1');
    expect(s.status).toBe('A carico del Comune');
    expect(s.assets).toEqual([
      { name: 'Sede comunale', fn: 'Ufficio', address: 'Via Roma 1', destination: 'Fognature' },
    ]);
    expect(s.plants).toEqual([
      {
        name: 'Pompa nord',
        type: 'Pompa di sollevamento',
        address: 'Via Milano',
        destination: 'Fognature',
        assets: ['Depuratore'],
      },
    ]);
  });

  it('utenza cancellata ignorata, cessata indicata', async () => {
    await insertUtility(ds, { utility_id: 'IT001E00000002', deleted: 1 });
    await insertUtility(ds, { utility_id: 'IT001E00000003', supply_active: 0 });
    const map = await supplyInfo(ds.manager, ['IT001E00000002', 'IT001E00000003']);
    expect(map.has('IT001E00000002')).toBe(false);
    expect(map.get('IT001E00000003')!.status).toBe('Cessata');
  });

  it('nessun POD: mappa vuota', async () => {
    expect((await supplyInfo(ds.manager, [])).size).toBe(0);
  });

  it('recentSentHash: solo SENT dopo la data', async () => {
    const row = (n: number, status: string, sent_at: string | null) =>
      insert(ds, 'outage_notices', {
        message_id: `<m-${n}@x>`,
        uid_validity: 1,
        uid: n,
        sender: 'no_reply@notifiche.e-distribuzione.com',
        subject: 'LAVORI PROGRAMMATI',
        status,
        content_hash: `${'a'.repeat(39)}${n}`,
        sent_at,
      });
    await row(1, 'SENT', '2026-12-10 10:00:00');
    await row(2, 'SEND_FAILED', null);
    await row(3, 'SENT', '2026-10-01 10:00:00');
    const since = new Date('2026-11-16T00:00:00Z');
    expect(await recentSentHash(ds.manager, `${'a'.repeat(39)}1`, since)).toBe(true);
    expect(await recentSentHash(ds.manager, `${'a'.repeat(39)}2`, since)).toBe(false);
    expect(await recentSentHash(ds.manager, `${'a'.repeat(39)}3`, since)).toBe(false);
  });
});
