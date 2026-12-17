import { HardTypeEnum } from '@apis/utility-types/enum/hard-type.enum';
import {
  type BandKey,
  buildDailyBands,
  buildDailyConsumption,
  computeMonthlySeries,
  type ConsumptionRecord,
  fromDay,
  type MonthlyPoint,
  toDay,
} from '@apis/utility-consumptions/consumption-calculator';
import { CONSUMPTION_UNIT } from '@apis/utility-consumptions/consumption-unit';
import {
  activeIntervals,
  inChargeIntervals,
  type SupplyEventLike,
} from '@apis/utility-supply/supply-state';
import {
  type DayWindow,
  lineShare,
  monthWindows,
  spendOnDays,
  type StatsLine,
} from './chapter-utility-stats';

// Costi e consumi di un perimetro (immobile o impianto) in un periodo: tab
// «Costi e consumi» delle schede (spec 2026-12-17). Funzione pura, niente DB.
// Stesse regole della scheda utenza (consumo giornaliero con le stime del
// fornitore, serie mensile con fasce e proiezioni) e della scheda capitolo
// (spesa delle righe pro rata sui giorni, costo unitario sui giorni con
// consumo). Utenze senza spesa né consumo nel periodo ignorate (decisione
// utente: connettività gratuite); canoni senza righe su utenze mai contati.

export type CostsHardType = HardTypeEnum | 'OTHER';

export interface PerimeterUtilityInput {
  id: number;
  utility_code: string | null;
  type_name: string | null;
  hard_type: HardTypeEnum | null;
  cost_status: string | null;
  // Collegata direttamente all'immobile; plants = impianti da cui arriva.
  direct: boolean;
  plants: string[];
  // Collegata anche ad altri immobili (o impianti): spesa contata intera.
  shared: boolean;
  activated_on: string | null;
  lines: StatsLine[];
  consumptions: ConsumptionRecord[];
  events: SupplyEventLike[];
}

export type CostsMonth = MonthlyPoint & {
  spend: number;
  meters_total?: number;
  meters_covered?: number;
};

export interface PerimeterUtilityCosts {
  id: number;
  utility_code: string | null;
  type_name: string | null;
  cost_status: string | null;
  direct: boolean;
  plants: string[];
  shared: boolean;
  spend: number;
  consumption: number | null;
  unit_cost: number | null;
  coverage: number | null;
  monthly: CostsMonth[];
}

export interface PerimeterTypeCosts {
  hard_type: CostsHardType;
  unit: string | null;
  spend: number;
  consumption: number | null;
  unit_cost: number | null;
  coverage: number | null;
  meters: number;
  monthly: CostsMonth[];
  utilities: PerimeterUtilityCosts[];
}

export interface PerimeterCosts {
  from: string;
  to: string;
  total: { spend: number; utilities: number };
  monthly_spend: { month: string; by_type: Partial<Record<CostsHardType, number>> }[];
  types: PerimeterTypeCosts[];
  // Anni con righe di fattura, dal più recente (scorciatoie del periodo).
  years: number[];
}

const TYPE_ORDER: CostsHardType[] = [
  HardTypeEnum.LIGHT,
  HardTypeEnum.GAS,
  HardTypeEnum.WATER,
  HardTypeEnum.INTERNET,
  'OTHER',
];

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const round4 = (n: number): number => Math.round(n * 10000) / 10000;

const monthKey = (day: number): string => fromDay(day).slice(0, 7);

// Finestra del mese 'AAAA-MM' (giorni dall'epoch, estremi inclusi).
function monthRange(month: string): DayWindow {
  const [y, m] = month.split('-').map(Number);
  const start = Math.round(Date.UTC(y, m - 1, 1) / 86_400_000);
  const next = Math.round(Date.UTC(y, m, 1) / 86_400_000);
  return { start, end: next - 1 };
}

// Primo giorno della riga, come lo conta lineShare: inizio del periodo se
// valido, altrimenti il giorno su cui cade la riga intera.
const lineDay = (l: StatsLine): number =>
  l.period_start && l.period_end && l.period_end >= l.period_start
    ? toDay(l.period_start)
    : toDay(l.period_end ?? l.period_start ?? l.invoice_date);

// Giorno a carico del Comune: dallo storico di fornitura; volturata per tutto
// il periodo attivo = nessun giorno; senza storico dall'attivazione, poi dal
// primo dato di consumo, poi dalla prima riga (così un periodo lungo non conta
// giorni in cui l'utenza non esisteva).
function inChargePredicate(
  u: PerimeterUtilityInput,
  daily: Map<number, number>,
): (d: number) => boolean {
  let first = u.activated_on ? toDay(u.activated_on) : Infinity;
  if (first === Infinity) for (const d of daily.keys()) first = Math.min(first, d);
  if (first === Infinity) for (const l of u.lines) first = Math.min(first, lineDay(l));
  const live = u.events.filter((e) => !e.deleted);
  const intervals = inChargeIntervals(live);
  if (intervals.length) {
    // Inizio non noto (attivazione «data non nota», cessazione senza
    // attivazione): come senza storico, dal primo giorno noto.
    const days = intervals.map((i) => ({
      start: i.start ? toDay(i.start) : first,
      end: i.end ? toDay(i.end) : Infinity,
    }));
    return (d) => days.some((i) => i.start <= d && d <= i.end);
  }
  if (activeIntervals(live).length) return () => false;
  return (d) => d >= first;
}

interface UtilityCalc {
  row: PerimeterUtilityCosts;
  key: CostsHardType;
  unit: string | null;
  covered: number;
  inCharge: number;
  costSpend: number;
  isInCharge: (d: number) => boolean;
}

function utilityCosts(u: PerimeterUtilityInput, window: DayWindow, today: number): UtilityCalc {
  const key: CostsHardType = u.hard_type ?? 'OTHER';
  const unit = u.hard_type ? CONSUMPTION_UNIT[u.hard_type] : null;
  const daily = unit ? buildDailyConsumption(u.consumptions) : new Map<number, number>();
  const isInCharge = inChargePredicate(u, daily);
  const spend = u.lines.reduce((t, l) => t + lineShare(l, window), 0);
  // Mese del grafico: tagliato sul periodo se lo tocca, così le barre del
  // periodo sommano al totale; fuori dal periodo il mese intero.
  const spendOf = (m: DayWindow) => {
    const w =
      m.end >= window.start && m.start <= window.end
        ? { start: Math.max(m.start, window.start), end: Math.min(m.end, window.end) }
        : m;
    return round2(u.lines.reduce((t, l) => t + lineShare(l, w), 0));
  };

  let consumption: number | null = null;
  let costSpend = 0;
  let covered = 0;
  let inCharge = 0;
  let monthly: CostsMonth[];
  if (unit) {
    const days = new Set<number>();
    let total = 0;
    const last = Math.min(window.end, today);
    for (let d = window.start; d <= last; d++) {
      const v = daily.get(d);
      const charged = isInCharge(d);
      if (charged) inCharge++;
      if (v === undefined) continue;
      days.add(d);
      total += v;
      if (charged) covered++;
    }
    consumption = total;
    if (days.size) costSpend = spendOnDays(u.lines, days, window);
    monthly = computeMonthlySeries(
      daily,
      today,
      buildDailyBands(u.consumptions),
      monthKey(window.start),
    ).map((p) => ({ ...p, spend: spendOf(monthRange(p.month)) }));
    // Mesi del periodo oltre le proiezioni (to lontano): solo spesa.
    const have = new Set(monthly.map((p) => p.month));
    for (const { month } of monthWindows(window)) {
      if (have.has(month)) continue;
      const r = monthRange(month);
      monthly.push({
        month,
        actual: 0,
        covered_days: 0,
        days: r.end - r.start + 1,
        estimated: 0,
        spend: spendOf(r),
      });
    }
    monthly.sort((a, b) => a.month.localeCompare(b.month));
  } else {
    monthly = monthWindows(window).map(({ month }) => {
      const r = monthRange(month);
      return {
        month,
        actual: 0,
        covered_days: 0,
        days: r.end - r.start + 1,
        estimated: 0,
        spend: spendOf(r),
      };
    });
  }

  return {
    key,
    unit,
    covered,
    inCharge,
    costSpend,
    isInCharge,
    row: {
      id: u.id,
      utility_code: u.utility_code,
      type_name: u.type_name,
      cost_status: u.cost_status,
      direct: u.direct,
      plants: u.plants,
      shared: u.shared,
      spend: round2(spend),
      consumption: consumption === null ? null : round2(consumption),
      unit_cost: consumption ? round4(costSpend / consumption) : null,
      coverage: unit && inCharge ? round3(covered / inCharge) : null,
      monthly,
    },
  };
}

const addBands = (
  target: Partial<Record<BandKey, number>> | undefined,
  source: Partial<Record<BandKey, number>> | undefined,
): Partial<Record<BandKey, number>> | undefined => {
  if (!source) return target;
  const out = { ...(target ?? {}) };
  for (const [k, v] of Object.entries(source) as [BandKey, number][]) {
    out[k] = round2((out[k] ?? 0) + v);
  }
  return out;
};

// Serie del tipo = somma mese per mese; mese coperto per intero solo se lo
// sono tutti i contatori a carico, altrimenti il meno coperto (il grafico lo
// disegna «coperto in parte»). Prima di «dal» parte dal mese in cui tutti i
// contatori hanno una serie (altrimenti la somma sembra un calo); nei mesi
// futuri niente conteggio dei contatori coperti.
function mergeMonthly(calcs: UtilityCalc[], fromMonth: string, today: number): CostsMonth[] {
  const firsts = calcs.map((c) => c.row.monthly[0]?.month).filter((m): m is string => !!m);
  const latestFirst = firsts.length ? firsts.reduce((a, b) => (a > b ? a : b)) : fromMonth;
  const start = latestFirst < fromMonth ? latestFirst : fromMonth;
  const current = monthKey(today);
  const months = new Set<string>();
  calcs.forEach((c) => c.row.monthly.forEach((p) => p.month >= start && months.add(p.month)));
  return [...months].sort().map((month) => {
    const range = monthRange(month);
    const days = range.end - range.start + 1;
    const point: CostsMonth = { month, actual: 0, covered_days: 0, days, estimated: 0, spend: 0 };
    let total = 0;
    let full = 0;
    let minCovered = days;
    for (const c of calcs) {
      const p = c.row.monthly.find((x) => x.month === month);
      if (p) {
        point.actual = round2(point.actual + p.actual);
        point.estimated = round2(point.estimated + p.estimated);
        point.spend = round2(point.spend + p.spend);
        point.bands = addBands(point.bands, p.bands);
        point.estimated_bands = addBands(point.estimated_bands, p.estimated_bands);
      }
      let charged = false;
      for (let d = range.start; d <= range.end && !charged; d++) charged = c.isInCharge(d);
      if (!charged) continue;
      total++;
      const coveredDays = p?.covered_days ?? 0;
      if (coveredDays === days) full++;
      minCovered = Math.min(minCovered, coveredDays);
    }
    if (point.bands && !Object.keys(point.bands).length) delete point.bands;
    if (point.estimated_bands && !Object.keys(point.estimated_bands).length)
      delete point.estimated_bands;
    if (month > current) return point;
    point.meters_total = total;
    point.meters_covered = full;
    point.covered_days = total === 0 ? 0 : full === total ? days : minCovered;
    return point;
  });
}

export function perimeterCosts(
  utilities: PerimeterUtilityInput[],
  window: DayWindow,
  today: number,
): PerimeterCosts {
  const years = new Set<number>();
  utilities.forEach((u) =>
    u.lines.forEach((l) => years.add(Number((l.period_end ?? l.invoice_date).slice(0, 4)))),
  );

  const calcs = utilities
    .map((u) => utilityCosts(u, window, today))
    .filter((c) => c.row.spend !== 0 || (c.row.consumption ?? 0) !== 0);

  const types: PerimeterTypeCosts[] = [];
  for (const key of TYPE_ORDER) {
    const group = calcs.filter((c) => c.key === key);
    if (!group.length) continue;
    const unit = group[0].unit;
    const consumption = unit ? group.reduce((t, c) => t + (c.row.consumption ?? 0), 0) : null;
    const costSpend = group.reduce((t, c) => t + c.costSpend, 0);
    const inCharge = group.reduce((t, c) => t + c.inCharge, 0);
    const covered = group.reduce((t, c) => t + c.covered, 0);
    types.push({
      hard_type: key,
      unit,
      spend: round2(group.reduce((t, c) => t + c.row.spend, 0)),
      consumption: consumption === null ? null : round2(consumption),
      unit_cost: consumption ? round4(costSpend / consumption) : null,
      coverage: unit && inCharge ? round3(covered / inCharge) : null,
      meters: group.length,
      monthly: mergeMonthly(group, monthKey(window.start), today),
      utilities: group.map((c) => c.row).sort((a, b) => b.spend - a.spend),
    });
  }

  const byMonth = new Map<string, Partial<Record<CostsHardType, number>>>();
  for (const t of types) {
    for (const p of t.monthly) {
      const entry = byMonth.get(p.month) ?? {};
      if (p.spend) entry[t.hard_type] = p.spend;
      byMonth.set(p.month, entry);
    }
  }

  return {
    from: fromDay(window.start),
    to: fromDay(window.end),
    total: {
      spend: round2(types.reduce((t, x) => t + x.spend, 0)),
      utilities: calcs.length,
    },
    monthly_spend: [...byMonth.keys()].sort().map((month) => ({
      month,
      by_type: byMonth.get(month) ?? {},
    })),
    types,
    years: [...years].sort((a, b) => b - a),
  };
}
