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

// Canone per contratto (spec, «Parametri per contratto e convenzione»): un
// contratto (es. servizio luce) può pagare il canone su più capitoli.
export interface ContractFeeShare extends FeeShare {
  chapter_id: number;
  contract_id: number;
}

export interface ContractFee {
  contract_id: number;
  annual: number;
  manual: boolean;
  ended: boolean;
  increase_pct: number | null;
  chapter_ids: number[];
}

export type ChapterFeeOf = ChapterFee & { contract_ids: number[] };

// Per ogni contratto: finito e canone a mano sul contratto intero; per ogni
// capitolo del contratto, il suo canone dalle sue fatture, o la sua parte del
// canone a mano (in proporzione alle fatture, a parti uguali senza). Più
// contratti sullo stesso capitolo si sommano; un contratto finito tiene il
// fatturato e non conta nell'annuo.
export function contractFees(
  shares: ContractFeeShare[],
  settings: Map<number, FeeSetting>,
  today: number,
  year: number,
): { byChapter: Map<number, ChapterFeeOf>; byContract: Map<number, ContractFee> } {
  const byContractShares = new Map<number, ContractFeeShare[]>();
  for (const s of shares) {
    const list = byContractShares.get(s.contract_id) ?? [];
    list.push(s);
    byContractShares.set(s.contract_id, list);
  }
  const byContract = new Map<number, ContractFee>();
  const pairs = new Map<number, { contract_id: number; fee: ChapterFee }[]>();
  for (const id of new Set([...byContractShares.keys(), ...settings.keys()])) {
    const all = byContractShares.get(id) ?? [];
    const setting = settings.get(id);
    const whole = chapterFee(all, setting, today, year);
    if (!whole.has_fee) continue;
    const chapterIds = [...new Set(all.map((s) => s.chapter_id))].sort((a, b) => a - b);
    const own = chapterIds.map((ch) => ({
      ch,
      fee: chapterFee(
        all.filter((s) => s.chapter_id === ch),
        undefined,
        today,
        year,
      ),
    }));
    const weights = own.reduce((t, o) => t + o.fee.annual, 0);
    let annualSum = 0;
    for (const o of own) {
      const weight = weights > 0 ? o.fee.annual / weights : 1 / own.length;
      const annual = whole.manual ? round2(whole.annual * weight) : o.fee.annual;
      const fee: ChapterFee = {
        billed: o.fee.billed,
        annual: whole.ended ? 0 : annual,
        manual: whole.manual,
        ended: whole.ended,
        expected: whole.ended ? 0 : round2(Math.max(annual - o.fee.billed, 0)),
        next: whole.ended ? 0 : round2(annual * (1 + (whole.increase_pct ?? 0) / 100)),
        has_fee: annual > 0 || o.fee.billed > 0 || whole.manual,
        increase_pct: whole.increase_pct,
      };
      annualSum += annual;
      const list = pairs.get(o.ch) ?? [];
      list.push({ contract_id: id, fee });
      pairs.set(o.ch, list);
    }
    byContract.set(id, {
      contract_id: id,
      annual: round2(whole.manual ? whole.annual : annualSum),
      manual: whole.manual,
      ended: whole.ended,
      increase_pct: whole.increase_pct,
      chapter_ids: chapterIds,
    });
  }
  const byChapter = new Map<number, ChapterFeeOf>();
  for (const [ch, list] of pairs) {
    const active = list.filter((p) => !p.fee.ended);
    const increases = [...new Set(active.map((p) => p.fee.increase_pct))];
    const sum = (k: 'billed' | 'annual' | 'expected' | 'next'): number =>
      round2(list.reduce((t, p) => t + p.fee[k], 0));
    byChapter.set(ch, {
      billed: sum('billed'),
      annual: sum('annual'),
      manual: active.some((p) => p.fee.manual),
      ended: active.length === 0,
      expected: sum('expected'),
      next: sum('next'),
      has_fee: list.some((p) => p.fee.has_fee),
      increase_pct: increases.length === 1 ? increases[0] : null,
      contract_ids: list.map((p) => p.contract_id),
    });
  }
  return { byChapter, byContract };
}
