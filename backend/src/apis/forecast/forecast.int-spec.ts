import { DataSource } from 'typeorm';
import { SYSTEM_USER_ID } from '@apis/system-users/system-user.constants';
import { itDataSource, resetTables } from '../../test/integration/data-source';
import {
  insert,
  insertContract,
  insertInvoice,
  insertInvoiceLine,
  insertUtility,
  insertUtilityType,
} from '../../test/integration/fixtures';
import { ForecastChapterSetting } from './entity/forecast-chapter-setting.entity';
import { ForecastSetting } from './entity/forecast-setting.entity';
import { ForecastService } from './forecast.service';
import { wireForecastRefresh } from './forecast-triggers';

const AUTHOR = { created_by_user_id: SYSTEM_USER_ID, updated_by_user_id: SYSTEM_USER_ID };

describe('ForecastService (integrazione)', () => {
  let ds: DataSource;
  let service: ForecastService;
  let light: number;

  beforeAll(async () => {
    ds = await itDataSource();
  });

  afterAll(() => ds.destroy());

  beforeEach(async () => {
    await resetTables(ds, [
      'chapter_forecasts',
      'forecast_settings',
      'forecast_chapter_settings',
      'invoice_commitment_shares',
      'budget_commitment_contracts',
      'budget_commitment_years',
      'budget_commitments',
      'budget_chapter_spending',
      'budget_chapters',
      'utility_supply_events',
      'utility_consumptions',
      'invoice_lines',
      'invoices',
      'contract_utilities',
      'contracts',
      'utilities',
    ]);
    service = new ForecastService(
      ds,
      ds.getRepository(ForecastSetting),
      ds.getRepository(ForecastChapterSetting),
    );
    light = await insertUtilityType(ds, { hard_type: 'LIGHT' });
  });

  const chapter = (code: string, over: Record<string, unknown> = {}) =>
    insert(ds, 'budget_chapters', { ...AUTHOR, chapter_code: code, article: '0', ...over });
  const commitment = async (chapterId: number, num: number, year: number, amount: number) => {
    const id = await insert(ds, 'budget_commitments', {
      ...AUTHOR,
      budget_chapter_id_fk: chapterId,
      commitment_year: year,
      commitment_num: num,
    });
    await insert(ds, 'budget_commitment_years', { commitment_id: id, fiscal_year: year, amount });
    return id;
  };
  // Una bolletta da 1000 € al mese, dal mese indicato a maggio 2026.
  const monthlyBills = async (utility: number, from: [number, number]) => {
    for (let [y, m] = from; y < 2026 || (y === 2026 && m <= 5); m === 12 ? (y++, (m = 1)) : m++) {
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const mm = String(m).padStart(2, '0');
      const invoice = await insertInvoice(ds, { invoice_date: `${y}-${mm}-${last}` });
      await insertInvoiceLine(ds, invoice, 1000, {
        utility_id_fk: utility,
        period_start: `${y}-${mm}-01`,
        period_end: `${y}-${mm}-${last}`,
      });
    }
  };

  it('luce: manca su A, avanza su B → spostamento da B con riduzione del suo impegno', async () => {
    const a = await chapter('1000', { description: 'Luce A' });
    const b = await chapter('2000', { description: 'Luce B', hard_type: 'LIGHT' });
    const u = await insertUtility(ds, { utility_type_id_fk: light, budget_chapter_code_fk: a });
    await monthlyBills(u, [2025, 7]);
    await commitment(a, 1, 2026, 1000);
    const kb = await commitment(b, 2, 2026, 20000);

    const view = await service.typeView('LIGHT', '2026-06-30');
    const rowA = view.current.rows.find((r) => r.chapter_id === a);
    expect(rowA).toBeDefined();
    expect(rowA!.billed).toBe(5000);
    expect(rowA!.to_bill).toBeGreaterThan(6000);
    expect(rowA!.remaining).toBe(1000);
    expect(rowA!.outcome).toBe('receive');
    const shortfall = Math.round((rowA!.to_bill - 1000) * 100) / 100;

    expect(view.current.steps).toEqual([
      {
        kind: 'move',
        chapter_id: a,
        from_chapter_id: b,
        amount: shortfall,
        reduce: [{ commitment_id: kb, amount: shortfall }],
      },
    ]);
    expect(view.current.headline.status).toBe('ok');
  });

  it('anno dopo: aumento delle bollette applicato una volta sola', async () => {
    const a = await chapter('1000', { hard_type: 'LIGHT' });
    const u = await insertUtility(ds, { utility_type_id_fk: light, budget_chapter_code_fk: a });
    await monthlyBills(u, [2025, 7]);
    const need = async () =>
      (await service.typeView('LIGHT', '2026-06-30')).next.rows.find((r) => r.chapter_id === a)!
        .need;
    const base = await need();
    expect(base).toBeGreaterThan(0);
    await insert(ds, 'forecast_settings', { hard_type: 'LIGHT', increase_pct: 10 });
    expect(await need()).toBeCloseTo(base * 1.1, 0);
  });

  it('cache riscritta dopo una riconciliazione degli impegni', async () => {
    const a = await chapter('1000');
    const u = await insertUtility(ds, { utility_type_id_fk: light, budget_chapter_code_fk: a });
    await monthlyBills(u, [2025, 7]);
    await service.refresh();
    const [first] = await ds.query(
      'SELECT MAX(computed_at) AS at, COUNT(*) AS n FROM chapter_forecasts WHERE budget_chapter_id_fk = ?',
      [a],
    );
    expect(Number(first.n)).toBeGreaterThan(0);

    // Riconciliazione finta: tiene il listener per chiamarlo.
    let listener: (ids: number[]) => void = () => undefined;
    wireForecastRefresh(service, {
      onReconciled: (l: (ids: number[]) => void) => (listener = l),
    });

    await new Promise((r) => setTimeout(r, 1100));
    listener([1]);
    // Solo il giro messo in coda dal listener.
    await (service as unknown as { chain: Promise<unknown> }).chain;
    const [second] = await ds.query(
      'SELECT MAX(computed_at) AS at FROM chapter_forecasts WHERE budget_chapter_id_fk = ?',
      [a],
    );
    expect(new Date(second.at).getTime()).toBeGreaterThan(new Date(first.at).getTime());
  });

  // Date relative a oggi: il ricalcolo della cache usa il giorno vero.
  const dayAgo = (n: number): string => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  };
  const thisYear = new Date().getUTCFullYear();
  // Contratto di fornitura (con utenze) delle fatture di canone.
  const supplyContract = async () => {
    const c = await insertContract(ds);
    const u = await insertUtility(ds, { utility_type_id_fk: light, deleted: 1 });
    await insert(ds, 'contract_utilities', { contract_id: c, utility_id: u });
    return c;
  };
  // Fattura del contratto senza righe sulle utenze, con la quota sull'impegno.
  const feeInvoice = async (
    commitmentId: number,
    date: string,
    amount: number,
    over: Record<string, unknown> = {},
  ) => {
    const contract = 'contratto_id_fk' in over ? over.contratto_id_fk : await supplyContract();
    const invoice = await insertInvoice(ds, {
      invoice_date: date,
      total_amount: amount,
      contratto_id_fk: contract,
      ...over,
    });
    await insert(ds, 'invoice_commitment_shares', {
      invoice_id_fk: invoice,
      commitment_id_fk: commitmentId,
      fiscal_year: Number(date.slice(0, 4)),
      amount,
      source: 'MANUAL',
    });
    return invoice;
  };
  const cacheRow = async (chapterId: number) => {
    const [row] = await ds.query(
      'SELECT hard_type, billed, expected, fee_billed, fee_expected, has_fee, coverage FROM chapter_forecasts WHERE budget_chapter_id_fk = ? AND fiscal_year = ?',
      [chapterId, thisYear],
    );
    return row as Record<string, unknown> | undefined;
  };

  it('capitolo pagato a canone: parte canoni in cache, copertura piena', async () => {
    const f = await chapter('13504', { hard_type: 'LIGHT' });
    const k = await commitment(f, 566, thisYear, 900000);
    let billed = 0;
    for (let i = 0; i < 12; i++) {
      const date = dayAgo(10 + i * 30);
      await feeInvoice(k, date, 1000);
      if (Number(date.slice(0, 4)) === thisYear) billed += 1000;
    }
    await service.refresh();
    const row = await cacheRow(f);
    expect(row).toBeDefined();
    expect(Number(row!.has_fee)).toBe(1);
    expect(Number(row!.fee_billed)).toBe(billed);
    expect(Number(row!.fee_expected)).toBe(Math.max(12000 - billed, 0));
    expect(Number(row!.coverage)).toBe(1);
  });

  it('canone finito: le utenze del capitolo tornano stimate dai consumi', async () => {
    const f = await chapter('13505', { hard_type: 'LIGHT' });
    await insertUtility(ds, {
      utility_type_id_fk: light,
      budget_chapter_code_fk: f,
      estimated_annual_consumption: 3650,
    });
    await insert(ds, 'forecast_settings', { hard_type: 'LIGHT', unit_price: 0.5 });
    const k = await commitment(f, 1, thisYear, 10000);
    await feeInvoice(k, dayAgo(200), 1000);
    await service.refresh();
    const row = await cacheRow(f);
    expect(Number(row!.fee_expected)).toBe(0);
    expect(Number(row!.expected)).toBeGreaterThan(0);
  });

  it('canone stagionale: fatture vecchie di oltre un anno lette, non finito', async () => {
    const f = await chapter('13510', { hard_type: 'LIGHT' });
    const k = await commitment(f, 1, thisYear, 10000);
    await feeInvoice(k, dayAgo(500), 1000);
    await feeInvoice(k, dayAgo(200), 1000);
    await service.refresh();
    const [next] = await ds.query(
      'SELECT fee_expected FROM chapter_forecasts WHERE budget_chapter_id_fk = ? AND fiscal_year = ?',
      [f, thisYear + 1],
    );
    expect(Number(next.fee_expected)).toBe(1000);
  });

  it('fattura senza contratto di fornitura (lavori, servizi una tantum): non è canone', async () => {
    const f = await chapter('13511', { hard_type: 'LIGHT' });
    const k = await commitment(f, 1, thisYear, 10000);
    await feeInvoice(k, dayAgo(10), 1000, { contratto_id_fk: null });
    await feeInvoice(k, dayAgo(20), 500, { contratto_id_fk: await insertContract(ds) });
    await service.refresh();
    expect(Number((await cacheRow(f))?.has_fee ?? 0)).toBe(0);
  });

  it('fattura compensata: non conta come canone', async () => {
    const f = await chapter('13506', { hard_type: 'LIGHT' });
    const k = await commitment(f, 1, thisYear, 10000);
    await feeInvoice(k, dayAgo(10), 1000, { payment_status: 'COMPENSATED' });
    await service.refresh();
    const row = await cacheRow(f);
    expect(Number(row?.has_fee ?? 0)).toBe(0);
  });

  it('capitolo con canone senza utenze né natura: tipo dalle utenze dei contratti dei suoi impegni', async () => {
    const f = await chapter('13507');
    const u = await insertUtility(ds, { utility_type_id_fk: light });
    const c = await insertContract(ds);
    await insert(ds, 'contract_utilities', { contract_id: c, utility_id: u });
    const k = await commitment(f, 1, thisYear, 10000);
    await insert(ds, 'budget_commitment_contracts', { commitment_id: k, contract_id: c });
    await feeInvoice(k, dayAgo(10), 1000);
    await service.refresh();
    expect((await cacheRow(f))?.hard_type).toBe('LIGHT');
  });

  it('canone annuo a mano: salvato, usato dal calcolo, riga tolta senza valori', async () => {
    const f = await chapter('13508', { hard_type: 'LIGHT' });
    const k = await commitment(f, 1, thisYear, 100000);
    await feeInvoice(k, dayAgo(10), 1000);
    await service.setChapterSetting(f, { fee_annual: 50000, fee_increase_pct: 35 }, SYSTEM_USER_ID);
    const row = await cacheRow(f);
    const billed = Number(row!.fee_billed);
    expect(Number(row!.fee_expected)).toBe(50000 - billed);
    const [next] = await ds.query(
      'SELECT fee_expected FROM chapter_forecasts WHERE budget_chapter_id_fk = ? AND fiscal_year = ?',
      [f, thisYear + 1],
    );
    expect(Number(next.fee_expected)).toBe(67500);

    await service.setChapterSetting(
      f,
      { fee_annual: null, fee_increase_pct: null },
      SYSTEM_USER_ID,
    );
    const [{ n }] = await ds.query('SELECT COUNT(*) AS n FROM forecast_chapter_settings');
    expect(Number(n)).toBe(0);
  });

  it('impostazioni del capitolo: 400 su capitolo inesistente o cancellato e valori fuori limite', async () => {
    const gone = await chapter('13509', { deleted: 1 });
    const ok = await chapter('13510');
    const set = (id: number, fee_annual: number | null, fee_increase_pct: number | null) =>
      service.setChapterSetting(id, { fee_annual, fee_increase_pct }, SYSTEM_USER_ID);
    await expect(set(999999, 1000, null)).rejects.toThrow('Capitolo');
    await expect(set(gone, 1000, null)).rejects.toThrow('Capitolo');
    await expect(set(ok, -1, null)).rejects.toThrow('canone');
    await expect(set(ok, null, 1001)).rejects.toThrow('aumento');
  });
});
