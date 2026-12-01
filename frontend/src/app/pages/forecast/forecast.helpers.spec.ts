import {
  contractGroups, currentMoveRows, currentSentence, eur0, forecastXlsx, nextMoveRows, nextSentence, simulateMoves, stepText,
} from './forecast.helpers';
import type {ContractParams, CurrentRow, NextRow, TypeView} from './forecast.model';

const cur = (over: Partial<CurrentRow>): CurrentRow => ({
  chapter_id: 1, label: '100/0 — Luce A', destination: null, utilities: 3, billed: 9000, to_bill: 5000, total: 14000,
  committed: 10000, remaining: 1000, to_commit: 500, difference: -3500, outcome: 'receive', fee: null,
  non_supply_remaining: 0, paid_elsewhere: 0, coverage: 0.9, alert: 'short', ...over,
});

const nxt = (over: Partial<NextRow>): NextRow => ({
  chapter_id: 1, label: '100/0 — Luce A', destination: null, current_total: 14000, change_pct: 7.14,
  fee_increase_pct: null, has_fee: false, need: 15000, budget: 10000, budget_source: 'initial', difference: -5000,
  ...over,
});

const view = (over: Partial<TypeView> = {}): TypeView => ({
  hard_type: 'LIGHT',
  contracts: [],
  agreements: [],
  computed_at: '2026-11-30T03:30:00.000Z',
  year: 2026,
  setting: {proposed_price: 0.4785, unit_price: null, increase_pct: null, trend: 1},
  current: {
    headline: {status: 'ok', to_bill: 5050, available: 5500, balance: 450},
    steps: [
      {kind: 'commit', chapter_id: 1, amount: 500},
      {kind: 'move', chapter_id: 1, from_chapter_id: 2, amount: 3000, reduce: [{commitment_id: 9, amount: 3000}]},
    ],
    rows: [
      cur({}),
      cur({chapter_id: 2, label: '200/0', utilities: 1, billed: 0, to_bill: 0, total: 0, committed: 3000,
        remaining: 3000, to_commit: 0, difference: 3000, outcome: 'ok', alert: null, coverage: 1}),
      cur({chapter_id: 3, label: '300/0', utilities: 1, billed: 0, to_bill: 0, total: 0, committed: 1000,
        remaining: 1000, to_commit: 0, difference: 1000, outcome: 'ok', alert: null, coverage: 1}),
    ],
    commitments: [{id: 9, label: '2026/9', chapter_id: 2}],
    without_chapter: {utilities: 2, billed: 100, to_bill: 50},
  },
  next: {
    headline: {status: 'short', need: 15150, budget: 13000, short: 5150, surplus: 3000, moves: 3000, extra: 2150},
    steps: [
      {kind: 'move', chapter_id: 1, from_chapter_id: 2, amount: 3000},
      {kind: 'extra', chapter_id: 1, amount: 2000},
      {kind: 'extra', chapter_id: null, amount: 150, utilities: 2},
    ],
    rows: [nxt({}), nxt({chapter_id: 2, label: '200/0', current_total: 0, need: 0, budget: 3000, difference: 3000})],
    without_chapter: {utilities: 2, need: 150},
  },
  ...over,
});

describe('simulateMoves', () => {
  it('senza esclusioni: avanzo del capitolo più grande verso chi manca', () => {
    // Capitolo 1: ancora da fatturare 5000 − impegni rimasti 1000 − da impegnare 500 = 3500.
    const plan = simulateMoves(currentMoveRows(view()), new Set());
    expect(plan.moves).toEqual([{from: 2, to: 1, amount: 3000}, {from: 3, to: 1, amount: 500}]);
    expect(plan.extra).toBe(0);
    expect(plan.leftover).toBe(500);
  });

  it('donatore principale escluso: il resto dagli altri, lo scoperto è variazione', () => {
    const plan = simulateMoves(currentMoveRows(view()), new Set([2]));
    expect(plan.moves).toEqual([{from: 3, to: 1, amount: 1000}]);
    expect(plan.extra).toBe(2500);
  });

  it('capitolo con canone: cede solo il non impegnato, mai gli impegni', () => {
    const v = view();
    v.current.rows[1] = {...v.current.rows[1], remaining: 3000, to_commit: 800,
      fee: {billed: 0, expected: 0, annual: 0, manual: false, ended: false, increase_pct: null}};
    const plan = simulateMoves(currentMoveRows(v), new Set([3]));
    expect(plan.moves).toEqual([{from: 2, to: 1, amount: 800}]);
    expect(plan.extra).toBe(2700);
  });

  it('canone finito: il capitolo cede anche gli impegni in eccesso', () => {
    const v = view();
    v.current.rows[1] = {...v.current.rows[1], remaining: 3000, to_commit: 800,
      fee: {billed: 0, expected: 0, annual: 0, manual: false, ended: true, increase_pct: null}};
    const plan = simulateMoves(currentMoveRows(v), new Set([3]));
    expect(plan.moves).toEqual([{from: 2, to: 1, amount: 3500}]);
  });

  it('anno dopo: stanziamento contro quanto serve; senza stanziamento resta da chiedere', () => {
    const v = view();
    expect(simulateMoves(nextMoveRows(v), new Set())).toEqual({
      moves: [{from: 2, to: 1, amount: 3000}], extra: 2000, leftover: 0,
    });
    v.next.rows.push(nxt({chapter_id: 3, label: '300/0', need: 10000, budget: null, budget_source: null, difference: null}));
    expect(simulateMoves(nextMoveRows(v), new Set([2])).extra).toBe(15000);
  });
});

describe('frasi', () => {
  it('anno in corso, basta', () => {
    expect(currentSentence(view())).toBe(
      `Fino al 31/12 bastano: ancora da fatturare ${eur0(5050)}, disponibili ${eur0(5500)} (impegni rimasti e da impegnare).`);
  });

  it('anno in corso, mancano: somma delle variazioni e utenze senza capitolo, capitoli contati', () => {
    const v = view();
    v.current.headline = {status: 'short', to_bill: 900000, available: 757000, balance: -143000};
    v.current.steps = [
      {kind: 'variation', chapter_id: 1, amount: 140000},
      {kind: 'assign_chapter', chapter_id: null, amount: 3000, utilities: 4},
    ];
    expect(currentSentence(v)).toBe(
      `Mancano ${eur0(143000)} su 1 capitolo e 4 utenze senza capitolo: ancora da fatturare ${eur0(900000)}, disponibili ${eur0(757000)}.`);
  });

  it('anno dopo: servono, stanziati, mancano, avanzano, spostamenti e richiesta', () => {
    expect(nextSentence(view())).toBe(
      `Servono ${eur0(15150)}, stanziati ${eur0(13000)}. Mancano ${eur0(5150)}, avanzano ${eur0(3000)}: `
      + `spostamenti ${eur0(3000)} e da chiedere in più ${eur0(2150)}.`);
  });

  it('anno dopo che basta', () => {
    const v = view();
    v.next.headline = {status: 'ok', need: 1000, budget: 3000, short: 0, surplus: 2000, moves: 0, extra: 0};
    expect(nextSentence(v)).toBe(`Servono ${eur0(1000)}, stanziati ${eur0(3000)}: basta lo stanziato, avanzano ${eur0(2000)}.`);
  });

  it('costo a mano: detto nella frase con quello dalle bollette', () => {
    const v = view();
    v.setting = {...v.setting, unit_price: 0.4144};
    expect(currentSentence(v)).toContain('Costo a mano 0,4144 €/kWh, dalle bollette 0,4785 €/kWh.');
    expect(nextSentence(v)).toContain('Costo a mano 0,4144 €/kWh, dalle bollette 0,4785 €/kWh.');
  });
});

describe('stepText', () => {
  const v = view();
  it.each([
    [{kind: 'commit', chapter_id: 1, amount: 500.4}, `Impegnare ${eur0(500)} sul capitolo 100/0 — Luce A`],
    [{kind: 'move', chapter_id: 1, from_chapter_id: 2, amount: 3000, reduce: [{commitment_id: 9, amount: 3000}]},
      `Spostare ${eur0(3000)} da 200/0 a 100/0 — Luce A, riducendo l’impegno 2026/9 di ${eur0(3000)}`],
    [{kind: 'move', chapter_id: 1, from_chapter_id: 2, amount: 3000}, `Spostare ${eur0(3000)} da 200/0 a 100/0 — Luce A`],
    [{kind: 'variation', chapter_id: 1, amount: 140000}, `Chiedere una variazione di ${eur0(140000)} sul capitolo 100/0 — Luce A`],
    [{kind: 'assign_chapter', chapter_id: null, amount: 3000, utilities: 4},
      `Assegnare un capitolo a 4 utenze senza capitolo (${eur0(3000)} ancora da fatturare)`],
    [{kind: 'extra', chapter_id: 1, amount: 2000}, `Chiedere ${eur0(2000)} in più sul capitolo 100/0 — Luce A`],
    [{kind: 'extra', chapter_id: null, amount: 150, utilities: 2}, `Chiedere ${eur0(150)} in più per 2 utenze senza capitolo`],
  ] as const)('%o', (step, text) => {
    expect(stepText(v, step)).toBe(text);
  });
});

describe('forecastXlsx', () => {
  it('un foglio per tipo e anno, «Cosa fare» e «Legenda»', () => {
    const sheets = forecastXlsx([view(), view({hard_type: 'GAS'})]);
    expect(sheets.map(s => s.name)).toEqual(['Luce 2026', 'Luce 2027', 'Gas 2026', 'Gas 2027', 'Cosa fare', 'Legenda']);
    expect(sheets[0].rows).toContainEqual(['Utenze senza capitolo (2)', null, 100, 50, 150, null, null, null, null]);
    expect(sheets[1].rows[3]).toEqual(['Capitolo', 'Destinazione', 'Spesa 2026', 'Variazione', 'Aumento canone',
      'Serve 2027', 'Stanziato 2027', 'Fonte stanziamento', 'Differenza']);
    expect(sheets[1].rows[4].slice(0, 4)).toEqual(['100/0 — Luce A', null, 14000, '+7.14 %']);
    expect(sheets[4].rows).toContainEqual(['Luce', 2026, 2, `Spostare ${eur0(3000)} da 200/0 a 100/0 — Luce A, riducendo l’impegno 2026/9 di ${eur0(3000)}`, 3000]);
    expect(sheets[4].rows).toContainEqual(['Luce', 2027, 3, `Chiedere ${eur0(150)} in più per 2 utenze senza capitolo`, 150]);
  });
});

describe('contractGroups', () => {
  const k = (id: number, label: string, agreement_id: number | null, over: Partial<ContractParams> = {}): ContractParams => ({
    id, label, agreement_id, usage_increase_pct: null, fee: null, fee_annual: null, fee_increase_pct: null, excluded: false, ...over,
  });
  const ag = (id: number, name: string) => ({id, name, price_current: null, price_next: null, usage_increase_pct: null});

  it('contratti sotto la loro convenzione, senza convenzione in fondo; canone prima, aperti se hanno parametri', () => {
    const v = view({
      agreements: [ag(57, 'CONSIP 23'), ag(62, 'CONSIP 22')],
      contracts: [
        k(1, 'A2A · CIG 1', 57),
        k(2, 'A2A · CIG 2', 62),
        k(3, 'A2A · CIG 3', 57, {usage_increase_pct: 5}),
        k(10, 'Engie · CIG 7', null, {fee: {annual: 1000, manual: false, ended: false, chapter_ids: [1]}}),
        k(11, 'Altro · CIG 8', null),
      ],
    });
    const groups = contractGroups(v);
    expect(groups.map(g => [g.agreement?.id ?? null, g.contracts.map(c => c.id), g.open])).toEqual([
      [57, [1, 3], true],
      [62, [2], false],
      [null, [10, 11], true],
    ]);
  });

  it('contratto escluso dal fabbisogno: gruppo aperto per mostrarlo', () => {
    const v = view({agreements: [ag(52, 'Servizio luce')], contracts: [k(10, 'Engie · CIG 7', 52, {excluded: true})]});
    expect(contractGroups(v)[0].open).toBe(true);
  });

  it('convenzione senza contratti del tipo: gruppo vuoto tenuto (prezzi modificabili)', () => {
    const v = view({agreements: [ag(57, 'CONSIP 23')], contracts: []});
    expect(contractGroups(v)).toEqual([{agreement: v.agreements[0], contracts: [], open: false}]);
  });
});
