import { InvoiceLine } from '@apis/invoices/entity/invoice-line.entity';
import { UtilityConsumption } from '@apis/utility-consumptions/entity/utility-consumption.entity';
import {
  ConsumptionKind,
  ConsumptionSource,
} from '@apis/utility-consumptions/enum/consumption-kind.enum';
import { ConsumptionLinker } from './consumption-linker.service';
import { ImportIssueType } from './enum/import-issue-type.enum';
import * as q from './consumption-linker.queries';

jest.mock('./consumption-linker.queries');
const mq = jest.mocked(q);

type Handler = (params: unknown[]) => unknown[];

const line = (id: number, over: Partial<InvoiceLine> = {}) =>
  ({
    id,
    invoice_id_fk: 500,
    utility_id_fk: 812,
    period_start: '2026-06-01',
    period_end: '2026-06-30',
    consumption: 100,
    consumption_id_fk: null,
    ...over,
  }) as InvoiceLine;

// Letture simulate per nome (c_…), con i parametri nell'ordine di sempre; `query`
// registra le chiamate. Le query vere sono provate in consumption-linker.int-spec.ts.
function fakeManager(lines: InvoiceLine[], handlers: Record<string, Handler> = {}) {
  const query = jest.fn(
    async (marker: string, params: unknown[]) => handlers[marker]?.(params) ?? [],
  );
  const first = async (marker: string, params: unknown[]) =>
    ((await query(marker, params)) as never[])[0] ?? null;
  mq.owned.mockImplementation((_m, ids) => query('c_owned', [ids]) as never);
  mq.adoptable.mockImplementation(async (_m, utilityId, start, end) => {
    const row = (await first('c_adopt', [utilityId, start, end])) as { id: number } | null;
    return row ? row.id : null;
  });
  mq.covering.mockImplementation((_m, utilityId, start, end, exclude) =>
    first('c_overlap', [utilityId, end, start, exclude]),
  );
  mq.sharable.mockImplementation((_m, utilityId, start, end, invoiceId) =>
    first('c_shared', [utilityId, start, end, invoiceId]),
  );
  mq.coveredIssues.mockImplementation((_m) => query('c_covered_issues', []) as never);
  mq.readingOn.mockImplementation((_m, utilityId, date) => first('c_reading', [utilityId, date]));
  mq.previousReading.mockImplementation((_m, utilityId, date) =>
    first('c_prev_reading', [utilityId, date]),
  );
  mq.ownReadings.mockImplementation(
    (_m, invoiceId) => query('c_own_readings', [invoiceId]) as never,
  );
  mq.linkedToLines.mockImplementation((_m, invoiceId) => query('c_linked', [invoiceId]) as never);
  return {
    find: jest.fn(async () => lines),
    delete: jest.fn(),
    query,
    save: jest.fn(async (_e: unknown, data: object) => ({ id: 900, ...data })),
    update: jest.fn(),
  };
}

describe('ConsumptionLinker.link', () => {
  const linker = new ConsumptionLinker();

  it('due righe stessa utenza e periodo: una rilevazione col consumo sommato', async () => {
    const manager = fakeManager([line(1, { consumption: 100 }), line(2, { consumption: 42.5 })]);
    const result = await linker.link(manager as never, 500, 7, []);
    expect(manager.save).toHaveBeenCalledWith(
      UtilityConsumption,
      expect.objectContaining({
        utility_id_fk: 812,
        kind: ConsumptionKind.PERIOD,
        source: ConsumptionSource.INVOICE,
        period_start: '2026-06-01',
        period_end: '2026-06-30',
        consumption: 142.5,
        is_estimated: false,
        created_by_user_id: 7,
      }),
    );
    expect(manager.update).toHaveBeenCalledWith(
      InvoiceLine,
      { id: expect.anything() },
      { consumption_id_fk: 900 },
    );
    expect(result).toEqual({ issues: [], utilityIds: [812] });
  });

  it('rilevazione da fattura scollegata sullo stesso periodo: adottata, nessun doppione', async () => {
    const manager = fakeManager([line(1)], { c_adopt: () => [{ id: 55 }] });
    await linker.link(manager as never, 500, 7, []);
    expect(manager.save).not.toHaveBeenCalled();
    expect(manager.update).toHaveBeenCalledWith(
      UtilityConsumption,
      55,
      expect.objectContaining({ consumption: 100 }),
    );
    expect(manager.update).toHaveBeenCalledWith(
      InvoiceLine,
      { id: expect.anything() },
      { consumption_id_fk: 55 },
    );
  });

  it('periodo già coperto da un’altra rilevazione: nessuna creazione e segnalazione', async () => {
    const manager = fakeManager([line(1)], {
      c_overlap: () => [{ id: 31, period_start: '2026-05-15', period_end: '2026-06-15' }],
    });
    const result = await linker.link(manager as never, 500, 7, []);
    expect(manager.save).not.toHaveBeenCalled();
    expect(result.issues).toEqual([
      expect.objectContaining({ type: ImportIssueType.PERIOD_COVERED, lineIndex: 0 }),
    ]);
  });

  it('stesso periodo e stesso consumo da un’altra fonte: la riga la usa, nessuna segnalazione', async () => {
    const manager = fakeManager([line(1, { consumption: 100.4 })], {
      c_shared: () => [{ id: 41, consumption: '100' }],
    });
    const result = await linker.link(manager as never, 500, 7, []);
    expect(manager.save).not.toHaveBeenCalled();
    expect(manager.update).not.toHaveBeenCalledWith(UtilityConsumption, 41, expect.anything());
    expect(manager.update).toHaveBeenCalledWith(
      InvoiceLine,
      { id: expect.anything() },
      { consumption_id_fk: 41 },
    );
    expect(result).toEqual({ issues: [], utilityIds: [812] });
  });

  it('stesso periodo ma consumo diverso da un’altra fonte: segnalazione con i due valori', async () => {
    const manager = fakeManager([line(1, { consumption: 120 })], {
      c_shared: () => [{ id: 41, consumption: '100' }],
    });
    const result = await linker.link(manager as never, 500, 7, []);
    expect(manager.save).not.toHaveBeenCalled();
    expect(result.issues).toEqual([
      expect.objectContaining({
        type: ImportIssueType.PERIOD_COVERED,
        detail: expect.stringContaining('consumo in fattura 120, nella rilevazione 41 100'),
      }),
    ]);
  });

  it('rielaborazione con la rilevazione di un’altra fonte: resta collegata, valore intatto', async () => {
    const manager = fakeManager([line(1)], {
      c_owned: () => [
        {
          id: 41,
          utility_id_fk: 812,
          period_start: '2026-06-01',
          period_end: '2026-06-30',
          source: 'IMPORT',
          consumption: '100',
        },
      ],
    });
    const result = await linker.link(manager as never, 500, 7, [41]);
    expect(manager.update).not.toHaveBeenCalledWith(UtilityConsumption, 41, expect.anything());
    expect(manager.update).toHaveBeenCalledWith(
      InvoiceLine,
      { id: expect.anything() },
      { consumption_id_fk: 41 },
    );
    expect(result.issues).toEqual([]);
  });

  it('rielaborazione con periodi sovrapposti nella stessa fattura: la rilevazione riusata copre ancora', async () => {
    // Primo giro: X (1-31/03) creata, il conguaglio 01-28/02 coperto da X.
    const lines = [
      line(1, { period_start: '2026-01-01', period_end: '2026-03-31' }),
      line(2, { period_start: '2026-02-01', period_end: '2026-02-28', consumption: 5 }),
    ];
    const manager = fakeManager(lines, {
      c_owned: () => [
        {
          id: 70,
          utility_id_fk: 812,
          period_start: '2026-01-01',
          period_end: '2026-03-31',
          source: 'INVOICE',
        },
      ],
      c_overlap: (params) =>
        (params[3] as number[]).includes(70)
          ? []
          : [{ id: 70, period_start: '2026-01-01', period_end: '2026-03-31' }],
    });
    const result = await linker.link(manager as never, 500, 7, [70]);
    expect(manager.save).not.toHaveBeenCalled();
    expect(result.issues).toEqual([
      expect.objectContaining({ type: ImportIssueType.PERIOD_COVERED, lineIndex: 1 }),
    ]);
  });

  it('consumo stimato dal fornitore: rilevazione nuova stimata, adottata accesa a stimata', async () => {
    const created = fakeManager([line(1)]);
    await linker.link(created as never, 500, 7, [], new Map(), new Set([812]));
    expect(created.save).toHaveBeenCalledWith(
      UtilityConsumption,
      expect.objectContaining({ is_estimated: true }),
    );
    const adopted = fakeManager([line(1)], { c_adopt: () => [{ id: 55 }] });
    await linker.link(adopted as never, 500, 7, [], new Map(), new Set([812]));
    const update = adopted.update.mock.calls.find(
      (c: unknown[]) => c[0] === UtilityConsumption && c[1] === 55,
    );
    expect(update?.[2]).toEqual(expect.objectContaining({ is_estimated: true }));
  });

  it('consumo per fasce: la rilevazione nuova o adottata prende le fasce della fattura', async () => {
    const bands = new Map([[812, { consumption_f1: 60, consumption_f2: 25, consumption_f3: 38 }]]);
    const created = fakeManager([line(1)]);
    await linker.link(created as never, 500, 7, [], new Map(), new Set(), bands);
    expect(created.save).toHaveBeenCalledWith(
      UtilityConsumption,
      expect.objectContaining({ consumption_f1: 60, consumption_f2: 25, consumption_f3: 38 }),
    );
    const adopted = fakeManager([line(1)], { c_adopt: () => [{ id: 55 }] });
    await linker.link(adopted as never, 500, 7, [], new Map(), new Set(), bands);
    const update = adopted.update.mock.calls.find(
      (c: unknown[]) => c[0] === UtilityConsumption && c[1] === 55,
    );
    expect(update?.[2]).toEqual(
      expect.objectContaining({ consumption_f1: 60, consumption_f3: 38 }),
    );
  });

  it('rilevazione adottata o riusata: il flag stimata resta quello impostato', async () => {
    const manager = fakeManager([line(1)], { c_adopt: () => [{ id: 55 }] });
    await linker.link(manager as never, 500, 7, []);
    const update = manager.update.mock.calls.find(
      (c: unknown[]) => c[0] === UtilityConsumption && c[1] === 55,
    );
    expect(update?.[2]).not.toHaveProperty('is_estimated');
  });

  it('rielaborazione: aggiorna la propria rilevazione e cancella quelle non più usate', async () => {
    const manager = fakeManager([line(1)], {
      c_owned: () => [
        {
          id: 60,
          utility_id_fk: 812,
          period_start: '2026-06-01',
          period_end: '2026-06-30',
          source: 'INVOICE',
        },
        {
          id: 61,
          utility_id_fk: 813,
          period_start: '2026-05-01',
          period_end: '2026-05-31',
          source: 'INVOICE',
        },
      ],
    });
    const result = await linker.link(manager as never, 500, 7, [60, 61]);
    expect(manager.save).not.toHaveBeenCalled();
    expect(manager.update).toHaveBeenCalledWith(
      UtilityConsumption,
      60,
      expect.objectContaining({ consumption: 100 }),
    );
    expect(manager.update).toHaveBeenCalledWith(
      UtilityConsumption,
      { id: expect.anything(), source: ConsumptionSource.INVOICE },
      { deleted: true },
    );
    expect(result.utilityIds.sort()).toEqual([812, 813]);
  });

  it('righe senza consumo, utenza o periodo completo: nessuna rilevazione', async () => {
    const manager = fakeManager([
      line(1, { consumption: null }),
      line(2, { utility_id_fk: null }),
      line(3, { period_end: null }),
    ]);
    expect(await linker.link(manager as never, 500, 7, [])).toEqual({ issues: [], utilityIds: [] });
    expect(manager.save).not.toHaveBeenCalled();
  });
});

describe('ConsumptionLinker.unlink', () => {
  it('cancella le rilevazioni della fattura e restituisce le utenze', async () => {
    const manager = fakeManager([], {
      c_linked: () => [
        { id: 60, utility_id_fk: 812 },
        { id: 61, utility_id_fk: 812 },
      ],
    });
    expect(await new ConsumptionLinker().unlink(manager as never, 500)).toEqual([812]);
    expect(manager.update).toHaveBeenCalledWith(
      UtilityConsumption,
      { id: expect.anything(), source: ConsumptionSource.INVOICE },
      { deleted: true },
    );
    expect(manager.update).toHaveBeenCalledWith(
      InvoiceLine,
      { invoice_id_fk: 500 },
      { consumption_id_fk: null },
    );
  });
});

describe('ConsumptionLinker.follow', () => {
  const linker = new ConsumptionLinker();

  it('riga modificata a mano con stessa utenza e periodo: la rilevazione segue il nuovo consumo', async () => {
    const previous = [line(1, { consumption_id_fk: 70 })];
    const manager = fakeManager([line(5, { consumption: 120 }), line(6, { consumption: null })]);
    const utilities = await linker.follow(manager as never, 500, previous);
    expect(manager.update).toHaveBeenCalledWith(
      InvoiceLine,
      { id: expect.anything() },
      { consumption_id_fk: 70 },
    );
    expect(manager.update).toHaveBeenCalledWith(
      UtilityConsumption,
      { id: 70, source: ConsumptionSource.INVOICE },
      { consumption: 120 },
    );
    expect(manager.update).not.toHaveBeenCalledWith(
      UtilityConsumption,
      expect.objectContaining({ id: expect.anything() }),
      { deleted: true },
    );
    expect(utilities).toEqual([812]);
  });

  it('riga tolta o cambiata di periodo: la sua rilevazione da fattura si toglie', async () => {
    const previous = [line(1, { consumption_id_fk: 70 })];
    const manager = fakeManager([
      line(5, { period_start: '2026-07-01', period_end: '2026-07-31' }),
    ]);
    const utilities = await linker.follow(manager as never, 500, previous);
    expect(manager.update).toHaveBeenCalledWith(
      UtilityConsumption,
      { id: expect.anything(), source: ConsumptionSource.INVOICE },
      { deleted: true },
    );
    expect(utilities).toEqual([812]);
  });

  it('righe senza rilevazioni collegate: nessuna scrittura', async () => {
    const manager = fakeManager([line(5)]);
    expect(await linker.follow(manager as never, 500, [line(1)])).toEqual([]);
    expect(manager.update).not.toHaveBeenCalled();
  });
});

describe('ConsumptionLinker: letture del contatore', () => {
  const linker = new ConsumptionLinker();
  const readings = new Map([
    [
      812,
      [
        { date: '2026-07-31', value: 5782, estimated: false },
        { date: '2026-08-31', value: 5790, estimated: true },
      ],
    ],
  ]);

  it('crea le letture come rilevazioni a data collegate alla fattura', async () => {
    const manager = fakeManager([]);
    const result = await linker.link(
      manager as never,
      500,
      7,
      [],
      new Map([[812, 'M1']]),
      new Set(),
      new Map(),
      readings,
    );
    expect(manager.save).toHaveBeenCalledWith(
      UtilityConsumption,
      expect.objectContaining({
        utility_id_fk: 812,
        kind: ConsumptionKind.READING,
        source: ConsumptionSource.INVOICE,
        reading_date: '2026-07-31',
        reading_value: 5782,
        is_estimated: false,
        meter_number: 'M1',
        invoice_id_fk: 500,
      }),
    );
    expect(manager.save).toHaveBeenCalledWith(
      UtilityConsumption,
      expect.objectContaining({ reading_date: '2026-08-31', is_estimated: true }),
    );
    expect(result.utilityIds).toEqual([812]);
  });

  it('letture a fasce: totalizzatori F1–F3 nella rilevazione, il valore è la somma', async () => {
    const manager = fakeManager([]);
    const banded = new Map([
      [
        812,
        [
          {
            date: '2026-09-30',
            value: 6825,
            estimated: false,
            bands: { f1: 4067, f2: 1091, f3: 1667 },
          },
        ],
      ],
    ]);
    await linker.link(manager as never, 500, 7, [], new Map(), new Set(), new Map(), banded);
    expect(manager.save).toHaveBeenCalledWith(
      UtilityConsumption,
      expect.objectContaining({
        reading_value: 6825,
        consumption_f1: 4067,
        consumption_f2: 1091,
        consumption_f3: 1667,
      }),
    );
  });

  it('lettura già presente alla stessa data: niente doppione, una stima diventa reale', async () => {
    const manager = fakeManager([], {
      c_reading: (params) =>
        params[1] === '2026-07-31' ? [{ id: 70, invoice_id_fk: 400, is_estimated: 1 }] : [],
    });
    await linker.link(manager as never, 500, 7, [], new Map(), new Set(), new Map(), readings);
    expect(manager.update).toHaveBeenCalledWith(
      UtilityConsumption,
      70,
      expect.objectContaining({ reading_value: 5782, is_estimated: false }),
    );
    expect(manager.save).toHaveBeenCalledTimes(1);
  });

  it('lettura reale già presente: resta com’è', async () => {
    const manager = fakeManager([], {
      c_reading: () => [{ id: 70, invoice_id_fk: null, is_estimated: 0 }],
    });
    await linker.link(manager as never, 500, 7, [], new Map(), new Set(), new Map(), readings);
    expect(manager.save).not.toHaveBeenCalled();
    expect(manager.update).not.toHaveBeenCalledWith(UtilityConsumption, 70, expect.anything());
  });

  it('costante del contatore: sulla lettura nuova, sulla propria e su una reale che non l’ha', async () => {
    const withK = new Map([
      [
        812,
        [
          { date: '2026-09-30', value: 6362, estimated: false, constant: 25 },
          { date: '2026-10-31', value: 6592, estimated: false, constant: 25 },
        ],
      ],
    ]);
    const manager = fakeManager([], {
      c_reading: (params) =>
        params[1] === '2026-09-30'
          ? [{ id: 70, invoice_id_fk: 400, is_estimated: 0, meter_constant: null }]
          : [],
    });
    await linker.link(manager as never, 500, 7, [], new Map(), new Set(), new Map(), withK);
    expect(manager.save).toHaveBeenCalledWith(
      UtilityConsumption,
      expect.objectContaining({ reading_date: '2026-10-31', meter_constant: 25 }),
    );
    // Lettura reale di un'altra fattura: valore invariato, solo la costante mancante.
    expect(manager.update).toHaveBeenCalledWith(UtilityConsumption, 70, { meter_constant: 25 });
  });

  it('costante già presente su una lettura di un’altra fattura: invariata', async () => {
    const withK = new Map([
      [812, [{ date: '2026-09-30', value: 6362, estimated: false, constant: 25 }]],
    ]);
    const manager = fakeManager([], {
      c_reading: () => [{ id: 70, invoice_id_fk: 400, is_estimated: 0, meter_constant: '40.0000' }],
    });
    await linker.link(manager as never, 500, 7, [], new Map(), new Set(), new Map(), withK);
    expect(manager.update).not.toHaveBeenCalledWith(UtilityConsumption, 70, expect.anything());
  });

  it('rielaborazione della propria lettura: costante aggiornata, senza costante azzerata', async () => {
    const manager = fakeManager([], {
      c_reading: () => [{ id: 70, invoice_id_fk: 500, is_estimated: 0, meter_constant: null }],
    });
    const withK = new Map([
      [812, [{ date: '2026-09-30', value: 6362, estimated: false, constant: 25 }]],
    ]);
    await linker.link(manager as never, 500, 7, [], new Map(), new Set(), new Map(), withK);
    expect(manager.update).toHaveBeenCalledWith(
      UtilityConsumption,
      70,
      expect.objectContaining({ reading_value: 6362, meter_constant: 25 }),
    );
  });

  it('lettura più bassa della precedente: non importata, segnalata (non al cambio contatore)', async () => {
    const lower = new Map([[812, [{ date: '2026-09-30', value: 1417, estimated: false }]]]);
    const manager = fakeManager([], {
      c_prev_reading: () => [
        { reading_value: '1465', reading_date: '2026-08-31', meter_number: 'M1' },
      ],
    });
    const result = await linker.link(
      manager as never,
      500,
      7,
      [],
      new Map([[812, 'M1']]),
      new Set(),
      new Map(),
      lower,
    );
    expect(manager.save).not.toHaveBeenCalled();
    expect(result.issues).toEqual([
      expect.objectContaining({ type: 'READING_DECREASING', utilityId: 812, value: '1417' }),
    ]);
    // Matricola diversa: contatore sostituito, la lettura si importa.
    const replaced = fakeManager([], {
      c_prev_reading: () => [
        { reading_value: '1465', reading_date: '2026-08-31', meter_number: 'M0' },
      ],
    });
    const ok = await linker.link(
      replaced as never,
      500,
      7,
      [],
      new Map([[812, 'M1']]),
      new Set(),
      new Map(),
      lower,
    );
    expect(ok.issues).toEqual([]);
    expect(replaced.save).toHaveBeenCalledTimes(1);
    // Stessa matricola ma lettura sotto un decimo della precedente: contatore nuovo.
    const restart = fakeManager([], {
      c_prev_reading: () => [
        { reading_value: '7241', reading_date: '2026-05-31', meter_number: 'M1' },
      ],
    });
    const restarted = await linker.link(
      restart as never,
      500,
      7,
      [],
      new Map([[812, 'M1']]),
      new Set(),
      new Map(),
      new Map([[812, [{ date: '2026-07-31', value: 3, estimated: false }]]]),
    );
    expect(restarted.issues).toEqual([]);
    expect(restart.save).toHaveBeenCalledTimes(1);
  });

  it('proprie letture non più in fattura: tolte; fattura eliminata: tolte tutte', async () => {
    const manager = fakeManager([], {
      c_own_readings: () => [{ id: 80, utility_id_fk: 812 }],
    });
    await linker.link(manager as never, 500, 7, []);
    expect(manager.update).toHaveBeenCalledWith(
      UtilityConsumption,
      { id: expect.anything() },
      { deleted: true },
    );
    expect(await linker.unlink(manager as never, 500)).toEqual([812]);
  });
});

describe('ConsumptionLinker.adoptCovered', () => {
  const linker = new ConsumptionLinker();

  it('segnalazione vecchia con rilevazione uguale: righe collegate, segnalazione tolta', async () => {
    const manager = fakeManager([line(1), line(2, { utility_id_fk: 813 })], {
      c_covered_issues: () => [{ id: 5, invoice_id_fk: 500, line_index: 0 }],
      c_shared: () => [{ id: 41, consumption: '100' }],
    });
    expect(await linker.adoptCovered(manager as never)).toEqual([812]);
    expect(manager.update).toHaveBeenCalledWith(
      InvoiceLine,
      { id: expect.anything() },
      {
        consumption_id_fk: 41,
      },
    );
    expect(manager.delete).toHaveBeenCalledWith(expect.anything(), { id: 5 });
  });

  it('consumo diverso o riga già collegata: nulla cambia', async () => {
    const different = fakeManager([line(1)], {
      c_covered_issues: () => [{ id: 5, invoice_id_fk: 500, line_index: 0 }],
      c_shared: () => [{ id: 41, consumption: '80' }],
    });
    expect(await linker.adoptCovered(different as never)).toEqual([]);
    expect(different.delete).not.toHaveBeenCalled();
    const linked = fakeManager([line(1, { consumption_id_fk: 9 })], {
      c_covered_issues: () => [{ id: 5, invoice_id_fk: 500, line_index: 0 }],
      c_shared: () => [{ id: 41, consumption: '100' }],
    });
    expect(await linker.adoptCovered(linked as never)).toEqual([]);
    expect(linked.update).not.toHaveBeenCalled();
  });
});
