import type {XlsxCell, XlsxSheet} from '../../core/helpers/xlsx.helper';
import type {
  AgreementParams, ContractParams, CurrentOutcome, CurrentRow, CurrentStep, ForecastSource, ForecastTab, NextRow, NextStep, TypeView,
} from './forecast.model';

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
  fee: 'Nel canone',
  similar: 'Utenza nuova: come le simili',
  none: 'Senza dati',
};

export const OUTCOME_LABEL: Record<CurrentOutcome, string> = {
  ok: 'Basta',
  commit: 'Impegnare',
  receive: 'Ricevere da altri capitoli',
  variation: 'Variazione',
};

export function unitLabel(tab: ForecastTab): string {
  if (tab === 'LIGHT') return '€/kWh';
  if (tab === 'GAS') return '€/Smc';
  if (tab === 'WATER') return '€/m³';
  return '€/unità';
}

// Intestazioni delle tabelle: tooltip della pagina e foglio «Legenda» dell'export.
export const FORECAST_HINTS: Record<string, string> = {
  billed: 'Fatture dell’anno arrivate finora (quota dei giorni del periodo), canoni compresi',
  to_bill: 'Quanto arriverà ancora fino al 31/12: giorni non fatturati a carico del Comune (consumo atteso × costo unitario, o dalla spesa) più il canone che resta',
  total: 'Fatturato + ancora da fatturare: la spesa stimata dell’anno intero',
  remaining: 'Impegni dell’anno meno le fatture già imputate',
  to_commit: 'Stanziamento assestato meno impegnato: si può impegnare senza variazione',
  difference: 'Impegni rimasti + da impegnare − ancora da fatturare: sotto zero il capitolo non basta',
  outcome: 'Cosa fare sul capitolo: impegnare il non impegnato, ricevere da altri capitoli o chiedere una variazione',
  coverage: 'Stima con pochi dati: meno del 60 % dell’importo viene da fatture, consumi o presunto annuo',
  non_supply_remaining: 'Impegni non collegati a un contratto di fornitura del capitolo (servizi): può far sembrare che basti',
  paid_elsewhere: 'Fatture delle utenze del capitolo pagate dalla ragioneria su altri capitoli negli ultimi 12 mesi',
  fee: 'Canone del capitolo: fatture senza righe per utenza (es. servizio luce). Annuo a mano, o dalle fatture: il maggiore tra ultimi 12 mesi e anno prima',
  current_total: 'Spesa stimata dell’anno in corso (fatturato + ancora da fatturare)',
  change: 'Quanto serve l’anno prossimo rispetto alla spesa di quest’anno: giorni a carico, prezzi e aumenti dei Parametri',
  fee_increase: 'Aumento del canone del contratto per l’anno prossimo (Parametri)',
  need: 'Anno in corso portato ai giorni dell’anno prossimo, con il prezzo della convenzione o l’aumento delle bollette (contratto, convenzione, tipo); canone annuo con l’aumento del contratto',
  budget: 'Stanziamento iniziale dell’anno prossimo; se non c’è, l’assestato dell’anno in corso',
  next_difference: 'Stanziato − serve: sotto zero manca',
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

export const eur = (n: number | null | undefined): string =>
  n === null || n === undefined ? '—' : n.toLocaleString('it-IT', {style: 'currency', currency: 'EUR'});

// Importi nelle frasi: euro senza decimali.
export const eur0 = (n: number): string =>
  Math.round(n).toLocaleString('it-IT', {style: 'currency', currency: 'EUR', maximumFractionDigits: 0, minimumFractionDigits: 0});

export const priceText = (p: number | null, tab: ForecastTab): string =>
  p === null ? 'non calcolabile'
    : `${p.toLocaleString('it-IT', {minimumFractionDigits: 4, maximumFractionDigits: 4})} ${unitLabel(tab)}`;

export function chapterLabel(v: TypeView, id: number | null): string {
  if (id === null) return 'Senza capitolo';
  return v.current.rows.find(r => r.chapter_id === id)?.label
    ?? v.next.rows.find(r => r.chapter_id === id)?.label
    ?? `Capitolo id ${id}`;
}

const chapters = (n: number): string => `${n} ${n === 1 ? 'capitolo' : 'capitoli'}`;

// Costo a mano: detto sempre, perché cambia tutte le stime del tipo.
function manualPrice(v: TypeView): string {
  if (v.hard_type === 'MIXED' || v.setting.unit_price === null) return '';
  return ` Costo a mano ${priceText(v.setting.unit_price, v.hard_type)}, dalle bollette ${priceText(v.setting.proposed_price, v.hard_type)}.`;
}

export function currentSentence(v: TypeView): string {
  const h = v.current.headline;
  const money = `ancora da fatturare ${eur0(h.to_bill)}, disponibili ${eur0(h.available)}`;
  if (h.status === 'ok') return `Fino al 31/12 bastano: ${money} (impegni rimasti e da impegnare).${manualPrice(v)}`;
  let short = 0;
  let count = 0;
  let without = 0;
  for (const s of v.current.steps) {
    if (s.kind === 'variation') {
      short += s.amount;
      count++;
    } else if (s.kind === 'assign_chapter') {
      short += s.amount;
      without = s.utilities;
    }
  }
  const where = [count ? `su ${chapters(count)}` : '', without ? `${count ? 'e ' : 'per '}${without} utenze senza capitolo` : '']
    .filter(Boolean).join(' ');
  return `Mancano ${eur0(short)}${where ? ' ' + where : ''}: ${money}.${manualPrice(v)}`;
}

export function nextSentence(v: TypeView): string {
  const h = v.next.headline;
  const head = `Servono ${eur0(h.need)}, stanziati ${eur0(h.budget)}`;
  if (h.status === 'ok') return `${head}: basta lo stanziato, avanzano ${eur0(h.surplus)}.${manualPrice(v)}`;
  return `${head}. Mancano ${eur0(h.short)}, avanzano ${eur0(h.surplus)}: `
    + `spostamenti ${eur0(h.moves)} e da chiedere in più ${eur0(h.extra)}.${manualPrice(v)}`;
}

export function stepText(v: TypeView, step: CurrentStep | NextStep): string {
  const label = (id: number | null) => chapterLabel(v, id);
  const commitment = (id: number): string => v.current.commitments.find(c => c.id === id)?.label ?? `id ${id}`;
  switch (step.kind) {
    case 'commit':
      return `Impegnare ${eur0(step.amount)} sul capitolo ${label(step.chapter_id)}`;
    case 'move': {
      const reduce = 'reduce' in step
        ? step.reduce.map(r => `, riducendo l’impegno ${commitment(r.commitment_id)} di ${eur0(r.amount)}`).join('')
        : '';
      return `Spostare ${eur0(step.amount)} da ${label(step.from_chapter_id)} a ${label(step.chapter_id)}${reduce}`;
    }
    case 'variation':
      return `Chiedere una variazione di ${eur0(step.amount)} sul capitolo ${label(step.chapter_id)}`;
    case 'assign_chapter':
      return `Assegnare un capitolo a ${step.utilities} utenze senza capitolo (${eur0(step.amount)} ancora da fatturare)`;
    case 'extra':
      return step.chapter_id === null
        ? `Chiedere ${eur0(step.amount)} in più per ${'utilities' in step ? step.utilities : 0} utenze senza capitolo`
        : `Chiedere ${eur0(step.amount)} in più sul capitolo ${label(step.chapter_id)}`;
  }
}

export interface MoveRow {
  chapter_id: number | null;
  // > 0 = manca, < 0 = avanza, null = senza stanziamento (non partecipa).
  request: number | null;
  // Senza stanziamento: quanto serve resta da chiedere (come nextYearPlan).
  unbudgeted?: number;
}

// Anno in corso: chi manca dopo aver impegnato il proprio «da impegnare»;
// chi avanza con impegni rimasti e non impegnato. Un capitolo con canone attivo
// cede solo il non impegnato che non gli serve: i suoi impegni non si riducono.
export function currentMoveRows(v: TypeView): MoveRow[] {
  return v.current.rows.map((r: CurrentRow) => {
    const free = Math.max(r.to_commit ?? 0, 0);
    let request = round2(r.to_bill - r.remaining - free);
    if (r.fee && !r.fee.ended && request < 0) request = -Math.max(round2(free - Math.max(r.to_bill - r.remaining, 0)), 0);
    return {chapter_id: r.chapter_id, request};
  });
}

export function nextMoveRows(v: TypeView): MoveRow[] {
  return v.next.rows.map((r: NextRow) => ({
    chapter_id: r.chapter_id,
    request: r.budget === null ? null : round2(r.need - r.budget),
    unbudgeted: r.budget === null ? r.need : 0,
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

const pctCell = (p: number | null): string | null => (p === null ? null : `${p > 0 ? '+' : ''}${p} %`);

// Export: per tipo un foglio per l'anno in corso e uno per l'anno prossimo
// (stesse colonne della pagina), «Cosa fare» con i passi numerati, «Legenda».
export function forecastXlsx(views: TypeView[]): XlsxSheet[] {
  const sheets: XlsxSheet[] = [];
  const steps: XlsxCell[][] = [['Tipo', 'Anno', 'N.', 'Cosa fare', 'Importo']];
  for (const v of views) {
    const name = TAB_LABEL[v.hard_type];
    const stamp = `calcolo del ${new Date(v.computed_at).toLocaleString('it-IT')}`;
    const wc = v.current.without_chapter;
    sheets.push({
      name: `${name} ${v.year}`,
      rows: [
        [`Fabbisogno ${name} ${v.year} — ${stamp}`],
        [currentSentence(v)],
        [],
        ['Capitolo', 'Destinazione', 'Fatturato', 'Ancora da fatturare', 'Totale anno', 'Impegni rimasti',
          'Da impegnare', 'Differenza', 'Esito'],
        ...v.current.rows.map((r): XlsxCell[] => [r.label, r.destination, r.billed, r.to_bill, r.total,
          r.remaining, r.to_commit, r.difference, OUTCOME_LABEL[r.outcome]]),
        ...(wc.utilities ? [[`Utenze senza capitolo (${wc.utilities})`, null, wc.billed, wc.to_bill,
          round2(wc.billed + wc.to_bill), null, null, null, null] as XlsxCell[]] : []),
      ],
      widths: [34, 22, 14, 16, 14, 14, 14, 14, 24],
    });
    const wn = v.next.without_chapter;
    sheets.push({
      name: `${name} ${v.year + 1}`,
      rows: [
        [`Fabbisogno ${name} ${v.year + 1} — ${stamp}`],
        [nextSentence(v)],
        [],
        ['Capitolo', 'Destinazione', `Spesa ${v.year}`, 'Variazione', 'Aumento canone', `Serve ${v.year + 1}`,
          `Stanziato ${v.year + 1}`, 'Fonte stanziamento', 'Differenza'],
        ...v.next.rows.map((r): XlsxCell[] => [r.label, r.destination, r.current_total, pctCell(r.change_pct),
          pctCell(r.fee_increase_pct), r.need, r.budget,
          r.budget_source === 'initial' ? 'Iniziale' : r.budget_source === 'adjusted' ? `Assestato ${v.year}` : null,
          r.difference]),
        ...(wn.utilities ? [[`Utenze senza capitolo (${wn.utilities})`, null, null, null, null, wn.need, null, null,
          -wn.need] as XlsxCell[]] : []),
      ],
      widths: [34, 22, 14, 14, 14, 14, 14, 18, 14],
    });
    v.current.steps.forEach((s, i) => steps.push([name, v.year, i + 1, stepText(v, s), s.amount]));
    v.next.steps.forEach((s, i) => steps.push([name, v.year + 1, i + 1, stepText(v, s), s.amount]));
  }
  sheets.push({name: 'Cosa fare', rows: steps, widths: [14, 8, 6, 100, 14]});
  sheets.push({
    name: 'Legenda',
    rows: [['Voce', 'Significato'], ...Object.entries(FORECAST_HINTS)],
    widths: [24, 110],
  });
  return sheets;
}

export interface ContractGroup {
  // null = contratti senza convenzione.
  agreement: AgreementParams | null;
  contracts: ContractParams[];
  // Aperto se un contratto ha un canone o parametri salvati.
  open: boolean;
}

// Parametri: contratti raggruppati sotto la loro convenzione (nell'ordine
// delle convenzioni), quelli senza convenzione in fondo; nel gruppo prima i
// contratti con canone, poi nell'ordine ricevuto.
export function contractGroups(v: TypeView): ContractGroup[] {
  const isOpen = (k: ContractParams): boolean =>
    k.excluded || !!k.fee || k.usage_increase_pct !== null || k.fee_annual !== null || k.fee_increase_pct !== null;
  const group = (agreement: AgreementParams | null): ContractGroup => {
    const contracts = v.contracts
      .filter(k => (agreement ? k.agreement_id === agreement.id : !v.agreements.some(a => a.id === k.agreement_id)))
      .sort((a, b) => Number(!!b.fee) - Number(!!a.fee));
    return {agreement, contracts, open: contracts.some(isOpen)};
  };
  const groups = v.agreements.map(group);
  const without = group(null);
  return without.contracts.length ? [...groups, without] : groups;
}
