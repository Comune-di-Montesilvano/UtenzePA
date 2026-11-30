import type {XlsxCell, XlsxSheet} from '../../core/helpers/xlsx.helper';
import type {CurrentRow, ForecastSource, ForecastTab, NextRow, TypeView} from './forecast.model';

export const TAB_LABEL: Record<ForecastTab, string> = {
  LIGHT: 'Luce',
  GAS: 'Gas',
  WATER: 'Acqua',
  INTERNET: 'Connettività',
  MIXED: 'Misti',
};

export const SOURCE_LABEL: Record<ForecastSource, string> = {
  history: 'Storico dei consumi',
  annual: 'Presunto annuo',
  spend: 'Stima dalla sola spesa',
  bills: 'A bollette',
  none: 'Senza dati',
};

export function unitLabel(tab: ForecastTab): string {
  if (tab === 'LIGHT') return '€/kWh';
  if (tab === 'GAS') return '€/Smc';
  if (tab === 'WATER') return '€/m³';
  return '€/unità';
}

// Intestazioni delle tabelle: tooltip della pagina e foglio «Legenda» dell'export.
export const FORECAST_HINTS: Record<string, string> = {
  utilities: 'Utenze del capitolo (qualunque contratto), comprese quelle cessate nell’anno',
  billed: 'Righe di fattura dell’esercizio arrivate finora (quota dei giorni del periodo)',
  expected: 'Giorni dell’esercizio non ancora fatturati, a carico del Comune: consumo atteso × costo unitario, o dalla spesa',
  remaining: 'Impegni dell’esercizio meno le quote delle fatture già imputate',
  to_commit: 'Assestato meno impegnato: si può impegnare senza variazione',
  balance: 'Rimanenza + da impegnare − previsto: sotto zero il capitolo non basta',
  coverage: 'Quota dei giorni stimata da fatture, consumi o presunto (non dalla sola spesa). Sotto il 60 % la stima è incerta',
  non_supply_remaining: 'Rimanenza di impegni non collegati a un contratto di fornitura del capitolo (canoni, servizi): può dare un «basta» falso',
  paid_elsewhere: 'Fatture delle utenze del capitolo pagate dalla ragioneria su altri capitoli negli ultimi 12 mesi',
  shares_without_lines: 'Quote dell’esercizio di fatture senza righe per utenza (canoni): riducono la rimanenza ma i giorni restano previsti',
  prev_year_spend: 'Fatturato dell’anno prima',
  next_expected: 'Previsto dell’anno dopo intero × (1 + aumento)',
  budget: 'Stanziamento iniziale dell’anno dopo; se non c’è, l’assestato dell’anno in corso',
  difference: 'Stanziato − previsto: sotto zero manca',
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

export interface MoveRow {
  chapter_id: number | null;
  // > 0 = manca, < 0 = avanza, null = senza stanziamento (non partecipa).
  request: number | null;
  // Senza stanziamento: il previsto resta da chiedere (come nextYearPlan).
  unbudgeted?: number;
}

// Anno in corso: chi manca dopo aver impegnato il proprio «da impegnare»;
// chi avanza con rimanenza e non impegnato.
export function currentMoveRows(v: TypeView): MoveRow[] {
  return v.current.rows.map((r: CurrentRow) => ({
    chapter_id: r.chapter_id,
    request: round2(r.expected - r.remaining - Math.max(r.to_commit ?? 0, 0)),
  }));
}

export function nextMoveRows(v: TypeView): MoveRow[] {
  return v.next.rows.map((r: NextRow) => ({
    chapter_id: r.chapter_id,
    request: r.budget === null ? null : round2(r.expected - r.budget),
    unbudgeted: r.budget === null ? r.expected : 0,
  }));
}

export interface Move {
  from: number | null;
  to: number | null;
  amount: number;
}

export interface MovePlan {
  moves: Move[];
  // Quanto manca dopo gli spostamenti: variazione o richiesta in più.
  extra: number;
  // Quanto avanza ancora sui capitoli che cedono.
  leftover: number;
}

// Spostamenti tra capitoli (solo nella pagina, per provare le esclusioni):
// l'avanzo dei capitoli non esclusi copre chi manca, dal più grande al più
// grande; quello che resta scoperto è extra.
export function simulateMoves(rows: MoveRow[], excluded: ReadonlySet<number | null>): MovePlan {
  const donors = rows
    .filter(r => (r.request ?? 0) < 0 && !excluded.has(r.chapter_id))
    .map(r => ({id: r.chapter_id, left: -(r.request as number)}))
    .sort((a, b) => b.left - a.left);
  const takers = rows
    .filter(r => (r.request ?? 0) > 0)
    .map(r => ({id: r.chapter_id, left: r.request as number}))
    .sort((a, b) => b.left - a.left);
  const moves: Move[] = [];
  for (const t of takers) {
    for (const d of donors) {
      if (t.left <= 0) break;
      if (d.left <= 0) continue;
      const amount = round2(Math.min(t.left, d.left));
      moves.push({from: d.id, to: t.id, amount});
      t.left = round2(t.left - amount);
      d.left = round2(d.left - amount);
    }
  }
  return {
    moves,
    extra: round2(takers.reduce((s, t) => s + t.left, 0) + rows.reduce((s, r) => s + (r.unbudgeted ?? 0), 0)),
    leftover: round2(donors.reduce((s, d) => s + d.left, 0)),
  };
}

export const eur = (n: number | null | undefined): string =>
  n === null || n === undefined ? '—' : n.toLocaleString('it-IT', {style: 'currency', currency: 'EUR'});

// Esito in testa al tab: lo stesso del piano (soglie comprese), così testata,
// variazione e segnalazioni coincidono.
export function currentHeadline(v: TypeView): string {
  const p = v.current.plan;
  return p.status === 'short' ? `${v.year}: mancano ${eur(p.totals.variation)}` : `${v.year}: basta`;
}

export function nextHeadline(v: TypeView): string {
  const p = v.next.plan;
  return p.extra > 0 ? `${v.year + 1}: chiedere ${eur(p.extra)} in più` : `${v.year + 1}: basta lo stanziato`;
}

export function chapterLabel(v: TypeView, id: number | null): string {
  if (id === null) return 'Senza capitolo';
  return v.current.rows.find(r => r.chapter_id === id)?.label
    ?? v.next.rows.find(r => r.chapter_id === id)?.label
    ?? `Capitolo id ${id}`;
}

// Export: un foglio per tipo (anno in corso, anno dopo, senza capitolo),
// «Spostamenti» (proposte del backend, senza esclusioni), «Legenda».
export function forecastXlsx(views: TypeView[]): XlsxSheet[] {
  const sheets: XlsxSheet[] = views.map(v => {
    const rows: XlsxCell[][] = [
      [`Fabbisogno ${TAB_LABEL[v.hard_type]} — calcolo del ${new Date(v.computed_at).toLocaleString('it-IT')}`],
      [],
      [`Anno ${v.year}`],
      ['Capitolo', 'Destinazione', 'Utenze', 'Fatturato', 'Previsto', 'Rimanenza', 'Da impegnare', 'Saldo',
        'Copertura', 'Impegni non di fornitura', 'Pagato altrove (12 mesi)', 'Quote senza righe'],
      ...v.current.rows.map((r): XlsxCell[] => [r.label, r.destination, r.utilities, r.billed, r.expected,
        r.remaining, r.to_commit, r.balance, round2(r.coverage), r.non_supply_remaining, r.paid_elsewhere,
        r.shares_without_lines]),
      [`Saldo del tipo ${v.year}`, v.current.plan.balance],
      ['Da impegnare', v.current.plan.totals.commit],
      ['Da spostare', v.current.plan.totals.move],
      ['di cui riducendo impegni', v.current.plan.totals.move_from_commitments],
      ['Variazione', v.current.plan.totals.variation],
      [],
      [`Anno ${v.year + 1}`],
      ['Capitolo', 'Destinazione', `Spesa ${v.year - 1}`, `Previsto ${v.year + 1}`, `Stanziato ${v.year + 1}`,
        'Fonte stanziamento', 'Differenza'],
      ...v.next.rows.map((r): XlsxCell[] => [r.label, r.destination, r.prev_year_spend, r.expected, r.budget,
        r.budget_source === 'initial' ? 'Iniziale' : r.budget_source === 'adjusted' ? `Assestato ${v.year}` : null,
        r.difference]),
      [`Saldo del tipo ${v.year + 1}`, v.next.plan.balance],
      ['Da chiedere in più', v.next.plan.extra],
      ['Avanzo dopo gli spostamenti', v.next.plan.free],
      [],
      ['Senza capitolo', `${v.without_chapter.utilities} utenze`, v.without_chapter.billed,
        v.without_chapter.expected, v.without_chapter.next_expected],
    ];
    return {name: TAB_LABEL[v.hard_type], rows, widths: [34, 22, 10, 14, 14, 14, 14, 14, 12, 14, 14, 14]};
  });
  const moves: XlsxCell[][] = [['Tipo', 'Esercizio', 'Da capitolo', 'A capitolo', 'Importo', 'Impegni da ridurre']];
  for (const v of views) {
    const commitment = (id: number): string => v.current.commitments.find(c => c.id === id)?.label ?? `id ${id}`;
    for (const a of v.current.plan.actions) {
      for (const m of a.moves_in) {
        moves.push([TAB_LABEL[v.hard_type], v.year, chapterLabel(v, m.from), chapterLabel(v, a.chapter_id), m.amount,
          m.reduce.map(x => `Riduci impegno ${commitment(x.commitment_id)} di ${x.amount}`).join('; ')]);
      }
    }
    for (const m of v.next.plan.moves) {
      moves.push([TAB_LABEL[v.hard_type], v.year + 1, chapterLabel(v, m.from), chapterLabel(v, m.to), m.amount, '']);
    }
  }
  sheets.push({name: 'Spostamenti', rows: moves, widths: [14, 10, 34, 34, 14, 50]});
  sheets.push({
    name: 'Legenda',
    rows: [['Voce', 'Significato'], ...Object.entries(FORECAST_HINTS)],
    widths: [24, 110],
  });
  return sheets;
}
