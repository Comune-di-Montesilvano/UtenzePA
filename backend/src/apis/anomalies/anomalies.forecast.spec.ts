import type { ChapterYearSummary } from '@apis/spending/chapter-year';
import { type ChapterAnomaly, forecastAnomalies } from './anomalies.service';

const label = (b: Record<string, unknown>): ChapterAnomaly =>
  ({ id: Number(b.id), label: `cap ${String(b.id)}` }) as unknown as ChapterAnomaly;
const summary = (id: number, remaining: number, available: number): ChapterYearSummary =>
  ({ budget_chapter_id: id, remaining, available }) as unknown as ChapterYearSummary;

describe('forecastAnomalies', () => {
  const rows = (hasFee: number) => [
    { chapter_id: 1, hard_type: 'LIGHT', expected: 1000, coverage: 1, has_fee: 0 },
    { chapter_id: 2, hard_type: 'LIGHT', expected: 1000, coverage: 1, has_fee: hasFee },
  ];
  const sums = [summary(1, 0, 0), summary(2, 5000, 0)];

  it('un capitolo senza canone che avanza cede l’impegno in eccesso', () => {
    const { short } = forecastAnomalies(rows(0), sums, label);
    expect(short.find((s) => s.id === 1)?.action).toBe('move');
  });

  it('un capitolo con canone non riduce i suoi impegni: variazione', () => {
    const { short, variation } = forecastAnomalies(rows(1), sums, label);
    expect(short.find((s) => s.id === 1)?.action).toBe('variation');
    expect(variation.map((v) => v.id)).toEqual([1]);
  });
});
