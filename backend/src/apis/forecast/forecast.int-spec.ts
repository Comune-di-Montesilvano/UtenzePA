import { DataSource } from 'typeorm';
import { SYSTEM_USER_ID } from '@apis/system-users/system-user.constants';
import { itDataSource, resetTables } from '../../test/integration/data-source';
import {
  insert,
  insertConsipAgreement,
  insertContract,
  insertInvoice,
  insertInvoiceLine,
  insertThirdParty,
  insertUtility,
  insertUtilityType,
} from '../../test/integration/fixtures';
import { ForecastAgreementSetting } from './entity/forecast-agreement-setting.entity';
import { ForecastContractSetting } from './entity/forecast-contract-setting.entity';
import { ForecastSetting } from './entity/forecast-setting.entity';
import { ForecastService } from './forecast.service';
import { wireForecastRefresh } from './forecast-triggers';

const AUTHOR = { created_by_user_id: SYSTEM_USER_ID, updated_by_user_id: SYSTEM_USER_ID };

describe('ForecastService (integrazione)', () => {
  let ds: DataSource;
  let service: ForecastService;
  let light: number;
  // Contratto di fornitura delle fatture di canone, uno per test.
  let supply: number | null = null;

  beforeAll(async () => {
    ds = await itDataSource();
  });

  afterAll(() => ds.destroy());

  beforeEach(async () => {
    await resetTables(ds, [
      'chapter_forecasts',
      'forecast_settings',
      'forecast_contract_settings',
      'forecast_agreement_settings',
      'consip_agreement',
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
      ds.getRepository(ForecastContractSetting),
      ds.getRepository(ForecastAgreementSetting),
    );
    supply = null;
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
    const contract =
      'contratto_id_fk' in over ? over.contratto_id_fk : (supply ??= await supplyContract());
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

  it('canone annuo a mano sul contratto: diviso tra i capitoli, aumento del contratto, riga tolta senza valori', async () => {
    const f = await chapter('13508', { hard_type: 'LIGHT' });
    const g = await chapter('13512', { hard_type: 'LIGHT' });
    const k = await commitment(f, 1, thisYear, 100000);
    const h = await commitment(g, 2, thisYear, 100000);
    await feeInvoice(k, dayAgo(10), 3000);
    await feeInvoice(h, dayAgo(10), 1000);
    const c = supply as number;
    await service.setContractSetting(
      c,
      { usage_increase_pct: null, fee_annual: 40000, fee_increase_pct: 35, excluded: false },
      SYSTEM_USER_ID,
      'LIGHT',
    );
    const next = async (id: number) =>
      Number(
        (
          await ds.query(
            'SELECT fee_expected FROM chapter_forecasts WHERE budget_chapter_id_fk = ? AND fiscal_year = ?',
            [id, thisYear + 1],
          )
        )[0].fee_expected,
      );
    // 40000 diviso 3:1 come le fatture, × 1,35.
    expect(await next(f)).toBe(40500);
    expect(await next(g)).toBe(13500);
    const view = await service.typeView('LIGHT');
    expect(view.contracts.find((x) => x.id === c)).toMatchObject({
      fee_annual: 40000,
      fee_increase_pct: 35,
      fee: { annual: 40000, manual: true, ended: false },
    });

    await service.setContractSetting(
      c,
      { usage_increase_pct: null, fee_annual: null, fee_increase_pct: null, excluded: false },
      SYSTEM_USER_ID,
      'LIGHT',
    );
    const [{ n }] = await ds.query('SELECT COUNT(*) AS n FROM forecast_contract_settings');
    expect(Number(n)).toBe(0);
  });

  it('utenza di un contratto con canone attivo, senza righe proprie: nel canone anche su un altro capitolo', async () => {
    const f = await chapter('13513', { hard_type: 'LIGHT' });
    const other = await chapter('13514', { hard_type: 'LIGHT' });
    const k = await commitment(f, 1, thisYear, 10000);
    await feeInvoice(k, dayAgo(10), 1000);
    const u = await insertUtility(ds, {
      utility_type_id_fk: light,
      budget_chapter_code_fk: other,
      estimated_annual_consumption: 3650,
    });
    await insert(ds, 'contract_utilities', { contract_id: supply, utility_id: u });
    await service.refresh();
    const [utility] = await service.chapterUtilities(other);
    expect(utility.source).toBe('fee');
  });

  it('utenza cessata senza data, senza fatture né previsto: fuori dal capitolo', async () => {
    const f = await chapter('13516', { hard_type: 'LIGHT' });
    const active = await insertUtility(ds, {
      utility_type_id_fk: light,
      budget_chapter_code_fk: f,
      supply_active: 1,
    });
    const ceased = await insertUtility(ds, {
      utility_type_id_fk: light,
      budget_chapter_code_fk: f,
      supply_active: 0,
    });
    for (const type of ['ACTIVATION', 'CESSATION']) {
      await insert(ds, 'utility_supply_events', {
        utility_id_fk: ceased,
        type,
        date_unknown: 1,
        created_by_user_id: -1,
        updated_by_user_id: -1,
      });
    }
    await service.refresh();
    expect((await service.chapterUtilities(f)).map((u) => u.id)).toEqual([active]);
  });

  it('aumento delle bollette: contratto, poi convenzione, poi tipo; prezzo della convenzione sulle unità', async () => {
    const supplier = await insertThirdParty(ds);
    const agreement = await insertConsipAgreement(ds, supplier);
    const c = await insertContract(ds, { consip_agreement_id: agreement });
    const f = await chapter('13515', { hard_type: 'LIGHT' });
    const u = await insertUtility(ds, {
      utility_type_id_fk: light,
      budget_chapter_code_fk: f,
      estimated_annual_consumption: 3650,
    });
    await insert(ds, 'contract_utilities', { contract_id: c, utility_id: u });
    await insert(ds, 'forecast_settings', {
      hard_type: 'LIGHT',
      unit_price: 0.5,
      increase_pct: 10,
    });
    const nextOf = async () => {
      const [x] = await service.chapterUtilities(f);
      return x.years.find((y) => y.year === thisYear + 1)?.expected ?? 0;
    };
    const days = (y: number) => (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 366 : 365);
    const base = 10 * 0.5 * days(thisYear + 1);
    await service.refresh();
    expect(await nextOf()).toBeCloseTo(base * 1.1, 0);
    await service.setAgreementSetting(
      agreement,
      { price_current: null, price_next: null, usage_increase_pct: 20 },
      SYSTEM_USER_ID,
      'LIGHT',
    );
    expect(await nextOf()).toBeCloseTo(base * 1.2, 0);
    await service.setContractSetting(
      c,
      { usage_increase_pct: 30, fee_annual: null, fee_increase_pct: null, excluded: false },
      SYSTEM_USER_ID,
      'LIGHT',
    );
    expect(await nextOf()).toBeCloseTo(base * 1.3, 0);
    await service.setAgreementSetting(
      agreement,
      { price_current: 0.3, price_next: 0.4, usage_increase_pct: null },
      SYSTEM_USER_ID,
      'LIGHT',
    );
    // Prezzo della convenzione: + 10 kWh/giorno × 0,1 €, non × aumento.
    expect(await nextOf()).toBeCloseTo(base + 10 * 0.1 * days(thisYear + 1), 0);
    const view = await service.typeView('LIGHT');
    expect(view.agreements).toEqual([
      expect.objectContaining({ id: agreement, price_current: 0.3, price_next: 0.4 }),
    ]);
  });

  it('parametri: 400 su contratto o convenzione inesistente e su un solo prezzo', async () => {
    const supplier = await insertThirdParty(ds);
    const agreement = await insertConsipAgreement(ds, supplier);
    const none = {
      usage_increase_pct: 5,
      fee_annual: null,
      fee_increase_pct: null,
      excluded: false,
    };
    await expect(service.setContractSetting(999999, none, SYSTEM_USER_ID, 'LIGHT')).rejects.toThrow(
      'Contratto',
    );
    await expect(
      service.setAgreementSetting(
        999999,
        { price_current: null, price_next: null, usage_increase_pct: 5 },
        SYSTEM_USER_ID,
        'LIGHT',
      ),
    ).rejects.toThrow('Convenzione');
    await expect(
      service.setAgreementSetting(
        agreement,
        { price_current: 0.3, price_next: null, usage_increase_pct: null },
        SYSTEM_USER_ID,
        'LIGHT',
      ),
    ).rejects.toThrow('prezzo');
  });

  it('contratto escluso dal fabbisogno: sue utenze, canoni e capitoli fuori da cache e vista', async () => {
    const feeOnly = await chapter('13520', { hard_type: 'LIGHT' });
    const own = await chapter('13521', { hard_type: 'LIGHT' });
    const others = await chapter('13522', { hard_type: 'LIGHT' });
    const k = await commitment(feeOnly, 1, thisYear, 10000);
    await feeInvoice(k, dayAgo(10), 1000);
    const c = supply as number;
    const u = await insertUtility(ds, {
      utility_type_id_fk: light,
      budget_chapter_code_fk: own,
      estimated_annual_consumption: 3650,
    });
    await insert(ds, 'contract_utilities', { contract_id: c, utility_id: u });
    await insertUtility(ds, {
      utility_type_id_fk: light,
      budget_chapter_code_fk: others,
      estimated_annual_consumption: 3650,
    });
    await insert(ds, 'forecast_settings', { hard_type: 'LIGHT', unit_price: 0.5 });
    await service.setContractSetting(
      c,
      { usage_increase_pct: null, fee_annual: null, fee_increase_pct: null, excluded: true },
      SYSTEM_USER_ID,
      'LIGHT',
    );
    const [{ n }] = await ds.query(
      'SELECT COUNT(*) AS n FROM chapter_forecasts WHERE budget_chapter_id_fk IN (?, ?)',
      [feeOnly, own],
    );
    expect(Number(n)).toBe(0);
    expect(await cacheRow(others)).toBeDefined();
    const view = await service.typeView('LIGHT');
    expect(view.current.rows.map((r) => r.chapter_id)).toEqual([others]);
    expect(view.next.rows.map((r) => r.chapter_id)).toEqual([others]);
    expect(view.current.without_chapter.utilities).toBe(0);
    expect(view.contracts.find((x) => x.id === c)).toMatchObject({ excluded: true, fee: null });
  });
});
