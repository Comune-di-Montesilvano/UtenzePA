import {currentHeadline, currentMoveRows, forecastXlsx, nextMoveRows, simulateMoves} from './forecast.helpers';
import type {TypeView} from './forecast.model';

const view = (over: Partial<TypeView> = {}): TypeView => ({
  hard_type: 'LIGHT',
  computed_at: '2026-11-30T03:30:00.000Z',
  year: 2026,
  setting: {proposed_price: 0.3, unit_price: null, increase_pct: null, trend: 1},
  current: {
    rows: [
      {chapter_id: 1, label: '100/0 — Luce A', destination: null, utilities: 3, billed: 9000, expected: 5000,
        committed: 10000, remaining: 1000, to_commit: 500, non_supply_remaining: 0, paid_elsewhere: 0,
        shares_without_lines: 0, coverage: 0.9, balance: -3500, alert: 'short'},
      {chapter_id: 2, label: '200/0', destination: null, utilities: 1, billed: 0, expected: 0,
        committed: 3000, remaining: 3000, to_commit: 0, non_supply_remaining: 0, paid_elsewhere: 0,
        shares_without_lines: 0, coverage: 1, balance: 3000, alert: null},
      {chapter_id: 3, label: '300/0', destination: null, utilities: 1, billed: 0, expected: 0,
        committed: 1000, remaining: 1000, to_commit: 0, non_supply_remaining: 0, paid_elsewhere: 0,
        shares_without_lines: 0, coverage: 1, balance: 1000, alert: null},
    ],
    plan: {balance: 500, status: 'ok', actions: [{chapter_id: 1, commit: 500, moves_in: [
      {from: 2, amount: 3000, reduce: [{commitment_id: 9, amount: 3000}]}], variation: 0}],
    totals: {commit: 500, move: 3000, move_from_commitments: 3000, variation: 0}},
    commitments: [{id: 9, label: '2026/9', chapter_id: 2}],
  },
  next: {
    rows: [
      {chapter_id: 1, label: '100/0 — Luce A', destination: null, prev_year_spend: 12000, expected: 15000,
        budget: 10000, budget_source: 'initial', difference: -5000},
      {chapter_id: 2, label: '200/0', destination: null, prev_year_spend: 0, expected: 0,
        budget: 3000, budget_source: 'initial', difference: 3000},
    ],
    plan: {balance: -2000, status: 'short', moves: [{from: 2, to: 1, amount: 3000}], extra: 2000, free: 0},
  },
  without_chapter: {utilities: 2, billed: 100, expected: 50, next_expected: 150},
  ...over,
});

describe('simulateMoves', () => {
  it('senza esclusioni: avanzo del capitolo più grande verso chi manca', () => {
    // Capitolo 1: previsto 5000 − rimanenza 1000 − da impegnare 500 = 3500.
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

  it('anno dopo: stanziamento contro previsto', () => {
    const plan = simulateMoves(nextMoveRows(view()), new Set());
    expect(plan.moves).toEqual([{from: 2, to: 1, amount: 3000}]);
    expect(plan.extra).toBe(2000);
  });

  it('anno dopo: il previsto dei capitoli senza stanziamento resta da chiedere anche con esclusioni', () => {
    const v = view();
    v.next.rows.push({chapter_id: 3, label: '300/0', destination: null, prev_year_spend: 0, expected: 10000,
      budget: null, budget_source: null, difference: null});
    expect(simulateMoves(nextMoveRows(v), new Set()).extra).toBe(12000);
    expect(simulateMoves(nextMoveRows(v), new Set([2])).extra).toBe(15000);
  });
});

describe('currentHeadline', () => {
  it('mancanze sotto soglia: «basta», coerente con variazione 0', () => {
    const v = view();
    v.current.plan = {balance: -300, status: 'ok', actions: [], totals: {commit: 0, move: 0, move_from_commitments: 0, variation: 0}};
    expect(currentHeadline(v)).toBe('2026: basta');
  });

  it('mancano = variazione proposta', () => {
    const v = view();
    v.current.plan = {balance: -2900, status: 'short', actions: [],
      totals: {commit: 0, move: 0, move_from_commitments: 0, variation: 3000}};
    expect(currentHeadline(v)).toBe(`2026: mancano ${(3000).toLocaleString('it-IT', {style: 'currency', currency: 'EUR'})}`);
  });
});

describe('forecastXlsx', () => {
  it('un foglio per tipo, «Spostamenti» e «Legenda»; saldo del tipo = piano', () => {
    const gas = view({hard_type: 'GAS'});
    const sheets = forecastXlsx([view(), gas]);
    expect(sheets.map(s => s.name)).toEqual(['Luce', 'Gas', 'Spostamenti', 'Legenda']);
    const balance = sheets[0].rows.find(r => r[0] === 'Saldo del tipo 2026');
    expect(balance?.[1]).toBe(500);
    const next = sheets[0].rows.find(r => r[0] === 'Saldo del tipo 2027');
    expect(next?.[1]).toBe(-2000);
    expect(sheets[2].rows).toContainEqual(['Luce', 2026, '200/0', '100/0 — Luce A', 3000, 'Riduci impegno 2026/9 di 3000']);
    expect(sheets[2].rows).toContainEqual(['Luce', 2027, '200/0', '100/0 — Luce A', 3000, '']);
  });
});
