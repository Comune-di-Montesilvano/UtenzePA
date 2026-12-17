import { HardTypeEnum } from '@apis/utility-types/enum/hard-type.enum';
import { ConsumptionKind } from '@apis/utility-consumptions/enum/consumption-kind.enum';
import { toDay } from '@apis/utility-consumptions/consumption-calculator';
import { SupplyEventType } from '@apis/utility-supply/enum/supply-event-type.enum';
import type { SupplyEventLike } from '@apis/utility-supply/supply-state';
import { perimeterCosts, type PerimeterUtilityInput } from './perimeter-costs';

const today = toDay('2026-12-17');
const w = (start: string, end: string) => ({ start: toDay(start), end: toDay(end) });
const year2026 = w('2026-01-01', '2026-12-31');

const utility = (id: number, over: Partial<PerimeterUtilityInput> = {}): PerimeterUtilityInput => ({
  id,
  utility_code: `POD${id}`,
  type_name: 'Energia elettrica',
  hard_type: HardTypeEnum.LIGHT,
  cost_status: 'COMUNE',
  direct: true,
  plants: [],
  shared: false,
  activated_on: null,
  lines: [],
  consumptions: [],
  events: [],
  ...over,
});

const line = (
  amount: number,
  start: string | null,
  end: string | null,
  invoiceDate = '2026-12-01',
) => ({
  amount,
  period_start: start,
  period_end: end,
  invoice_date: invoiceDate,
});

const period = (start: string, end: string, consumption: number, bands = {}) => ({
  kind: ConsumptionKind.PERIOD,
  period_start: start,
  period_end: end,
  consumption,
  ...bands,
});

const activation = (effective: string): SupplyEventLike => ({
  id: 1,
  type: SupplyEventType.ACTIVATION,
  third_party_id_fk: null,
  requested_on: effective,
  effective_on: effective,
  date_unknown: false,
  cancelled_on: null,
  deleted: false,
  utilizer_grant_id_fk: null,
  create_date: effective,
});

describe('perimeterCosts', () => {
  it('ripartisce la spesa della riga pro rata sui giorni del periodo', () => {
    const r = perimeterCosts(
      [utility(1, { lines: [line(1200, '2025-07-01', '2026-06-30')] })],
      year2026,
      today,
    );
    expect(r.types[0].utilities[0].spend).toBe(595.07);
    expect(r.total.spend).toBe(595.07);
  });

  it('conta una riga senza periodo intera sul giorno della fattura', () => {
    const inside = perimeterCosts(
      [utility(1, { lines: [line(50, null, null, '2026-03-10')] })],
      year2026,
      today,
    );
    expect(inside.total.spend).toBe(50);
    const outside = perimeterCosts(
      [utility(1, { lines: [line(50, null, null, '2025-12-31')] })],
      year2026,
      today,
    );
    expect(outside.types).toEqual([]);
    expect(outside.total.utilities).toBe(0);
  });

  it('conta il consumo solo fino a oggi, senza proiezioni', () => {
    const r = perimeterCosts(
      [utility(1, { consumptions: [period('2026-12-01', '2026-12-10', 100)] })],
      w('2026-01-01', '2027-06-30'),
      today,
    );
    expect(r.types[0].consumption).toBe(100);
  });

  it('somma le fasce e lascia il resto non ripartito', () => {
    const r = perimeterCosts(
      [
        utility(1, {
          consumptions: [
            period('2026-11-01', '2026-11-30', 100, { consumption_f1: 60, consumption_f2: 40 }),
          ],
        }),
        utility(2, { consumptions: [period('2026-11-01', '2026-11-30', 50)] }),
      ],
      year2026,
      today,
    );
    const nov = r.types[0].monthly.find((p) => p.month === '2026-11');
    expect(nov?.actual).toBe(150);
    expect(nov?.bands).toEqual({ F1: 60, F2: 40 });
  });

  it('senza storico calcola la copertura dal primo dato, non da «dal»', () => {
    const r = perimeterCosts(
      [utility(1, { consumptions: [period('2026-01-01', '2026-12-17', 351)] })],
      w('2017-01-01', '2026-12-31'),
      today,
    );
    expect(r.types[0].coverage).toBe(1);
  });

  it('con lo storico calcola la copertura sui giorni a carico del Comune', () => {
    const r = perimeterCosts(
      [
        utility(1, {
          events: [activation('2026-07-01')],
          consumptions: [period('2026-07-01', '2026-09-30', 92)],
        }),
      ],
      year2026,
      today,
    );
    expect(r.types[0].coverage).toBe(0.541);
  });

  it('ignora le utenze senza spesa né consumo nel periodo', () => {
    const r = perimeterCosts(
      [
        utility(1, { lines: [line(10, '2026-05-01', '2026-05-31')] }),
        utility(2, { hard_type: HardTypeEnum.INTERNET, type_name: 'Connettività' }),
      ],
      year2026,
      today,
    );
    expect(r.types.map((t) => t.hard_type)).toEqual([HardTypeEnum.LIGHT]);
    expect(r.total.utilities).toBe(1);
  });

  it('mette le utenze senza natura in OTHER, solo in euro', () => {
    const r = perimeterCosts(
      [utility(1, { hard_type: null, lines: [line(30, '2026-05-01', '2026-05-31')] })],
      year2026,
      today,
    );
    expect(r.types[0]).toMatchObject({
      hard_type: 'OTHER',
      unit: null,
      consumption: null,
      spend: 30,
    });
  });

  it('conta i contatori coperti nel mese', () => {
    const r = perimeterCosts(
      [
        utility(1, { consumptions: [period('2026-11-01', '2026-11-30', 30)] }),
        utility(2, { consumptions: [period('2026-11-01', '2026-11-15', 15)] }),
      ],
      year2026,
      today,
    );
    const nov = r.types[0].monthly.find((p) => p.month === '2026-11');
    expect(nov).toMatchObject({ meters_total: 2, meters_covered: 1, covered_days: 15, days: 30 });
  });

  it('totale = somma dei tipi, spesa mensile per tipo', () => {
    const r = perimeterCosts(
      [
        utility(1, { lines: [line(100, '2026-05-01', '2026-05-31')] }),
        utility(2, {
          hard_type: HardTypeEnum.WATER,
          type_name: 'Acqua',
          lines: [line(40, '2026-05-01', '2026-05-31')],
        }),
      ],
      year2026,
      today,
    );
    expect(r.total).toEqual({ spend: 140, utilities: 2 });
    expect(r.types.map((t) => t.hard_type)).toEqual([HardTypeEnum.LIGHT, HardTypeEnum.WATER]);
    expect(r.monthly_spend.find((m) => m.month === '2026-05')?.by_type).toEqual({
      LIGHT: 100,
      WATER: 40,
    });
  });

  it('elenca gli anni con righe, dal più recente', () => {
    const r = perimeterCosts(
      [
        utility(1, {
          lines: [line(10, '2024-05-01', '2024-05-31'), line(10, '2026-05-01', '2026-05-31')],
        }),
      ],
      year2026,
      today,
    );
    expect(r.years).toEqual([2026, 2024]);
  });

  it('la spesa dei mesi tagliati dal periodo somma al totale', () => {
    const r = perimeterCosts(
      [utility(1, { lines: [line(310, '2026-01-01', '2026-01-31')] })],
      w('2026-01-15', '2026-12-31'),
      today,
    );
    expect(r.total.spend).toBe(170);
    expect(r.types[0].monthly.find((p) => p.month === '2026-01')?.spend).toBe(170);
    expect(r.monthly_spend.find((m) => m.month === '2026-01')?.by_type.LIGHT).toBe(170);
  });

  it('attivazione senza data nota: copertura dal primo dato', () => {
    const r = perimeterCosts(
      [
        utility(1, {
          events: [
            {
              ...activation('2020-01-01'),
              effective_on: null,
              requested_on: null,
              date_unknown: true,
            },
          ],
          consumptions: [period('2026-01-01', '2026-12-17', 351)],
        }),
      ],
      w('2017-01-01', '2026-12-31'),
      today,
    );
    expect(r.types[0].coverage).toBe(1);
  });

  it('la serie del tipo parte quando tutti i contatori hanno dati, non prima di «dal»', () => {
    const r = perimeterCosts(
      [
        utility(1, { consumptions: [period('2024-01-01', '2026-11-30', 1000)] }),
        utility(2, { consumptions: [period('2025-06-01', '2026-11-30', 500)] }),
      ],
      year2026,
      today,
    );
    expect(r.types[0].monthly[0].month).toBe('2025-06');
  });

  it('nei mesi futuri non conta i contatori coperti', () => {
    const r = perimeterCosts(
      [utility(1, { consumptions: [period('2026-01-01', '2026-11-30', 1000)] })],
      w('2026-06-01', '2027-06-30'),
      today,
    );
    const months = r.types[0].monthly;
    expect(months.find((p) => p.month === '2026-11')?.meters_total).toBe(1);
    const future = months.filter((p) => p.month > '2026-12');
    expect(future.length).toBeGreaterThan(0);
    future.forEach((p) => expect(p.meters_total).toBeUndefined());
  });

  it('la spesa mensile copre tutto il periodo anche oltre le proiezioni', () => {
    const r = perimeterCosts(
      [
        utility(1, {
          consumptions: [period('2026-01-01', '2026-11-30', 1000)],
          lines: [line(1200, '2028-01-01', '2028-12-31')],
        }),
      ],
      w('2026-01-01', '2028-12-31'),
      today,
    );
    const spent = r.monthly_spend.reduce((t, m) => t + (m.by_type.LIGHT ?? 0), 0);
    expect(spent).toBeCloseTo(r.total.spend, 1);
    expect(r.monthly_spend.find((m) => m.month === '2028-06')?.by_type.LIGHT).toBeGreaterThan(0);
  });

  it('riga con periodo invertito: a carico dallo stesso giorno in cui conta la spesa', () => {
    const r = perimeterCosts(
      [utility(1, { lines: [line(100, '2026-06-10', '2026-05-20')] })],
      year2026,
      today,
    );
    const may = r.types[0].monthly.find((p) => p.month === '2026-05');
    expect(may?.spend).toBe(100);
    expect(may?.meters_total).toBe(1);
  });
});
