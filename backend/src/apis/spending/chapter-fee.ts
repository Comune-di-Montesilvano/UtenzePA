import { toDay } from '@apis/utility-consumptions/consumption-calculator';

// Canoni del fabbisogno (spec 2026-11-30-fabbisogno-due-anni): quote sugli
// impegni del capitolo di fatture senza righe su utenze (es. canone del
// servizio luce). Funzione pura, niente DB.

// Canone annuo dalle fatture degli ultimi FEE_WINDOW_DAYS giorni.
export const FEE_WINDOW_DAYS = 365;
// Senza fatture da FEE_ENDED_DAYS giorni (e senza canone a mano) il contratto
// è chiuso: canone 0, le utenze tornano stimate dai consumi. Non se è
// stagionale: fatture nell'ultimo anno e, un anno fa, fatture prima ma
// nessuna negli stessi FEE_ENDED_DAYS giorni (canone diviso per periodo su più
// capitoli).
export const FEE_ENDED_DAYS = 120;
// Fatture da leggere: due anni, per riconoscere i canoni stagionali (fatture
// di un anno fa prima dello stesso periodo).
export const FEE_HISTORY_DAYS = 2 * FEE_WINDOW_DAYS;

export interface FeeShare {
  amount: number;
  fiscal_year: number;
  // 'AAAA-MM-GG'
  invoice_date: string;
}

export interface FeeSetting {
  fee_annual: number | null;
  fee_increase_pct: number | null;
}

export interface ChapterFee {
  // Quote dell'esercizio in corso.
  billed: number;
  // A mano, o dalle fatture: il maggiore tra ultimi 365 giorni ed esercizio precedente.
  annual: number;
  manual: boolean;
  ended: boolean;
  // Ancora da fatturare nell'anno in corso.
  expected: number;
  // Anno dopo: annuo × (1 + aumento).
  next: number;
  has_fee: boolean;
  increase_pct: number | null;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function chapterFee(
  shares: FeeShare[],
  setting: FeeSetting | undefined,
  today: number,
  year: number,
): ChapterFee {
  let billed = 0;
  let recent = 0;
  let previous = 0;
  let last: number | null = null;
  for (const s of shares) {
    const amount = Number(s.amount);
    const day = toDay(s.invoice_date);
    if (Number(s.fiscal_year) === year) billed += amount;
    if (Number(s.fiscal_year) === year - 1) previous += amount;
    if (day <= today && day > today - FEE_WINDOW_DAYS) recent += amount;
    if (day <= today && (last === null || day > last)) last = day;
  }
  const manual = setting?.fee_annual !== null && setting?.fee_annual !== undefined;
  // Dalle fatture: il maggiore tra ultimi 365 giorni ed esercizio precedente
  // (con fatture mensili la finestra ne prende 11 o 12 a seconda del giorno).
  const annual = round2(manual ? Number(setting?.fee_annual) : Math.max(recent, previous, 0));
  const yearAgo = today - FEE_WINDOW_DAYS;
  const days = shares.map((s) => toDay(s.invoice_date));
  const seasonal =
    days.some((d) => d > yearAgo && d <= today) &&
    days.some((d) => d <= yearAgo - FEE_ENDED_DAYS) &&
    !days.some((d) => d > yearAgo - FEE_ENDED_DAYS && d <= yearAgo);
  // Canone a mano 0 = finito; a mano > 0 = attivo anche senza fatture recenti.
  const ended = manual
    ? annual === 0
    : last === null || (today - last > FEE_ENDED_DAYS && !seasonal);
  const increase = setting?.fee_increase_pct ?? null;
  billed = round2(billed);
  return {
    billed,
    annual,
    manual,
    ended,
    expected: ended ? 0 : round2(Math.max(annual - billed, 0)),
    next: ended ? 0 : round2(annual * (1 + (increase ?? 0) / 100)),
    // Anche a mano 0: resta visibile nei Parametri per poterlo togliere.
    has_fee: annual > 0 || billed > 0 || manual,
    increase_pct: increase,
  };
}
