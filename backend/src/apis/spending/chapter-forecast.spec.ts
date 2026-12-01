import { HardTypeEnum } from '@apis/utility-types/enum/hard-type.enum';
import { ConsumptionKind } from '@apis/utility-consumptions/enum/consumption-kind.enum';
import { toDay } from '@apis/utility-consumptions/consumption-calculator';
import { SupplyEventType } from '@apis/utility-supply/enum/supply-event-type.enum';
import type { SupplyEventLike } from '@apis/utility-supply/supply-state';
import type { StatsLine } from './chapter-utility-stats';
import {
  aggregate,
  alertOf,
  billsYear,
  chapterType,
  currentYearPlan,
  withEmptyChapters,
  withFees,
  type FcUtility,
  isBillsUtility,
  isNewUtility,
  nextYearPlan,
  outsideForecast,
  utilityYears,
} from './chapter-forecast';

const utility = (over: Partial<FcUtility> = {}): FcUtility => ({
  id: 1,
  utility_code: 'POD1',
  hard_type: HardTypeEnum.LIGHT,
  chapter_id: 7,
  estimated_annual_consumption: null,
  lines: [],
  consumptions: [],
  events: [],
  ...over,
});

const dated = (start: string, end: string, amount: number): StatsLine => ({
  amount,
  period_start: start,
  period_end: end,
  invoice_date: end,
});
const bill = (date: string, amount: number): StatsLine => ({
  amount,
  period_start: null,
  period_end: null,
  invoice_date: date,
});

const NOV30 = toDay('2026-11-30');
const ctx = (over: Partial<Parameters<typeof utilityYears>[1]> = {}) => ({
  today: NOV30,
  years: [2026],
  trend: 1,
  price: null as number | null,
  ...over,
});

describe('utilityYears', () => {
  it('giorni fatturati dalla riga, il resto dalla spesa media dei giorni fatturati', () => {
    const [y] = utilityYears(
      utility({ lines: [dated('2026-01-01', '2026-01-10', 100)] }),
      ctx({ today: toDay('2026-01-10') }),
    );
    expect(y.billed).toBeCloseTo(100, 6);
    expect(y.expected).toBeCloseTo(3550, 6);
    expect(y.source).toBe('spend');
    expect(y.days).toBe(365);
    // Spesa media: solo il fatturato è affidabile.
    expect(y.reliable).toBeCloseTo(100, 6);
  });

  it('storico dei consumi × andamento × prezzo', () => {
    const [y] = utilityYears(
      utility({
        consumptions: [
          {
            kind: ConsumptionKind.PERIOD,
            period_start: '2025-01-01',
            period_end: '2025-12-31',
            consumption: 3650,
          },
        ],
      }),
      ctx({ trend: 1.2, price: 0.5 }),
    );
    expect(y.source).toBe('history');
    expect(y.expected).toBeCloseTo(2190, 6);
    expect(y.reliable).toBeCloseTo(2190, 6);
  });

  it('presunto annuo × prezzo senza storico', () => {
    const [y] = utilityYears(utility({ estimated_annual_consumption: 3650 }), ctx({ price: 0.5 }));
    expect(y.source).toBe('annual');
    expect(y.expected).toBeCloseTo(1825, 6);
  });

  it('senza dati: nulla di previsto', () => {
    const [y] = utilityYears(utility(), ctx());
    expect(y.source).toBe('none');
    expect(y.expected).toBe(0);
    expect(y.reliable).toBe(0);
  });

  it('cessazione con data futura ferma il previsto da quel giorno', () => {
    const cessation: SupplyEventLike = {
      id: 1,
      type: SupplyEventType.CESSATION,
      third_party_id_fk: null,
      requested_on: '2026-06-01',
      effective_on: '2026-07-01',
      date_unknown: false,
      cancelled_on: null,
      deleted: false,
      utilizer_grant_id_fk: null,
      create_date: '2026-06-01',
    };
    const [y] = utilityYears(
      utility({ estimated_annual_consumption: 3650, events: [cessation] }),
      ctx({ price: 0.5 }),
    );
    // Il giorno della cessazione è ancora attivo (supply-state).
    expect(y.expected).toBeCloseTo(182 * 5, 6);
  });

  it('anno passato: solo il fatturato, niente previsto', () => {
    const [y] = utilityYears(
      utility({ estimated_annual_consumption: 3650 }),
      ctx({ price: 0.5, years: [2025] }),
    );
    expect(y.expected).toBe(0);
  });

  it('riga senza periodo in un’utenza «a giorni»: solo fatturato, non cambia il previsto', () => {
    const [y] = utilityYears(
      utility({ lines: [dated('2026-01-01', '2026-01-10', 100), bill('2026-05-05', 30)] }),
      ctx({ today: toDay('2026-01-10') }),
    );
    expect(y.billed).toBeCloseTo(130, 6);
    expect(y.expected).toBeCloseTo(3550, 6);
  });
});

describe('anno dopo', () => {
  const activation = (on: string): SupplyEventLike => ({
    id: 2,
    type: SupplyEventType.ACTIVATION,
    third_party_id_fk: null,
    requested_on: on,
    effective_on: on,
    date_unknown: false,
    cancelled_on: null,
    deleted: false,
    utilizer_grant_id_fk: null,
    create_date: on,
  });
  const cessation = (on: string): SupplyEventLike => ({
    ...activation(on),
    id: 3,
    type: SupplyEventType.CESSATION,
  });
  // 1 €/giorno dal 1/1 al 31/10, niente consumi: nov–dic dalla spesa media.
  const daily = utility({ lines: [dated('2026-01-01', '2026-10-31', 304)] });

  it('anno dopo = totale anno in corso / giorni contati × giorni a carico, senza andamento', () => {
    const [cur, next] = utilityYears(daily, ctx({ years: [2026, 2027], trend: 1.5 }));
    expect(cur.billed + cur.expected).toBeCloseTo(365, 2);
    expect(next.billed).toBe(0);
    expect(next.expected).toBeCloseTo(365, 2);
  });

  it('con lo storico: anno dopo dall’anno in corso stimato, non × andamento un’altra volta', () => {
    const u = utility({
      consumptions: [
        {
          kind: ConsumptionKind.PERIOD,
          period_start: '2025-01-01',
          period_end: '2025-12-31',
          consumption: 3650,
        },
      ],
    });
    const [cur, next] = utilityYears(u, ctx({ years: [2026, 2027], trend: 1.2, price: 0.5 }));
    expect(next.expected).toBeCloseTo(((cur.billed + cur.expected) / cur.days) * 365, 2);
  });

  it('anno dopo × (1 + aumento bollette)', () => {
    const [, next] = utilityYears(daily, ctx({ years: [2026, 2027], nextIncreasePct: 10 }));
    expect(next.expected).toBeCloseTo(365 * 1.1, 2);
  });

  it('attivata il 01/07 dell’anno in corso: annualizzata sull’anno dopo intero', () => {
    const u = utility({
      events: [activation('2026-07-01')],
      lines: [dated('2026-07-01', '2026-10-31', 123)],
    });
    const [cur, next] = utilityYears(u, ctx({ years: [2026, 2027] }));
    expect(cur.days).toBe(184);
    expect(next.expected).toBeCloseTo(((cur.billed + cur.expected) / 184) * 365, 2);
  });

  it('cessata quest’anno: anno dopo 0', () => {
    const u = utility({ events: [cessation('2026-08-31')], lines: daily.lines });
    const [, next] = utilityYears(u, ctx({ years: [2026, 2027] }));
    expect(next.expected).toBe(0);
  });

  it('a bollette: billsYear × quota a carico × (1 + aumento)', () => {
    const lines = [
      bill('2025-12-17', 1000),
      bill('2026-03-18', 1000),
      bill('2026-06-18', 1000),
      bill('2026-09-17', 1000),
    ];
    const [, next] = utilityYears(
      utility({ lines }),
      ctx({ years: [2026, 2027], nextIncreasePct: 20 }),
    );
    expect(next.expected).toBeCloseTo(4000 * 1.2, 2);
  });

  it('attivazione in sospeso: a carico dalla data richiesta', () => {
    const pending = { ...activation('2027-03-01'), effective_on: null };
    const u = utility({ events: [pending], estimated_annual_consumption: 3650 });
    const [cur, next] = utilityYears(u, ctx({ years: [2026, 2027], price: 0.5 }));
    expect(cur.days).toBe(0);
    expect(cur.expected).toBe(0);
    // 1/3–31/12 = 306 giorni × 10 kWh × 0,5 €.
    expect(next.days).toBe(306);
    expect(next.expected).toBeCloseTo(306 * 5, 2);
    expect(next.source).toBe('annual');
  });

  it('senza nessuna stima: spesa giornaliera delle utenze simili, non affidabile', () => {
    const [cur, next] = utilityYears(utility(), ctx({ years: [2026, 2027], similarDaily: 2 }));
    expect(cur.source).toBe('similar');
    expect(cur.expected).toBeCloseTo(365 * 2, 2);
    expect(cur.reliable).toBe(0);
    expect(next.expected).toBeCloseTo(365 * 2, 2);
  });

  it('nuova l’anno prossimo senza dati: utenze simili sui giorni a carico', () => {
    const pending = { ...activation('2027-07-01'), effective_on: null };
    const [, next] = utilityYears(
      utility({ events: [pending] }),
      ctx({ years: [2026, 2027], similarDaily: 3 }),
    );
    expect(next.days).toBe(184);
    expect(next.expected).toBeCloseTo(184 * 3, 2);
  });

  it('prezzo della convenzione: anno dopo + unità × (prossimo − attuale), non × aumento', () => {
    const [cur, next] = utilityYears(
      daily,
      ctx({
        years: [2026, 2027],
        price: 0.5,
        nextIncreasePct: 50,
        nextPrice: { current: 0.3, next: 0.4 },
      }),
    );
    const base = ((cur.billed + cur.expected) / cur.days) * 365;
    expect(next.expected).toBeCloseTo(base + (base / 0.5) * 0.1, 2);
  });

  it('prezzo della convenzione senza costo unitario dell’utenza: × (1 + aumento)', () => {
    const [, next] = utilityYears(
      daily,
      ctx({ years: [2026, 2027], nextIncreasePct: 10, nextPrice: { current: 0.3, next: 0.4 } }),
    );
    expect(next.expected).toBeCloseTo(365 * 1.1, 2);
  });

  it('utenza nuova: attivazione effettiva o richiesta negli ultimi 365 giorni o futura', () => {
    const pending = (on: string) => ({ ...activation(on), effective_on: null });
    expect(isNewUtility([activation('2026-03-01')], NOV30)).toBe(true);
    expect(isNewUtility([pending('2027-02-01')], NOV30)).toBe(true);
    expect(isNewUtility([activation('2025-11-01')], NOV30)).toBe(false);
    expect(isNewUtility([{ ...activation('2026-03-01'), cancelled_on: '2026-04-01' }], NOV30)).toBe(
      false,
    );
    expect(
      isNewUtility(
        [{ ...activation('2026-03-01'), date_unknown: true, effective_on: null }],
        NOV30,
      ),
    ).toBe(false);
    expect(isNewUtility([], NOV30)).toBe(false);
  });

  it('0 giorni contati: anno dopo 0', () => {
    const [, next] = utilityYears(utility(), ctx({ years: [2026, 2027] }));
    expect(next.expected).toBe(0);
  });

  it('nel canone: source fee, fatturato delle righe invariato, nulla di previsto', () => {
    const u = utility({
      estimated_annual_consumption: 3650,
      lines: [dated('2026-01-01', '2026-01-10', 50)],
    });
    const [cur, next] = utilityYears(u, ctx({ years: [2026, 2027], price: 0.5, inFee: true }));
    expect(cur.source).toBe('fee');
    expect(cur.billed).toBeCloseTo(50, 6);
    expect(cur.expected).toBe(0);
    expect(next.expected).toBe(0);
    expect(cur.reliable).toBeCloseTo(50, 6);
  });

  it('affidabile: presunto annuo conta il previsto, bollette solo il fatturato', () => {
    const [annual] = utilityYears(
      utility({ estimated_annual_consumption: 3650 }),
      ctx({ price: 0.5 }),
    );
    expect(annual.reliable).toBeCloseTo(annual.expected, 6);
    const [bills] = utilityYears(
      utility({ lines: [bill('2026-03-18', 1000), bill('2026-06-18', 1000)] }),
      ctx(),
    );
    expect(bills.reliable).toBeCloseTo(2000, 6);
  });
});

describe('utenza a bollette', () => {
  const lines = [
    bill('2025-03-24', 17284),
    bill('2025-06-17', 3538),
    bill('2025-09-16', 3835),
    bill('2025-12-17', 3835),
    bill('2026-03-18', 3900),
  ];

  it('riconosciuta quando le righe senza periodo sono la maggior parte', () => {
    expect(isBillsUtility(lines, NOV30)).toBe(true);
    expect(
      isBillsUtility([dated('2026-01-01', '2026-06-30', 1000), bill('2026-03-01', 10)], NOV30),
    ).toBe(false);
  });

  it('anno = bolletta mediana × bollette all’anno (il conguaglio non sposta la mediana)', () => {
    expect(billsYear(lines, NOV30)).toBeCloseTo(3835 * 4, 6);
  });

  it('meno di due bollette: quattro all’anno', () => {
    expect(billsYear([bill('2026-03-18', 1000)], NOV30)).toBeCloseTo(4000, 6);
  });

  it('previsto = anno − già fatturato, anno dopo = anno intero', () => {
    const [cur, next] = utilityYears(utility({ lines }), ctx({ years: [2026, 2027] }));
    expect(cur.source).toBe('bills');
    expect(cur.billed).toBeCloseTo(3900, 6);
    expect(cur.expected).toBeCloseTo(3835 * 4 - 3900, 6);
    expect(next.billed).toBe(0);
    expect(next.expected).toBeCloseTo(3835 * 4, 6);
  });

  const ceased = (on: string): SupplyEventLike => ({
    id: 1,
    type: SupplyEventType.CESSATION,
    third_party_id_fk: null,
    requested_on: on,
    effective_on: on,
    date_unknown: false,
    cancelled_on: null,
    deleted: false,
    utilizer_grant_id_fk: null,
    create_date: on,
  });

  it('a bollette, cessata: niente previsto né quest’anno né l’anno dopo', () => {
    const [cur, next] = utilityYears(
      utility({ lines, events: [ceased('2026-07-01')] }),
      ctx({ years: [2026, 2027] }),
    );
    expect(cur.billed).toBeCloseTo(3900, 6);
    expect(cur.expected).toBe(0);
    expect(next.expected).toBe(0);
  });

  it('a bollette, cessazione futura: anno dopo in proporzione ai giorni a carico', () => {
    const [, next] = utilityYears(
      utility({ lines, events: [ceased('2027-07-01')] }),
      ctx({ years: [2026, 2027] }),
    );
    expect(next.expected).toBeCloseTo((3835 * 4 * 182) / 365, 2);
  });

  it('previsto mai negativo', () => {
    const [cur] = utilityYears(
      utility({
        lines: [bill('2026-01-10', 100), bill('2026-04-10', 100), bill('2026-07-10', 5000)],
      }),
      ctx(),
    );
    expect(cur.expected).toBe(0);
  });
});

describe('chapterType', () => {
  it('vince il tipo del capitolo', () => {
    expect(chapterType(HardTypeEnum.GAS, [HardTypeEnum.LIGHT])).toBe(HardTypeEnum.GAS);
  });
  it('senza tipo: quello delle utenze, MIXED se più di uno, null senza utenze', () => {
    expect(chapterType(null, [HardTypeEnum.WATER, HardTypeEnum.WATER])).toBe(HardTypeEnum.WATER);
    expect(chapterType(null, [HardTypeEnum.WATER, HardTypeEnum.LIGHT])).toBe('MIXED');
    expect(chapterType(null, [])).toBeNull();
  });
});

describe('alertOf', () => {
  it('soglie e copertura', () => {
    expect(alertOf(150, 1000, 1)).toBeNull();
    expect(alertOf(300, 10000, 1)).toBeNull();
    expect(alertOf(1000, 10000, 0.5)).toBe('insufficient_data');
    expect(alertOf(1000, 10000, 0.8)).toBe('short');
  });
});

describe('currentYearPlan con canoni e utenze senza capitolo', () => {
  const taker = { chapter_id: 1, expected: 5000, remaining: 0, to_commit: 0, commitments: [] };
  const feeDonor = {
    chapter_id: 2,
    expected: 1000,
    remaining: 6000,
    to_commit: 1500,
    has_fee: true,
    commitments: [
      { id: 21, label: '2024/566/1', chapter_id: 2, remaining: 6000, supply_linked: false },
    ],
  };

  it('capitolo con canone che avanza: cede il non impegnato, mai riduce i suoi impegni', () => {
    const plan = currentYearPlan([taker, feeDonor]);
    const a = plan.actions.find((x) => x.chapter_id === 1)!;
    expect(a.moves_in).toEqual([{ from: 2, amount: 1500, reduce: [] }]);
    expect(a.variation).toBe(3500);
    expect(plan.totals.move_from_commitments).toBe(0);
  });

  it('utenze senza capitolo: totals.assign, nessuna variazione in più', () => {
    const plan = currentYearPlan([{ ...taker, expected: 0 }], 800);
    expect(plan.totals.assign).toBe(800);
    expect(plan.totals.variation).toBe(0);
    expect(plan.status).toBe('short');
    expect(plan.balance).toBe(0);
  });
});

describe('currentYearPlan', () => {
  it('impegna, poi sposta dal non impegnato e dall’impegno in eccesso del capitolo che avanza', () => {
    const plan = currentYearPlan([
      { chapter_id: 1, expected: 5000, remaining: 0, to_commit: 2000, commitments: [] },
      {
        chapter_id: 2,
        expected: 2000,
        remaining: 6000,
        to_commit: 1000,
        commitments: [
          { id: 21, label: '2026/21', chapter_id: 2, remaining: 2500, supply_linked: true },
          { id: 22, label: '2026/22', chapter_id: 2, remaining: 3000, supply_linked: true },
        ],
      },
    ]);
    expect(plan.status).toBe('ok');
    expect(plan.balance).toBeCloseTo(2000, 2);
    const a = plan.actions.find((x) => x.chapter_id === 1)!;
    expect(a.commit).toBe(2000);
    expect(a.variation).toBe(0);
    expect(a.moves_in).toEqual([
      { from: 2, amount: 3000, reduce: [{ commitment_id: 22, amount: 2000 }] },
    ]);
    expect(plan.totals).toEqual({
      commit: 2000,
      move: 3000,
      move_from_commitments: 2000,
      variation: 0,
      assign: 0,
    });
  });

  it('un solo capitolo che manca: variazione', () => {
    const plan = currentYearPlan([
      { chapter_id: 1, expected: 4000, remaining: 1000, to_commit: 0, commitments: [] },
    ]);
    expect(plan.status).toBe('short');
    expect(plan.balance).toBeCloseTo(-3000, 2);
    expect(plan.actions).toEqual([{ chapter_id: 1, commit: 0, moves_in: [], variation: 3000 }]);
  });

  it('un capitolo che impegna per sé cede il «da impegnare» che gli avanza', () => {
    // Capitolo 2: rimanenza 500 < previsto 1500, impegna 1000 dei suoi 5000:
    // gli restano 4000 non impegnati, che coprono il capitolo 1.
    const plan = currentYearPlan([
      { chapter_id: 1, expected: 3000, remaining: 0, to_commit: 0, commitments: [] },
      { chapter_id: 2, expected: 1500, remaining: 500, to_commit: 5000, commitments: [] },
    ]);
    expect(plan.balance).toBeCloseTo(1000, 2);
    expect(plan.status).toBe('ok');
    const a1 = plan.actions.find((x) => x.chapter_id === 1)!;
    expect(a1.moves_in).toEqual([{ from: 2, amount: 3000, reduce: [] }]);
    expect(a1.variation).toBe(0);
    const a2 = plan.actions.find((x) => x.chapter_id === 2)!;
    expect(a2.commit).toBe(1000);
    expect(plan.totals).toEqual({
      commit: 1000,
      move: 3000,
      move_from_commitments: 0,
      variation: 0,
      assign: 0,
    });
  });

  it('con saldo del tipo negativo la variazione è il saldo cambiato di segno', () => {
    const plan = currentYearPlan([
      { chapter_id: 1, expected: 30000, remaining: 1000, to_commit: 0, commitments: [] },
      { chapter_id: 2, expected: 9000, remaining: 500, to_commit: 28000, commitments: [] },
    ]);
    expect(plan.balance).toBeCloseTo(-9500, 2);
    expect(plan.totals.variation).toBeCloseTo(9500, 2);
  });

  it('soglia sulla rimanenza, non sull’assestato: nulla impegnato = impegnare', () => {
    const plan = currentYearPlan([
      { chapter_id: 1, expected: 30000, remaining: 0, to_commit: 700000, commitments: [] },
    ]);
    expect(plan.actions).toEqual([{ chapter_id: 1, commit: 30000, moves_in: [], variation: 0 }]);
  });

  it('mancanza sotto soglia: nessuna azione', () => {
    const plan = currentYearPlan([
      { chapter_id: 1, expected: 1150, remaining: 1000, to_commit: null, commitments: [] },
    ]);
    expect(plan.actions).toEqual([]);
    expect(plan.status).toBe('ok');
  });
});

describe('nextYearPlan', () => {
  it('aumento, spostamenti, stanziamento mancante in extra', () => {
    const plan = nextYearPlan(
      [
        { chapter_id: 1, expected: 10000, budget: 8000 },
        { chapter_id: 2, expected: 5000, budget: 9000 },
        { chapter_id: 3, expected: 1000, budget: null },
      ],
      10,
    );
    expect(plan.moves).toEqual([{ from: 2, to: 1, amount: 3000 }]);
    expect(plan.extra).toBeCloseTo(1100, 2);
    expect(plan.free).toBeCloseTo(500, 2);
    expect(plan.balance).toBeCloseTo(-600, 2);
    expect(plan.status).toBe('short');
    // Da chiedere per capitolo: mancanza dopo gli spostamenti, senza stanziamento.
    expect(plan.extras).toEqual([{ chapter_id: 3, amount: 1100 }]);
  });

  it('avanzi che coprono tutto: ok', () => {
    const plan = nextYearPlan(
      [
        { chapter_id: 1, expected: 10000, budget: 9000 },
        { chapter_id: 2, expected: 5000, budget: 7000 },
      ],
      0,
    );
    expect(plan.status).toBe('ok');
    expect(plan.extra).toBe(0);
    expect(plan.free).toBeCloseTo(1000, 2);
  });
});

describe('withEmptyChapters', () => {
  it('capitolo del tab senza utenze: riga a zero per ogni anno, le altre invariate', () => {
    const rows = [
      {
        chapter_id: 1,
        year: 2026,
        utilities: 2,
        billed: 10,
        expected: 5,
        coverage: 1,
        reliable: 15,
        fee_billed: 0,
        fee_expected: 0,
        has_fee: false,
        tab: 'LIGHT' as const,
      },
    ];
    const out = withEmptyChapters(
      rows,
      new Map([
        [1, 'LIGHT' as const],
        [2, 'LIGHT' as const],
      ]),
      [2026, 2027],
    );
    expect(out).toContainEqual(rows[0]);
    expect(out).toContainEqual({
      chapter_id: 2,
      year: 2026,
      utilities: 0,
      billed: 0,
      expected: 0,
      coverage: 0,
      reliable: 0,
      fee_billed: 0,
      fee_expected: 0,
      has_fee: false,
      tab: 'LIGHT',
    });
    expect(out).toContainEqual({
      chapter_id: 2,
      year: 2027,
      utilities: 0,
      billed: 0,
      expected: 0,
      coverage: 0,
      reliable: 0,
      fee_billed: 0,
      fee_expected: 0,
      has_fee: false,
      tab: 'LIGHT',
    });
    expect(out).toContainEqual({
      chapter_id: 1,
      year: 2027,
      utilities: 0,
      billed: 0,
      expected: 0,
      coverage: 0,
      reliable: 0,
      fee_billed: 0,
      fee_expected: 0,
      has_fee: false,
      tab: 'LIGHT',
    });
    expect(out).toHaveLength(4);
  });
});

describe('aggregate', () => {
  it('copertura sull’importo: quota da dati affidabili', () => {
    const [row] = aggregate([
      {
        chapter_id: 1,
        years: [
          {
            year: 2026,
            billed: 60,
            expected: 40,
            days: 365,
            reliable: 60,
            source: 'spend',
            unit_price: null,
          },
        ],
      },
    ]);
    expect(row.coverage).toBeCloseTo(0.6, 4);
    expect(row.has_fee).toBe(false);
  });
});

describe('withFees', () => {
  const fee = {
    billed: 11000,
    annual: 12000,
    manual: false,
    ended: false,
    expected: 1000,
    next: 16200,
    has_fee: true,
    increase_pct: 35,
  };
  const zero = (chapter_id: number, year: number) => ({
    chapter_id,
    year,
    utilities: 0,
    billed: 0,
    expected: 0,
    coverage: 0,
    reliable: 0,
    fee_billed: 0,
    fee_expected: 0,
    has_fee: false,
    tab: 'LIGHT' as const,
  });

  it('canone finito: il fatturato resta, ma il capitolo non è più «con canone»', () => {
    const ended = { ...fee, ended: true, billed: 500, expected: 0, next: 0 };
    const [cur] = withFees([zero(1, 2026), zero(1, 2027)], new Map([[1, ended]]), 2026);
    expect(cur.billed).toBe(500);
    expect(cur.fee_billed).toBe(500);
    expect(cur.has_fee).toBe(false);
  });

  it('somma il canone: anno in corso fatturato e previsto, anno dopo il canone con aumento', () => {
    const rows = [
      { ...zero(1, 2026), utilities: 3, billed: 100, expected: 50, reliable: 150, coverage: 1 },
      zero(1, 2027),
    ];
    const [cur, next] = withFees(rows, new Map([[1, fee]]), 2026);
    expect(cur).toMatchObject({
      billed: 11100,
      expected: 1050,
      fee_billed: 11000,
      fee_expected: 1000,
      has_fee: true,
      coverage: 1,
    });
    expect(next).toMatchObject({ expected: 16200, fee_expected: 16200, has_fee: true });
  });

  it('capitolo solo canone: copertura piena', () => {
    const [cur] = withFees([zero(2, 2026)], new Map([[2, fee]]), 2026);
    expect(cur.coverage).toBe(1);
  });

  it('canone finito senza importi: copertura piena, non più «con canone»', () => {
    const ended = { ...fee, billed: 0, expected: 0, next: 0, ended: true, has_fee: true };
    const [cur] = withFees([zero(2, 2026)], new Map([[2, ended]]), 2026);
    expect(cur.has_fee).toBe(false);
    expect(cur.coverage).toBe(1);
  });

  it('capitoli senza canone invariati', () => {
    const row = { ...zero(3, 2026), billed: 10, reliable: 10, coverage: 1 };
    expect(withFees([row], new Map([[1, fee]]), 2026)).toEqual([row]);
  });
});

describe('outsideForecast', () => {
  const event = (type: SupplyEventType, over: Partial<SupplyEventLike> = {}): SupplyEventLike => ({
    id: 1,
    type,
    third_party_id_fk: null,
    requested_on: null,
    effective_on: null,
    date_unknown: false,
    cancelled_on: null,
    deleted: false,
    utilizer_grant_id_fk: null,
    create_date: '2026-01-01',
    ...over,
  });
  const year = (y: number, billed = 0, expected = 0) => ({
    year: y,
    billed,
    expected,
    days: 0,
    reliable: billed,
    source: 'none' as const,
    unit_price: null,
  });
  const unknownCeased = [
    event(SupplyEventType.ACTIVATION, { date_unknown: true }),
    event(SupplyEventType.CESSATION, { id: 2, date_unknown: true }),
  ];

  it('cessata senza data, niente fatturato né previsto: fuori', () => {
    expect(
      outsideForecast({ events: unknownCeased, in_charge: false }, [year(2026), year(2027)]),
    ).toBe(true);
  });

  it('cessata ma con fatturato nell anno: dentro', () => {
    expect(
      outsideForecast({ events: unknownCeased, in_charge: false }, [year(2026, 120), year(2027)]),
    ).toBe(false);
  });

  it('cessata durante l anno calcolato: dentro (giorni a carico)', () => {
    const ceased = [
      event(SupplyEventType.ACTIVATION, { effective_on: '2020-01-01' }),
      event(SupplyEventType.CESSATION, { id: 2, effective_on: '2026-03-31' }),
    ];
    expect(outsideForecast({ events: ceased }, [year(2026), year(2027)])).toBe(false);
    expect(outsideForecast({ events: ceased }, [year(2027)])).toBe(true);
  });

  it('attiva senza eventi: dentro anche a zero', () => {
    expect(outsideForecast({ events: [], in_charge: true }, [year(2026), year(2027)])).toBe(false);
  });
});
