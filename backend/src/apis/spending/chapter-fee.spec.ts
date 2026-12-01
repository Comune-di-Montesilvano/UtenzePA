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

  it('fatture mensili e finestra che ne prende 11: annuo = esercizio precedente intero', () => {
    const shares = [
      ...Array.from({ length: 12 }, (_, i) =>
        share(`2025-${String(i + 1).padStart(2, '0')}-20`, 1000, 2025),
      ),
      ...Array.from({ length: 10 }, (_, i) =>
        share(`2026-${String(i + 2).padStart(2, '0')}-20`, 1000),
      ),
    ];
    const f = chapterFee(shares, undefined, TODAY, 2026);
    expect(f.annual).toBe(12000);
    expect(f.expected).toBe(2000);
  });

  it('canone stagionale (fatture da febbraio a giugno ogni anno): non finito', () => {
    const months = ['02', '03', '04', '05', '06'];
    const shares = [
      ...months.map((m) => share(`2025-${m}-05`, 49000, 2025)),
      ...months.map((m) => share(`2026-${m}-05`, 49000)),
    ];
    const f = chapterFee(shares, undefined, TODAY, 2026);
    expect(f.ended).toBe(false);
    expect(f.annual).toBe(245000);
    expect(f.expected).toBe(0);
    expect(f.next).toBe(245000);
  });

  it('fatture anche un anno fa nello stesso periodo, ora niente da 120 giorni: finito', () => {
    const shares = [
      ...Array.from({ length: 12 }, (_, i) =>
        share(`2025-${String(i + 1).padStart(2, '0')}-05`, 1000, 2025),
      ),
      ...['01', '02', '03', '04', '05', '06', '07'].map((m) => share(`2026-${m}-05`, 1000)),
    ];
    expect(chapterFee(shares, undefined, TODAY, 2026).ended).toBe(true);
  });

  it('nessuna fattura nell’ultimo anno: finito anche se un anno fa c’era lo stesso vuoto', () => {
    const f = chapterFee([share('2025-01-10', 2000, 2025)], undefined, TODAY, 2026);
    expect(f.ended).toBe(true);
    expect(f.next).toBe(0);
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

  it('canone a mano 0: finito (utenze di nuovo stimate), ma resta un canone da mostrare', () => {
    const f = chapterFee(monthly, { fee_annual: 0, fee_increase_pct: null }, TODAY, 2026);
    expect(f.ended).toBe(true);
    expect(f.expected).toBe(0);
    expect(f.next).toBe(0);
    expect(f.has_fee).toBe(true);
    expect(chapterFee([], { fee_annual: 0, fee_increase_pct: null }, TODAY, 2026).has_fee).toBe(
      true,
    );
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
