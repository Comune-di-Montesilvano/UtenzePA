import type { FcCurrentPlan, FcNextPlan } from '@apis/spending/chapter-forecast';

// Vista del fabbisogno per anno (spec 2026-11-30-fabbisogno-due-anni): frase
// in testa e passi «Cosa fare» già pronti, così il frontend non ricalcola.
// Funzioni pure.

export type CurrentStep =
  | { kind: 'commit'; chapter_id: number; amount: number }
  | {
      kind: 'move';
      chapter_id: number;
      from_chapter_id: number;
      amount: number;
      reduce: { commitment_id: number; amount: number }[];
    }
  | { kind: 'variation'; chapter_id: number; amount: number }
  | { kind: 'assign_chapter'; chapter_id: null; amount: number; utilities: number };

export type NextStep =
  | { kind: 'move'; chapter_id: number; from_chapter_id: number; amount: number }
  | { kind: 'extra'; chapter_id: number; amount: number }
  | { kind: 'extra'; chapter_id: null; amount: number; utilities: number };

export interface CurrentHeadline {
  status: 'ok' | 'short';
  // Ancora da fatturare fino al 31/12, utenze senza capitolo comprese.
  to_bill: number;
  // Impegni rimasti + da impegnare.
  available: number;
  balance: number;
}

export interface NextHeadline {
  status: 'ok' | 'short';
  need: number;
  budget: number;
  // Somma delle mancanze (capitoli sotto lo stanziato, senza stanziamento,
  // utenze senza capitolo) e degli avanzi.
  short: number;
  surplus: number;
  moves: number;
  extra: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

// Ordine: impegnare, spostare, variazione, assegnare un capitolo.
export function currentSteps(
  plan: FcCurrentPlan,
  without: { utilities: number; to_bill: number },
): CurrentStep[] {
  const steps: CurrentStep[] = [];
  for (const a of plan.actions) {
    if (a.commit > 0) steps.push({ kind: 'commit', chapter_id: a.chapter_id, amount: a.commit });
  }
  for (const a of plan.actions) {
    for (const m of a.moves_in) {
      steps.push({
        kind: 'move',
        chapter_id: a.chapter_id,
        from_chapter_id: m.from,
        amount: m.amount,
        reduce: m.reduce,
      });
    }
  }
  for (const a of plan.actions) {
    if (a.variation > 0) {
      steps.push({ kind: 'variation', chapter_id: a.chapter_id, amount: a.variation });
    }
  }
  if (without.to_bill > 0) {
    steps.push({
      kind: 'assign_chapter',
      chapter_id: null,
      amount: round2(without.to_bill),
      utilities: without.utilities,
    });
  }
  return steps;
}

export function currentHeadline(
  rows: { to_bill: number; remaining: number; to_commit: number | null }[],
  without: { to_bill: number },
  plan: FcCurrentPlan,
): CurrentHeadline {
  const toBill = round2(rows.reduce((s, r) => s + r.to_bill, 0) + without.to_bill);
  const available = round2(
    rows.reduce((s, r) => s + r.remaining + Math.max(r.to_commit ?? 0, 0), 0),
  );
  return { status: plan.status, to_bill: toBill, available, balance: round2(available - toBill) };
}

export function nextSteps(
  plan: FcNextPlan,
  without: { utilities: number; need: number },
): NextStep[] {
  const steps: NextStep[] = plan.moves.map((m) => ({
    kind: 'move' as const,
    chapter_id: m.to,
    from_chapter_id: m.from,
    amount: m.amount,
  }));
  for (const e of plan.extras) {
    steps.push({ kind: 'extra', chapter_id: e.chapter_id, amount: e.amount });
  }
  if (without.need > 0) {
    steps.push({
      kind: 'extra',
      chapter_id: null,
      amount: round2(without.need),
      utilities: without.utilities,
    });
  }
  return steps;
}

export function nextHeadline(
  rows: { need: number; budget: number | null; difference: number | null }[],
  without: { need: number },
  plan: FcNextPlan,
): NextHeadline {
  let need = without.need;
  let budget = 0;
  let short = without.need;
  let surplus = 0;
  for (const r of rows) {
    need += r.need;
    if (r.budget === null) {
      short += r.need;
      continue;
    }
    budget += r.budget;
    const d = r.difference ?? 0;
    if (d < 0) short -= d;
    else surplus += d;
  }
  const extra = round2(plan.extra + without.need);
  return {
    status: extra > 0 ? 'short' : 'ok',
    need: round2(need),
    budget: round2(budget),
    short: round2(short),
    surplus: round2(surplus),
    moves: round2(plan.moves.reduce((s, m) => s + m.amount, 0)),
    extra,
  };
}
