import { ImportIssueType } from './enum/import-issue-type.enum';
import { InvoiceMatcher } from './invoice-matcher.service';
import * as q from './invoice-matcher.queries';
import type { ExtractedInvoice, ExtractedLine } from './pattern/pattern-rules';

type Handler = (params: unknown[]) => unknown[];

jest.mock('./invoice-matcher.queries');
const mq = jest.mocked(q);

// Letture del matcher simulate per nome (m_…), con i parametri nell'ordine di sempre;
// `query` registra le chiamate. Le query vere sono provate in invoice-matcher.int-spec.ts.
function fakeDb(handlers: Record<string, Handler>) {
  const query = jest.fn(
    async (marker: string, params: unknown[]) => handlers[marker]?.(params) ?? [],
  );
  const first = async (marker: string, params: unknown[]) =>
    ((await query(marker, params)) as never[])[0] ?? null;
  mq.utilityByCode.mockImplementation((_m, normalized, code, supplierId) =>
    first('m_utility', [normalized, code, supplierId, normalized]),
  );
  mq.utilitiesOfContractRef.mockImplementation(
    (_m, supplierId, ref) => query('m_contract_ref', [supplierId, ref, ref]) as never,
  );
  mq.contractOfUtility.mockImplementation((_m, utilityId, supplierId, day) =>
    first('m_contract', [utilityId, supplierId, day, day]),
  );
  mq.headerContracts.mockImplementation(
    (_m, supplierId, cig, ref) => query('m_header_contract', [supplierId, cig, ref, ref]) as never,
  );
  mq.hasCommitment.mockImplementation(
    async (_m, contractId, year) =>
      (await query('m_contract_commitment', [contractId, year])).length > 0,
  );
  mq.supplierNames.mockImplementation((_m, supplierId) => first('m_supplier', [supplierId]));
  mq.invoiceByNumber.mockImplementation((_m, supplierId, number, date) =>
    first('m_invoice', [supplierId, number, date]),
  );
  mq.invoicesOfDay.mockImplementation(
    (_m, supplierId, date) => query('m_invoice_candidates', [supplierId, date]) as never,
  );
  mq.invoicesBySdi.mockImplementation(
    (_m, supplierId, sdi) => query('m_invoice_by_sdi', [supplierId, sdi]) as never,
  );
  mq.supplyEventsOf.mockImplementation(async (_m, utilityIds) => {
    const byUtility = new Map<number, never[]>();
    for (const e of (await query('m_supply_events', [utilityIds])) as never[]) {
      const id = (e as { utility_id_fk: number }).utility_id_fk;
      byUtility.set(id, [...(byUtility.get(id) ?? []), e]);
    }
    return byUtility;
  });
  return { query };
}

const line = (over: Partial<ExtractedLine> = {}): ExtractedLine => ({
  utility: 'IT001E00000001',
  periodStart: '2026-06-01',
  periodEnd: '2026-06-30',
  amount: 10,
  description: 'Materia energia',
  consumption: null,
  consumptionF1: null,
  consumptionF2: null,
  consumptionF3: null,
  unit: null,
  meter: null,
  estimated: false,
  readings: [],
  readingCells: null,
  ...over,
});

const invoice = (over: Partial<ExtractedInvoice> = {}): ExtractedInvoice => ({
  supplierVat: '01234567897',
  supplierName: 'Energia Prova S.p.A.',
  number: 'EP 7/26',
  date: '2026-07-10',
  documentType: 'TD01',
  total: 20,
  netAmount: null,
  cig: null,
  contractRef: null,
  lines: [line(), line({ amount: 10 })],
  ...over,
});

const UTILITIES: Record<string, { id: number; budget_chapter_code_fk: number | null }> = {
  IT001E00000001: { id: 812, budget_chapter_code_fk: 30 },
  '00123456789012': { id: 900, budget_chapter_code_fk: 30 },
  IT001E00000002: { id: 813, budget_chapter_code_fk: 30 },
};

const baseHandlers = (): Record<string, Handler> => ({
  m_utility: ([code]) => (UTILITIES[code as string] ? [UTILITIES[code as string]] : []),
  m_contract: ([utilityId]) =>
    utilityId === 813
      ? [{ id: 6, cig_contract: 'ZZ00000000' }]
      : [{ id: 5, cig_contract: 'AB12345678' }],
  m_contract_commitment: () => [{ id: 70 }],
  m_supplier: () => [{ company_name: 'ENERGIA PROVA SPA', last_name: null, first_name: null }],
  m_invoice: () => [],
});

const matcher = (handlers: Record<string, Handler>) =>
  new InvoiceMatcher(fakeDb(handlers) as never);

describe('InvoiceMatcher', () => {
  it('POD trovato: utenza, contratto in vigore e impegno sulle righe', async () => {
    const result = await matcher(baseHandlers()).match(invoice(), 46);
    expect(result.lines[0]).toEqual(
      expect.objectContaining({
        utility_id_fk: 812,
        contract_id: 5,
        supply_code: 'IT001E00000001',
      }),
    );
    expect(result.contratto_id_fk).toBe(5);
    expect(result.issues).toEqual([]);
    expect(result.existingInvoiceId).toBeNull();
  });

  it('PDR di 13 cifre: trovato normalizzato a 14', async () => {
    const result = await matcher(baseHandlers()).match(
      invoice({ lines: [line({ utility: '0123456789012' })] }),
      46,
    );
    expect(result.lines[0].utility_id_fk).toBe(900);
  });

  it('codice sconosciuto: riga senza utenza e segnalazione', async () => {
    const result = await matcher(baseHandlers()).match(
      invoice({ lines: [line({ utility: 'IT999E99999999' })] }),
      46,
    );
    expect(result.lines[0].utility_id_fk).toBeNull();
    expect(result.issues).toEqual([
      expect.objectContaining({
        type: ImportIssueType.UNKNOWN_UTILITY,
        lineIndex: 0,
        detail: expect.stringContaining('IT999E99999999'),
      }),
    ]);
  });

  it('riga senza codice in una fattura con una sola utenza: la eredita (Indennizzo)', async () => {
    const result = await matcher(baseHandlers()).match(
      invoice({
        lines: [
          line(),
          line({ utility: null, periodStart: null, periodEnd: null, description: 'Indennizzo' }),
        ],
      }),
      46,
    );
    expect(result.lines[1]).toEqual(
      expect.objectContaining({ utility_id_fk: 812, contract_id: 5 }),
    );
  });

  it('CIG diverso da quello del contratto: segnalazione', async () => {
    const result = await matcher(baseHandlers()).match(invoice({ cig: 'CD87654321' }), 46);
    expect(result.issues).toEqual([
      expect.objectContaining({
        type: ImportIssueType.CIG_MISMATCH,
        detail: expect.stringMatching(
          /^CIG CD87654321 della fattura su nessun contratto.*CIG AB12345678/,
        ),
      }),
    ]);
  });

  it('righe su due contratti: contratto di testata vuoto e segnalazione', async () => {
    const result = await matcher(baseHandlers()).match(
      invoice({ lines: [line(), line({ utility: 'IT001E00000002' })] }),
      46,
    );
    expect(result.contratto_id_fk).toBeNull();
    expect(result.issues.map((i) => i.type)).toEqual([ImportIssueType.MIXED_CONTRACTS]);
  });

  it('interessi di mora e indennizzi datati alla fattura: contratto delle altre righe della utenza', async () => {
    // Consumi sul contratto chiuso a giugno, fattura emessa a ottobre quando
    // l'utenza è già sul contratto nuovo: la mora del giorno della fattura e
    // l'indennizzo senza periodo non spostano la fattura sul nuovo.
    const handlers = baseHandlers();
    handlers.m_contract = ([, , day]) =>
      (day as string) <= '2026-06-30'
        ? [{ id: 5, cig_contract: null }]
        : [{ id: 7, cig_contract: null }];
    const result = await matcher(handlers).match(
      invoice({
        date: '2026-10-06',
        lines: [
          line({ periodStart: '2026-03-01', periodEnd: '2026-06-30' }),
          line({
            periodStart: '2026-10-06',
            periodEnd: '2026-10-06',
            description: 'Interessi di mora',
          }),
          line({ periodStart: null, periodEnd: null, description: 'Indennizzo' }),
        ],
      }),
      46,
    );
    expect(result.lines.map((l) => l.contract_id)).toEqual([5, 5, 5]);
    expect(result.contratto_id_fk).toBe(5);
    expect(result.issues.map((i) => i.type)).not.toContain(ImportIssueType.MIXED_CONTRACTS);
  });

  it('utenza con sole righe di un giorno: contratto in vigore in quel giorno', async () => {
    const handlers = baseHandlers();
    handlers.m_contract = ([, , day]) =>
      (day as string) <= '2026-06-30'
        ? [{ id: 5, cig_contract: null }]
        : [{ id: 7, cig_contract: null }];
    const result = await matcher(handlers).match(
      invoice({
        date: '2026-10-06',
        lines: [line({ periodStart: '2026-10-06', periodEnd: '2026-10-06' })],
      }),
      46,
    );
    expect(result.lines[0].contract_id).toBe(7);
  });

  it('contratto senza impegni nell’esercizio: una segnalazione per fattura, non per riga', async () => {
    const result = await matcher({ ...baseHandlers(), m_contract_commitment: () => [] }).match(
      invoice(),
      46,
    );
    expect(result.issues).toEqual([
      expect.objectContaining({
        type: ImportIssueType.MISSING_COMMITMENT,
        lineIndex: null,
        detail: expect.stringContaining('esercizio 2026'),
      }),
    ]);
    expect(result.issues[0].detail).toContain('tab Impegni');
    expect(result.issues[0].detail).not.toContain('della riga');
  });

  it('ragione sociale con forma societaria scritta diversamente: nessuna segnalazione', async () => {
    const same = await matcher(baseHandlers()).match(
      invoice({ supplierName: 'Energia Prova S.p.A.' }),
      46,
    );
    expect(same.issues).toEqual([]);
    const sole = await matcher(baseHandlers()).match(
      invoice({ supplierName: 'ENERGIA PROVA S.P.A. con socio unico' }),
      46,
    );
    expect(sole.issues).toEqual([]);
    const other = await matcher(baseHandlers()).match(
      invoice({ supplierName: 'Altra Energia Srl' }),
      46,
    );
    expect(other.issues.map((i) => i.type)).toEqual([ImportIssueType.SUPPLIER_NAME_MISMATCH]);
  });

  it('fattura già presente (fornitore, numero, data): id da arricchire', async () => {
    const result = await matcher({ ...baseHandlers(), m_invoice: () => [{ id: 321 }] }).match(
      invoice(),
      46,
    );
    expect(result.existingInvoiceId).toBe(321);
  });

  it('fattura creata dalla contabilità viene trovata da fornitore + numero + data e arricchita', async () => {
    const result = await matcher({
      ...baseHandlers(),
      m_invoice_candidates: () => [
        { id: 401, invoice_id: 'EP7-26' },
        { id: 402, invoice_id: 'EP 8/26' },
      ],
    }).match(invoice(), 46);
    expect(result.existingInvoiceId).toBe(401);
  });

  it('fattura della contabilità con data diversa: trovata da IdentificativoSdI + numero', async () => {
    const result = await matcher({
      ...baseHandlers(),
      m_invoice_by_sdi: (params) =>
        params[1] === '99000000001'
          ? [
              { id: 501, invoice_id: 'EP 6/26' },
              { id: 502, invoice_id: 'EP7-26' },
            ]
          : [],
    }).match(invoice(), 46, '99000000001');
    // Lotto SDI: più fatture con lo stesso identificativo, vale il numero.
    expect(result.existingInvoiceId).toBe(502);
  });

  it('utenza dal riferimento contratto se mappa una sola utenza', async () => {
    const result = await matcher({
      ...baseHandlers(),
      m_contract_ref: () => [UTILITIES.IT001E00000001],
    }).match(invoice({ contractRef: 'ORD-1', lines: [line({ utility: null })] }), 46);
    expect(result.lines[0].utility_id_fk).toBe(812);
  });
});

describe('InvoiceMatcher: righe senza utenza', () => {
  const canone = (over: Partial<ExtractedInvoice> = {}) =>
    invoice({
      cig: ' 7334657E6B',
      lines: [line({ utility: null, amount: 100 }), line({ utility: null, amount: 5 })],
      ...over,
    });

  it("contratto dal CIG della fattura, in testata e sulle righe, con l'unico impegno dell'esercizio", async () => {
    const db = fakeDb({
      ...baseHandlers(),
      m_header_contract: () => [{ id: 10, cig_contract: '7334657E6B' }],
    });
    const result = await new InvoiceMatcher(db as never).match(canone(), 46);
    expect(result.contratto_id_fk).toBe(10);
    expect(result.lines.map((l) => [l.utility_id_fk, l.contract_id])).toEqual([
      [null, 10],
      [null, 10],
    ]);
    expect(result.issues).toEqual([]);
    const headerCalls = db.query.mock.calls.filter(([sql]) => sql.includes('m_header_contract'));
    expect(headerCalls).toHaveLength(1);
    expect(headerCalls[0][1]).toEqual([46, '7334657E6B', null, null]);
  });

  it('righe senza utenza: segnalazione solo se il contratto non ha impegni nell’esercizio', async () => {
    for (const [rows, issues] of [
      [[], 1],
      [[{ id: 71 }], 0],
    ] as const) {
      const result = await matcher({
        ...baseHandlers(),
        m_header_contract: () => [{ id: 10, cig_contract: '7334657E6B' }],
        m_contract_commitment: () => [...rows],
      }).match(canone(), 46);
      expect(
        result.issues.filter((i) => i.type === ImportIssueType.MISSING_COMMITMENT),
      ).toHaveLength(issues);
    }
  });

  it('esercizio dell’impegno = competenza della fattura (periodo complessivo delle righe)', async () => {
    const db = fakeDb(baseHandlers());
    await new InvoiceMatcher(db as never).match(
      invoice({
        lines: [
          line({ periodStart: '2025-12-15', periodEnd: '2025-12-31' }),
          line({ periodStart: '2026-01-01', periodEnd: '2026-01-15' }),
        ],
      }),
      46,
    );
    const calls = db.query.mock.calls.filter(([sql]) => sql.includes('m_contract_commitment'));
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toEqual([5, 2025]);
  });

  it('CIG di più contratti o di nessuno: fattura senza contratto', async () => {
    for (const rows of [[], [{ id: 10 }, { id: 11 }]]) {
      const result = await matcher({ ...baseHandlers(), m_header_contract: () => rows }).match(
        canone(),
        46,
      );
      expect(result.contratto_id_fk).toBeNull();
      expect(result.lines[0].contract_id).toBeNull();
    }
  });

  it('senza CIG né riferimento ordine: nessuna ricerca del contratto', async () => {
    const db = fakeDb(baseHandlers());
    await new InvoiceMatcher(db as never).match(canone({ cig: null }), 46);
    expect(db.query.mock.calls.some(([sql]) => sql.includes('m_header_contract'))).toBe(false);
  });
});

describe('InvoiceMatcher: codice cliente del fornitore', () => {
  it('il codice cliente vale solo per le utenze con un contratto dello stesso fornitore', async () => {
    // Il vincolo sul contratto del fornitore è provato in invoice-matcher.int-spec.ts.
    const db = fakeDb({});
    await new InvoiceMatcher(db as never).match(
      invoice({ lines: [line({ utility: '1234567' })] }),
      46,
    );
    const call = db.query.mock.calls.find((c) => c[0] === 'm_utility') as unknown[];
    expect(call[1]).toEqual(['1234567', '1234567', 46, '1234567']);
  });
});

describe('InvoiceMatcher: matricola del contatore', () => {
  const withMeter = (meter: string | null) => ({
    ...baseHandlers(),
    m_utility: ([code]: unknown[]) =>
      UTILITIES[code as string] ? [{ ...UTILITIES[code as string], meter_number: meter }] : [],
  });
  const withInvoiceMeter = (meter: string) =>
    invoice({ lines: [line({ meter }), line({ meter, amount: 10 })] });

  it('utenza senza matricola: da completare con quella della fattura', async () => {
    const result = await matcher(withMeter(null)).match(withInvoiceMeter('000000000000283767'), 46);
    expect(result.meterFills).toEqual([
      { utilityId: 812, meter: '000000000000283767', previous: null },
    ]);
    expect(result.blocking).toEqual([]);
  });

  it('stessa matricola con zeri iniziali diversi: nessuna differenza', async () => {
    const result = await matcher(withMeter('283767')).match(
      withInvoiceMeter('000000000000283767'),
      46,
    );
    expect(result.meterFills).toEqual([]);
    expect(result.blocking).toEqual([]);
  });

  it('matricola diversa: vale quella della fattura, nessun blocco', async () => {
    const result = await matcher(withMeter('000000000000003983')).match(
      withInvoiceMeter('000000000000285039'),
      46,
    );
    expect(result.blocking).toEqual([]);
    expect(result.meterFills).toEqual([
      { utilityId: 812, meter: '000000000000285039', previous: '000000000000003983' },
    ]);
  });

  it("matricola già di un'altra utenza: non scritta, segnalata", async () => {
    mq.meterOwner.mockResolvedValueOnce({ id: 900, utility_id: 'IT-ALTRA' });
    const result = await matcher(withMeter('3983')).match(withInvoiceMeter('285039'), 46);
    expect(mq.meterOwner.mock.lastCall?.slice(1)).toEqual(['285039', 812]);
    expect(result.meterFills).toEqual([]);
    expect(result.blocking).toEqual([]);
    expect(result.issues).toEqual([
      expect.objectContaining({
        type: 'METER_CONFLICT',
        utilityId: 812,
        value: '285039',
        detail: expect.stringContaining('IT-ALTRA'),
      }),
    ]);
  });

  it('fattura senza matricola: nessun controllo', async () => {
    const result = await matcher(withMeter('123')).match(invoice(), 46);
    expect(result.blocking).toEqual([]);
    expect(result.meterFills).toEqual([]);
  });
});

describe('InvoiceMatcher: utenza cessata o volturata', () => {
  const event = (type: string, effective_on: string) => ({
    utility_id_fk: 812,
    id: 1,
    type,
    third_party_id_fk: type === 'TRANSFER' ? 40 : null,
    requested_on: effective_on,
    effective_on,
    date_unknown: false,
    cancelled_on: null,
    deleted: false,
    utilizer_grant_id_fk: null,
    create_date: '2024-01-01',
  });
  const withEvents = (events: unknown[]) => ({ ...baseHandlers(), m_supply_events: () => events });

  it('volturata due anni prima: una segnalazione per utenza col periodo delle righe', async () => {
    const result = await matcher(withEvents([event('TRANSFER', '2024-11-19')])).match(
      invoice({
        lines: [
          line({ periodStart: '2026-06-01', periodEnd: '2026-06-30' }),
          line({ periodStart: '2026-05-01', periodEnd: '2026-05-31' }),
        ],
      }),
      46,
    );
    expect(result.issues).toEqual([
      {
        type: ImportIssueType.UTILITY_NOT_ACTIVE,
        lineIndex: 0,
        utilityId: 812,
        detail:
          'Utenza IT001E00000001 cessata o volturata: righe dal 01/05/2026 al 30/06/2026 fuori dai periodi a carico del Comune',
      },
    ]);
  });

  it('bolletta di chiusura entro 30 giorni dalla cessazione: nessuna segnalazione', async () => {
    const result = await matcher(withEvents([event('CESSATION', '2026-06-10')])).match(
      invoice(),
      46,
    );
    expect(result.issues).toEqual([]);
  });

  it('cessata da mesi: segnalata', async () => {
    const result = await matcher(withEvents([event('CESSATION', '2026-01-31')])).match(
      invoice(),
      46,
    );
    expect(result.issues.map((i) => i.type)).toEqual([ImportIssueType.UTILITY_NOT_ACTIVE]);
  });
});
