import { DataSource } from 'typeorm';
import { SYSTEM_USER_ID } from '@apis/system-users/system-user.constants';
import { itDataSource, resetTables } from '../../test/integration/data-source';
import { insert, insertPlant, insertUtility } from '../../test/integration/fixtures';
import {
  lastNotice,
  recentNotices,
  recentSentHash,
  retryableFailures,
  supplyInfo,
} from './outage-notices.queries';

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
      toponym: 'Via',
      address: 'Roma',
      civic_number: '1',
      specific_details: 'Sede del Comune',
      spending_destination_id: dest,
    });
    const plantAsset = await asset('Depuratore');
    const plant = await insertPlant(ds, {
      name: 'Pompa nord',
      type: 'LIFTING_PUMP',
      toponym: 'Piazza',
      address: 'Milano',
      notes: 'Acque bianche',
      spending_destination_id: dest,
    });
    await insert(ds, 'plant_assets', { plant_id: plant, asset_id: plantAsset });
    const u = await insertUtility(ds, {
      utility_id: 'IT001E00000001',
      utility_code: 'C-1',
      meter_number: 'MAT-9',
      disconnectable: 0,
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
    expect(s.meterNumber).toBe('MAT-9');
    expect(s.disconnectable).toBe(false);
    expect(s.status).toBe('A carico del Comune');
    expect(s.assets).toEqual([
      {
        name: 'Sede comunale',
        fn: 'Ufficio',
        address: 'Via Roma 1',
        destination: 'Fognature',
        details: 'Sede del Comune',
      },
    ]);
    expect(s.plants).toEqual([
      {
        name: 'Pompa nord',
        type: 'Pompa di sollevamento',
        address: 'Piazza Milano',
        destination: 'Fognature',
        notes: 'Acque bianche',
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

  const notice = (n: number, over: Record<string, unknown> = {}) =>
    insert(ds, 'outage_notices', {
      message_id: `<r-${n}@x>`,
      uid_validity: 1,
      uid: n,
      sender: 'no_reply@notifiche.e-distribuzione.com',
      subject: `Avviso ${n}`,
      status: 'SENT',
      ...over,
    });

  it('retryableFailures: SEND_FAILED registrati da since in poi', async () => {
    const recent = await notice(1, { status: 'SEND_FAILED', create_date: '2026-12-16 08:00:00' });
    await notice(2, { status: 'SEND_FAILED', create_date: '2026-12-14 08:00:00' });
    await notice(3, { status: 'SENT', create_date: '2026-12-16 08:00:00' });
    const rows = await retryableFailures(ds.manager, new Date('2026-12-15T09:00:00Z'));
    expect(rows.map((r) => r.id)).toEqual([recent]);
  });

  it('lastNotice: ultimo avviso non IGNORED', async () => {
    const a = await notice(1);
    await notice(2, { status: 'IGNORED' });
    expect((await lastNotice(ds.manager))?.id).toBe(a);
  });

  it('recentNotices: ultimi 20, più recenti prima, con numero di forniture', async () => {
    for (let i = 1; i <= 22; i++) {
      await notice(i, { pods: JSON.stringify([{ pod: 'IT001E00000001', utility_id: null }]) });
    }
    const rows = await recentNotices(ds.manager);
    expect(rows).toHaveLength(20);
    expect(rows[0].subject).toBe('Avviso 22');
    expect(rows[0].pods_count).toBe(1);
  });
});
