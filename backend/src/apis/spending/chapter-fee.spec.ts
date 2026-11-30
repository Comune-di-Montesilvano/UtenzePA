import { toDay } from '@apis/utility-consumptions/consumption-calculator';
import { chapterFee, FEE_ENDED_DAYS, FEE_WINDOW_DAYS, type FeeShare } from './chapter-fee';

const TODAY = toDay('2026-11-30');
const share = (invoice_date: string, amount: number, fiscal_year = 2026): FeeShare => ({
  amount,
  fiscal_year,
  invoice_date,
});
// Canone mensile da 1000 €, fatture da dicembre 2025 a novembre 2026.
const monthly: FeeShare[] = [
  share('2025-12-05', 1000, 2025),
  ...Array.from({ length: 11 }, (_, i) => share(`2026-${String(i + 1).padStart(2, '0')}-05`, 1000)),
];

describe('chapterFee', () => {
  it('fatturato = quote dell’esercizio, annuo = fatture degli ultimi 365 giorni', () => {
    const f = chapterFee(monthly, undefined, TODAY, 2026);
    expect(f.billed).toBe(11000);
    expect(f.annual).toBe(12000);
    expect(f.manual).toBe(false);
    expect(f.ended).toBe(false);
    expect(f.expected).toBe(1000);
    expect(f.next).toBe(12000);
    expect(f.has_fee).toBe(true);
  });

  it('una fattura di 366 giorni fa non entra nell’annuo', () => {
    const old = share('2025-11-29', 5000, 2025);
    expect(TODAY - toDay(old.invoice_date)).toBe(FEE_WINDOW_DAYS + 1);
    expect(chapterFee([...monthly, old], undefined, TODAY, 2026).annual).toBe(12000);
  });

  it('il canone a mano vince sulle fatture', () => {
    const f = chapterFee(monthly, { fee_annual: 15000, fee_increase_pct: null }, TODAY, 2026);
    expect(f.annual).toBe(15000);
    expect(f.manual).toBe(true);
    expect(f.expected).toBe(4000);
  });

  it('nessuna fattura da oltre 120 giorni e niente a mano: canone finito', () => {
    const last = share('2026-08-01', 1000);
    expect(TODAY - toDay(last.invoice_date)).toBeGreaterThan(FEE_ENDED_DAYS);
    const f = chapterFee([last], undefined, TODAY, 2026);
    expect(f.ended).toBe(true);
    expect(f.expected).toBe(0);
    expect(f.next).toBe(0);
    expect(f.has_fee).toBe(true);
  });

  it('a mano con fatture vecchie: non finito', () => {
    const f = chapterFee(
      [share('2026-03-01', 1000)],
      { fee_annual: 12000, fee_increase_pct: null },
      TODAY,
      2026,
    );
    expect(f.ended).toBe(false);
    expect(f.expected).toBe(11000);
  });

  it('aumento del canone sull’anno dopo', () => {
    const f = chapterFee(monthly, { fee_annual: null, fee_increase_pct: 35 }, TODAY, 2026);
    expect(f.next).toBeCloseTo(16200, 2);
    expect(f.increase_pct).toBe(35);
  });

  it('previsto mai negativo', () => {
    const f = chapterFee(monthly, { fee_annual: 5000, fee_increase_pct: null }, TODAY, 2026);
    expect(f.expected).toBe(0);
  });

  it('niente quote e niente a mano: nessun canone', () => {
    const f = chapterFee([], undefined, TODAY, 2026);
    expect(f.has_fee).toBe(false);
    expect(f.expected).toBe(0);
    expect(f.next).toBe(0);
  });
});
