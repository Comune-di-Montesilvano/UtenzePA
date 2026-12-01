import { HardTypeEnum } from '@apis/utility-types/enum/hard-type.enum';
import {
  buildDailyConsumption,
  type ConsumptionRecord,
  toDay,
} from '@apis/utility-consumptions/consumption-calculator';
import { SupplyEventType } from '@apis/utility-supply/enum/supply-event-type.enum';
import {
  activeIntervals,
  type DayInterval,
  holderIntervals,
  subtractIntervals,
  type SupplyEventLike,
} from '@apis/utility-supply/supply-state';
import {
  MIN_ALERT_COVERAGE,
  sameDayLastYear,
  SHORTFALL_MIN_AMOUNT,
  SHORTFALL_MIN_RATIO,
} from './consumption-price';
import type { StatsLine } from './chapter-utility-stats';
import type { ChapterFee } from './chapter-fee';
import { lineFiscalYear } from './line-year';

// Fabbisogno per tipo di utenza (roadmap voce 24, rilascio b). Funzioni pure,
// niente DB. Per ogni utenza e ogni anno: giorni fatturati = quota reale delle
// righe; giorni non fatturati a carico del Comune (solo dall'anno in corso in
// poi) = costo previsto. Le utenze pagate a bollette senza periodo (acqua) si
// stimano a bollette. Sopra: saldo per capitolo e proposte (impegnare,
// spostare anche riducendo impegni in eccesso, variazione).

// Anni all'indietro in cui cercare lo stesso giorno nello storico.
const HISTORY_YEARS = 5;
// Finestre delle bollette: mediana e frequenza sugli ultimi 24 mesi.
const BILLS_WINDOW_DAYS = 730;
const DEFAULT_BILLS_PER_YEAR = 4;

// 'fee' = utenza pagata nel canone del suo capitolo: niente previsto qui.
export type ForecastSource = 'history' | 'annual' | 'spend' | 'bills' | 'fee' | 'similar' | 'none';

export interface FcUtility {
  id: number;
  utility_code: string | null;
  hard_type: HardTypeEnum | null;
  chapter_id: number | null;
  estimated_annual_consumption: number | null;
  lines: StatsLine[];
  consumptions: ConsumptionRecord[];
  events: SupplyEventLike[];
  // Oggi a carico del Comune (attiva e non volturata); assente = non noto.
  in_charge?: boolean;
}

export interface FcUtilityYear {
  year: number;
  billed: number;
  expected: number;
  // Giorni contati (fatturati + previsti a carico del Comune).
  days: number;
  // Importo (fatturato + previsto) da dati affidabili: fatture, storico dei
  // consumi, presunto annuo. Non la spesa media né la stima a bollette.
  reliable: number;
  source: ForecastSource;
  unit_price: number | null;
}

export interface FcContext {
  today: number;
  years: number[];
  // Andamento dei consumi: solo per stimare i giorni dell'anno in corso.
  trend: number;
  // Costo unitario dell'utenza (già risolto: a mano, proprio o del tipo).
  price: number | null;
  daily?: Map<number, number>;
  // Aumento delle bollette del tipo per l'anno dopo, in %.
  nextIncreasePct?: number;
  // Utenza pagata nel canone attivo del suo contratto (senza righe proprie).
  inFee?: boolean;
  // Spesa giornaliera delle utenze simili: per le utenze senza nessuna stima.
  similarDaily?: number | null;
  // Prezzo dell'energia della convenzione, oggi e l'anno dopo: l'anno dopo
  // cambia di unità × (prossimo − attuale) invece che × (1 + aumento).
  nextPrice?: { current: number; next: number } | null;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const yearOfDay = (day: number): number => new Date(day * 86_400_000).getUTCFullYear();
const daysInYear = (y: number): number => toDay(`${y}-12-31`) - toDay(`${y}-01-01`) + 1;

const hasPeriod = (l: StatsLine): boolean =>
  !!l.period_start && !!l.period_end && toDay(l.period_end) >= toDay(l.period_start);
const lineDay = (l: StatsLine): number => toDay(l.period_end ?? l.period_start ?? l.invoice_date);

// Periodi a carico del Comune: attiva e non volturata. Senza attivazioni né
// cessazioni registrate l'utenza conta come attiva da sempre. Attivazione in
// sospeso con data richiesta = attiva da quella data (utenza nuova).
export function chargeIntervals(input: SupplyEventLike[]): DayInterval[] {
  const events = input.map((e) =>
    e.type === SupplyEventType.ACTIVATION &&
    !e.deleted &&
    !e.cancelled_on &&
    !e.effective_on &&
    !e.date_unknown &&
    e.requested_on
      ? { ...e, effective_on: e.requested_on }
      : e,
  );
  const hasActivity = events.some(
    (e) =>
      !e.deleted &&
      !e.cancelled_on &&
      (e.date_unknown || !!e.effective_on) &&
      (e.type === SupplyEventType.ACTIVATION || e.type === SupplyEventType.CESSATION),
  );
  const active = hasActivity ? activeIntervals(events) : [{ start: null, end: null }];
  return subtractIntervals(active, holderIntervals(events));
}

// Utenza fuori dal fabbisogno: niente fatturato né previsto negli anni
// calcolati e oggi non a carico del Comune (cessata o volturata, anche senza
// data: la cessazione senza data non chiude i periodi di chargeIntervals) o
// mai a carico in quegli anni. Non conta e non si elenca tra le utenze.
export function outsideForecast(
  u: Pick<FcUtility, 'events' | 'in_charge'>,
  years: FcUtilityYear[],
): boolean {
  // Utenze di un contratto con canone: si elencano nel canone anche a zero.
  if (years.some((y) => y.billed !== 0 || y.expected !== 0 || y.source === 'fee')) return false;
  if (u.in_charge === false || !years.length) return true;
  const from = toDay(`${Math.min(...years.map((y) => y.year))}-01-01`);
  const to = toDay(`${Math.max(...years.map((y) => y.year))}-12-31`);
  return !chargeIntervals(u.events).some(
    (i) => (i.start === null || toDay(i.start) <= to) && (i.end === null || toDay(i.end) >= from),
  );
}

// Utenza nuova: attivazione (effettiva, o richiesta se in sospeso) negli
// ultimi 365 giorni o futura. Solo a queste la stima dalle utenze simili: una
// vecchia utenza senza dati è quasi sempre cessata senza data registrata.
export function isNewUtility(events: SupplyEventLike[], today: number): boolean {
  return events.some((e) => {
    if (e.type !== SupplyEventType.ACTIVATION || e.deleted || e.cancelled_on || e.date_unknown) {
      return false;
    }
    const on = e.effective_on ?? e.requested_on;
    return !!on && toDay(on) > today - 365;
  });
}

// Più di metà dell'importo degli ultimi 12 mesi da righe senza periodo.
export function isBillsUtility(lines: StatsLine[], today: number): boolean {
  let loose = 0;
  let total = 0;
  for (const l of lines) {
    const d = lineDay(l);
    if (d > today || d <= today - 365) continue;
    const amount = Math.abs(Number(l.amount));
    total += amount;
    if (!hasPeriod(l)) loose += amount;
  }
  return total > 0 && loose > total / 2;
}

const median = (values: number[]): number => {
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};

// Spesa di un anno a bollette: bolletta mediana × bollette all'anno, sugli
// ultimi 24 mesi (una bolletta = importi della stessa data). Frequenza dalla
// distanza mediana tra bollette; con meno di due bollette, quattro all'anno.
export function billsYear(lines: StatsLine[], today: number): number {
  const byDate = new Map<number, number>();
  for (const l of lines) {
    if (hasPeriod(l)) continue;
    const d = lineDay(l);
    if (d > today || d <= today - BILLS_WINDOW_DAYS) continue;
    byDate.set(d, (byDate.get(d) ?? 0) + Number(l.amount));
  }
  if (!byDate.size) return 0;
  const dates = [...byDate.keys()].sort((a, b) => a - b);
  const perYear =
    dates.length < 2
      ? DEFAULT_BILLS_PER_YEAR
      : Math.max(1, Math.round(365 / median(dates.slice(1).map((d, i) => d - dates[i]))));
  return Math.max(0, median([...byDate.values()]) * perYear);
}

// Spesa media giornaliera dalle sole righe con periodo degli ultimi 365
// giorni, divisa i giorni coperti. null senza righe; mai negativa.
export function dailySpendDated(lines: StatsLine[], today: number): number | null {
  const start = today - 364;
  let total = 0;
  const covered = new Set<number>();
  for (const l of lines) {
    if (!hasPeriod(l)) continue;
    const s = toDay(l.period_start as string);
    const e = toDay(l.period_end as string);
    const lo = Math.max(s, start);
    const hi = Math.min(e, today);
    if (hi < lo) continue;
    total += (Number(l.amount) * (hi - lo + 1)) / (e - s + 1);
    for (let d = lo; d <= hi; d++) covered.add(d);
  }
  if (!covered.size) return null;
  return Math.max(0, total / covered.size);
}

function costOf(
  u: FcUtility,
  daily: Map<number, number>,
  ctx: FcContext,
): { source: ForecastSource; cost: (day: number) => number } {
  const { price, trend, today } = ctx;
  let historyTotal = 0;
  for (const v of daily.values()) historyTotal += v;
  const annual = Number(u.estimated_annual_consumption ?? 0);
  const perDayAnnual = annual > 0 ? annual / 365 : null;
  if (price !== null && historyTotal > 0) {
    const mean = historyTotal / daily.size;
    const consumption = (day: number): number => {
      const real = daily.get(day);
      if (real !== undefined) return real;
      let d = day;
      for (let i = 0; i < HISTORY_YEARS; i++) {
        d = sameDayLastYear(d);
        const value = daily.get(d);
        if (value !== undefined) return value * trend;
      }
      return perDayAnnual ?? mean;
    };
    return { source: 'history', cost: (day) => consumption(day) * price };
  }
  if (price !== null && perDayAnnual !== null) {
    return { source: 'annual', cost: () => perDayAnnual * price };
  }
  const spend = dailySpendDated(u.lines, today);
  if (spend !== null) return { source: 'spend', cost: () => spend };
  const similar = ctx.similarDaily ?? null;
  if (similar !== null) return { source: 'similar', cost: () => similar };
  return { source: 'none', cost: () => 0 };
}

// Spesa per anno di un'utenza: fatturato e previsto. Gli anni prima di quello
// di `today` hanno solo il fatturato. L'anno dopo è l'anno in corso stimato,
// riportato ai giorni a carico dell'anno dopo, × (1 + aumento delle bollette):
// niente andamento dei consumi, che serve solo per i giorni dell'anno in corso.
// Limite: righe senza periodo su un'utenza «a giorni» aggiungono importo senza
// giorni e gonfiano un po' l'anno dopo.
export function utilityYears(u: FcUtility, ctx: FcContext): FcUtilityYear[] {
  const currentYear = yearOfDay(ctx.today);
  const factor = 1 + (ctx.nextIncreasePct ?? 0) / 100;
  // Righe senza periodo: nell'anno della fattura, senza coprire giorni.
  const loose = new Map<number, number>();
  for (const l of u.lines) {
    if (hasPeriod(l)) continue;
    const y = lineFiscalYear(l.period_start, l.period_end, l.invoice_date);
    loose.set(y, (loose.get(y) ?? 0) + Number(l.amount));
  }

  const intervals = chargeIntervals(u.events).map((i) => ({
    start: i.start === null ? -Infinity : toDay(i.start),
    end: i.end === null ? Infinity : toDay(i.end),
  }));
  const inCharge = (d: number): boolean => intervals.some((i) => d >= i.start && d <= i.end);
  const chargedDays = (y: number): number => {
    let n = 0;
    for (let d = toDay(`${y}-01-01`), end = toDay(`${y}-12-31`); d <= end; d++) {
      if (inCharge(d)) n++;
    }
    return n;
  };
  // Fatturato dalle righe con periodo, pro rata sui giorni dell'anno.
  const datedBilled = (y: number): number => {
    let billed = 0;
    for (const l of u.lines) {
      if (!hasPeriod(l)) continue;
      const s = toDay(l.period_start as string);
      const e = toDay(l.period_end as string);
      const lo = Math.max(s, toDay(`${y}-01-01`));
      const hi = Math.min(e, toDay(`${y}-12-31`));
      if (hi >= lo) billed += (Number(l.amount) * (hi - lo + 1)) / (e - s + 1);
    }
    return billed;
  };

  if (ctx.inFee) {
    return ctx.years.map((y) => {
      const billed = round2((loose.get(y) ?? 0) + datedBilled(y));
      return {
        year: y,
        billed,
        expected: 0,
        days: 0,
        reliable: billed,
        source: 'fee',
        unit_price: null,
      };
    });
  }

  if (isBillsUtility(u.lines, ctx.today)) {
    const year = billsYear(u.lines, ctx.today);
    // Quota dei giorni ancora da venire dell'anno a carico del Comune:
    // cessata o volturata = 0, cessazione futura = in proporzione.
    const chargeShare = (y: number): number => {
      const from = Math.max(toDay(`${y}-01-01`), ctx.today + 1);
      const to = toDay(`${y}-12-31`);
      if (from > to) return 0;
      let n = 0;
      for (let d = from; d <= to; d++) if (inCharge(d)) n++;
      return n / (to - from + 1);
    };
    return ctx.years.map((y) => {
      if (y > currentYear) {
        return {
          year: y,
          billed: 0,
          expected: round2(year * chargeShare(y) * factor),
          days: daysInYear(y),
          reliable: 0,
          source: 'bills',
          unit_price: null,
        };
      }
      const billed = round2((loose.get(y) ?? 0) + datedBilled(y));
      return {
        year: y,
        billed,
        expected: y < currentYear ? 0 : round2(Math.max(year - billed, 0) * chargeShare(y)),
        days: daysInYear(y),
        reliable: billed,
        source: 'bills',
        unit_price: null,
      };
    });
  }

  const daily = ctx.daily ?? buildDailyConsumption(u.consumptions);
  const { source, cost } = costOf(u, daily, ctx);
  // Anno dopo: prezzo della convenzione sulle unità (spesa / costo unitario),
  // altrimenti × (1 + aumento).
  const nextOf = (base: number): number => {
    const p = ctx.nextPrice;
    if (p && ctx.price && ctx.price > 0 && source !== 'similar') {
      return Math.max(base + (base / ctx.price) * (p.next - p.current), 0);
    }
    return base * factor;
  };
  const good = source === 'history' || source === 'annual';
  const upTo = Math.min(Math.max(...ctx.years), currentYear);
  const first = toDay(`${Math.min(...ctx.years, currentYear)}-01-01`);
  const last = toDay(`${Math.max(upTo, currentYear)}-12-31`);
  const billedDay = new Map<number, number>();
  for (const l of u.lines) {
    if (!hasPeriod(l)) continue;
    const s = toDay(l.period_start as string);
    const e = toDay(l.period_end as string);
    const perDay = Number(l.amount) / (e - s + 1);
    for (let d = Math.max(s, first); d <= Math.min(e, last); d++) {
      billedDay.set(d, (billedDay.get(d) ?? 0) + perDay);
    }
  }
  const yearUpToNow = (y: number): FcUtilityYear => {
    const out: FcUtilityYear = {
      year: y,
      billed: loose.get(y) ?? 0,
      expected: 0,
      days: 0,
      reliable: 0,
      source,
      unit_price: ctx.price,
    };
    const end = toDay(`${y}-12-31`);
    for (let d = toDay(`${y}-01-01`); d <= end; d++) {
      const real = billedDay.get(d);
      if (real !== undefined) {
        out.billed += real;
        out.days++;
      } else if (y >= currentYear && inCharge(d)) {
        out.expected += cost(d);
        out.days++;
      }
    }
    out.billed = round2(out.billed);
    out.expected = round2(out.expected);
    out.reliable = round2(out.billed + (good ? out.expected : 0));
    return out;
  };
  let current: FcUtilityYear | null = null;
  const currentOnce = (): FcUtilityYear => (current ??= yearUpToNow(currentYear));
  return ctx.years.map((y) => {
    if (y < currentYear) return yearUpToNow(y);
    if (y === currentYear) return currentOnce();
    const cur = currentOnce();
    const charged = chargedDays(y);
    // Non a carico quest'anno (utenza nuova): costo dei giorni a carico.
    let base = 0;
    if (cur.days > 0) base = ((cur.billed + cur.expected) / cur.days) * charged;
    else {
      for (let d = toDay(`${y}-01-01`), end = toDay(`${y}-12-31`); d <= end; d++) {
        if (inCharge(d)) base += cost(d);
      }
    }
    const expected = round2(nextOf(base));
    return {
      year: y,
      billed: 0,
      expected,
      days: charged,
      reliable: good ? expected : 0,
      source,
      unit_price: ctx.price,
    };
  });
}

// Tipo del tab di un capitolo: il suo, altrimenti quello delle sue utenze.
export function chapterType(
  chapterHardType: HardTypeEnum | null,
  utilityTypes: HardTypeEnum[],
): HardTypeEnum | 'MIXED' | null {
  if (chapterHardType) return chapterHardType;
  const types = new Set(utilityTypes);
  if (!types.size) return null;
  return types.size === 1 ? [...types][0] : 'MIXED';
}

export interface FcChapterYear {
  chapter_id: number | null;
  year: number;
  utilities: number;
  // Consumi + canoni.
  billed: number;
  expected: number;
  // Quota dell'importo (fatturato + previsto) da dati affidabili.
  coverage: number;
  // Importo da dati affidabili.
  reliable: number;
  // Parte canoni (già dentro billed/expected).
  fee_billed: number;
  fee_expected: number;
  has_fee: boolean;
}

const coverageOf = (reliable: number, amount: number, hasFee: boolean): number =>
  amount > 0 ? Math.min(1, Math.round((reliable / amount) * 10000) / 10000) : hasFee ? 1 : 0;

const emptyYear = (chapter_id: number | null, year: number): FcChapterYear => ({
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
});

// Ogni capitolo del tab ha una riga per anno, anche senza utenze (es. un
// capitolo con natura e stanziamento ma utenze non ancora ricavate, o pagato
// solo a canone): la cache letta dalle segnalazioni vede gli stessi capitoli
// della pagina.
export function withEmptyChapters<T extends string, R extends FcChapterYear & { tab: T }>(
  rows: R[],
  tabOfChapter: Map<number, T>,
  years: number[],
): (R | (FcChapterYear & { tab: T }))[] {
  const seen = new Set(rows.map((r) => `${r.chapter_id}|${r.year}`));
  const out: (R | (FcChapterYear & { tab: T }))[] = [...rows];
  for (const [id, tab] of tabOfChapter) {
    for (const year of years) {
      if (seen.has(`${id}|${year}`)) continue;
      out.push({ ...emptyYear(id, year), tab });
    }
  }
  return out;
}

// Somma i canoni alle righe dei capitoli: anno in corso fatturato e ancora da
// fatturare, anno dopo il canone con l'aumento. I canoni sono dati affidabili.
export function withFees<R extends FcChapterYear>(
  rows: R[],
  fees: Map<number, ChapterFee>,
  year: number,
): R[] {
  return rows.map((r) => {
    const fee = r.chapter_id === null ? undefined : fees.get(r.chapter_id);
    if (!fee?.has_fee || (r.year !== year && r.year !== year + 1)) return r;
    const feeBilled = r.year === year ? fee.billed : 0;
    const feeExpected = r.year === year ? fee.expected : fee.next;
    const billed = round2(r.billed + feeBilled);
    const expected = round2(r.expected + feeExpected);
    const reliable = round2(r.reliable + feeBilled + feeExpected);
    return {
      ...r,
      billed,
      expected,
      reliable,
      fee_billed: feeBilled,
      fee_expected: feeExpected,
      // Capitolo «con canone» (impegni protetti, segnalazioni) solo se attivo.
      has_fee: !fee.ended,
      coverage: coverageOf(reliable, billed + expected, true),
    };
  });
}

export function aggregate(
  rows: { chapter_id: number | null; years: FcUtilityYear[] }[],
): FcChapterYear[] {
  const map = new Map<string, FcChapterYear>();
  for (const r of rows) {
    for (const y of r.years) {
      const key = `${r.chapter_id ?? ''}|${y.year}`;
      let b = map.get(key);
      if (!b) {
        b = emptyYear(r.chapter_id, y.year);
        map.set(key, b);
      }
      b.utilities++;
      b.billed += y.billed;
      b.expected += y.expected;
      b.reliable += y.reliable;
    }
  }
  return [...map.values()].map((b) => {
    const billed = round2(b.billed);
    const expected = round2(b.expected);
    const reliable = round2(b.reliable);
    return {
      ...b,
      billed,
      expected,
      reliable,
      coverage: coverageOf(reliable, billed + expected, false),
    };
  });
}

// Regola degli avvisi: mancanza oltre 200 € e oltre il 5 % della base, con
// almeno il 60 % dei giorni da dati reali o consumi.
export function alertOf(
  missing: number,
  base: number,
  coverage: number,
): 'short' | 'insufficient_data' | null {
  if (missing <= SHORTFALL_MIN_AMOUNT || missing <= SHORTFALL_MIN_RATIO * base) return null;
  return coverage < MIN_ALERT_COVERAGE ? 'insufficient_data' : 'short';
}

export interface FcCommitment {
  id: number;
  label: string;
  chapter_id: number;
  remaining: number;
  // Collegato a un contratto di fornitura di un'utenza del capitolo.
  supply_linked: boolean;
}

export interface FcBalanceInput {
  chapter_id: number;
  expected: number;
  remaining: number;
  // Assestato − impegnato; null = assestato non caricato.
  to_commit: number | null;
  commitments: FcCommitment[];
  // Capitolo pagato (anche) a canone: i suoi impegni servono al contratto e
  // non si propongono mai da ridurre.
  has_fee?: boolean;
}

export interface FcMoveIn {
  from: number;
  amount: number;
  // Riduzioni di impegni del capitolo che cede (parte dell'importo).
  reduce: { commitment_id: number; amount: number }[];
}

export interface FcAction {
  chapter_id: number;
  commit: number;
  moves_in: FcMoveIn[];
  variation: number;
}

export interface FcCurrentPlan {
  balance: number;
  status: 'ok' | 'short';
  actions: FcAction[];
  totals: {
    commit: number;
    move: number;
    move_from_commitments: number;
    variation: number;
    // Previsto delle utenze senza capitolo: si copre assegnando un capitolo.
    assign: number;
  };
}

// Anno in corso, per un tipo. Saldo del capitolo = rimanenza + da impegnare −
// previsto. Chi manca (oltre le soglie): impegna il proprio da impegnare, poi
// riceve dai capitoli che avanzano (prima il non impegnato, poi l'impegno in
// eccesso, riducendo gli impegni con la rimanenza più alta), il resto è
// variazione.
export function currentYearPlan(rows: FcBalanceInput[], unassigned = 0): FcCurrentPlan {
  const balance = round2(
    rows.reduce((s, r) => s + r.remaining + Math.max(r.to_commit ?? 0, 0) - r.expected, 0),
  );
  // Cede chi ha saldo positivo: il non impegnato al netto di quanto impegna
  // per sé, poi l'impegno in eccesso.
  const donors = rows
    .filter((r) => r.remaining + Math.max(r.to_commit ?? 0, 0) > r.expected)
    .map((r) => ({
      id: r.chapter_id,
      free: round2(Math.max(r.to_commit ?? 0, 0) - Math.max(r.expected - r.remaining, 0)),
      excess: r.has_fee ? 0 : round2(Math.max(r.remaining - r.expected, 0)),
      commitments: [...r.commitments]
        .filter((c) => c.remaining > 0)
        .sort((a, b) => b.remaining - a.remaining)
        .map((c) => ({ id: c.id, left: c.remaining })),
    }))
    .filter((d) => d.free + d.excess > 0)
    .sort((a, b) => b.free + b.excess - (a.free + a.excess));
  const takers = rows
    .map((r) => ({ r, missing: round2(r.expected - r.remaining) }))
    .filter(
      ({ r, missing }) => missing > 0 && alertOf(missing, Math.max(r.remaining, 0), 1) !== null,
    )
    .sort((a, b) => b.missing - a.missing);

  const actions: FcAction[] = [];
  const totals = { commit: 0, move: 0, move_from_commitments: 0, variation: 0 };
  for (const { r, missing } of takers) {
    let left = missing;
    const commit = round2(Math.min(left, Math.max(r.to_commit ?? 0, 0)));
    left = round2(left - commit);
    const movesIn: FcMoveIn[] = [];
    for (const d of donors) {
      if (left <= 0) break;
      if (d.id === r.chapter_id) continue;
      const fromFree = Math.min(left, d.free);
      d.free = round2(d.free - fromFree);
      let fromExcess = Math.min(left - fromFree, d.excess);
      d.excess = round2(d.excess - fromExcess);
      const reduce: { commitment_id: number; amount: number }[] = [];
      let toReduce = round2(fromExcess);
      for (const c of d.commitments) {
        if (toReduce <= 0) break;
        const amount = round2(Math.min(toReduce, c.left));
        if (amount <= 0) continue;
        c.left = round2(c.left - amount);
        toReduce = round2(toReduce - amount);
        reduce.push({ commitment_id: c.id, amount });
      }
      // Impegni senza rimanenza sufficiente: si sposta solo quello riducibile.
      fromExcess = round2(fromExcess - toReduce);
      const amount = round2(fromFree + fromExcess);
      if (amount <= 0) continue;
      movesIn.push({ from: d.id, amount, reduce });
      left = round2(left - amount);
      totals.move += amount;
      totals.move_from_commitments += fromExcess;
    }
    const variation = round2(Math.max(left, 0));
    totals.commit += commit;
    totals.variation += variation;
    actions.push({ chapter_id: r.chapter_id, commit, moves_in: movesIn, variation });
  }
  return {
    balance,
    status: totals.variation > 0 || unassigned > 0 ? 'short' : 'ok',
    actions,
    totals: {
      commit: round2(totals.commit),
      move: round2(totals.move),
      move_from_commitments: round2(totals.move_from_commitments),
      variation: round2(totals.variation),
      assign: round2(Math.max(unassigned, 0)),
    },
  };
}

export interface FcNextPlan {
  balance: number;
  status: 'ok' | 'short';
  moves: { from: number; to: number; amount: number }[];
  // Da chiedere in più (mancanze non coperte + capitoli senza stanziamento).
  extra: number;
  // Avanzo che resta dopo gli spostamenti.
  free: number;
  // Da chiedere per capitolo: mancanza dopo gli spostamenti o senza stanziamento.
  extras: { chapter_id: number; amount: number }[];
}

// Anno dopo, per un tipo: previsto × (1 + aumento) contro lo stanziamento.
export function nextYearPlan(
  rows: { chapter_id: number; expected: number; budget: number | null }[],
  increasePct: number,
): FcNextPlan {
  const factor = 1 + (increasePct || 0) / 100;
  const items = rows.map((r) => ({
    id: r.chapter_id,
    expected: r.expected * factor,
    budget: r.budget,
  }));
  const donors = items
    .filter((i) => i.budget !== null && i.budget > i.expected)
    .map((i) => ({ id: i.id, left: round2((i.budget as number) - i.expected) }))
    .sort((a, b) => b.left - a.left);
  const takers = items
    .filter((i) => i.budget !== null && i.budget < i.expected)
    .map((i) => ({ id: i.id, left: round2(i.expected - (i.budget as number)) }))
    .sort((a, b) => b.left - a.left);
  const moves: FcNextPlan['moves'] = [];
  for (const t of takers) {
    for (const d of donors) {
      if (t.left <= 0) break;
      if (d.left <= 0) continue;
      const amount = round2(Math.min(t.left, d.left));
      moves.push({ from: d.id, to: t.id, amount });
      t.left = round2(t.left - amount);
      d.left = round2(d.left - amount);
    }
  }
  const unbudgeted = items.filter((i) => i.budget === null).reduce((s, i) => s + i.expected, 0);
  const extra = round2(takers.reduce((s, t) => s + t.left, 0) + unbudgeted);
  const balance = round2(
    items.reduce((s, i) => s + (i.budget === null ? -i.expected : i.budget - i.expected), 0),
  );
  const extras = [
    ...takers.filter((t) => t.left > 0).map((t) => ({ chapter_id: t.id, amount: t.left })),
    ...items
      .filter((i) => i.budget === null && i.expected > 0)
      .map((i) => ({ chapter_id: i.id, amount: round2(i.expected) })),
  ];
  return {
    balance,
    status: extra > 0 ? 'short' : 'ok',
    moves,
    extra,
    free: round2(donors.reduce((s, d) => s + d.left, 0)),
    extras,
  };
}
