import fc from 'fast-check';
import { toDay } from '@apis/utility-consumptions/consumption-calculator';
import { consumptionTrend, TREND_MAX, TREND_MIN } from './consumption-price';

const TODAY = toDay('2026-06-15');
const day = fc.integer({ min: toDay('2025-01-01'), max: toDay('2026-12-31') });

describe('consumption-price (proprietà)', () => {
  it("l'andamento dei consumi resta sempre tra TREND_MIN e TREND_MAX", () => {
    const daily = fc
      .array(fc.tuple(day, fc.double({ min: 0, max: 10_000, noNaN: true })), { maxLength: 200 })
      .map((entries) => new Map(entries));
    fc.assert(
      fc.property(fc.array(daily, { maxLength: 3 }), (dailies) => {
        const trend = consumptionTrend(dailies, TODAY);
        expect(trend).toBeGreaterThanOrEqual(TREND_MIN);
        expect(trend).toBeLessThanOrEqual(TREND_MAX);
      }),
    );
  });
});
