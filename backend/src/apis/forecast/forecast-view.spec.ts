import type { FcCurrentPlan, FcNextPlan } from '@apis/spending/chapter-forecast';
import { currentHeadline, currentSteps, nextHeadline, nextSteps } from './forecast-view';

const plan = (over: Partial<FcCurrentPlan> = {}): FcCurrentPlan => ({
  balance: 0,
  status: 'short',
  actions: [
    {
      chapter_id: 1,
      commit: 100,
      moves_in: [{ from: 2, amount: 300, reduce: [{ commitment_id: 21, amount: 200 }] }],
      variation: 50,
    },
    { chapter_id: 3, commit: 40, moves_in: [], variation: 0 },
  ],
  totals: { commit: 140, move: 300, move_from_commitments: 200, variation: 50, assign: 80 },
  ...over,
});

describe('currentSteps', () => {
  it('in ordine: impegnare, spostare, variazione, assegnare un capitolo', () => {
    expect(currentSteps(plan(), { utilities: 4, to_bill: 80 })).toEqual([
      { kind: 'commit', chapter_id: 1, amount: 100 },
      { kind: 'commit', chapter_id: 3, amount: 40 },
      {
        kind: 'move',
        chapter_id: 1,
        from_chapter_id: 2,
        amount: 300,
        reduce: [{ commitment_id: 21, amount: 200 }],
      },
      { kind: 'variation', chapter_id: 1, amount: 50 },
      { kind: 'assign_chapter', chapter_id: null, amount: 80, utilities: 4 },
    ]);
  });

  it('nessuna utenza senza capitolo da coprire: nessun passo «assegnare»', () => {
    const steps = currentSteps(plan(), { utilities: 2, to_bill: 0 });
    expect(steps.some((s) => s.kind === 'assign_chapter')).toBe(false);
  });
});

describe('currentHeadline', () => {
  it('ancora da fatturare (utenze senza capitolo comprese) contro impegni rimasti + da impegnare', () => {
    const h = currentHeadline(
      [
        { to_bill: 1000, remaining: 600, to_commit: 300 },
        { to_bill: 500, remaining: 900, to_commit: null },
        { to_bill: 0, remaining: -50, to_commit: -20 },
      ],
      { to_bill: 200 },
      plan(),
    );
    expect(h).toEqual({ status: 'short', to_bill: 1700, available: 1750, balance: 50 });
  });
});

describe('next year', () => {
  const next: FcNextPlan = {
    balance: -900,
    status: 'short',
    moves: [{ from: 2, to: 1, amount: 400 }],
    extra: 700,
    free: 100,
    extras: [
      { chapter_id: 1, amount: 600 },
      { chapter_id: 4, amount: 100 },
    ],
  };
  const rows = [
    { need: 2000, budget: 1000, difference: -1000 },
    { need: 500, budget: 1000, difference: 500 },
    { need: 100, budget: null, difference: null },
  ];

  it('passi: spostamenti, poi da chiedere per capitolo, poi utenze senza capitolo', () => {
    expect(nextSteps(next, { utilities: 3, need: 250 })).toEqual([
      { kind: 'move', chapter_id: 1, from_chapter_id: 2, amount: 400 },
      { kind: 'extra', chapter_id: 1, amount: 600 },
      { kind: 'extra', chapter_id: 4, amount: 100 },
      { kind: 'extra', chapter_id: null, amount: 250, utilities: 3 },
    ]);
  });

  it('frase: servono, stanziati, mancano, avanzano, spostamenti e richiesta in più', () => {
    expect(nextHeadline(rows, { need: 250 }, next)).toEqual({
      status: 'short',
      need: 2850,
      budget: 2000,
      short: 1350,
      surplus: 500,
      moves: 400,
      extra: 950,
    });
  });
});
