import { DataSource } from 'typeorm';
import { SYSTEM_USER_ID } from '@apis/system-users/system-user.constants';
import { itDataSource, resetTables } from '../../test/integration/data-source';
import {
  insert,
  insertInvoice,
  insertInvoiceLine,
  insertUtility,
  insertUtilityType,
} from '../../test/integration/fixtures';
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
    service = new ForecastService(ds, ds.getRepository(ForecastSetting));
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
    expect(rowA!.expected).toBeGreaterThan(6000);
    expect(rowA!.remaining).toBe(1000);
    const shortfall = Math.round((rowA!.expected - 1000) * 100) / 100;

    const action = view.current.plan.actions.find((x) => x.chapter_id === a);
    expect(action?.moves_in).toEqual([
      { from: b, amount: shortfall, reduce: [{ commitment_id: kb, amount: shortfall }] },
    ]);
    expect(view.current.plan.totals.variation).toBe(0);
    expect(view.current.plan.status).toBe('ok');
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
});
