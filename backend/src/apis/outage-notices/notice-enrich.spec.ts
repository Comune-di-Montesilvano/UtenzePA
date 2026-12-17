import {
  CHECK_NOTE,
  checkNote,
  enrichHtml,
  enrichText,
  forwardHeader,
  forwardSubject,
  SupplyInfo,
} from './notice-enrich';

const info = new Map<string, SupplyInfo>([
  [
    'IT001E00000001',
    {
      utilityId: 7,
      status: 'A carico del Comune',
      customerCode: 'C-123',
      meterNumber: 'M-555',
      disconnectable: false,
      assets: [],
      plants: [
        {
          name: 'Pompa di sollevamento',
          type: 'Impianto di sollevamento',
          address: 'Via Roma 1',
          destination: 'Fognature',
          notes: 'Sollevamento acque\nbianche   quartiere nord',
          assets: ['Depuratore'],
        },
      ],
    },
  ],
  [
    'IT001E00000002',
    {
      utilityId: 8,
      status: 'Cessata',
      customerCode: null,
      meterNumber: null,
      disconnectable: null,
      assets: [
        {
          name: 'Scuola <Rodari>',
          fn: 'Scuola',
          address: 'Via Milano',
          destination: null,
          details: 'x'.repeat(200),
        },
      ],
      plants: [],
    },
  ],
]);

const noLink = () => null;
const link = (id: number) => `https://utenze.example.it/utilities?selectedId=${id}`;

describe('enrichText', () => {
  const text = [
    'Gentile Cliente,',
    'IT001E00000001 - V ROMA 1 il 18/12/2026',
    'IT001E00000003 - V TORINO 33 il 18/12/2026',
    'Saluti',
  ].join('\n');

  it('text: block under each POD line, unknown POD noted, rest unchanged', () => {
    const lines = enrichText(text, info, noLink).split('\n');
    expect(lines[0]).toBe('Gentile Cliente,');
    expect(lines[1]).toBe('IT001E00000001 - V ROMA 1 il 18/12/2026');
    const block1 = lines.slice(2, lines.indexOf('IT001E00000003 - V TORINO 33 il 18/12/2026'));
    expect(block1.every((l) => l.startsWith('    '))).toBe(true);
    expect(block1.join('\n')).toContain(
      'Impianto: Pompa di sollevamento (Impianto di sollevamento)',
    );
    expect(block1.join('\n')).toContain('immobili: Depuratore');
    expect(block1.join('\n')).toContain('A carico del Comune');
    expect(block1.join('\n')).toContain('C-123');
    const i3 = lines.indexOf('IT001E00000003 - V TORINO 33 il 18/12/2026');
    expect(lines[i3 + 1]).toBe('    → Fornitura non presente in UtenzePA');
    expect(lines[lines.length - 1]).toBe('Saluti');
  });

  it('meter number, disconnectable and description lines', () => {
    const lines = enrichText(text, info, noLink).split('\n');
    expect(lines).toContain(
      '    → Utenza: A carico del Comune · codice cliente C-123 · matricola M-555 · NON disalimentabile',
    );
    expect(lines).toContain('    →   Note: Sollevamento acque bianche quartiere nord');
    const other = enrichText('IT001E00000002 il 18/12/2026', info, noLink).split('\n');
    expect(other).toContain('    → Utenza: Cessata · disalimentabilità non nota');
    const details = other.find((l) => l.includes('Specifiche:'))!;
    expect(details).toBe(`    →   Specifiche: ${'x'.repeat(149)}…`);
  });

  it('link only when provided', () => {
    expect(enrichText(text, info, noLink)).not.toContain('http');
    expect(enrichText(text, info, link)).toContain(
      'https://utenze.example.it/utilities?selectedId=7',
    );
  });
});

describe('enrichHtml', () => {
  it('html: block inside the <li> holding the POD, twice if cited twice, values escaped', () => {
    const html =
      '<ul><li>IT001E00000002 - il 18/12/2026</li><li>IT001E00000002 - il 19/12/2026</li></ul><p>Saluti</p>';
    const out = enrichHtml(html, info, noLink);
    expect(out.match(/Scuola &lt;Rodari&gt;/g)).toHaveLength(2);
    expect(out).not.toContain('<Rodari>');
    expect(out).toMatch(/<li>IT001E00000002 - il 18\/12\/2026<div[^>]*>.*?<\/div><\/li>/);
    expect(out).toContain('<p>Saluti</p>');
  });

  it('html without <li>: block after the text line', () => {
    const out = enrichHtml('<p>IT001E00000009 - V X</p><p>Fine</p>', info, link);
    expect(out).toMatch(
      /<p>IT001E00000009 - V X<\/p><div[^>]*>.*Fornitura non presente in UtenzePA/,
    );
    expect(out).toContain('<p>Fine</p>');
  });

  it('html: NON disalimentabile highlighted', () => {
    expect(enrichHtml('<li>IT001E00000001</li>', info, noLink)).toMatch(
      /<strong style="color:#b00020">NON disalimentabile<\/strong>/,
    );
  });

  it('html: link when provided', () => {
    expect(enrichHtml('<li>IT001E00000001</li>', info, link)).toContain(
      'href="https://utenze.example.it/utilities?selectedId=7"',
    );
  });
});

describe('forwardSubject / forwardHeader', () => {
  it('prefix once', () => {
    expect(forwardSubject('LAVORI PROGRAMMATI')).toBe('[UtenzePA] LAVORI PROGRAMMATI');
    expect(forwardSubject('[UtenzePA] LAVORI PROGRAMMATI')).toBe('[UtenzePA] LAVORI PROGRAMMATI');
  });

  it('header with Rome time', () => {
    const h = forwardHeader(new Date('2026-12-14T13:34:59Z'));
    expect(h.text).toBe(
      'Avviso di e-distribuzione ricevuto il 14/12/2026 14:34. Sotto ogni fornitura UtenzePA indica cosa alimenta.',
    );
    expect(h.html).toContain('14/12/2026 14:34');
    expect(h.html).not.toContain(CHECK_NOTE);
  });
});

describe('promemoria sotto i POD', () => {
  const note = checkNote();

  it('html: promemoria più grande con il link', () => {
    expect(note.html).toMatch(/font-size:16px/);
    // l'elenco dei POD di e-distribuzione sta dentro un <b>
    expect(note.html).toMatch(/font-weight:normal/);
    expect(note.html).toContain(
      '<a href="https://www.e-distribuzione.it/interruzione-corrente-primo.html">https://www.e-distribuzione.it/interruzione-corrente-primo.html</a>',
    );
  });

  it("html: dopo l'elenco con i POD, prima del resto", () => {
    const out = enrichHtml(
      '<p>Gentile Cliente,</p><ul><li>IT001E00000001 - V ROMA</li><li>IT001E00000002 - V MILANO</li></ul><p>Non esitare</p>',
      info,
      noLink,
      note.html,
    );
    expect(out.indexOf(CHECK_NOTE)).toBeGreaterThan(out.lastIndexOf('</ul>'));
    expect(out.indexOf(CHECK_NOTE)).toBeLessThan(out.indexOf('Non esitare'));
    expect(out.match(new RegExp(CHECK_NOTE, 'g'))).toHaveLength(1);
  });

  it("html: senza elenco, dopo il paragrafo con l'ultimo POD", () => {
    const out = enrichHtml('<p>IT001E00000001 - V X</p><p>Fine</p>', info, noLink, note.html);
    expect(out.indexOf(CHECK_NOTE)).toBeLessThan(out.indexOf('<p>Fine</p>'));
    expect(out.indexOf(CHECK_NOTE)).toBeGreaterThan(out.indexOf('Sollevamento'));
  });

  it('html: senza POD, in testa', () => {
    expect(enrichHtml('<p>Ciao</p>', info, noLink, note.html)).toBe(note.html + '<p>Ciao</p>');
  });

  it("text: dopo il blocco dell'ultimo POD", () => {
    const lines = enrichText(
      'Gentile Cliente,\nIT001E00000001 - V ROMA\nNon esitare',
      info,
      noLink,
      note.text,
    ).split('\n');
    const at = lines.findIndex((l) => l.startsWith(CHECK_NOTE));
    expect(at).toBeGreaterThan(lines.findIndex((l) => l.includes('Utenza:')));
    expect(lines.slice(at + 1).join('\n')).toContain('Non esitare');
  });

  it("immobile e impianto in grassetto nell'html", () => {
    expect(enrichHtml('<li>IT001E00000001</li>', info, noLink)).toMatch(
      /<strong>Impianto: Pompa di sollevamento/,
    );
    expect(enrichHtml('<li>IT001E00000002</li>', info, noLink)).toMatch(/<strong>Immobile: Scuola/);
  });
});
