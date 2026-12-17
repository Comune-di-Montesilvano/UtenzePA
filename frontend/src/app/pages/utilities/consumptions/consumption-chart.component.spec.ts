import {ConsumptionChartComponent} from './consumption-chart.component';
import {MonthlyPoint} from './consumption.model';

// Mesi consecutivi da `from` (AAAA-MM), a 1 di consumo.
const months = (from: string, n: number): MonthlyPoint[] => {
  const [y, m] = from.split('-').map(Number);
  return Array.from({length: n}, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    return {month, actual: 1, covered_days: 30, days: 30, estimated: 0};
  });
};

const labels = (from: string, n: number) => {
  const c = new ConsumptionChartComponent();
  c.points = months(from, n);
  return c.bars.map((b, i) => [i, b.label] as const).filter(([, l]) => l !== null);
};

describe('ConsumptionChartComponent: etichette dell\'asse', () => {
  it('primo mese a dicembre: niente etichetta, gennaio con l\'anno', () => {
    expect(labels('2024-12', 8)).toEqual([[1, 'gen 25'], [4, 'apr'], [7, 'lug']]);
  });

  it('primo mese lontano da gennaio: con l\'anno, i trimestri a distanza', () => {
    expect(labels('2024-09', 9)).toEqual([[0, 'set 24'], [4, 'gen 25'], [7, 'apr']]);
  });

  it('mai due etichette a meno di 3 barre', () => {
    const l = labels('2024-03', 14);
    expect(l[0]).toEqual([0, 'mar 24']);
    for (let k = 1; k < l.length; k++) expect(l[k][0] - l[k - 1][0]).toBeGreaterThanOrEqual(3);
  });
});

describe('ConsumptionChartComponent: viste aggregate', () => {
  it('evidenzia i mesi del periodo scelto', () => {
    const c = new ConsumptionChartComponent();
    c.points = months('2026-01', 6);
    expect(c.highlightRect()).toBeNull();
    c.highlight = {from: '2026-02-10', to: '2026-03-31'};
    expect(c.highlightRect()).toEqual({x: 20, width: 40});
  });

  it('nel tooltip i contatori coperti del mese, se ci sono', () => {
    const c = new ConsumptionChartComponent();
    c.points = [{...months('2026-01', 1)[0], meters_total: 5, meters_covered: 4} as MonthlyPoint];
    expect(c.bars[0].title).toContain('4/5 contatori coperti');
  });
});
