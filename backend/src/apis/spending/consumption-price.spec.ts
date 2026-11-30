import { ConsumptionKind } from '@apis/utility-consumptions/enum/consumption-kind.enum';
import {
  buildDailyConsumption,
  type ConsumptionRecord,
  fromDay,
  toDay,
} from '@apis/utility-consumptions/consumption-calculator';
import type { StatsLine } from './chapter-utility-stats';
import { consumptionTrend, proposedPrice, sameDayLastYear } from './consumption-price';

const period = (start: string, end: string, consumption: number): ConsumptionRecord => ({
  kind: ConsumptionKind.PERIOD,
  period_start: start,
  period_end: end,
  consumption,
});

const line = (
  amount: number,
  start: string | null,
  end: string | null,
  invoice = '2026-01-31',
): StatsLine => ({
  amount,
  period_start: start,
  period_end: end,
  invoice_date: invoice,
});

// Consumo costante al giorno su un intervallo.
const flat = (start: string, end: string, perDay: number) =>
  buildDailyConsumption([period(start, end, perDay * (toDay(end) - toDay(start) + 1))]);

describe('sameDayLastYear', () => {
  it('stesso giorno e mese; il 29 febbraio diventa 28', () => {
    expect(fromDay(sameDayLastYear(toDay('2026-03-10')))).toBe('2025-03-10');
    expect(fromDay(sameDayLastYear(toDay('2028-02-29')))).toBe('2027-02-28');
    expect(fromDay(sameDayLastYear(toDay('2029-02-28')))).toBe('2028-02-28');
  });
});

describe('consumptionTrend', () => {
  const today = toDay('2026-06-30');
  const both = (now: number, before: number) =>
    new Map([
      ...flat('2025-01-01', '2025-12-31', before),
      ...flat('2026-01-01', '2026-06-30', now),
    ]);

  it('rapporto tra gli ultimi 90 giorni e gli stessi giorni dell’anno prima', () => {
    expect(consumptionTrend([both(10, 8)], today)).toBeCloseTo(1.25, 6);
  });

  it('limitato tra 0,7 e 1,5', () => {
    expect(consumptionTrend([both(30, 10)], today)).toBe(1.5);
    expect(consumptionTrend([both(1, 10)], today)).toBe(0.7);
  });

  it('senza dati dell’anno prima o recenti: 1', () => {
    expect(consumptionTrend([flat('2026-01-01', '2026-06-30', 10)], today)).toBe(1);
    expect(consumptionTrend([flat('2025-01-01', '2025-12-31', 10)], today)).toBe(1);
    expect(consumptionTrend([], today)).toBe(1);
  });

  it('somma su più utenze', () => {
    expect(consumptionTrend([both(10, 10), both(20, 10)], today)).toBeCloseTo(1.5, 6);
  });
});

describe('proposedPrice', () => {
  const today = toDay('2026-12-31');

  it('spesa diviso consumo', () => {
    const lines = [line(300, '2026-01-01', '2026-01-30')];
    expect(
      proposedPrice([{ lines, daily: flat('2026-01-01', '2026-01-30', 10) }], today),
    ).toBeCloseTo(1, 6);
  });

  it('conta solo i giorni con consumo', () => {
    const lines = [line(300, '2026-01-01', '2026-01-30')];
    expect(
      proposedPrice([{ lines, daily: flat('2026-01-01', '2026-01-15', 10) }], today),
    ).toBeCloseTo(1, 6);
  });

  it('consumo zero o nessuna riga: null, mai Infinity', () => {
    const lines = [line(300, '2026-01-01', '2026-01-30')];
    expect(proposedPrice([{ lines, daily: new Map() }], today)).toBeNull();
    expect(
      proposedPrice([{ lines, daily: flat('2026-01-01', '2026-01-30', 0) }], today),
    ).toBeNull();
    expect(
      proposedPrice([{ lines: [], daily: flat('2026-01-01', '2026-01-30', 10) }], today),
    ).toBeNull();
    expect(proposedPrice([], today)).toBeNull();
  });

  it('righe più vecchie della finestra rispetto all’ultima non contano', () => {
    const lines = [line(9000, '2025-01-01', '2025-01-30'), line(300, '2026-01-01', '2026-01-30')];
    const daily = new Map([
      ...flat('2025-01-01', '2025-01-30', 10),
      ...flat('2026-01-01', '2026-01-30', 10),
    ]);
    expect(proposedPrice([{ lines, daily }], today)).toBeCloseTo(1, 6);
  });

  it('riga con una fine periodo nel futuro (errore di battitura): la finestra finisce oggi', () => {
    const lines = [line(300, '2026-01-01', '2026-01-30'), line(10, '2026-01-31', '2099-12-31')];
    expect(
      proposedPrice([{ lines, daily: flat('2026-01-01', '2026-01-30', 10) }], toDay('2026-01-31')),
    ).toBeCloseTo(1, 6);
  });
});
