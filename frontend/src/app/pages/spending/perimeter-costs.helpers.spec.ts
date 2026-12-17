import {coverageWarning, last12Months, spendPoints, typeLabel, yearPeriod} from './perimeter-costs.helpers';

describe('perimeter-costs helpers', () => {
  it('last12Months: da domani di un anno fa a oggi', () => {
    expect(last12Months(new Date(2026, 11, 17))).toEqual({from: '2025-12-18', to: '2026-12-17'});
  });

  it('yearPeriod: anno solare', () => {
    expect(yearPeriod(2025)).toEqual({from: '2025-01-01', to: '2025-12-31'});
  });

  it('spendPoints: la spesa al posto del consumo, senza fasce né stime', () => {
    expect(spendPoints([{
      month: '2026-01', spend: 10, actual: 99, covered_days: 5, days: 31, estimated: 7,
      bands: {F1: 1}, estimated_bands: {F1: 1},
    }])).toEqual([{month: '2026-01', actual: 10, covered_days: 31, days: 31, estimated: 0}]);
  });

  it('typeLabel: nomi italiani dei tipi', () => {
    expect(typeLabel('LIGHT')).toBe('Luce');
    expect(typeLabel('WATER')).toBe('Acqua');
    expect(typeLabel('GAS')).toBe('Gas');
    expect(typeLabel('INTERNET')).toBe('Connettività');
    expect(typeLabel('OTHER')).toBe('Altro');
  });

  it('coverageWarning: sotto il 60%', () => {
    expect(coverageWarning(0.59)).toBe(true);
    expect(coverageWarning(0.6)).toBe(false);
    expect(coverageWarning(null)).toBe(false);
  });
});
