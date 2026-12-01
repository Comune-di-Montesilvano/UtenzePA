import { toDay } from '@apis/utility-consumptions/consumption-calculator';
import {
  chapterFee,
  contractFees,
  FEE_ENDED_DAYS,
  FEE_WINDOW_DAYS,
  type ContractFeeShare,
  type FeeShare,
} from './chapter-fee';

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

describe('contractFees', () => {
  // Contratto 10: canone su due capitoli (7 da 1000 €/mese, 8 da 500 €/mese).
  const on = (chapter_id: number, contract_id: number, list: FeeShare[]): ContractFeeShare[] =>
    list.map((x) => ({ ...x, chapter_id, contract_id }));
  const half = monthly.map((x) => ({ ...x, amount: 500 }));
  const shares = [...on(7, 10, monthly), ...on(8, 10, half)];

  it('dalle fatture: ogni capitolo il suo annuo, aumento del contratto su tutti', () => {
    const { byChapter, byContract } = contractFees(
      shares,
      new Map([[10, { fee_annual: null, fee_increase_pct: 35 }]]),
      TODAY,
      2026,
    );
    expect(byChapter.get(7)).toMatchObject({
      annual: 12000,
      billed: 11000,
      expected: 1000,
      next: 16200,
      increase_pct: 35,
    });
    expect(byChapter.get(8)).toMatchObject({
      annual: 6000,
      expected: 500,
      next: 8100,
      increase_pct: 35,
    });
    expect(byContract.get(10)).toMatchObject({
      annual: 18000,
      ended: false,
      manual: false,
      chapter_ids: [7, 8],
    });
  });

  it('canone a mano del contratto diviso tra i capitoli in proporzione alle fatture', () => {
    const { byChapter } = contractFees(
      shares,
      new Map([[10, { fee_annual: 27000, fee_increase_pct: null }]]),
      TODAY,
      2026,
    );
    expect(byChapter.get(7)).toMatchObject({ annual: 18000, manual: true, expected: 7000 });
    expect(byChapter.get(8)).toMatchObject({ annual: 9000, manual: true, expected: 3500 });
  });

  it('contratto finito: tutti i suoi capitoli finiti, anche se uno ha fatture recenti di un altro contratto', () => {
    const old = [share('2026-05-05', 1000)];
    const { byChapter, byContract } = contractFees(
      [...on(7, 10, old), ...on(7, 11, monthly)],
      new Map(),
      TODAY,
      2026,
    );
    expect(byContract.get(10)?.ended).toBe(true);
    expect(byContract.get(11)?.ended).toBe(false);
    // Capitolo 7: canone attivo (contratto 11), il fatturato del 10 resta.
    expect(byChapter.get(7)).toMatchObject({ ended: false, billed: 12000, annual: 12000 });
  });

  it('canone a mano 0 sul contratto: finito ovunque', () => {
    const { byChapter } = contractFees(
      shares,
      new Map([[10, { fee_annual: 0, fee_increase_pct: null }]]),
      TODAY,
      2026,
    );
    expect(byChapter.get(7)?.ended).toBe(true);
    expect(byChapter.get(8)?.ended).toBe(true);
    expect(byChapter.get(7)?.expected).toBe(0);
  });

  it('contratto con canone a mano ma senza fatture: nessun capitolo, solo il contratto', () => {
    const { byChapter, byContract } = contractFees(
      [],
      new Map([[12, { fee_annual: 5000, fee_increase_pct: null }]]),
      TODAY,
      2026,
    );
    expect(byChapter.size).toBe(0);
    expect(byContract.get(12)).toMatchObject({ annual: 5000, manual: true, chapter_ids: [] });
  });
});
