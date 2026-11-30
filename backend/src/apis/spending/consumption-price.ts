import { fromDay, toDay } from '@apis/utility-consumptions/consumption-calculator';
import { spendOnDays, type StatsLine } from './chapter-utility-stats';

// Basi del fabbisogno per tipo (chapter-forecast.ts): soglie dell'avviso,
// andamento dei consumi sull'anno prima e costo unitario proposto. Funzioni
// pure, niente DB.

// Avviso: ammanco oltre il 5 % dell'impegnato e oltre 200 €, con almeno il
// 60 % dei giorni calcolati da dati reali o dallo storico dei consumi.
export const SHORTFALL_MIN_RATIO = 0.05;
export const SHORTFALL_MIN_AMOUNT = 200;
export const MIN_ALERT_COVERAGE = 0.6;
// Andamento dei consumi sull'anno prima: finestra e limiti.
export const TREND_DAYS = 90;
export const TREND_MIN = 0.7;
export const TREND_MAX = 1.5;
// Costo unitario proposto: ultimi giorni con fatture.
export const PRICE_DAYS = 92;

// Stesso giorno dell'anno prima; il 29 febbraio diventa 28.
export function sameDayLastYear(day: number): number {
  const iso = fromDay(day);
  const year = Number(iso.slice(0, 4)) - 1;
  const rest = iso.slice(4) === '-02-29' ? '-02-28' : iso.slice(4);
  return toDay(`${year}${rest}`);
}

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

// Andamento: consumo degli ultimi TREND_DAYS giorni con dati (fino a today)
// diviso per quello degli stessi giorni dell'anno prima, sommato sulle utenze
// (per utenza è troppo rumoroso). Contano solo i giorni che hanno il dato in
// entrambi gli anni. Limitato a [TREND_MIN, TREND_MAX]; 1 senza dati.
export function consumptionTrend(dailies: Map<number, number>[], today: number): number {
  let last = -Infinity;
  for (const daily of dailies) {
    for (const d of daily.keys()) if (d <= today && d > last) last = d;
  }
  if (last === -Infinity) return 1;
  let now = 0;
  let before = 0;
  for (const daily of dailies) {
    for (let d = last - TREND_DAYS + 1; d <= last; d++) {
      const current = daily.get(d);
      const previous = daily.get(sameDayLastYear(d));
      if (current === undefined || previous === undefined) continue;
      now += current;
      before += previous;
    }
  }
  if (now <= 0 || before <= 0) return 1;
  return clamp(now / before, TREND_MIN, TREND_MAX);
}

const lineDay = (l: StatsLine): number => toDay(l.period_end ?? l.period_start ?? l.invoice_date);

const hasPeriod = (l: StatsLine): boolean =>
  !!l.period_start && !!l.period_end && toDay(l.period_end) >= toDay(l.period_start);
const periodOf = (l: StatsLine): { s: number; e: number } => ({
  s: toDay(l.period_start as string),
  e: toDay(l.period_end as string),
});

// Giorni della finestra coperti dal periodo di almeno una riga.
function billedDays(lines: StatsLine[], w: { start: number; end: number }): Set<number> {
  const days = new Set<number>();
  for (const l of lines) {
    if (!hasPeriod(l)) continue;
    const p = periodOf(l);
    for (let d = Math.max(p.s, w.start); d <= Math.min(p.e, w.end); d++) days.add(d);
  }
  return days;
}

// Costo unitario tutto incluso: spesa delle righe / consumo, sugli ultimi
// PRICE_DAYS giorni che finiscono all'ultimo giorno coperto da una riga (mai
// dopo oggi: una fine periodo sbagliata nel futuro svuoterebbe la finestra),
// contando solo i giorni fatturati che hanno anche il consumo (un giorno con
// consumo ma senza bolletta abbasserebbe il prezzo). null senza righe o
// senza consumo.
export function proposedPrice(
  utilities: { lines: StatsLine[]; daily: Map<number, number> }[],
  today: number,
): number | null {
  let last = -Infinity;
  for (const u of utilities) for (const l of u.lines) last = Math.max(last, lineDay(l));
  if (last === -Infinity) return null;
  last = Math.min(last, today);
  const w = { start: last - PRICE_DAYS + 1, end: last };
  let spend = 0;
  let consumption = 0;
  for (const u of utilities) {
    const billed = billedDays(u.lines, w);
    const days = new Set<number>();
    for (const d of billed) {
      const value = u.daily.get(d) ?? 0;
      if (value > 0) {
        days.add(d);
        consumption += value;
      }
    }
    if (days.size) spend += spendOnDays(u.lines, days, w);
  }
  return consumption > 0 && spend > 0 ? spend / consumption : null;
}
