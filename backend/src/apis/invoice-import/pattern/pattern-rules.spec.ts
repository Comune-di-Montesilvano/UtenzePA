import { readFileSync } from 'fs';
import { join } from 'path';
import {
  detectReadingTables,
  extract,
  missingPdfData,
  fromAnchor,
  numberBefore,
  patternMatches,
  PDF_PATH,
  pickPattern,
  tiedPatterns,
  isCreditNote,
  isoDate,
  documentTypeOf,
  rulePaths,
  structureKey,
  usesPdf,
  wordOccurrences,
  type PatternRules,
  type WordRule,
  numberAfter,
  textBefore,
} from './pattern-rules';

const fixture = (name: string) => readFileSync(join(__dirname, '../sdi/fixtures', name));
const pod = fixture('fattura-pod.xml');
const aca = fixture('fattura-aca.xml');

const POD_RULES: PatternRules = {
  header: { cig: { kind: 'field', path: 'DatiGenerali/DatiContratto/CodiceCIG' } },
  line: {
    utility: {
      kind: 'field',
      path: 'AltriDatiGestionali/RiferimentoTesto',
      where: { path: 'AltriDatiGestionali/TipoDato', equals: 'POD' },
    },
    periodStart: { kind: 'field', path: 'DataInizioPeriodo' },
    periodEnd: { kind: 'field', path: 'DataFinePeriodo' },
    amount: { kind: 'grossAmount' },
    description: { kind: 'field', path: 'Descrizione' },
    consumption: {
      kind: 'numberAfter',
      path: 'DatiGenerali/DatiGeneraliDocumento/Causale',
      word: 'kWh',
      fromHeader: true,
    },
  },
};

const ACA_RULES: PatternRules = {
  header: {},
  line: {
    utility: { kind: 'fromHeader', path: 'DatiGenerali/DatiContratto/IdDocumento' },
    amount: { kind: 'grossAmount' },
    description: { kind: 'field', path: 'Descrizione' },
    consumption: { kind: 'field', path: 'Quantita' },
    unit: { kind: 'field', path: 'UnitaMisura' },
  },
  consumptionLineFilter: 'Tariffa',
};

const asCreditNote = (xml: Buffer) =>
  Buffer.from(xml.toString('utf8').replace('<TipoDocumento>TD01<', '<TipoDocumento>TD04<'));

describe('extract', () => {
  it('fattura con POD: utenza dalla variante TipoDato, riga senza POD vuota', () => {
    const result = extract(pod, POD_RULES);
    expect(result.lines.map((l) => l.utility)).toEqual(['IT001E00000001', 'IT001E00000001', null]);
    expect(result).toEqual(
      expect.objectContaining({
        supplierVat: '01234567897',
        supplierName: 'Energia Prova S.p.A.',
        number: 'EP 7/26',
        date: '2026-07-10',
        documentType: 'TD01',
        cig: 'AB12345678',
      }),
    );
  });

  it('importo di riga IVA inclusa = PrezzoTotale × (1 + AliquotaIVA/100), arrotondato', () => {
    const result = extract(pod, POD_RULES);
    expect(result.lines.map((l) => l.amount)).toEqual([122, 61, -0.01]);
    expect(result.lines[0]).toEqual(
      expect.objectContaining({ periodStart: '2026-06-01', periodEnd: '2026-06-30' }),
    );
  });

  it('consumo dalla testata (numero dopo la parola): solo sulla prima riga', () => {
    const result = extract(pod, POD_RULES);
    expect(result.lines.map((l) => l.consumption)).toEqual([542, null, null]);
  });

  it('ACA: utenza dalla testata su tutte le righe, consumo solo dalle righe «Tariffa»', () => {
    const result = extract(aca, ACA_RULES);
    expect(result.lines.map((l) => l.utility)).toEqual(['123456', '123456', '123456']);
    expect(result.lines.map((l) => l.consumption)).toEqual([37, null, null]);
    expect(result.lines[0].unit).toBe('Mc');
  });

  it('nota di credito TD04 con importi positivi nell’XML: totale e righe negativi', () => {
    const result = extract(asCreditNote(pod), {
      ...POD_RULES,
      header: {
        ...POD_RULES.header,
        total: { kind: 'field', path: 'DatiGenerali/DatiGeneraliDocumento/ImportoTotaleDocumento' },
      },
    });
    expect(result.documentType).toBe('TD04');
    expect(result.total).toBe(-183);
    // La riga negativa nell'XML (storno dentro la nota) torna positiva: la somma resta il totale.
    expect(result.lines.map((l) => l.amount)).toEqual([-122, -61, 0.01]);
    // Una nota di credito non registra consumi (i conguagli sono un caso a parte).
    expect(result.lines.every((l) => l.consumption === null)).toBe(true);
  });

  it('nota di credito TD04 con importi già negativi nell’XML: segni lasciati come sono', () => {
    const negative = Buffer.from(
      asCreditNote(pod)
        .toString('utf8')
        .replace('<ImportoTotaleDocumento>183.00<', '<ImportoTotaleDocumento>-183.00<')
        .replace('<PrezzoTotale>100.00<', '<PrezzoTotale>-100.00<')
        .replace('<PrezzoTotale>50.00<', '<PrezzoTotale>-50.00<')
        .replace('<PrezzoTotale>-0.01<', '<PrezzoTotale>0.01<')
        .replace('<ImponibileImporto>150.00<', '<ImponibileImporto>-150.00<'),
    );
    const result = extract(negative, {
      ...POD_RULES,
      header: {
        total: { kind: 'field', path: 'DatiGenerali/DatiGeneraliDocumento/ImportoTotaleDocumento' },
        netAmount: { kind: 'field', path: 'DatiBeniServizi/DatiRiepilogo/ImponibileImporto' },
      },
    });
    expect(result.total).toBe(-183);
    expect(result.netAmount).toBe(-150);
    expect(result.lines.map((l) => l.amount)).toEqual([-122, -61, 0.01]);
  });

  it('fattura TD01 col totale negativo (rettifica non emessa come TD04): importi come scritti, niente consumi', () => {
    const negative = Buffer.from(
      pod
        .toString('utf8')
        .replace('<ImportoTotaleDocumento>183.00<', '<ImportoTotaleDocumento>-10.00<'),
    );
    const rules: PatternRules = {
      ...POD_RULES,
      header: {
        ...POD_RULES.header,
        total: { kind: 'field', path: 'DatiGenerali/DatiGeneraliDocumento/ImportoTotaleDocumento' },
      },
    };
    const result = extract(negative, rules);
    expect(result.documentType).toBe('TD01');
    expect(result.total).toBe(-10);
    expect(result.lines.map((l) => l.amount)).toEqual(
      extract(pod, rules).lines.map((l) => l.amount),
    );
    expect(result.lines.every((l) => l.consumption === null)).toBe(true);
    expect(extract(pod, rules).lines[0].consumption).toBe(542);
    // Anche se il pattern non mappa il totale: vale ImportoTotaleDocumento.
    expect(extract(negative, POD_RULES).lines.every((l) => l.consumption === null)).toBe(true);
  });

  it('imponibile con più aliquote: somma dei DatiRiepilogo', () => {
    const twoRates = Buffer.from(
      pod
        .toString('utf8')
        .replace(
          '</DatiBeniServizi>',
          '<DatiRiepilogo><AliquotaIVA>0.00</AliquotaIVA><Natura>N1</Natura><ImponibileImporto>-0.01</ImponibileImporto><Imposta>0.00</Imposta></DatiRiepilogo></DatiBeniServizi>',
        ),
    );
    const result = extract(twoRates, {
      ...POD_RULES,
      header: {
        netAmount: { kind: 'field', path: 'DatiBeniServizi/DatiRiepilogo/ImponibileImporto' },
      },
    });
    expect(result.netAmount).toBe(149.99);
  });

  it('totale che non conta i crediti: vale il riepilogo IVA se torna con le righe', () => {
    const credit = (summary: string) =>
      Buffer.from(
        pod
          .toString('utf8')
          .replace(
            '<DatiRiepilogo>',
            '<DettaglioLinee><NumeroLinea>4</NumeroLinea><Descrizione>Gestione del credito</Descrizione><PrezzoTotale>-100.00</PrezzoTotale><AliquotaIVA>0.00</AliquotaIVA><Natura>N2.2</Natura></DettaglioLinee><DatiRiepilogo>',
          )
          .replace('</DatiBeniServizi>', `${summary}</DatiBeniServizi>`),
      );
    const rules: PatternRules = {
      ...POD_RULES,
      header: {
        total: {
          kind: 'field',
          path: 'DatiGenerali/DatiGeneraliDocumento/ImportoTotaleDocumento',
        },
      },
    };
    // Righe 82,99, ImportoTotaleDocumento 183, riepiloghi 150 + 33 − 100 = 83.
    const withSummary = credit(
      '<DatiRiepilogo><AliquotaIVA>0.00</AliquotaIVA><Natura>N2.2</Natura><ImponibileImporto>-100.00</ImponibileImporto><Imposta>0.00</Imposta></DatiRiepilogo>',
    );
    expect(extract(withSummary, rules).total).toBe(83);
    // Riepilogo che non torna nemmeno lui: il totale letto resta.
    expect(extract(credit(''), rules).total).toBe(183);
    // Totale che torna con le righe: invariato.
    expect(extract(pod, rules).total).toBe(183);
  });

  it('nota di credito semplificata TD08: importi negativi come la TD04', () => {
    const td08 = Buffer.from(
      pod.toString('utf8').replace('<TipoDocumento>TD01<', '<TipoDocumento>TD08<'),
    );
    expect(extract(td08, POD_RULES).lines[0].amount).toBe(-122);
  });

  it('numero dopo la parola con virgola decimale e migliaia all’italiana', () => {
    const xml = Buffer.from(pod.toString('utf8').replace('kWh 542 periodo', 'kWh 1.234,5 periodo'));
    expect(extract(xml, POD_RULES).lines[0].consumption).toBe(1234.5);
  });
});

describe('extract: dati nella Causale (A2A)', () => {
  const A2A_RULES: PatternRules = {
    header: {},
    line: {
      ...POD_RULES.line,
      consumption: {
        kind: 'numberAfter',
        path: 'DatiGenerali/DatiGeneraliDocumento/Causale',
        word: 'kWh',
        fromHeader: true,
      },
      meter: {
        kind: 'textAfter',
        path: 'DatiGenerali/DatiGeneraliDocumento/Causale',
        word: 'Contatore',
        fromHeader: true,
      },
    },
  };
  const withCausale = (causali: string[], xml = pod) =>
    Buffer.from(
      xml
        .toString('utf8')
        .replace(
          '<Causale>Consumo fatturato kWh 542 periodo giugno</Causale>',
          causali.map((c) => `<Causale>${c}</Causale>`).join(''),
        ),
    );
  const A2A_CAUSALE =
    'FORNITURA ENERGIA ELETTRICA periodo: 01.06.2026-30.06.2026  POD IT001E00000001 Contatore 000000000000283767 kWh 542';

  it('consumo, unità e matricola dalla Causale: zeri iniziali conservati', () => {
    const result = extract(withCausale([A2A_CAUSALE]), A2A_RULES);
    expect(result.lines[0]).toEqual(
      expect.objectContaining({ consumption: 542, unit: 'kWh', meter: '000000000000283767' }),
    );
    // Consumo una volta sola per utenza, matricola su tutte le sue righe.
    expect(result.lines[1].consumption).toBeNull();
    expect(result.lines[1].meter).toBe('000000000000283767');
  });

  it('matricola alfanumerica', () => {
    const xml = withCausale([A2A_CAUSALE.replace('000000000000283767', '0000E12345678')]);
    expect(extract(xml, A2A_RULES).lines[0].meter).toBe('0000E12345678');
  });

  it('Causale spezzata in più elementi (200 caratteri l’uno), anche a metà parola', () => {
    const at = A2A_CAUSALE.indexOf('283767');
    const xml = withCausale([A2A_CAUSALE.slice(0, at), A2A_CAUSALE.slice(at)]);
    expect(extract(xml, A2A_RULES).lines[0]).toEqual(
      expect.objectContaining({ consumption: 542, meter: '000000000000283767' }),
    );
  });

  it('più POD nel testo: il tratto di un’utenza finisce dove comincia la successiva', () => {
    const two = Buffer.from(
      withCausale(['POD IT001E00000001 Contatore 111 POD IT001E00000002 Contatore 222 kWh 20'])
        .toString('utf8')
        .replace(/(<NumeroLinea>2<\/NumeroLinea>[\s\S]*?)IT001E00000001/, '$1IT001E00000002'),
    );
    const lines = extract(two, A2A_RULES).lines;
    // Senza kWh nel suo tratto la prima utenza non prende il consumo della seconda.
    expect(lines.slice(0, 2).map((l) => [l.consumption, l.meter])).toEqual([
      [null, '111'],
      [20, '222'],
    ]);
  });

  it('più POD nella Causale: ogni riga legge il tratto della sua utenza', () => {
    const two = Buffer.from(
      withCausale([
        'POD IT001E00000001 Contatore 111 kWh 10 POD IT001E00000002 Contatore 222 kWh 20',
      ])
        .toString('utf8')
        .replace(/(<NumeroLinea>2<\/NumeroLinea>[\s\S]*?)IT001E00000001/, '$1IT001E00000002'),
    );
    const lines = extract(two, A2A_RULES).lines;
    expect(lines.slice(0, 2).map((l) => [l.utility, l.consumption, l.meter])).toEqual([
      ['IT001E00000001', 10, '111'],
      ['IT001E00000002', 20, '222'],
    ]);
  });

  it('unità mappata: vale quella, non la parola', () => {
    const rules: PatternRules = {
      ...A2A_RULES,
      line: { ...A2A_RULES.line, unit: { kind: 'none' } },
    };
    expect(extract(withCausale([A2A_CAUSALE]), rules).lines[0].unit).toBeNull();
  });

  it('data da un campo di testo intero: la data che contiene, o nessuna', () => {
    const causale = 'DatiGenerali/DatiGeneraliDocumento/Causale';
    const r: PatternRules = {
      header: {},
      line: {
        ...A2A_RULES.line,
        periodStart: { kind: 'fromHeader', path: causale },
        periodEnd: { kind: 'fromHeader', path: causale },
      },
    };
    const line = extract(withCausale(['FORNITURA periodo: 01.09.2026-30.09.2026 POD X']), r)
      .lines[0];
    expect([line.periodStart, line.periodEnd]).toEqual(['2026-09-01', '2026-09-30']);
    const none = extract(withCausale(['FORNITURA ENERGIA ELETTRICA']), r).lines[0];
    expect([none.periodStart, none.periodEnd]).toEqual([null, null]);
  });
});

describe('extract: dati nel PDF allegato', () => {
  const fromPdf = (r: Omit<WordRule, 'path' | 'fromHeader'>): WordRule => ({
    ...r,
    path: PDF_PATH,
    fromHeader: true,
  });
  const rules = (line: PatternRules['line']): PatternRules => ({
    header: {},
    line: { ...ACA_RULES.line, consumption: undefined, unit: undefined, ...line },
  });
  // Testo come lo restituisce pdfjs: righe spezzate, numeri all'italiana.
  const PDF = [
    'Codice Servizio 123456',
    'Contatore n. 98765',
    'Consumo annuo: 28.908 kWh',
    'Sintesi consumi fatturati',
    'F1 (kWh)   F2 (kWh)   Totale',
    '137,000   954,000   1.091,000 kWh',
    'Consumo nel periodo di 39 giorni',
    '594 mc',
    'Gas prelevato   18,344 Smc',
  ].join('\n');

  it('numero prima della parola dall’ancora in poi; unità = la parola', () => {
    const r = rules({
      consumption: fromPdf({ kind: 'numberBefore', word: 'kWh', anchor: 'Sintesi consumi' }),
    });
    const line = extract(aca, r, PDF).lines[0];
    expect(line).toEqual(expect.objectContaining({ consumption: 1091, unit: 'kWh' }));
  });

  it('numero dopo la parola: unità scritta dopo il numero', () => {
    const r = rules({ consumption: fromPdf({ kind: 'numberAfter', word: 'Gas prelevato' }) });
    expect(extract(aca, r, PDF).lines[0]).toEqual(
      expect.objectContaining({ consumption: 18.344, unit: 'Smc' }),
    );
  });

  it('matricola dal PDF su tutte le righe; consumo una volta sola', () => {
    const r = rules({
      consumption: fromPdf({ kind: 'numberBefore', word: 'mc', anchor: 'Consumo nel periodo' }),
      meter: fromPdf({ kind: 'textAfter', word: 'Contatore n.' }),
    });
    const lines = extract(aca, r, PDF).lines;
    expect(lines.map((l) => l.meter)).toEqual(['98765', '98765', '98765']);
    expect(lines.map((l) => l.consumption)).toEqual([594, null, null]);
  });

  it('senza PDF o senza ancora nel testo: nessun dato', () => {
    const r = rules({
      consumption: fromPdf({ kind: 'numberBefore', word: 'kWh', anchor: 'Riepilogo' }),
      meter: fromPdf({ kind: 'textAfter', word: 'Contatore n.' }),
    });
    expect(extract(aca, r, PDF).lines[0].consumption).toBeNull();
    expect(extract(aca, r).lines[0]).toEqual(
      expect.objectContaining({ consumption: null, meter: null }),
    );
  });

  it('una sola utenza, citata dopo il dato: si legge tutto il testo', () => {
    const r = rules({ consumption: fromPdf({ kind: 'numberAfter', word: 'Consumo totale' }) });
    const text = 'Consumo totale fatturato: 9,5 Smc\nCodice Servizio 123456';
    expect(extract(aca, r, text).lines[0].consumption).toBe(9.5);
  });

  it('consumo stimato: parola presente nel tratto, oppure «di cui stimati» maggiore di zero', () => {
    const consumption = fromPdf({
      kind: 'numberBefore',
      word: 'mc',
      anchor: 'Consumo nel periodo',
    });
    const word = rules({
      consumption,
      estimated: fromPdf({ kind: 'contains', word: 'Stimata', anchor: 'Contatore n.' }),
    });
    const withReadings = PDF.replace(
      'Contatore n. 98765',
      'Contatore n. 98765\n29/06/2026 99369 mc Stimata',
    );
    expect(extract(aca, word, withReadings).lines.map((l) => l.estimated)).toEqual([
      true,
      false,
      false,
    ]);
    expect(extract(aca, word, PDF).lines[0].estimated).toBe(false);

    const share = rules({
      consumption,
      estimated: fromPdf({ kind: 'numberAfter', word: 'di cui stimati' }),
    });
    expect(extract(aca, share, `${PDF}\ndi cui stimati: 13 Smc`).lines[0].estimated).toBe(true);
    expect(extract(aca, share, `${PDF}\ndi cui stimati: 0 Smc`).lines[0].estimated).toBe(false);
  });

  it('parola ripetuta: occorrenza scelta, e l’elenco delle occorrenze col valore di ciascuna', () => {
    const text = 'Consumo annuo 1.200 kWh\nConsumo del periodo 98 kWh\nConsumo medio 3 kWh';
    const r = rules({
      consumption: fromPdf({ kind: 'numberAfter', word: 'Consumo', occurrence: 2 }),
    });
    expect(extract(aca, r, text).lines[0]).toEqual(
      expect.objectContaining({ consumption: 98, unit: 'kWh' }),
    );
    expect(wordOccurrences(aca, r, 'consumption', text).map((o) => [o.n, o.value])).toEqual([
      [1, '1200'],
      [2, '98'],
      [3, '3'],
    ]);
    expect(wordOccurrences(aca, r, 'consumption', text)[1].context).toContain(
      'Consumo del periodo 98',
    );
    const before = rules({
      consumption: fromPdf({ kind: 'numberBefore', word: 'kWh', occurrence: 3 }),
    });
    expect(extract(aca, before, text).lines[0].consumption).toBe(3);
    const beyond = rules({
      consumption: fromPdf({ kind: 'numberAfter', word: 'Consumo', occurrence: 4 }),
    });
    expect(extract(aca, beyond, text).lines[0].consumption).toBeNull();
  });

  it('dal PDF anche testata, date (due in un testo) e testo prima della parola', () => {
    const text = 'Bolletta n. 77 del 16/10/2026\nperiodo: 01.09.2026-30.09.2026\n283767 Matricola';
    const r: PatternRules = {
      header: {
        number: { kind: 'textAfter', path: PDF_PATH, word: 'Bolletta n.' },
        date: { kind: 'textAfter', path: PDF_PATH, word: 'del' },
      },
      line: {
        ...rules({}).line,
        periodStart: fromPdf({ kind: 'textAfter', word: 'periodo:' }),
        periodEnd: fromPdf({ kind: 'textAfter', word: 'periodo:' }),
        meter: fromPdf({ kind: 'textBefore', word: 'Matricola' }),
      },
    };
    const extracted = extract(aca, r, text);
    expect(extracted).toEqual(expect.objectContaining({ number: '77', date: '2026-10-16' }));
    expect(extracted.lines[0]).toEqual(
      expect.objectContaining({
        periodStart: '2026-09-01',
        periodEnd: '2026-09-30',
        meter: '283767',
      }),
    );
    expect(wordOccurrences(aca, r, 'date', text)).toEqual([
      {
        n: 1,
        context: 'Bolletta n. 77 del 16/10/2026 periodo: 01.09.2026-30.09.2026 283767',
        value: '16/10/2026',
      },
    ]);
  });

  it('descrizione senza regola: quella della riga; «non presente»: nessuna', () => {
    const base = rules({ description: undefined });
    expect(extract(aca, base).lines[0].description).toBeTruthy();
    expect(extract(aca, rules({ description: { kind: 'none' } })).lines[0].description).toBeNull();
  });

  it('periodo dal PDF: data dopo il testo e ultima data prima del testo', () => {
    const text = [
      'Data Lettura Tipo lettura',
      '29/06/2026 99369 mc Stimata',
      '07/08/2026 99963 mc Stimata',
      'Consumo nel periodo di 39 giorni 594 mc',
    ].join('\n');
    const r = rules({
      periodStart: fromPdf({ kind: 'textAfter', word: 'Tipo lettura' }),
      periodEnd: fromPdf({ kind: 'textBefore', word: 'Consumo nel periodo' }),
    });
    expect(extract(aca, r, text).lines[0]).toEqual(
      expect.objectContaining({ periodStart: '2026-06-29', periodEnd: '2026-08-07' }),
    );
  });

  it('consumo per fasce dal PDF: ogni fascia col suo testo, totale = somma', () => {
    const text = [
      'Tipo di Consumo',
      '31.08.2026 30.09.2026 Fascia oraria F1 4.007 Rilevata 4.067 Rilevata 60 kWh Effettivo',
      '31.08.2026 30.09.2026 Fascia oraria F2 1.066 Rilevata 1.091 Rilevata 25 kWh Effettivo',
      '31.08.2026 30.09.2026 Fascia oraria F3 1.629 Rilevata 1.667 Rilevata 38 kWh Effettivo',
    ].join('\n');
    const band = (n: number) =>
      fromPdf({ kind: 'numberBefore', word: 'kWh', anchor: `Fascia oraria F${n}` });
    const r = rules({ consumptionF1: band(1), consumptionF2: band(2), consumptionF3: band(3) });
    expect(extract(aca, r, text).lines[0]).toEqual(
      expect.objectContaining({
        consumption: 123,
        consumptionF1: 60,
        consumptionF2: 25,
        consumptionF3: 38,
        unit: 'kWh',
      }),
    );
    // Col totale letto restano tutti e due: il totale non è ricalcolato.
    const withTotal = rules({
      consumption: fromPdf({ kind: 'numberAfter', word: 'Consumo' }),
      consumptionF1: band(1),
    });
    expect(extract(aca, withTotal, 'Consumo 130 kWh\n' + text).lines[0]).toEqual(
      expect.objectContaining({ consumption: 130, consumptionF1: 60, consumptionF2: null }),
    );
  });

  it('fasce non tutte presenti (monoraria): solo il consumo totale, la F1 letta se manca il totale', () => {
    const text =
      '31.08.2026 30.09.2026 Energia attiva 0 Rilevata 1.417 Rilevata 1.417 kWh Effettivo';
    const band = (n: number) =>
      fromPdf({
        kind: 'numberBefore',
        word: 'kWh Effettivo',
        anchor: n === 1 ? 'Rilevata' : `Fascia oraria F${n}`,
      });
    const r = rules({ consumptionF1: band(1), consumptionF2: band(2), consumptionF3: band(3) });
    expect(extract(aca, r, text).lines[0]).toEqual(
      expect.objectContaining({
        consumption: 1417,
        consumptionF1: null,
        consumptionF2: null,
        consumptionF3: null,
      }),
    );
    // F3 mancante con il totale letto: resta il totale, nessuna fascia.
    const two = [
      'CONSUMO 90 kWh',
      'Fascia oraria F1 60 kWh Effettivo',
      'Fascia oraria F2 25 kWh Effettivo',
    ].join('\n');
    const byBand = (n: number) =>
      fromPdf({ kind: 'numberBefore', word: 'kWh Effettivo', anchor: `Fascia oraria F${n}` });
    const withTotal = rules({
      consumption: fromPdf({ kind: 'numberBefore', word: 'kWh', anchor: 'CONSUMO' }),
      consumptionF1: byBand(1),
      consumptionF2: byBand(2),
      consumptionF3: byBand(3),
    });
    expect(extract(aca, withTotal, two).lines[0]).toEqual(
      expect.objectContaining({
        consumption: 90,
        consumptionF1: null,
        consumptionF2: null,
        consumptionF3: null,
      }),
    );
  });

  it('tabella delle letture in colonna: riconosciuta, colonna i = lettura i, il tipo decide la stima', () => {
    const text = [
      'Codice REMI: 34810200',
      'Data di inizio fornitura   03/12/2002',
      'LETTURE contatore: 8201 tradizionale -',
      'UM   30/06/2026   31/07/2026   31/08/2026',
      'rilevata   stimata   rilevata',
      'mc   14.399   14.434   14.470',
      'CONSUMI',
      'mc   Smc   PERIODO',
    ].join('\n');
    expect(detectReadingTables(text).map((t) => [t.layout, t.label])).toEqual([['columns', 'UM']]);
    const r: PatternRules = { ...rules({}), readingTable: { layout: 'columns', label: 'UM' } };
    const line = extract(aca, r, text).lines[0];
    expect(line.readings).toEqual([
      { date: '2026-06-30', value: 14399, estimated: false },
      { date: '2026-07-31', value: 14434, estimated: true },
      { date: '2026-08-31', value: 14470, estimated: false },
    ]);
    expect(line.readingCells?.types).toEqual(['rilevata', 'stimata', 'rilevata']);
    // Nota di credito: nessuna lettura.
    expect(extract(asCreditNote(aca), r, text).lines[0].readings).toEqual([]);
  });

  it('tabella delle letture in righe: una lettura per riga sotto l’intestazione', () => {
    const text = [
      'Contatore n. 55268',
      'Data   Lettura   Tipo lettura',
      '29/06/2026   99369 mc   Stimata',
      '07/08/2026   99963 mc   Rilevata',
      'Consumo nel periodo di 39 giorni   594 mc',
    ].join('\n');
    const [table] = detectReadingTables(text);
    expect([table.layout, table.label]).toEqual(['rows', 'Data Lettura Tipo lettura']);
    const r: PatternRules = { ...rules({}), readingTable: { layout: 'rows', label: table.label } };
    expect(extract(aca, r, text).lines[0].readings).toEqual([
      { date: '2026-06-29', value: 99369, estimated: true },
      { date: '2026-08-07', value: 99963, estimated: false },
    ]);
    // Altra fattura senza quella tabella: nessuna lettura.
    expect(extract(aca, r, 'Consumo 594 mc').lines[0].readings).toEqual([]);
  });

  it('tabella a righe con fasce: lettura iniziale e finale per data, totalizzatori F1–F3', () => {
    const text = [
      'Tipo di',
      'Consumo',
      '31.08.2026 30.09.2026   Fascia oraria F1   4.007   Rilevata   4.067   Rilevata   60 kWh   Effettivo',
      '31.08.2026 30.09.2026   Fascia oraria F2   1.066   Rilevata   1.091   Stimata   25 kWh   Effettivo',
      '31.08.2026 30.09.2026   Fascia oraria F3   1.629   Rilevata   1.667   Rilevata   38 kWh   Effettivo',
      'Periodo',
      'Tipo di',
      'Consumo',
      '31.08.2026 30.09.2026   Fascia oraria F1   10   Rilevata   12   Rilevata   2 kvarh   Effettivo',
    ].join('\n');
    const tables = detectReadingTables(text);
    expect(tables.map((t) => [t.layout, t.label, t.occurrence])).toEqual([
      ['rows', 'Consumo', 1],
      ['rows', 'Consumo', 2],
    ]);
    const r: PatternRules = { ...rules({}), readingTable: { layout: 'rows', label: 'Consumo' } };
    expect(extract(aca, r, text).lines[0].readings).toEqual([
      {
        date: '2026-08-31',
        value: 6702,
        estimated: false,
        bands: { f1: 4007, f2: 1066, f3: 1629 },
      },
      { date: '2026-09-30', value: 6825, estimated: true, bands: { f1: 4067, f2: 1091, f3: 1667 } },
    ]);
  });

  it('tabella a righe col tipo in testa (AGSM AIM); scaglioni di prezzo non sono letture', () => {
    const text = [
      'Dati relativi alle letture e ai consumi',
      'Tipologia   Data   Letture',
      'Rilevata   31/05/2026   10.391',
      'Stimata   30/06/2026   10.393',
      'Tipologia   Periodo   Consumi',
      'Effettivi   01/06/2026 - 30/06/2026   2',
      'accisa usi domestici dal 01/06/2026 al',
      '30/06/2026 da 0000000480 a 0000001560',
    ].join('\n');
    expect(detectReadingTables(text).map((t) => [t.layout, t.label])).toEqual([
      ['rows', 'Tipologia Data Letture'],
    ]);
    const r: PatternRules = {
      ...rules({}),
      readingTable: { layout: 'rows', label: 'Tipologia Data Letture' },
    };
    expect(extract(aca, r, text).lines[0].readings).toEqual([
      { date: '2026-05-31', value: 10391, estimated: false },
      { date: '2026-06-30', value: 10393, estimated: true },
    ]);
  });

  it('rettifica TD01 col totale negativo: letture sì (sono dati del contatore), consumi no', () => {
    const text = [
      'Tipologia   Data   Letture',
      'Stimata   31/05/2026   7.241',
      'Rilevata   30/06/2026   7.220',
    ].join('\n');
    const r: PatternRules = {
      ...rules({}),
      readingTable: { layout: 'rows', label: 'Tipologia Data Letture' },
    };
    const negative = Buffer.from(
      aca
        .toString('utf8')
        .replace('<ImportoTotaleDocumento>66.00<', '<ImportoTotaleDocumento>-63.44<'),
    );
    const result = extract(negative, r, text);
    expect(result.lines[0].readings).toEqual([
      { date: '2026-05-31', value: 7241, estimated: true },
      { date: '2026-06-30', value: 7220, estimated: false },
    ]);
    expect(result.lines.every((l) => l.consumption === null)).toBe(true);
    expect(missingPdfData(r, result, text)).toBeNull();
    // Tabella attesa e non trovata: segnalata anche sulla rettifica.
    expect(missingPdfData(r, extract(negative, r, 'altro'), 'altro')).toContain(
      'letture del contatore',
    );
    // Nota di credito: nessuna lettura.
    expect(extract(asCreditNote(aca), r, text).lines.every((l) => !l.readings.length)).toBe(true);
  });

  it('rettifica col totale negativo e contatore che riparte da zero: nessun consumo dalla tabella', () => {
    const text = [
      'Periodo',
      'Tipo di',
      'Consumo',
      '31.08.2026 30.09.2026   Energia attiva   0   Rilevata   1.417   Rilevata   1.417 kWh   Effettivo',
    ].join('\n');
    const r: PatternRules = { ...rules({}), readingTable: { layout: 'rows', label: 'Consumo' } };
    const negative = Buffer.from(
      aca
        .toString('utf8')
        .replace('<ImportoTotaleDocumento>66.00<', '<ImportoTotaleDocumento>-1.00<'),
    );
    const line = extract(negative, r, text).lines[0];
    expect(line.readings).toEqual([]);
    expect(line.consumption).toBeNull();
  });

  it('costante del contatore nella riga: (finale − iniziale) × costante = consumo (A2A)', () => {
    const text = [
      'Contatore matricola 00000000000027860',
      'Periodo',
      'dal   al   Energia attiva   Lettura Iniziale   Tipo di Lettura   Lettura Finale   Tipo di Lettura   Costante   Consumo',
      'Tipo di',
      'Consumo',
      '30.09.2026 31.10.2026   Fascia oraria F1   3.716   Rilevata   3.860   Rilevata   25,000   3.600 kWh   Effettivo',
      '30.09.2026 31.10.2026   Fascia oraria F2   1.301   Rilevata   1.351   Rilevata   25,000   1.250 kWh   Effettivo',
      '30.09.2026 31.10.2026   Fascia oraria F3   1.345   Rilevata   1.381   Rilevata   25,000   900 kWh   Effettivo',
    ].join('\n');
    const r: PatternRules = { ...rules({}), readingTable: { layout: 'rows', label: 'Consumo' } };
    const line = extract(aca, r, text).lines[0];
    expect(line.readings).toEqual([
      {
        date: '2026-09-30',
        value: 6362,
        estimated: false,
        bands: { f1: 3716, f2: 1301, f3: 1345 },
        constant: 25,
      },
      {
        date: '2026-10-31',
        value: 6592,
        estimated: false,
        bands: { f1: 3860, f2: 1351, f3: 1381 },
        constant: 25,
      },
    ]);
  });

  it('costante non riconosciuta: senza consumo che torna, lettura senza costante', () => {
    const text = [
      'Data   Lettura   Tipo lettura',
      '31.08.2026 30.09.2026   F1   120   Rilevata   180   Rilevata   7   999 kWh',
    ].join('\n');
    const r: PatternRules = {
      ...rules({}),
      readingTable: { layout: 'rows', label: 'Data Lettura Tipo lettura' },
    };
    const line = extract(aca, r, text).lines[0];
    expect(line.readings.map((x) => x.constant)).toEqual([undefined, undefined]);
  });

  it('lettura iniziale 0: contatore che riparte da zero, la finale è il consumo (A2A)', () => {
    const text = [
      'Periodo',
      'Tipo di',
      'Consumo',
      '31.08.2026 30.09.2026   Energia attiva   0   Rilevata   1.417   Rilevata   1.417 kWh   Effettivo',
    ].join('\n');
    const r: PatternRules = { ...rules({}), readingTable: { layout: 'rows', label: 'Consumo' } };
    const line = extract(aca, r, text).lines[0];
    expect(line.readings).toEqual([]);
    expect(line.consumption).toBe(1417);
    expect(line.estimated).toBe(false);
    expect(missingPdfData(r, extract(aca, r, text), text)).toBeNull();
  });

  it('lettura 0 e finale su due righe: contatore nuovo, restano due letture (ACA)', () => {
    const text = [
      'Data   Lettura   Tipo lettura',
      '09/10/2025   0 mc   Rilevata',
      '01/07/2026   106 mc   Rilevata',
      'Consumo nel periodo di 265 giorni   106 mc',
    ].join('\n');
    const r: PatternRules = {
      ...rules({}),
      readingTable: { layout: 'rows', label: 'Data Lettura Tipo lettura' },
    };
    const line = extract(aca, r, text).lines[0];
    expect(line.readings).toEqual([
      { date: '2025-10-09', value: 0, estimated: false },
      { date: '2026-07-01', value: 106, estimated: false },
    ]);
    expect(line.consumption).toBeNull();
  });

  it('dati dal PDF non trovati: segnalati, tranne quelli che mancano per regola', () => {
    const table: PatternRules = {
      ...rules({ meter: fromPdf({ kind: 'textAfter', word: 'Contatore n.' }) }),
      readingTable: { layout: 'rows', label: 'Data Lettura Tipo lettura' },
    };
    const ok = 'Contatore n. 55268\nData   Lettura   Tipo lettura\n29/06/2026   99369 mc   Stimata';
    expect(missingPdfData(table, extract(aca, table, ok), ok)).toBeNull();
    // Layout cambiato: niente matricola né tabella.
    const changed = 'Misuratore 55268\nLetture: 29/06/2026 99369';
    expect(missingPdfData(table, extract(aca, table, changed), changed)).toBe(
      'Dati dal PDF non trovati: matricola, letture del contatore. Il layout del PDF potrebbe essere cambiato: controlla il pattern.',
    );
    // Senza PDF.
    expect(missingPdfData(table, extract(aca, table, null), null)).toContain('non ha un PDF');
    // Nota di credito: letture non attese, la matricola sì.
    expect(missingPdfData(table, extract(asCreditNote(aca), table, ok), ok)).toBeNull();
    // Pattern senza dati dal PDF: nessun controllo.
    expect(missingPdfData(rules({}), extract(aca, rules({}), null), null)).toBeNull();
  });

  it('letture del contatore non trovate ma consumo del periodo letto: nessuna segnalazione', () => {
    // A2A: alcune utenze hanno nel PDF solo i consumi per fascia, senza
    // letture iniziali e finali; la spesa e il consumo arrivano lo stesso.
    const table: PatternRules = {
      ...rules({ consumption: fromPdf({ kind: 'numberAfter', word: 'Consumo fatturato' }) }),
      readingTable: { layout: 'rows', label: 'Data Lettura Tipo lettura' },
    };
    const onlyConsumption = 'Consumo fatturato 9.933 kWh\nFascia oraria F1   445 kWh   Effettivo';
    expect(extract(aca, table, onlyConsumption).lines.some((l) => l.consumption === 9933)).toBe(
      true,
    );
    expect(missingPdfData(table, extract(aca, table, onlyConsumption), onlyConsumption)).toBeNull();
    // Né consumo né letture: il layout può essere cambiato.
    const nothing = 'Riepilogo bolletta';
    expect(missingPdfData(table, extract(aca, table, nothing), nothing)).toContain(
      'letture del contatore',
    );
  });

  it('carattere jolly: «*» vale qualsiasi carattere dentro la parola, anche nessuno', () => {
    expect(numberAfter('rilevata rilevata\nSmc 89.323', 'rilevata *mc')).toBe(89323);
    expect(numberAfter('rilevata rilevata\nmc 4.815', 'rilevata *mc')).toBe(4815);
    expect(numberAfter('kWh 12', '*')).toBe(12);
  });

  it('parole alternative: «|» trova l’una o l’altra (lettura rilevata o stimata)', () => {
    const stimata = 'UM 30/06/2026 31/07/2026\nstimata stimata\nmc 14.399 14.434';
    const rilevata = 'UM 31/07/2026 31/08/2026\nrilevata rilevata\nSmc 89.323 89.323';
    expect(numberAfter(stimata, 'rilevata|stimata *mc')).toBe(14399);
    expect(numberAfter(rilevata, 'rilevata|stimata *mc')).toBe(89323);
    expect(textBefore(stimata, 'rilevata|stimata *mc')).toBe('stimata');
    expect(textBefore(rilevata, '*mc')).toBe('rilevata');
  });

  it('parola di più termini: gli spazi valgono anche l’a capo', () => {
    const text = "CONSUMO\n1.417   kWh\nPuoi pagare con l'avviso\nTotale 20 kWh";
    const r = rules({ consumption: fromPdf({ kind: 'numberBefore', word: 'kWh  Puoi pagare' }) });
    expect(extract(aca, r, text).lines[0]).toEqual(
      expect.objectContaining({ consumption: 1417, unit: 'kWh' }),
    );
    const anchored = rules({
      consumption: fromPdf({ kind: 'numberAfter', word: 'Totale', anchor: 'pagare con' }),
    });
    expect(extract(aca, anchored, text).lines[0].consumption).toBe(20);
  });

  it('il PDF non conta nel riconoscimento della struttura', () => {
    const r = rules({ meter: fromPdf({ kind: 'textAfter', word: 'Contatore n.' }) });
    expect(usesPdf(r)).toBe(true);
    expect(usesPdf(ACA_RULES)).toBe(false);
    expect(patternMatches(aca, r)).toBe(true);
    expect(rulePaths(r)).toEqual(rulePaths(rules({})));
  });
});

describe('isoDate: mesi in lettere', () => {
  const period = (text: string) => [isoDate(text), isoDate(text, true)];

  it('intervallo di mesi con un anno solo (Wind)', () => {
    expect(period('Corrispettivo canone. Periodo rif. Luglio-Agosto 2026 ')).toEqual([
      '2026-07-01',
      '2026-08-31',
    ]);
  });

  it("mese singolo: dal primo all'ultimo giorno", () => {
    expect(period('periodo giugno 2026')).toEqual(['2026-06-01', '2026-06-30']);
    expect(period('FEBBRAIO 2028')).toEqual(['2028-02-01', '2028-02-29']);
  });

  it("a cavallo d'anno, con o senza il primo anno", () => {
    expect(period('Dicembre 2025 - Gennaio 2026')).toEqual(['2025-12-01', '2026-01-31']);
    expect(period('dicembre/gennaio 2026')).toEqual(['2025-12-01', '2026-01-31']);
  });

  it('abbreviazioni', () => {
    expect(period('lug-ago 2026')).toEqual(['2026-07-01', '2026-08-31']);
    expect(period('Set. 2026')).toEqual(['2026-09-01', '2026-09-30']);
  });

  it('mesi e date nello stesso testo: in ordine di comparsa', () => {
    expect(period('emessa il 05/09/2026, periodo luglio 2026')).toEqual([
      '2026-09-05',
      '2026-07-31',
    ]);
  });

  it('intervallo «dal X al Y» dopo il testo: inizio X, fine Y (stessa regola dei mesi)', () => {
    const withDescription = (text: string) =>
      Buffer.from(
        pod
          .toString('utf8')
          .replace(
            '<Descrizione>Spesa per la materia energia</Descrizione>',
            `<Descrizione>${text}</Descrizione>`,
          ),
      );
    const word = { kind: 'textAfter' as const, path: 'Descrizione', word: 'rif.|dal' };
    const r: PatternRules = {
      header: {},
      line: { ...POD_RULES.line, periodStart: word, periodEnd: word },
    };
    const period = (text: string) => {
      const line = extract(withDescription(text), r).lines[0];
      return [line.periodStart, line.periodEnd];
    };
    expect(period('Canone ADSL Noleggio dal 01/09/2026 al 31/10/2026')).toEqual([
      '2026-09-01',
      '2026-10-31',
    ]);
    expect(period('Canone dal 01.09.2026 - 30.09.2026')).toEqual(['2026-09-01', '2026-09-30']);
    expect(period('Canone internet. Periodo rif. Luglio-Agosto 2026')).toEqual([
      '2026-07-01',
      '2026-08-31',
    ]);
    // Una data sola: inizio e fine coincidono, come prima.
    expect(period('Una tantum dal 15/09/2026')).toEqual(['2026-09-15', '2026-09-15']);
  });

  it('regola «Dopo il testo» sulla descrizione della riga (Wind)', () => {
    const xml = Buffer.from(
      pod
        .toString('utf8')
        .replace(
          '<Descrizione>Spesa per la materia energia</Descrizione>',
          '<Descrizione><![CDATA[QUO-09349 Corrispettivo canone connettività. Periodo rif. Luglio-Agosto 2026 ]]></Descrizione>',
        ),
    );
    const r: PatternRules = {
      header: {},
      line: {
        ...POD_RULES.line,
        periodStart: { kind: 'textAfter', path: 'Descrizione', word: 'Periodo rif.' },
        periodEnd: { kind: 'textAfter', path: 'Descrizione', word: 'Periodo rif.' },
      },
    };
    const line = extract(xml, r).lines[0];
    expect([line.periodStart, line.periodEnd]).toEqual(['2026-07-01', '2026-08-31']);
  });

  it('niente falsi positivi dentro le parole o senza anno', () => {
    expect(isoDate('Marca 2026')).toBeNull();
    expect(isoDate('Smart 2026')).toBeNull();
    expect(isoDate('canone di luglio')).toBeNull();
  });
});

describe('numberBefore e fromAnchor', () => {
  it('salta le occorrenze senza un numero subito prima', () => {
    expect(numberBefore('F1 (kWh) Fascia F2 kWh 0,000 kWh', 'kWh')).toBe(0);
    expect(numberBefore('totale 4.078,000   kWh', 'KWH')).toBe(4078);
    expect(numberBefore('nessun numero kWh', 'kWh')).toBeNull();
  });

  it('ancora assente: null; senza ancora: tutto il testo', () => {
    expect(fromAnchor('abc def', 'xyz')).toBeNull();
    expect(fromAnchor('abc def', 'ABC')).toBe(' def');
    expect(fromAnchor('abc', undefined)).toBe('abc');
  });
});

describe('patternMatches e pickPattern', () => {
  it('falso se manca un percorso usato dalle regole', () => {
    expect(patternMatches(pod, POD_RULES)).toBe(true);
    expect(patternMatches(aca, POD_RULES)).toBe(false);
  });

  it('variante con un TipoDato assente: non combacia', () => {
    const rules: PatternRules = {
      header: {},
      line: {
        ...POD_RULES.line,
        utility: {
          kind: 'field',
          path: 'AltriDatiGestionali/RiferimentoTesto',
          where: { path: 'AltriDatiGestionali/TipoDato', equals: 'PDR' },
        },
      },
    };
    expect(patternMatches(pod, rules)).toBe(false);
  });

  it('sceglie il pattern più specifico, null a parità', () => {
    const generic: PatternRules = {
      header: {},
      line: { amount: { kind: 'field', path: 'PrezzoTotale' } },
    };
    const a = {
      id: 1,
      rules: generic,
      paths_count: rulePaths(generic).length,
      document_type: 'TD01',
    };
    const b = {
      id: 2,
      rules: POD_RULES,
      paths_count: rulePaths(POD_RULES).length,
      document_type: 'TD01',
    };
    expect(pickPattern(pod, [a, b])?.id).toBe(2);
    expect(pickPattern(pod, [a, { ...a, id: 3 }])).toBeNull();
    expect(pickPattern(aca, [b])).toBeNull();
  });

  it('tiedPatterns: solo i pattern in pari merito che si annullano', () => {
    const generic: PatternRules = {
      header: {},
      line: { amount: { kind: 'field', path: 'PrezzoTotale' } },
    };
    const a = { id: 1, rules: generic, paths_count: 1, document_type: 'TD01' };
    const b = {
      id: 2,
      rules: POD_RULES,
      paths_count: rulePaths(POD_RULES).length,
      document_type: 'TD01',
    };
    // Due pattern uguali: nessuno scelto, entrambi in pari merito.
    expect(tiedPatterns(pod, [a, { ...a, id: 3 }]).map((p) => p.id)).toEqual([1, 3]);
    // Uno più specifico vince: nessun pari merito, anche se gli altri sono uguali tra loro.
    expect(tiedPatterns(pod, [a, { ...a, id: 3 }, b])).toEqual([]);
    expect(tiedPatterns(pod, [a])).toEqual([]);
    // Pari merito su un altro tipo documento: non conta.
    expect(tiedPatterns(pod, [a, { ...a, id: 3, document_type: 'TD04' }])).toEqual([]);
    expect(tiedPatterns(aca, [b, { ...b, id: 4 }])).toEqual([]);
  });

  it('pattern separati per tipo documento; tipo documento sempre dal tracciato', () => {
    const invoice = { id: 1, rules: POD_RULES, paths_count: 1, document_type: 'TD01' };
    const credit = { id: 2, rules: POD_RULES, paths_count: 1, document_type: 'TD04' };
    const advance = { id: 3, rules: POD_RULES, paths_count: 1, document_type: 'TD02' };
    expect(pickPattern(pod, [advance])).toBeNull();
    expect(pickPattern(pod, [invoice, credit])?.id).toBe(1);
    expect(pickPattern(asCreditNote(pod), [invoice, credit])?.id).toBe(2);
    expect(pickPattern(asCreditNote(pod), [invoice])).toBeNull();
    expect(isCreditNote(asCreditNote(pod))).toBe(true);
    expect(documentTypeOf(pod)).toBe('TD01');
    // Una regola sul tipo documento non conta: vale TipoDocumento.
    const mapped: PatternRules = {
      ...POD_RULES,
      header: { documentType: { kind: 'none' } },
    };
    expect(extract(asCreditNote(pod), mapped).documentType).toBe('TD04');
  });
});

describe('structureKey', () => {
  it('uguale con valori diversi e stessa struttura, diversa se cambia un percorso', () => {
    const otherValues = Buffer.from(
      pod.toString('utf8').replace('EP 7/26', 'EP 8/26').replace('100.00', '90.00'),
    );
    expect(structureKey(otherValues)).toBe(structureKey(pod));
    expect(structureKey(pod)).toMatch(/^[0-9a-f]{40}$/);
    const otherPath = Buffer.from(pod.toString('utf8').replace('<Natura>N1</Natura>', ''));
    expect(structureKey(otherPath)).not.toBe(structureKey(pod));
  });
});
